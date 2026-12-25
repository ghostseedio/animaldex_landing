function readTrimmedEnv(name: string) {
    const value = process.env[name]?.trim();

    return value ? value : null;
}

export function normalizeSupabaseUrl(rawValue: string | undefined) {
    const value = rawValue?.trim();

    if (!value) {
        return null;
    }

    if (value.startsWith("http://") || value.startsWith("https://")) {
        return value;
    }

    if (value.includes(".supabase.co")) {
        return `https://${value}`;
    }

    return null;
}

export function getSupabaseUrl() {
    return normalizeSupabaseUrl(readTrimmedEnv("SUPABASE_URL") ?? readTrimmedEnv("NEXT_PUBLIC_SUPABASE_URL") ?? undefined);
}

export function getSupabasePublicKey() {
    return readTrimmedEnv("SUPABASE_ANON_KEY")
        ?? readTrimmedEnv("SUPABASE_PUBLISHABLE_KEY")
        ?? readTrimmedEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY")
        ?? readTrimmedEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");
}

export function getSupabaseServiceKey() {
    return readTrimmedEnv("SUPABASE_SERVICE_ROLE_KEY")
        ?? readTrimmedEnv("SUPABASE_SECRET_KEY")
        ?? readTrimmedEnv("SUPABASE_SERVICE_KEY");
}

export function isSupabaseJwtKey(key: string | null | undefined) {
    const trimmed = key?.trim();

    return Boolean(trimmed && trimmed.startsWith("eyJ") && trimmed.length > 100);
}

/**
 * The key session and public clients sign in with: the public (anon / publishable) key, or nothing.
 *
 * It used to fall back to the SERVICE-ROLE key when the public key was missing or not a JWT. Every "signed-out" and
 * "reader's own session" client is built with this key, and several routes call RPCs before any `getUser()`, so one
 * missing or new-format env value would have run every visitor's request with full database rights, silently. A
 * caller already treats null as "not configured"; that is the right failure.
 */
export function getSupabaseAuthKey() {
    return getSupabasePublicKey();
}

export function getSupabaseServerReadKey() {
    return getSupabaseServiceKey() ?? getSupabasePublicKey();
}

function shouldSendBearerToken(key: string) {
    return key.startsWith("eyJ");
}

export function getSupabaseHeaders(key: string, extraHeaders?: Record<string, string>) {
    const headers: Record<string, string> = {
        apikey: key,
        ...extraHeaders
    };

    if (shouldSendBearerToken(key)) {
        headers.Authorization = `Bearer ${key}`;
    }

    return headers;
}

/** Why a read has no answer. `missing`: this database does not have that function yet. `unconfigured`: no database here. */
export type SupabaseReadGap = "unconfigured" | "missing" | "failed";
/** What a public read came back with. An empty answer is an answer; a read that failed never looks like one. `code`: the database's own word for it, if it had one. */
export type SupabaseRead<T> = {ok: true; value: T} | {ok: false; gap: SupabaseReadGap; code?: string};

/** For `cachedPublicRead`: an answer, a function that is not there yet and no database are all kept; only a failure is asked again soon. */
export const readFailed = (read: SupabaseRead<unknown>): boolean => !read.ok && read.gap === "failed";

export type ReadInit = {cache?: RequestCache; next?: {revalidate?: number | false; tags?: string[]}};

/** Longer than the database's own limit for a visitor (3 s), so what we report is its answer, not our impatience. */
export const READ_TIMEOUT_MS = 8_000;

async function readPublic<T>(name: string, path: string, init: RequestInit & ReadInit): Promise<SupabaseRead<T>> {
    const url = getSupabaseUrl();
    const key = getSupabasePublicKey();
    if (!url || !key) return {ok: false, gap: "unconfigured"};
    let reason: string, code: string | undefined;
    try {
        const response = await fetch(`${url}/rest/v1/${path}`, {
            ...init,
            headers: getSupabaseHeaders(key, {"Content-Type": "application/json", Accept: "application/json"}),
            signal: AbortSignal.timeout(READ_TIMEOUT_MS)
        });
        const body = await response.json().catch(() => undefined) as unknown;
        if (response.ok && body !== undefined) return {ok: true, value: body as T};
        const said = (body ?? {}) as {code?: string; message?: string};
        code = said.code;
        if (code === "PGRST202" || code === "42883") return {ok: false, gap: "missing"};
        reason = `${response.status} ${code ?? ""} ${said.message ?? ""}`.trim();
    } catch (error) {
        reason = error instanceof Error ? error.message : String(error);
    }
    console.warn(`[public read] ${name} failed: ${reason.slice(0, 200)}`);
    return {ok: false, gap: "failed", code};
}

/** Calls a database function as a visitor would: the public key, a time limit, and never a throw. */
export function readSupabaseRpc<T>(name: string, args: Record<string, unknown>, init: ReadInit): Promise<SupabaseRead<T>> {
    return readPublic<T>(name, `rpc/${name}`, {...init, method: "POST", body: JSON.stringify(args)});
}

/** Reads a table's or a view's rows, the same way. `query` is PostgREST's (`select=...&limit=...`). */
export function readSupabaseRows<T>(table: string, query: URLSearchParams, init: ReadInit): Promise<SupabaseRead<T[]>> {
    return readPublic<T[]>(table, `${table}?${query}`, init);
}

/** What the database says when it is asked for a column that it does not have. Asking again does not help. */
export const UNKNOWN_COLUMN = "42703";

/**
 * Asks again when a read failed, each time a little later: up to `tries` times, and, for somebody who is waiting, not once
 * `patience` milliseconds have passed.
 */
export async function retryRead<T>(ask: () => Promise<SupabaseRead<T>>, tries = 3, patience = Infinity): Promise<SupabaseRead<T>> {
    const begun = Date.now();
    for (let attempt = 1; ; attempt++) {
        const read = await ask();
        if (read.ok || !readFailed(read) || read.code === UNKNOWN_COLUMN) return read;
        if (attempt >= tries || Date.now() - begun >= patience) return read;
        await new Promise((done) => setTimeout(done, attempt * 500));
    }
}
