import {NextResponse} from "next/server";

/**
 * "Look after it" as a real act (the web match of CHAT-ARK-MEMORY phase 2, 2026-12-21; iOS `SupabaseArkOrderService.careForInjury`): POST
 * {capture_id} is passed to the apps' edge function `ark-injury-care` as the reader. The function is the care day (once a UTC day, 13+, their own
 * card, an open temporary injury) with its effect ("Heals in about 9 hours → about 5 hours", "Cared for 1 of 2 days", "Rested 0 of 3 times"), a
 * real rest order while Orders are open to them, and its thank-you in the animal's own chat. The answer is sent on as the function gives it, only the
 * words and flags the panel shows: `{ok: true, new, effect, heals_now, care_line, rest_line, resting_text}` or `{ok: false, code}` (age, not_yours,
 * nothing_to_heal, not_signed_in). Anything else (not signed in, a server without the function, a 500, a timeout) is a 502 `{ok: false, unavailable}`:
 * the panel then falls back to the plain care day (`ark_injury_support_v1`), as iOS does.
 */

import {createSupabaseServerClient} from "@/lib/supabase/server";
import {getSupabasePublicKey, getSupabaseUrl} from "@/lib/supabase-http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HEADERS = {"Cache-Control": "no-store"};
const word = (value: unknown, max: number) => (typeof value === "string" && value.trim() ? value.trim().slice(0, max) : null);

function unavailable() {
    return NextResponse.json({ok: false, unavailable: true}, {status: 502, headers: HEADERS});
}

export async function POST(request: Request) {
    let body: Record<string, unknown>;
    try {
        body = await request.json() as Record<string, unknown>;
    } catch {
        return NextResponse.json({ok: false, error: "invalid_request"}, {status: 400, headers: HEADERS});
    }
    const capture = typeof body?.capture_id === "string" ? body.capture_id.trim().toLowerCase() : "";
    if (!UUID.test(capture)) return NextResponse.json({ok: false, error: "invalid_request"}, {status: 400, headers: HEADERS});
    const supabase = createSupabaseServerClient();
    const url = getSupabaseUrl();
    const apiKey = getSupabasePublicKey();
    if (!supabase || !url || !apiKey) return unavailable();
    const {data: {session}} = await supabase.auth.getSession();
    const {data: {user}} = await supabase.auth.getUser();
    if (!session?.access_token || !user) return NextResponse.json({ok: false, unavailable: true}, {status: 401, headers: HEADERS});
    try {
        const upstream = await fetch(`${url}/functions/v1/ark-injury-care`, {
            method: "POST",
            headers: {"Content-Type": "application/json", Authorization: `Bearer ${session.access_token}`, apikey: apiKey},
            body: JSON.stringify({capture_id: capture}),
            cache: "no-store",
            signal: request.signal
        });
        if (!upstream.ok) return unavailable();
        const answer = await upstream.json().catch(() => null) as Record<string, unknown> | null;
        if (!answer || typeof answer !== "object") return unavailable();
        if (answer.ok !== true) {
            const code = word(answer.code, 40);
            return code ? NextResponse.json({ok: false, code}, {headers: HEADERS}) : unavailable();
        }
        return NextResponse.json({
            ok: true,
            new: answer.new === true,
            effect: word(answer.effect, 120),
            heals_now: word(answer.heals_now, 120),
            care_line: word(answer.care_line, 80),
            rest_line: word(answer.rest_line, 80),
            resting_text: word(answer.resting_text, 80)
        }, {headers: HEADERS});
    } catch {
        return unavailable();
    }
}
