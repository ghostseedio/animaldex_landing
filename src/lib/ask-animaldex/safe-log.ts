// Web twin of AnimalDex supabase/functions/_shared/safe-log.ts (app commit 2bb903909). Written by scripts/sync-orders-from-app.sh:
// import specifiers rewritten, nothing else. Re-run the script after the source changes; never edit this copy by hand.
/// What may be said in a log about something that went wrong: never the message itself.
///
/// An error's message is not ours. A provider repeats the prompt in its 400, JSON.parse quotes the text it could not read, Postgres
/// quotes the value it refused, and a failed fetch names the whole URL (with the ids and keys in it). So a log line takes
/// `safeError(error)`: the kind of error, its codes, the names that come from our own schema and code, where it was thrown, and how
/// long the message was. No sentence, whoever wrote it.
///
/// `logs-without-private-words.test.ts` keeps this so for every console line in supabase/functions.

/// Our own codes: lower case joined by _ (gemini_http_400, claude_empty:max_tokens). One plain word is not a code: it may be somebody's.
const OUR_CODE = /^[a-z0-9]+(?:_[a-z0-9]+)+(?::[a-z0-9]+(?:_[a-z0-9]+)+)*(?=$|[\s:;,.)])/;
/// Postgres and PostgREST codes (23505, PGRST116) and Deno's (ECONNRESET, NotFound).
const CODE = /^[A-Za-z0-9_.-]{2,40}$/;

const KINDS: Array<[RegExp, string]> = [
  [/abort/i, "aborted"],
  [/tim(?:ed|e)[ -]?out/i, "timeout"],
  [/deadlock/i, "deadlock"],
  [/schema cache/i, "not_in_schema_cache"],
  [/does not exist/i, "does_not_exist"],
  [/permission denied|row-level security/i, "permission_denied"],
  [/duplicate key/i, "duplicate_key"],
  [/violates [a-z-]+(?: [a-z-]+)? constraint/i, "constraint"],
  [/invalid input syntax/i, "invalid_input"],
  [/\bjson\b/i, "json"],
  [/rate.?limit|too many requests|resource.?exhausted/i, "rate_limited"],
  [/billing|credit balance|insufficient_quota/i, "billing"],
  [/overloaded|unavailable/i, "overloaded"],
  [/error sending request|connection|network|dns|socket/i, "network"],
  [/not.?found/i, "not_found"],
];

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? value as Record<string, unknown> : {};
}

function messageOf(error: unknown): string {
  if (typeof error === "string") return error;
  const message = record(error).message;
  return typeof message === "string" ? message : "";
}

/// Names out of our own schema and code. Never a value: Postgres puts those in the same quotes.
function ourName(message: string, error: unknown): string | null {
  const constraint = message.match(/constraint "([a-z][a-z0-9_]{0,62})"/);
  if (constraint) return `constraint=${constraint[1]}`;
  const missing = message.match(/^(?:column|relation|function) "?([a-z][a-z0-9_.]{0,80})"?(?:\([^)]{0,200}\))? does not exist/) ??
    message.match(/^Could not find the (?:function|table|'[a-z0-9_]+' column of) '?([a-z][a-z0-9_.]{0,80})/);
  if (missing) return `missing=${missing[1]}`;
  if (error instanceof TypeError || error instanceof ReferenceError) {
    const property = message.match(/^Cannot read properties of (?:undefined|null) \(reading '([A-Za-z_$][\w$]{0,60})'\)$/);
    if (property) return `reading=${property[1]}`;
    const wrong = message.match(/^([A-Za-z_$][\w$.]{0,80}) is not (?:a function|defined|iterable|a constructor)$/);
    if (wrong) return `wrong=${wrong[1]}`;
  }
  return null;
}

/// file.ts:line of the first frame. The stack opens with the message, so the frames are read after it.
function thrownAt(error: unknown, message: string): string | null {
  if (!(error instanceof Error) || typeof error.stack !== "string") return null;
  const from = message ? error.stack.indexOf(message) : 0;
  const frames = from < 0 ? "" : error.stack.slice(from + message.length);
  const frame = frames.match(/\n\s+at [^\n]*?([\w.-]+\.(?:ts|js|mjs)):(\d+)(?::\d+)?\)?/);
  return frame ? `${frame[1]}:${frame[2]}` : null;
}

/// An error, as a log line may have it: `Error gemini_http_400 at=index.ts:120 chars=512`.
export function safeError(error: unknown): string {
  if (error === null || error === undefined) return "none";
  const message = messageOf(error);
  const row = record(error);
  const parts: string[] = [];
  parts.push(error instanceof Error && CODE.test(error.name) ? error.name : typeof error === "string" ? "message" : "error");
  const ours = message.match(OUR_CODE)?.[0];
  if (ours && ours.length <= 90) parts.push(ours);
  // error.code first (Postgres, PostgREST, Deno), then our own errorCode.
  for (const code of [row.code, row.errorCode]) {
    if ((typeof code === "string" && CODE.test(code) || typeof code === "number") && code !== ours) parts.push(`code=${code}`);
  }
  const status = typeof row.status === "number" ? row.status : Number(message.match(/^(?:HTTP |[a-z]+[ _])?([1-5]\d\d)\b/i)?.[1] ?? 0);
  if (status) parts.push(`status=${status}`);
  const kind = KINDS.find(([pattern]) => pattern.test(message))?.[1];
  if (kind) parts.push(`kind=${kind}`);
  const name = ourName(message, error);
  if (name) parts.push(name);
  const at = thrownAt(error, message);
  if (at) parts.push(`at=${at}`);
  if (message) parts.push(`chars=${message.length}`);
  return parts.join(" ");
}

/// Several at once (what each provider said).
export function safeErrors(errors: readonly unknown[]): string[] {
  return errors.map(safeError);
}

/// An account in a log: enough to follow one person's turn through the lines, not enough to look them up.
export function shortId(id: unknown): string | null {
  return typeof id === "string" && id ? id.slice(0, 8) : null;
}

/// How long a text was, for a line that used to hold it.
export function chars(text: unknown): number {
  return typeof text === "string" ? text.length : 0;
}

/// What a provider's error body may leave behind: its own type and code ("invalid_request_error", "INVALID_ARGUMENT"), never its
/// sentence, which may repeat the prompt. For the message of an error we throw, so nobody downstream can log or store the body.
export function providerErrorCode(body: unknown): string {
  let value: unknown = body;
  if (typeof body === "string") {
    try {
      value = JSON.parse(body);
    } catch {
      return `unreadable_body_${body.length}`;
    }
  }
  const outer = record(Array.isArray(value) ? value[0] : value);
  // OpenAI, Anthropic and Gemini: {error: {type, code, status}}. ElevenLabs: {detail: {status}}.
  const inner = typeof outer.error === "object" && outer.error ? record(outer.error) : typeof outer.detail === "object" && outer.detail ? record(outer.detail) : outer;
  const found = [inner.status, inner.type, inner.code, inner.error_class]
    .filter((item): item is string => typeof item === "string" && /^[A-Za-z][A-Za-z_]{2,48}$/.test(item))
    .map((item) => item.toLowerCase());
  return [...new Set(found)].join("_") || "no_code";
}
