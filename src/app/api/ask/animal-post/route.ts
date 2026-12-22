import {NextResponse} from "next/server";

/**
 * ANIMAL-POST (owner idea 2026-12-19; contract `animal-post/CONTRACT.md`): notes friends' animals carry between their people, as the
 * reader. Everything the chat needs is here so the browser never talks to the database itself:
 *
 * GET ?view=settings            the person's three switches (`ark_animal_post_settings_v1`)
 * GET ?view=friends&capture=    who their animal could carry a note to now (`ark_animal_post_friends_v1`)
 * GET ?view=meta&messages=a,b   what each carried message is (`ark_animal_post_meta_v1`, at most 200 ids)
 * POST {action: "set", enabled?, directOk?, interests?}                 a switch (`ark_animal_post_set_v1`, null leaves one as it is)
 * POST {action: "send", captureId, toAnimalId | replyTo, note}          the edge function `ark-animal-post` (writes it, in the animals' voices)
 * POST {action: "direct", messageId}                                     "Reply yourself" (`ark_animal_post_direct_v1`)
 * POST {action: "report", messageId, reason?, block?}                    `ark_animal_post_report_v1`
 *
 * The answers are the server's own jsons, passed on; `{ok: false, code: "off"}` (and a server without the migration or the function)
 * means the feature is not theirs: the chat then draws nothing of it. Nothing here asks a model except the edge function itself.
 */

import {ASK_RESPONSE_HEADERS, resolveAskViewer} from "@/lib/ask-animaldex/request";
import {getSupabasePublicKey, getSupabaseUrl} from "@/lib/supabase-http";
import {ANIMAL_POST_META_MAX, ANIMAL_POST_NOTE_MAX, isAnimalPostId} from "@/lib/ark-animal-post";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const OFF = {ok: false, code: "off"} as const;

function json(body: unknown, status = 200) {
    return NextResponse.json(body, {status, headers: ASK_RESPONSE_HEADERS});
}

function id(raw: unknown): string | null {
    return typeof raw === "string" && isAnimalPostId(raw) ? raw.trim().toLowerCase() : null;
}

/** A server that has not applied the migration (or deployed the function) answers as an "off" feature. */
function missing(error: {code?: string; message?: string} | null | undefined): boolean {
    if (!error) return false;
    if (error.code === "PGRST202" || error.code === "42883") return true;
    return /could not find the function|does not exist/i.test(error.message ?? "");
}

export async function GET(request: Request) {
    const viewer = await resolveAskViewer(request);
    if (!viewer.signedIn || !viewer.client) return json(OFF);
    const params = new URL(request.url).searchParams;
    const view = params.get("view");
    if (view === "settings") {
        const {data, error} = await viewer.client.rpc("ark_animal_post_settings_v1");
        if (error) return json(OFF);
        return json(data ?? OFF);
    }
    if (view === "friends") {
        const capture = id(params.get("capture"));
        if (!capture) return json(OFF, 400);
        const {data, error} = await viewer.client.rpc("ark_animal_post_friends_v1", {p_capture: capture});
        if (error) return json(OFF);
        return json(data ?? OFF);
    }
    if (view === "meta") {
        const ids = Array.from(new Set((params.get("messages") ?? "").split(",").map((value) => value.trim().toLowerCase()).filter(Boolean)));
        if (ids.length === 0) return json({meta: []});
        if (ids.length > ANIMAL_POST_META_MAX || !ids.every((value) => isAnimalPostId(value))) return json({meta: []}, 400);
        const {data, error} = await viewer.client.rpc("ark_animal_post_meta_v1", {p_message_ids: ids});
        if (error) return json({meta: []});
        return json({meta: Array.isArray(data) ? data : []});
    }
    return json({ok: false, error: "unknown_view"}, 400);
}

async function accessToken(request: Request, viewer: Awaited<ReturnType<typeof resolveAskViewer>>): Promise<string | null> {
    const header = request.headers.get("authorization");
    if (header?.startsWith("Bearer ")) return header.slice("Bearer ".length).trim() || null;
    const {data} = (await viewer.client?.auth.getSession()) ?? {data: {session: null}};
    return data.session?.access_token ?? null;
}

