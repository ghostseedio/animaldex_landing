/**
 * A gathering's turn, passed to the apps' `generate-applied-insight`
 * (`mode: "ark_gathering"`) with the reader's own session. The function holds
 * the switch, who may come, the allowance, the safety checks and the stored
 * thread, so the web adds none of its own and passes its answer through.
 *
 * No server imports, so it is tested with a stub `fetch`
 * (fixtures: tests/fixtures/ark-gatherings).
 */

export type ArkGatheringTurn =
    | {
        action: "candidates" | "start";
        kind: "gather" | "ask";
        animalId: string | null;
        captureId: string | null;
        /** Who `candidates` answered with, so the same ones are asked. */
        animalIds: string[];
        question: string;
        languageName: string | null;
        requestId: string | null;
        payWithCredits: boolean;
        /** Cloudflare's country, for the helplines in an emergency. */
        countryCode: string | null;
        /** The reader's clock, minutes ahead of UTC. */
        utcOffsetMinutes?: number | null;
        /** GATHER-LIVE: a live gathering on the Ark (the function decides whether this reader has them). */
        live?: boolean;
    }
    | {action: "voice"; gatheringId: string; requestId: string};

export function arkGatheringRequestBody(turn: ArkGatheringTurn) {
    if (turn.action === "voice") {
        return {mode: "ark_gathering" as const, ark_gathering: {action: turn.action, gathering_id: turn.gatheringId, request_id: turn.requestId, surface: "web" as const}};
    }
    return {
        mode: "ark_gathering" as const,
        ark_gathering: {
            action: turn.action,
            kind: turn.kind,
            ...(turn.animalId ? {animal_id: turn.animalId} : {}),
            ...(turn.captureId ? {capture_id: turn.captureId} : {}),
            ...(turn.animalIds.length ? {animal_ids: turn.animalIds} : {}),
            ...(turn.question ? {user_question: turn.question} : {}),
            ...(turn.languageName ? {language_name: turn.languageName} : {}),
            ...(turn.requestId ? {request_id: turn.requestId} : {}),
            ...(turn.countryCode ? {country_code: turn.countryCode} : {}),
            ...(typeof turn.utcOffsetMinutes === "number" ? {utc_offset_minutes: turn.utcOffsetMinutes} : {}),
            ...(turn.payWithCredits ? {pay_with_credits: true} : {}),
            ...(turn.live ? {live: true} : {}),
            surface: "web" as const
        }
    };
}

export type ArkGatheringUpstream = {
    /** The Supabase project URL and its public key. */
    url: string;
    apiKey: string;
    /** The reader's own access token. */
    token: string;
    fetch?: typeof fetch;
    signal?: AbortSignal;
};

const JSON_HEADERS = {
    "Content-Type": "application/json",
    "Cache-Control": "private, no-store",
    "X-Robots-Tag": "noindex, nofollow"
};

const STREAM_HEADERS = {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache, no-transform",
    "X-Robots-Tag": "noindex, nofollow",
    // Without this, nginx buffers every turn before the first word.
    "X-Accel-Buffering": "no"
};

function json(body: unknown, status: number): Response {
    return new Response(JSON.stringify(body), {status, headers: JSON_HEADERS});
}

export async function forwardArkGathering(turn: ArkGatheringTurn, upstream: ArkGatheringUpstream): Promise<Response> {
    const send = upstream.fetch ?? fetch;
    let response: Response;
    try {
        response = await send(`${upstream.url}/functions/v1/generate-applied-insight`, {
            method: "POST",
            headers: {
                Authorization: `Bearer ${upstream.token}`,
                apikey: upstream.apiKey,
                "Content-Type": "application/json",
                Accept: turn.action === "start" ? "text/event-stream" : "application/json"
            },
            body: JSON.stringify(arkGatheringRequestBody(turn)),
            signal: upstream.signal,
            cache: "no-store"
        });
    } catch {
        return json({error: "unavailable"}, 502);
    }

    if (response.ok && response.body && (response.headers.get("content-type") ?? "").includes("text/event-stream")) {
        return new Response(response.body, {status: 200, headers: STREAM_HEADERS});
    }

    const body = await response.json().catch(() => null) as Record<string, unknown> | null;
    if (response.status === 401) return json({error: "sign_in_required"}, 401);
    if (!body) return json({error: "unavailable"}, 502);
    // A refusal, the candidates, the limit or the voices: the function's own JSON and status.
    if (response.ok) return json(body, 200);
    return json({error: typeof body.error === "string" ? body.error : "unavailable"}, response.status);
}
