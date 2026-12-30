import Anthropic from "@anthropic-ai/sdk";
import {answerClaudeFirst, carriesMedia, claudeFirstMode, claudeShape, claudeTimeMs, isClaudeFirst} from "./claude-first";
import {geminiMessagesResponse, isMessagesRequest, llmProvider} from "./gemini-bridge";

// Every Claude key the server has, in the order they are tried, and a client
// that moves to the next key when the one it sent is refused. The same rules
// as the edge functions' supabase/functions/_shared/anthropic-keys.ts.
//
// Env: CLAUDE_CREDITS_API_KEY (the monthly API credits, 2026-12-30), then CLAUDE_API_KEY
// (or ANTHROPIC_API_KEY), then CLAUDE_API_KEY_2. The first is used; the next only answers
// when the one before is refused for reasons that
// are about the key, not the request: authentication or permission refused,
// rate limited, or out of credit. Anything else (a bad request, an overloaded
// model, a refusal) comes back as it is, because a different key would get the
// same answer.
//
// The fallback lives in the client's fetch, below the SDK's own retries and
// every caller's provider fallback, so streams, JSON calls and tool loops keep
// their shape: the response the caller sees is the one the next key got.
//
// Provider switch (owner 2026-12-20): LLM_PROVIDER=gemini (the default) answers
// every Messages request with Gemini through gemini-bridge.ts, in this same
// fetch, so no Claude request is sent. LLM_PROVIDER=anthropic goes back to
// Claude with no other change. LLM_PROVIDER=claude-first (or claude-first-public)
// asks Claude and lets Gemini answer whatever Claude cannot: claude-first.ts.

type Env = (name: string) => string | undefined;

const defaultEnv: Env = (name) => process.env[name]?.trim() || undefined;

const KEY_NAMES = ["CLAUDE_CREDITS_API_KEY", "CLAUDE_API_KEY", "ANTHROPIC_API_KEY", "CLAUDE_API_KEY_2"] as const;

/** The configured keys, primary first, without blanks or repeats. */
export function anthropicApiKeys(env: Env = defaultEnv): string[] {
    const keys: string[] = [];
    for (const name of KEY_NAMES) {
        const key = env(name)?.trim();
        if (key && !keys.includes(key)) keys.push(key);
    }
    return keys;
}

/** Stands in for a Claude key when Gemini answers and no Claude key is set. Never sent anywhere. */
export const GEMINI_BRIDGE_KEY = "gemini-bridge";

/**
 * The key a call starts with: the first of KEY_NAMES that is set; when Gemini can answer and none of those is set,
 * a placeholder if GEMINI_API_KEY is.
 */
export function anthropicApiKey(env: Env = defaultEnv): string | undefined {
    const key = anthropicApiKeys(env)[0];
    if (key) return key;
    return geminiCanAnswer(env) && env("GEMINI_API_KEY") ? GEMINI_BRIDGE_KEY : undefined;
}

/** Gemini answers instead of Claude, or behind it. */
function geminiCanAnswer(env: Env): boolean {
    return llmProvider(env) === "gemini" || claudeFirstMode(env) !== "off";
}

const KEY_ERROR_TYPES = new Set(["authentication_error", "permission_error", "rate_limit_error", "billing_error"]);

/** True when the response says the key was refused, so another key may succeed. */
export async function isKeyRefusal(response: Response): Promise<boolean> {
    if (response.ok) return false;
    if ([401, 402, 403, 429].includes(response.status)) return true;
    if (response.status !== 400) return false;
    // Out of credit comes back as a 400 invalid_request_error.
    try {
        const body = await response.clone().text();
        let type = "";
        let message = body;
        try {
            const parsed = JSON.parse(body) as {error?: {type?: unknown; message?: unknown}};
            type = typeof parsed.error?.type === "string" ? parsed.error.type : "";
            message = typeof parsed.error?.message === "string" ? parsed.error.message : body;
        } catch {
            // Not JSON: judge the text.
        }
        return KEY_ERROR_TYPES.has(type) || /credit balance|billing|purchase credits/i.test(message);
    } catch {
        return false;
    }
}

function release(responses: Response[]) {
    for (const response of responses) void response.body?.cancel().catch(() => {});
}

export type CallKind = {
    /**
     * The call holds only facts about animals: no word, place, photo or detail of a person. It may go to Claude while
     * people's own words may not yet (LLM_PROVIDER=claude-first-public).
     */
    publicContent?: boolean;
};

