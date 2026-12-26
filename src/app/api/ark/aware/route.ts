import {NextResponse} from "next/server";

/**
 * ARK-AWARE (the apps' lane ARK-AWARE; client contract ~/AnimalDex-work/ark-aware/SPEC.md): the person's own Ark animal notices its
 * surroundings and speaks up. The page asks here while the person is present with their own animal; this passes the request to the apps'
 * edge function `ark-aware` as the reader (their own session, like `ark-order-hints`), so the web and the apps get the same lines.
 *
 *   POST {action: "look", capture_id, presence: {mode, typing, speaking, since_input_s}, guide?}  -> {ok, next_s, quiet?, line}
 *   POST {action: "skip", capture_id, topic}                                                       -> {ok}
 *   POST {action: "insist", capture_id, about}                                                     -> {ok, text}
 *   POST {action: "hear", capture_id, said, choices, question}                                     -> {ok, pick}
 *   POST {action: "keep", capture_id, keeps_call, surface, lines: [{id, who, text, at?}]}           -> {ok}
 *
 * Nothing is decided here and nothing is written. Before the function is deployed (404), switched off for this person (`ark_aware`,
 * `ark_aware_testers_only`), signed out, or refused the body is `{ok:false}` and the page draws nothing new and stops until the screen is
 * opened again; a server or network trouble is a 502 (the page tries again a little later).
 */

import {createSupabaseServerClient} from "@/lib/supabase/server";
import {getSupabasePublicKey, getSupabaseUrl} from "@/lib/supabase-http";
import {ASK_RESPONSE_HEADERS} from "@/lib/ask-animaldex/request";
import {awareUpstreamBody} from "@/lib/ark-aware";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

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
    const upstreamBody = awareUpstreamBody(body);
    if (!upstreamBody) return json({ok: false, error: "invalid_request"}, 400);

    const supabase = createSupabaseServerClient();
    const url = getSupabaseUrl();
    const apiKey = getSupabasePublicKey();
    if (!supabase || !url || !apiKey) return json({ok: false}, 200);
    const {data: {session}} = await supabase.auth.getSession();
    const {data: {user}} = await supabase.auth.getUser();
    if (!session?.access_token || !user) return json({ok: false, error: "not_authenticated"}, 401);

    try {
        const upstream = await fetch(`${url}/functions/v1/ark-aware`, {
            method: "POST",
            headers: {"Content-Type": "application/json", Authorization: `Bearer ${session.access_token}`, apikey: apiKey},
            body: JSON.stringify(upstreamBody),
            cache: "no-store",
            signal: request.signal
        });
        // The function is not there yet (404), or says no (4xx): off, and the page stops until the screen is opened again. A server
        // trouble (5xx) or a network one is the page's to try again a little later.
        if (upstream.status >= 500) return json({ok: false, error: "unavailable"}, 502);
        if (!upstream.ok) return json({ok: false}, 200);
        const answer = await upstream.json().catch(() => null) as unknown;
        return json(answer && typeof answer === "object" ? answer : {ok: false}, 200);
    } catch {
        return json({ok: false, error: "unavailable"}, 502);
    }
}
