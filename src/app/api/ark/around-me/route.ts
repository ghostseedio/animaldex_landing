import {NextResponse} from "next/server";

/**
 * Who lives around an Ark animal, its day, its life and its last 24 hours (the web-match pass, 2026-12-19; iOS "Around me": the radar,
 * "My day", the lifetime bar, and, FOCUS-GAPS, its rhythm, its practice and its broods). GET ?capture=<card id>&locale=<language> is
 * passed to the apps' edge function `ark-around-me` as the reader: the reader's own card's animal, with its orders and mentions. GET
 * ?animal=<Ark animal id> (no capture) is any animal aboard, as the public Ark shows it to everyone: no orders, no mentions, the card's
 * name only where it is public, and an account under 13 is refused. It answers from the Ark's own record, no model, nothing written,
 * cached 30 s there. The answer is sent on as the function gives it, `{ok: true, as_of, species_profile_id, around, around_reason,
 * mentions, day, life, ark_day, rhythm, step_skill?, broods?}`; `{ok: false}` for anything else: not signed in, not their card, not
 * aboard, under 13, a server without the function. A failure (the function broke or could not be reached) says so with a 502, so the
 * page asks again soon and keeps what it knew. The decoder is `lib/ark-around-me.ts`.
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
    const animal = params.get("animal")?.trim().toLowerCase() ?? "";
    const locale = params.get("locale")?.trim() ?? "";
    // A card names the reader's own animal (and wins); else any animal aboard by its id.
    const byAnimal = !params.has("capture") && params.has("animal");
    if (!UUID.test(byAnimal ? animal : capture)) return NextResponse.json({ok: false}, {status: 400, headers: HEADERS});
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
            body: JSON.stringify({...(byAnimal ? {animal_id: animal} : {capture_id: capture}), ...(LOCALE.test(locale) ? {locale} : {})}),
            cache: "no-store",
            signal: request.signal
        });
        if (!upstream.ok) return NextResponse.json({ok: false}, {status: upstream.status >= 500 || upstream.status === 429 ? 502 : 200, headers: HEADERS});
        const body = await upstream.json().catch(() => null) as Record<string, unknown> | null;
        if (!body || body.ok !== true) return NextResponse.json({ok: false}, {headers: HEADERS});
        return NextResponse.json(body, {headers: HEADERS});
    } catch {
        return NextResponse.json({ok: false}, {status: 502, headers: HEADERS});
    }
}
