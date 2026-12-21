import {NextResponse} from "next/server";

/**
 * What one of the reader's Ark animals is doing right now (the web-match pass, 2026-12-19; iOS "Right now": "Resting · The woodland · Wild").
 * GET ?capture=<card id>&locale=<language> is passed to the apps' edge function `ark-animal-now` as the reader (it answers from the rules
 * the engine itself uses: asleep, dormant, resting, hunting, awake, or nothing). `{ok: true, activity, word}`; `{ok: false}` for anything else:
 * not signed in, not their card, not aboard, a server without the function, any failure. Nothing is written.
 */

import {createSupabaseServerClient} from "@/lib/supabase/server";
import {getSupabasePublicKey, getSupabaseUrl} from "@/lib/supabase-http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LOCALE = /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})?$/;
const HEADERS = {"Cache-Control": "no-store"};

export async function GET(request: Request) {
    const params = new URL(request.url).searchParams;
    const capture = params.get("capture")?.trim().toLowerCase() ?? "";
    const locale = params.get("locale")?.trim() ?? "";
    if (!UUID.test(capture)) return NextResponse.json({ok: false}, {status: 400, headers: HEADERS});
    const supabase = createSupabaseServerClient();
    const url = getSupabaseUrl();
    const apiKey = getSupabasePublicKey();
    if (!supabase || !url || !apiKey) return NextResponse.json({ok: false}, {headers: HEADERS});
    const {data: {session}} = await supabase.auth.getSession();
    const {data: {user}} = await supabase.auth.getUser();
    if (!session?.access_token || !user) return NextResponse.json({ok: false}, {status: 401, headers: HEADERS});
    try {
        const upstream = await fetch(`${url}/functions/v1/ark-animal-now`, {
            method: "POST",
            headers: {"Content-Type": "application/json", Authorization: `Bearer ${session.access_token}`, apikey: apiKey},
            body: JSON.stringify({capture_id: capture, ...(LOCALE.test(locale) ? {locale} : {})}),
            cache: "no-store",
            signal: request.signal
        });
        if (!upstream.ok) return NextResponse.json({ok: false}, {headers: HEADERS});
        const body = await upstream.json().catch(() => null) as Record<string, unknown> | null;
        const word = typeof body?.word === "string" ? body.word.trim().slice(0, 40) : "";
        const activity = typeof body?.activity === "string" ? body.activity.slice(0, 24) : "";
        if (body?.ok !== true || !word) return NextResponse.json({ok: false}, {headers: HEADERS});
        // WEB-ARK-VOICE: while it sleeps the function also says when it wakes (`wakes_at`, `wakes_in_minutes`); absent means awake (or an older function).
        const wakesAt = typeof body?.wakes_at === "string" && !Number.isNaN(Date.parse(body.wakes_at)) ? body.wakes_at : null;
        const wakesIn = typeof body?.wakes_in_minutes === "number" && Number.isFinite(body.wakes_in_minutes) && body.wakes_in_minutes > 0 ? Math.round(body.wakes_in_minutes) : null;
        return NextResponse.json({ok: true, activity, word, ...(wakesAt ? {wakesAt} : {}), ...(wakesIn ? {wakesInMinutes: wakesIn} : {})}, {headers: HEADERS});
    } catch {
        return NextResponse.json({ok: false}, {headers: HEADERS});
    }
}