export async function POST(request: Request) {
    const viewer = await resolveAskViewer(request);
    if (!viewer.signedIn || !viewer.client) return json({ok: false, error: "sign_in_required"}, 401);
    let body: Record<string, unknown>;
    try {
        body = await request.json() as Record<string, unknown>;
    } catch {
        body = {};
    }
    const client = viewer.client;

    if (body.action === "set") {
        const flag = (value: unknown) => (typeof value === "boolean" ? value : null);
        const {data, error} = await client.rpc("ark_animal_post_set_v1", {
            p_enabled: flag(body.enabled),
            p_direct_ok: flag(body.directOk),
            p_interests: flag(body.interests)
        });
        if (error) return json(missing(error) ? OFF : {ok: false, code: "failed"}, missing(error) ? 200 : 502);
        return json(data ?? OFF);
    }

    if (body.action === "direct") {
        const messageId = id(body.messageId);
        if (!messageId) return json({ok: false, code: "not_found"}, 400);
        const {data, error} = await client.rpc("ark_animal_post_direct_v1", {p_message: messageId});
        if (error) return json(missing(error) ? OFF : {ok: false, code: "failed"}, missing(error) ? 200 : 502);
        return json(data ?? {ok: false, code: "failed"});
    }

    if (body.action === "report") {
        const messageId = id(body.messageId);
        if (!messageId) return json({ok: false, code: "not_found"}, 400);
        const reason = typeof body.reason === "string" ? body.reason.trim().slice(0, 200) : "";
        const {data, error} = await client.rpc("ark_animal_post_report_v1", {
            p_message: messageId,
            p_reason: reason || null,
            p_block: body.block === true
        });
        if (error) return json(missing(error) ? OFF : {ok: false, code: "failed"}, missing(error) ? 200 : 502);
        return json(data ?? {ok: false, code: "failed"});
    }

    if (body.action === "send") {
        const captureId = id(body.captureId);
        const toAnimalId = id(body.toAnimalId);
        const replyTo = id(body.replyTo);
        const note = typeof body.note === "string" ? body.note : "";
        if (!captureId || (!toAnimalId && !replyTo)) return json({ok: false, code: "not_found"}, 400);
        // The edge function takes the same limit; refusing here saves the round trip.
        if (note.trim().length > ANIMAL_POST_NOTE_MAX) return json({ok: false, code: "too_long"});
        const url = getSupabaseUrl();
        const apiKey = getSupabasePublicKey();
        const token = await accessToken(request, viewer);
        if (!url || !apiKey || !token) return json({ok: false, code: "failed"}, 200);
        try {
            const upstream = await fetch(`${url}/functions/v1/ark-animal-post`, {
                method: "POST",
                headers: {"Content-Type": "application/json", Authorization: `Bearer ${token}`, apikey: apiKey},
                body: JSON.stringify({capture_id: captureId, ...(replyTo ? {reply_to: replyTo} : {to_animal_id: toAnimalId}), note}),
                cache: "no-store",
                // One model call writes the note: a few seconds; never wait forever.
                signal: AbortSignal.timeout(60_000)
            });
            // A deploy that has not happened yet: the feature is not there.
            if (upstream.status === 404) return json(OFF);
            const answer = await upstream.json().catch(() => null) as Record<string, unknown> | null;
            if (!answer || typeof answer !== "object") return json({ok: false, code: "failed"});
            if (answer.ok === true) return json({ok: true, delivered: answer.delivered !== false, post_id: typeof answer.post_id === "string" ? answer.post_id : null});
            return json({
                ok: false,
                code: typeof answer.code === "string" ? answer.code : "failed",
                ...(typeof answer.refusal === "string" && answer.refusal.trim() ? {refusal: answer.refusal.trim().slice(0, 400)} : {})
            });
        } catch {
            return json({ok: false, code: "failed"});
        }
    }

    return json({ok: false, error: "unknown_action"}, 400);
}
