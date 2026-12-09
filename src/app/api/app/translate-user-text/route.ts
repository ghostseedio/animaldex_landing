import {NextResponse} from "next/server";
import {createSupabaseServerClient} from "@/lib/supabase/server";
import {hasAuthCookie} from "@/lib/viewer";
import {isSameOriginBrowserRequest} from "@/lib/comparison-generation-guard";
import {arkLanguage} from "@/lib/ark-languages";
import {getSupabasePublicKey, getSupabaseUrl} from "@/lib/supabase-http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const HEADERS = {"Cache-Control": "private, no-store"} as const;
const MAX_TEXT = 4_000;
const MAX_KEY = 200;

function json(body: Record<string, unknown>, status = 200) {
    return NextResponse.json(body, {status, headers: HEADERS});
}

/**
 * A person's own words (a written Trial) into the reader's language, on demand (owner 12-09). Same path as the apps:
 * translate-content with `source_locale: "auto"` and kind "ephemeral", so the words are translated but never kept in
 * the shared content_translations table (every signed-in user can read it). The browser remembers the answer for the
 * session. Signed-in readers only; nothing is written.
 */
export async function POST(request: Request) {
    if (!isSameOriginBrowserRequest(request)) return json({error: "forbidden"}, 403);
    const body = await request.json().catch(() => null) as {text?: unknown; key?: unknown; locale?: unknown} | null;
    const text = typeof body?.text === "string" ? body.text.trim() : "";
    const key = typeof body?.key === "string" ? body.key.trim() : "";
    const locale = arkLanguage(typeof body?.locale === "string" ? body.locale : null);
    if (!text || text.length > MAX_TEXT || !key || key.length > MAX_KEY || !locale) return json({error: "invalid"}, 400);

    // Dev only: probes check the button without a paid model call.
    if (process.env.NODE_ENV !== "production" && process.env.ANIMALDEX_STUB_TRANSLATION === "1") {
        return json({text: `[${locale}] ${text}`});
    }

    if (!hasAuthCookie()) return json({error: "signed_out"}, 401);
    const supabase = createSupabaseServerClient();
    const {data: {session}} = supabase ? await supabase.auth.getSession() : {data: {session: null}};
    const url = getSupabaseUrl();
    const apiKey = getSupabasePublicKey();
    if (!session?.access_token || !url || !apiKey) return json({error: "signed_out"}, 401);

    const response = await fetch(`${url}/functions/v1/translate-content`, {
        method: "POST",
        headers: {apikey: apiKey, Authorization: `Bearer ${session.access_token}`, "Content-Type": "application/json"},
        body: JSON.stringify({locale, source_locale: "auto", items: [{kind: "ephemeral", key, text}], texts: [text]}),
        cache: "no-store"
    }).catch(() => null);
    if (!response?.ok) {
        console.warn("[translate-user-text] translate-content failed", response?.status ?? "network");
        return json({error: "unavailable"}, 503);
    }
    const payload = await response.json().catch(() => null) as {items?: {text?: unknown}[]; translations?: unknown[]} | null;
    const translated = [payload?.items?.[0]?.text, payload?.translations?.[0]]
        .find((value): value is string => typeof value === "string" && value.trim() !== "")?.trim();
    // Words that come back unchanged were not translated (an older function returns English input as-is).
    if (!translated || translated === text) return json({error: "unavailable"}, 503);
    return json({text: translated});
}
