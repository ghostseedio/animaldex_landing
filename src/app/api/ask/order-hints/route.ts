import {NextResponse} from "next/server";

/**
 * The "Try asking" ideas of the person's own Ark animal (the web-match-2 pass, 2026-12-19; iOS `ark-order-hints` read, lane ORDER-HINTS):
 * 2-3 orders drawn from the act list THIS animal's own kind has, in the person's language, while Orders are open for them and it
 * (the switches, the tester list, the card theirs, the animal alive and aboard, an adult account). Passed to the apps' edge function as
 * the reader, so the web and the apps give the same ideas. Nothing is written and no model is asked. Before the function is deployed
 * (404), closed, or on any failure the body is `{ok:false}` and the chat draws nothing of Orders (the bar keeps its words).
 * Asked with `talk: true` (`talk_two_kinds`), a server that knows it answers with both kinds of ideas (`lib/talk-kinds.ts`); one that does
 * not answers as before, marked `talk: false`, so the page can tell a person who is not let in from a read that failed. `viewer_id` is the
 * account the answer is for. `talk_unread` with today's ideas: the server could not read the new Talk this time, which says nothing about
 * the person; it is passed on instead of `talk: false`. With `talk` go the person's last words in this chat, the questions the newest
 * answer brought and what it was about (`said`, `next`, `about`), so that the ideas fit the conversation.
 */

import {createSupabaseServerClient} from "@/lib/supabase/server";
import {getSupabasePublicKey, getSupabaseUrl} from "@/lib/supabase-http";
import {ASK_RESPONSE_HEADERS} from "@/lib/ask-animaldex/request";
import {decodeOrderHints} from "@/lib/ark-order-hints";
import {cleanTalkAsk, decodeTalkRead} from "@/lib/talk-kinds";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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
    const capture = typeof body?.capture_id === "string" ? body.capture_id.trim().toLowerCase() : "";
    const speciesRaw = typeof body?.species_profile_id === "string" ? body.species_profile_id.trim().toLowerCase() : "";
    if (!UUID.test(capture) || (speciesRaw && !UUID.test(speciesRaw))) return json({ok: false, error: "invalid_request"}, 400);

    const talk = body.talk === true;

    const supabase = createSupabaseServerClient();
    const url = getSupabaseUrl();
    const apiKey = getSupabasePublicKey();
    if (!supabase || !url || !apiKey) return json({ok: false}, 200);
    const {data: {session}} = await supabase.auth.getSession();
    const {data: {user}} = await supabase.auth.getUser();
    if (!session?.access_token || !user) return json({ok: false, error: "not_authenticated"}, 401);

    try {
        const upstream = await fetch(`${url}/functions/v1/ark-order-hints`, {
            method: "POST",
            headers: {"Content-Type": "application/json", Authorization: `Bearer ${session.access_token}`, apikey: apiKey},
            body: JSON.stringify({capture_id: capture, species_profile_id: speciesRaw || null, ...(talk ? {talk: true, platform: "web", ...cleanTalkAsk(body)} : {})}),
            cache: "no-store",
            signal: request.signal
        });
        if (!upstream.ok) return json({ok: false}, 200);
        const answer: unknown = await upstream.json().catch(() => null);
        const both = talk ? decodeTalkRead(answer) : null;
        if (both) return json({ok: true, talk: true, viewer_id: user.id, ...both}, 200);
        const said = answer && typeof answer === "object" && !Array.isArray(answer) ? answer as {talk?: unknown; talk_unread?: unknown} : null;
        const without = talk && said && said.talk !== true ? {...(said.talk_unread === true ? {talk_unread: true} : {talk: false}), viewer_id: user.id} : {};
        const read = decodeOrderHints(answer);
        return json(read ? {ok: true, title: read.title, hints: read.hints, ordered: read.ordered, ...without} : {ok: false, ...without}, 200);
    } catch {
        return json({ok: false}, 200);
    }
}
