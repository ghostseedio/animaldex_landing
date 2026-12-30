/**
 * The website's copy of the edge functions' supabase/functions/_shared/claude-first.ts: the same switch and the same rules.
 *
 * Claude first, Gemini when Claude cannot answer (owner 2026-12-30: "$100 in api credits from anthropic ... use it
 * everywhere and gemini as the fallback").
 *
 * LLM_PROVIDER:
 * - unset or "gemini": Gemini answers every Messages request (gemini-bridge.ts). Claude is not asked.
 * - "claude-first-public": Claude answers the calls whose caller says `publicContent: true` (facts about animals, no word,
 *   place or photo of a person). Everything else stays on Gemini.
 * - "claude-first-chats": that, and the replies an animal writes in a chat (`chat: true`; owner 2026-12-30: "Publish, then
 *   switch"). The small reads around a reply stay on Gemini, the check for a person in danger too, and so do voice calls, the
 *   journal, the Wild Profile and searches.
 * - "claude-first": Claude answers every text call. Not used yet: the apps name OpenAI and Google beside the Wild Profile.
 * - "anthropic" or "claude": Claude alone, with no Gemini behind it (as before; the tests use it).
 *
 * Photos stay out in both modes until CAPTURE_ANTHROPIC_BACKUP=true: the app tells people that a photo and its place go to
 * Google and OpenAI (see analyze-capture/claude-vision.ts).
 *
 * People's words may go to Claude only while the privacy policy and the AI and Safety page name Anthropic (since 2026-12-30).
 */

type Env = (name: string) => string | undefined;

/** The error's own type, never its message: that can repeat what was asked. */
function providerErrorCode(body: string): string {
  try {
    const type = (JSON.parse(body) as { error?: { type?: unknown } }).error?.type;
    return typeof type === "string" && /^[a-z_]{3,48}$/i.test(type) ? type : "no_code";
  } catch {
    return "unreadable_body";
  }
}

export type ClaudeFirstMode = "off" | "public" | "chats" | "all";

/** What is in a call; its caller says so. */
export type CallKind = {
  /** Only facts about animals: no word, place, photo or detail of a person. */
  publicContent?: boolean;
  /** The reply an animal writes in a chat. */
  chat?: boolean;
};

export function claudeFirstMode(env: Env): ClaudeFirstMode {
  const value = env("LLM_PROVIDER")?.trim().toLowerCase();
  return value === "claude-first" ? "all" : value === "claude-first-chats" ? "chats" : value === "claude-first-public" ? "public" : "off";
}

/** True when this call goes to Claude with Gemini behind it. */
export function isClaudeFirst(env: Env, kind: CallKind = {}): boolean {
  const mode = claudeFirstMode(env);
  return mode === "all" || (mode !== "off" && kind.publicContent === true) || (mode === "chats" && kind.chat === true);
}

/** A picture or a file in the request: a person's photo, unless the owner has opened that gate. */
export function carriesMedia(body: Record<string, unknown>): boolean {
  const inside = (value: unknown): boolean => {
    if (Array.isArray(value)) return value.some(inside);
    if (!value || typeof value !== "object") return false;
    const block = value as Record<string, unknown>;
    return block.type === "image" || block.type === "document" || inside(block.content);
  };
  return inside(body.messages) || inside(body.system);
}

/**
 * The same request in a shape today's Claude models take. Code written while Gemini answered never met their rules:
 * Opus and Sonnet refuse thinking "disabled" (Sonnet has "between_tools" for it), and all refuse sampling settings.
 */
export function claudeShape(body: Record<string, unknown>): Record<string, unknown> {
  const model = String(body.model ?? "");
  if (!/^claude-(opus|sonnet|haiku)-5/.test(model)) return body;
  const { temperature: _t, top_p: _p, top_k: _k, ...shaped } = body;
  if ((shaped.thinking as { type?: string } | undefined)?.type === "disabled" && !/haiku/.test(model)) {
    delete shaped.thinking;
    if (/^claude-sonnet-5-[56]/.test(model)) shaped.thinking = { type: "between_tools" };
    else shaped.output_config = { effort: "low", ...(shaped.output_config as Record<string, unknown> | undefined) };
  }
  return shaped;
}

/** An empty balance or a refused key is not asked again for this long. */
export const CLAUDE_REST_MS = 10 * 60_000;
const RATE_LIMIT_REST_MS = 30_000;
/** Claude's part of the caller's time; the rest is Gemini's. */
export const CLAUDE_TIME_SHARE = 0.7;
const DEFAULT_CLAUDE_MS = 60_000;
/** A streamed reply is a person waiting: Claude has this long to begin. */
export const CLAUDE_FIRST_EVENT_MS = 8_000;

let restingUntil = 0;

export function claudeIsResting(now = Date.now()): boolean {
  return now < restingUntil;
}

export function resetClaudeFirstForTests(): void {
  restingUntil = 0;
}

