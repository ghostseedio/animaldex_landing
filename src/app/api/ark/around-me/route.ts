import {NextResponse} from "next/server";

/**
 * Who lives around one of the reader's Ark animals, its day and its life (the web-match pass, 2026-12-19; iOS "Around me": the radar,
 * "My day" and the lifetime bar). GET ?capture=<card id>&locale=<language> is passed to the apps' edge function `ark-around-me` as the
 * reader (own card only; it answers from the Ark's own record, no model, nothing written, cached 30 s there). The answer is sent on as
 * the function gives it, `{ok: true, as_of, species_profile_id, around, around_reason, mentions, day, life}`; `{ok: false}` for
 * anything else: not signed in, not their card, not aboard, under 13, a server without the function, any failure. The decoder is
 * `lib/ark-around-me.ts`.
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
        const upstream = await fetch(`${url}/functions/v1/ark-around-me`, {
            method: "POST",
            headers: {"Content-Type": "application/json", Authorization: `Bearer ${session.access_token}`, apikey: apiKey},
            body: JSON.stringify({capture_id: capture, ...(LOCALE.test(locale) ? {locale} : {})}),
            cache: "no-store",
            signal: request.signal
        });
        if (!upstream.ok) return NextResponse.json({ok: false}, {headers: HEADERS});
        const body = await upstream.json().catch(() => null) as Record<string, unknown> | null;
        if (!body || body.ok !== true) return NextResponse.json({ok: false}, {headers: HEADERS});
        return NextResponse.json(body, {headers: HEADERS});
    } catch {
        return NextResponse.json({ok: false}, {headers: HEADERS});
    }
}
