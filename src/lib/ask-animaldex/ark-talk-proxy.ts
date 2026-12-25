/**
 * A visitor's turn with another person's animal on the Ark, passed to the
 * apps' `generate-applied-insight` with the reader's own session (ark-talk-
 * others DESIGN §7.1). The function holds the gate, the allowance, the model,
 * the thread and the safety checks, so the web adds none of its own: it sends
 * the question and puts the answer in the shapes the web chat already reads.
 *
 * No server imports, so it is tested with a stub `fetch`
 * (fixtures: ark-talk-others/fixtures/chat).
 */

export type ArkTalkTurn = {
    animalId: string;
    speciesProfileId: string | null;
    question: string;
    history: Array<{role: "user" | "assistant"; content: string}>;
    languageName: string | null;
    requestId: string | null;
    payWithCredits: boolean;
    /** Cloudflare's country, for the helplines in an emergency. */
    countryCode: string | null;
    /** The reader's clock, minutes ahead of UTC. */
    utcOffsetMinutes?: number | null;
};

export function arkTalkRequestBody(turn: ArkTalkTurn) {
    return {
        mode: "animal_power_query" as const,
        ark_animal_id: turn.animalId,
        animal_power_query: {
            ...(turn.speciesProfileId ? {species_profile_id: turn.speciesProfileId} : {}),
            user_question: turn.question,
            conversation_history: turn.history,
            ...(turn.languageName ? {language_name: turn.languageName} : {}),
            ...(turn.requestId ? {request_id: turn.requestId} : {}),
            ...(turn.countryCode ? {country_code: turn.countryCode} : {}),
            ...(typeof turn.utcOffsetMinutes === "number" ? {utc_offset_minutes: turn.utcOffsetMinutes} : {}),
            surface: "web" as const,
            stream: true,
            generate: true,
            pay_with_credits: turn.payWithCredits
        }
    };
}

export type ArkTalkUpstream = {
    /** The Supabase project URL and its public key. */
    url: string;
    apiKey: string;
    /** The reader's own access token. */
    token: string;
    fetch?: typeof fetch;
    signal?: AbortSignal;
    now?: () => number;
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
    "X-Accel-Buffering": "no"
};

function json(body: unknown, status: number): Response {
    return new Response(JSON.stringify(body), {status, headers: JSON_HEADERS});
}

export const ARK_TALK_UNAVAILABLE = "ark_talk_unavailable";

/** 409: the animal is not talking, and why (`lib/ark-talk.ts` draws the card). */
export function arkTalkUnavailable(reason: string): Response {
    return json({error: ARK_TALK_UNAVAILABLE, reason}, 409);
}

function record(raw: unknown): Record<string, unknown> | null {
    return raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, unknown> : null;
}

/** The function's out-of-messages answer as the web route's own 429. */
function limitReached(body: Record<string, unknown>, now: number): Response {
    const allowance = record(body.allowance) ?? {};
    const resetsAt = typeof allowance.resets_at === "string" ? allowance.resets_at : null;
    const resets = resetsAt ? Date.parse(resetsAt) : Number.NaN;
    return json({
        error: "limit_reached",
        reason: body.reason,
        remaining: 0,
        limit: typeof allowance.limit === "number" ? allowance.limit : 0,
        retryAfterSeconds: Number.isFinite(resets) ? Math.max(1, Math.ceil((resets - now) / 1000)) : 0,
        resetsAt,
        signedIn: true,
        isPro: allowance.is_pro === true,
        ...(record(body.credit_overflow) ? {creditOverflow: body.credit_overflow} : {})
    }, 429);
}

/** A reply that came in one piece, as the frames the chat reads. */
function oneFrameStream(body: Record<string, unknown>, result: Record<string, unknown>, text: string): Response {
    const {ok: _ok, result: _result, ...rest} = body;
    const frames = [
        ...(rest.persona ? [{persona: rest.persona}] : []),
        {delta: text},
        {...rest, done: true, follow_up_prompts: Array.isArray(result.follow_up_prompts) ? result.follow_up_prompts : []}
    ];
    return new Response(frames.map((frame) => `data: ${JSON.stringify(frame)}\n\n`).join(""), {status: 200, headers: STREAM_HEADERS});
}

export async function forwardArkTalkTurn(turn: ArkTalkTurn, upstream: ArkTalkUpstream): Promise<Response> {
    const send = upstream.fetch ?? fetch;
    let response: Response;
    try {
        response = await send(`${upstream.url}/functions/v1/generate-applied-insight`, {
            method: "POST",
            headers: {
                Authorization: `Bearer ${upstream.token}`,
                apikey: upstream.apiKey,
                "Content-Type": "application/json",
                Accept: "text/event-stream"
            },
            body: JSON.stringify(arkTalkRequestBody(turn)),
            signal: upstream.signal,
            cache: "no-store"
        });
    } catch {
        return json({error: "unavailable"}, 502);
    }

    // The function streams the frames the web chat already reads, so they pass through as they are.
    if (response.ok && response.body && (response.headers.get("content-type") ?? "").includes("text/event-stream")) {
        return new Response(response.body, {status: 200, headers: STREAM_HEADERS});
    }

    const body = record(await response.json().catch(() => null));
    if (response.status === 401) return json({error: "sign_in_required"}, 401);
    if (response.status === 403 && body?.error === "age_restricted") return json(body, 403);
    // FABLE-AWARENESS (2026-12-22): a sleeping animal answers 409 `animal_asleep` (asleep, dormant or lying up, and when it wakes). It was
    // turned into 502 "unavailable" here, so the chat's own asleep line ("Asleep · wakes in about 3 hours", `use-ask-thread.ts`) could
    // never show for someone else's Ark animal: the reader saw "Something went wrong". The closed fields only.
    if (response.status === 409 && body?.error === "animal_asleep") {
        return json({
            error: "animal_asleep",
            reason: body.reason === "dormant" || body.reason === "resting" ? body.reason : "asleep",
            wakes_at: typeof body.wakes_at === "string" ? body.wakes_at : null,
            wakes_in_minutes: typeof body.wakes_in_minutes === "number" && Number.isFinite(body.wakes_in_minutes) ? body.wakes_in_minutes : null
        }, 409);
    }
    if (!response.ok || !body) return json({error: "unavailable"}, 502);

    const result = record(body.result);
    if (!result) {
        const reason = typeof body.reason === "string" ? body.reason : "";
        if (reason === "daily_limit_reached" || reason === "insufficient_credits") {
            return limitReached(body, (upstream.now ?? Date.now)());
        }
        // `{ok: true, result: null, reason}`: not talking just now.
        return reason ? arkTalkUnavailable(reason) : json({error: "unavailable"}, 502);
    }
    const text = typeof result.applied_insight === "string" ? result.applied_insight : "";
    return text.trim() ? oneFrameStream(body, result, text) : json({error: "unavailable"}, 502);
}
