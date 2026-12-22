import {NextResponse} from "next/server";

/**
 * The ideas under the message bar of a chat opened from "@ Mention" (the web-match pass, 2026-12-19; iOS `mention-suggestions` read,
 * CONTRACT-MENTIONS "IOS-MENTIONS, hints"): what the two animals' kinds can do about each other ("chase @Duck", "run away from
 * @Duck"), from their own species data in the person's language, or why they cannot meet now. Passed to the apps' edge function as
 * the reader, so the web and the apps give the same ideas. Nothing is written and no model is asked. Before the function is deployed
 * (404), off, or on any failure the body is `{ok:false}` and the chat keeps its three plain orders.
 */

import {createSupabaseServerClient} from "@/lib/supabase/server";
import {getSupabasePublicKey, getSupabaseUrl} from "@/lib/supabase-http";
import {ASK_RESPONSE_HEADERS} from "@/lib/ask-animaldex/request";
import {decodeMentionSuggestions} from "@/lib/ark-mention";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** The server reads `@` then 1-40 letters or digits (any script), and an optional `_` and a short suffix. */
const TOKEN = /^@[\p{L}\p{N}]{1,40}(_[\p{L}\p{N}]{2,8})?$/u;

function json(body: unknown, status = 200) {
    return NextResponse.json(body, {status, headers: ASK_RESPONSE_HEADERS});
}

export async function POST(request: Request) {
    let body: Record<string, unknown>;
    try {
        body = await request.json() as Record<string, unknown>;
    } catch {
        return json({ok: false, error: "invalid_request"}, 400);
    }
    const actor = typeof body?.actor_capture_id === "string" ? body.actor_capture_id.trim().toLowerCase() : "";
    const target = typeof body?.target_capture_id === "string" ? body.target_capture_id.trim().toLowerCase() : "";
    const token = typeof body?.token === "string" ? body.token.trim() : "";
    if (!UUID.test(actor) || !UUID.test(target) || !TOKEN.test(token)) return json({ok: false, error: "invalid_request"}, 400);

    const supabase = createSupabaseServerClient();
    const url = getSupabaseUrl();
    const apiKey = getSupabasePublicKey();
    if (!supabase || !url || !apiKey) return json({ok: false}, 200);
    const {data: {session}} = await supabase.auth.getSession();
    const {data: {user}} = await supabase.auth.getUser();
    if (!session?.access_token || !user) return json({ok: false, error: "not_authenticated"}, 401);

    try {
        const upstream = await fetch(`${url}/functions/v1/mention-suggestions`, {
            method: "POST",
            headers: {"Content-Type": "application/json", Authorization: `Bearer ${session.access_token}`, apikey: apiKey},
            body: JSON.stringify({actor_capture_id: actor, target_capture_id: target, token}),
            cache: "no-store",
            signal: request.signal
        });
        if (!upstream.ok) return json({ok: false}, 200);
        const read = decodeMentionSuggestions(await upstream.json().catch(() => null));
        return json(read ? {ok: true, hints: read.hints, note: read.note} : {ok: false}, 200);
    } catch {
        return json({ok: false}, 200);
    }
}