/**
 * A fetch for the Anthropic SDK (or a raw call that sends x-api-key) that sends a Messages request to whoever answers
 * (LLM_PROVIDER), and re-sends it with the next key when the key it sent is refused.
 */
export function anthropicKeyFallbackFetch(base: typeof fetch = (input, init) => fetch(input, init), env: Env = defaultEnv, kind: CallKind = {}): typeof fetch {
    const claudeAlone = nextKeyFetch(base, env);
    return async (input, init) => {
        const claudeFirst = isClaudeFirst(env, kind.publicContent);
        if (!(claudeFirst || llmProvider(env) === "gemini") || !isMessagesRequest(input, init)) return claudeAlone(input, init);
        const body = init?.body;
        const text = typeof body === "string"
            ? body
            : body instanceof Uint8Array || body instanceof ArrayBuffer
                ? new TextDecoder().decode(body)
                : input instanceof Request
                    ? await input.clone().text()
                    : "";
        const signal = init?.signal ?? (input instanceof Request ? input.signal : undefined);
        const gemini = () => geminiMessagesResponse(text, {env, signal, fetchImpl: base});

        const request = claudeFirst && anthropicApiKeys(env).length > 0 ? claudeRequest(text, env) : null;
        if (!request) return gemini();
        const headers = new Headers(input instanceof Request ? input.headers : undefined);
        new Headers(init?.headers).forEach((value, name) => headers.set(name, value));
        headers.delete("content-length"); // The body may change below.
        const url = input instanceof Request ? input.url : input;
        const sent = {...init, method: "POST", headers, body: JSON.stringify(claudeShape(request))};
        if (!env("GEMINI_API_KEY")) return claudeAlone(url, {...sent, signal});
        const stream = request.stream === true;
        return answerClaudeFirst({
            model: String(request.model ?? ""),
            stream,
            timeMs: claudeTimeMs(headers, stream),
            signal,
            // One key: when it is refused, Gemini is next, not an older key.
            send: (stop) => base(url, {...sent, signal: stop}),
            isKeyRefusal,
            gemini
        });
    };
}

/** The request when Claude may have it: not one that names a Gemini model, and none with a photo while that gate is shut. */
function claudeRequest(text: string, env: Env): Record<string, unknown> | null {
    try {
        const body = JSON.parse(text) as Record<string, unknown>;
        if (!/^claude-/i.test(String(body.model ?? ""))) return null;
        return carriesMedia(body) && env("CAPTURE_ANTHROPIC_BACKUP") !== "true" ? null : body;
    } catch {
        return null;
    }
}

/** Claude alone, with the next key when one is refused (also: the status page's question whether Claude itself answers). */
export function nextKeyFetch(base: typeof fetch = (input, init) => fetch(input, init), env: Env = defaultEnv): typeof fetch {
    return async (input, init) => {
        const first = await base(input, init);
        // A body that is a stream cannot be sent twice.
        const body = init?.body;
        if (body != null && typeof body !== "string" && !(body instanceof Uint8Array) && !(body instanceof ArrayBuffer)) return first;
        if (!(await isKeyRefusal(first))) return first;

        const headers = new Headers(input instanceof Request ? input.headers : undefined);
        new Headers(init?.headers).forEach((value, name) => headers.set(name, value));
        const sent = headers.get("x-api-key");
        if (!sent) return first;
        const others = anthropicApiKeys(env).filter((key) => key !== sent);
        if (others.length === 0) return first;

        const refused = [first];
        for (let index = 0; index < others.length; index += 1) {
            const key = others[index];
            console.warn("anthropic key refused, trying the next key", {status: refused[refused.length - 1].status, next: index + 2});
            headers.set("x-api-key", key);
            const retry = await base(input instanceof Request ? input.url : input, {...init, headers});
            if (!(await isKeyRefusal(retry))) {
                release(refused);
                return retry;
            }
            refused.push(retry);
        }
        // Every key was refused: the caller sees the last refusal.
        const last = refused.pop()!;
        release(refused);
        return last;
    };
}

type ClientOptions = NonNullable<ConstructorParameters<typeof Anthropic>[0]> & CallKind;

/** `new Anthropic(options)` with the key fallback in its fetch; starts on `options.apiKey`, else the primary key. */
export function anthropicClient({publicContent, ...options}: ClientOptions = {}): Anthropic {
    const base = (options.fetch ?? ((input: RequestInfo | URL, init?: RequestInit) => fetch(input, init))) as typeof fetch;
    return new Anthropic({...options, apiKey: options.apiKey ?? anthropicApiKey(), fetch: anthropicKeyFallbackFetch(base, defaultEnv, {publicContent})});
}