/** The time the SDK gives the whole call (it sends it along), so Claude leaves Gemini some of it. */
export function claudeTimeMs(headers: Headers, stream: boolean): number {
  const seconds = Number(headers.get("x-stainless-timeout"));
  const share = Number.isFinite(seconds) && seconds > 0 ? Math.round(seconds * 1000 * CLAUDE_TIME_SHARE) : DEFAULT_CLAUDE_MS;
  return stream ? Math.min(share, CLAUDE_FIRST_EVENT_MS) : share;
}

type Asked = { response: Response } | { failed: string };

/**
 * Asks Claude (`send`), and answers with `gemini` when Claude has no answer to give: no credit, a refused key, a rate
 * limit, a request it does not take, overload, a network fault or too slow. A stream moves to Gemini only while nothing of
 * the reply has been passed on. A caller that hangs up is not answered by anybody.
 */
export async function answerClaudeFirst(options: {
  model: string;
  stream: boolean;
  timeMs: number;
  signal?: AbortSignal | null;
  send: (signal: AbortSignal) => Promise<Response>;
  isKeyRefusal: (response: Response) => Promise<boolean>;
  gemini: () => Promise<Response>;
}): Promise<Response> {
  if (claudeIsResting()) return options.gemini();
  const asked = await askClaude(options);
  if ("response" in asked) return asked.response;
  if (options.signal?.aborted) throw options.signal.reason ?? new DOMException("aborted", "AbortError");
  console.warn("claude-first", JSON.stringify({ model: options.model, failed: asked.failed, next: "gemini" }));
  return options.gemini();
}

async function askClaude(options: Parameters<typeof answerClaudeFirst>[0]): Promise<Asked> {
  const stop = new AbortController();
  const hangUp = () => stop.abort(options.signal?.reason);
  if (options.signal?.aborted) hangUp();
  else options.signal?.addEventListener("abort", hangUp, { once: true });
  let late = false;
  const timer = setTimeout(() => {
    late = true;
    stop.abort(new DOMException("claude too slow", "TimeoutError"));
  }, options.timeMs);
  let streaming = false;
  try {
    const response = await options.send(stop.signal);
    if (!response.ok) {
      const refused = await options.isKeyRefusal(response);
      const code = providerErrorCode(await response.text().catch(() => ""));
      if (refused) {
        const wait = Number(response.headers.get("retry-after"));
        restingUntil = Date.now() + (response.status === 429
          ? Math.min(CLAUDE_REST_MS, wait > 0 ? wait * 1000 : RATE_LIMIT_REST_MS)
          : CLAUDE_REST_MS);
      } else if (response.status < 500 && response.status !== 408 && response.status !== 409) {
        // Our request is wrong for Claude: Gemini hides it from people, this line must not hide it from us.
        console.error("claude-first bad request", JSON.stringify({ model: options.model, status: response.status, code }));
      }
      return { failed: `http_${response.status}:${code}` };
    }
    if (!options.stream || !response.body) {
      // Read here: an answer can also be cut off in the middle.
      const body = await response.arrayBuffer();
      return { response: new Response(body, { status: response.status, headers: plainHeaders(response.headers) }) };
    }
    const begun = await fromFirstBlock(response.body, () => options.signal?.removeEventListener("abort", hangUp));
    if (!begun) return { failed: "stream_error" };
    streaming = true;
    return { response: new Response(begun, { status: response.status, headers: plainHeaders(response.headers) }) };
  } catch (error) {
    return { failed: late ? "timeout" : `network:${(error as Error)?.name ?? "error"}` };
  } finally {
    clearTimeout(timer);
    // A running stream still has to stop when the caller hangs up.
    if (!streaming) options.signal?.removeEventListener("abort", hangUp);
  }
}

/** The body is read already, so its transport headers no longer describe it. */
function plainHeaders(headers: Headers): Headers {
  const kept = new Headers(headers);
  for (const name of ["content-encoding", "content-length", "transfer-encoding"]) kept.delete(name);
  return kept;
}

/** The whole stream once its first content block has begun; null when it fails or ends before that. */
async function fromFirstBlock(body: ReadableStream<Uint8Array>, done: () => void): Promise<ReadableStream<Uint8Array> | null> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  const held: Uint8Array[] = [];
  let seen = "";
  while (true) {
    const { value, done: ended } = await reader.read();
    if (value) {
      held.push(value);
      seen += decoder.decode(value, { stream: true });
    }
    if (/^event: ?content_block_start/m.test(seen)) break;
    if (ended || /^event: ?error/m.test(seen)) {
      void reader.cancel().catch(() => {});
      return null;
    }
  }
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      const first = held.shift();
      if (first) return controller.enqueue(first);
      try {
        const { value, done: ended } = await reader.read();
        if (ended) {
          done();
          controller.close();
        } else controller.enqueue(value);
      } catch (error) {
        done();
        controller.error(error);
      }
    },
    cancel(reason) {
      done();
      return reader.cancel(reason);
    },
  });
}
