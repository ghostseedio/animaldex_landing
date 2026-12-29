/**
 * The public pages' database reads, kept in the server process (production stability, coordinator 70, 12-04: the
 * database restarted after a crawl's sweep of the species pages called `voyage_extinctions_v1` ~415 times a minute and
 * the sightings and guides reads ~200 a minute each; Next's fetch cache did not hold those POST RPCs).
 *
 * Per key: an answer younger than its time to live is served as is; an older one is served at once while one read
 * refreshes it in the background (stale-while-revalidate); with no answer yet every caller waits on one read (a
 * single read in flight per key). A failed read is kept `FAIL_MS`, then twice as long after each further failure, up to
 * `FAIL_MAX_MS` (a read that never fits the database's limit is not tried for every page), but never longer than a good
 * answer would be: a list that changes every half minute is right again as soon as the database is. It never replaces a
 * good answer: the pages keep the last good one while the database is down (stale-if-error), and a crawl costs at most a
 * read per key per time to live, whatever its rate. A read that has not ended after `PUBLIC_READ_MAX_MS` is a failed one:
 * nobody waits on it for ever, and it is asked again (what happened without: `fetch-ends-with-signal.ts`).
 */
import {isSeoSsgRemoteForbidden} from "@/lib/seo-ssg-remote-guard";

/** `fails`: failed reads in a row up to now; 0 for a good answer. */
type Entry = {value: unknown; at: number; fails: number; good: {value: unknown; at: number} | null};

type Store = typeof globalThis & {
    __adexPublicReads?: Map<string, Entry>;
    __adexPublicReadsPending?: Map<string, Promise<unknown>>;
};

const store = globalThis as Store;
const entries = (): Map<string, Entry> => (store.__adexPublicReads ??= new Map());
const pending = (): Map<string, Promise<unknown>> => (store.__adexPublicReadsPending ??= new Map());

/** A failed read is asked again after this long (ms), then after twice as long each time... */
export const PUBLIC_READ_FAIL_MS = 30_000;
/** ...and at least this often, so that the pages are right again minutes after an outage, however long it was (ms). */
const PUBLIC_READ_FAIL_MAX_MS = 5 * 60_000;
/** A good answer is served, refreshed behind, for at most this long past its time to live (ms). */
export const PUBLIC_READ_STALE_MS = 24 * 3_600_000;
/** Longer than any read takes, its pages and second tries included. (Not for a build: its reads are for thousands of pages at once, and no visitor waits.) */
export const PUBLIC_READ_MAX_MS = 45_000;
/** Keys kept at most (the oldest written let go first). */
export const PUBLIC_READ_KEYS = 20_000;

/** The time to live (ms) for a read Next would keep `revalidate` seconds: at least a minute, at most an hour. */
export function publicReadTtlMs(revalidate: number): number {
    return Math.min(Math.max(revalidate, 60), 3600) * 1000;
}

function write(key: string, entry: Entry): void {
    const map = entries();
    map.delete(key);
    map.set(key, entry);
    if (map.size > PUBLIC_READ_KEYS) {
        const oldest = map.keys().next().value;
        if (oldest !== undefined) map.delete(oldest);
    }
}

/** `read`, or an error once it has taken too long. What comes after that is let go. */
function inTime<T>(read: Promise<T>): Promise<T> {
    if (isSeoSsgRemoteForbidden()) return read;
    let timer: ReturnType<typeof setTimeout>;
    const limit = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`no answer within ${PUBLIC_READ_MAX_MS / 1000} s`)), PUBLIC_READ_MAX_MS);
    });
    return Promise.race([read, limit]).finally(() => clearTimeout(timer));
}

function refresh<T>(key: string, load: () => Promise<T>, failed: (value: T) => boolean, now: () => number): Promise<T> {
    const inFlight = pending().get(key) as Promise<T> | undefined;
    if (inFlight) return inFlight;
    const read = inTime(load())
        .then(
            (value) => ({value, ok: !failed(value)}),
            (error: unknown) => {
                console.warn(`[public-read] ${key.slice(0, 80)} failed`, error instanceof Error ? error.message : error);
                return {value: undefined as T | undefined, ok: false};
            }
        )
        .then(({value, ok}) => {
            const before = entries().get(key);
            const at = now();
            const good = ok ? {value, at} : (before?.good ?? null);
            write(key, {value: ok ? value : good ? good.value : value, at, fails: ok ? 0 : (before?.fails ?? 0) + 1, good});
            if (!ok && !good && value === undefined) throw new Error("public read failed");
            return (ok ? value : good ? good.value : value) as T;
        })
        .finally(() => pending().delete(key));
    pending().set(key, read);
    return read;
}

/**
 * `load()`'s answer for `key`, kept `ttlMs` (see the file's note). `failed(value)`: an answer that is a failure (kept
 * from `PUBLIC_READ_FAIL_MS` on, never over a good one). A load that throws is a failure too; with no good answer to fall back
 * on, the caller's own fallback must come from `load` (catch inside it), or the call rejects.
 */
export async function cachedPublicRead<T>(key: string, ttlMs: number, load: () => Promise<T>, failed: (value: T) => boolean = (value) => value === null || value === undefined, now: () => number = Date.now): Promise<T> {
    const entry = entries().get(key);
    if (entry) {
        const age = now() - entry.at;
        const life = entry.fails
            ? Math.min(PUBLIC_READ_FAIL_MS * 2 ** (entry.fails - 1), PUBLIC_READ_FAIL_MAX_MS, Math.max(PUBLIC_READ_FAIL_MS, ttlMs))
            : ttlMs;
        if (age < life) {
            // (A load that threw left nothing to give: the next caller is told so as well, and not handed an empty answer.)
            if (entry.fails && !entry.good && entry.value === undefined) throw new Error("public read failed");
            return entry.value as T;
        }
        // Stale: the last good answer now, a refresh behind it (its failure is logged and kept, not thrown here).
        if (entry.good && now() - entry.good.at < ttlMs + PUBLIC_READ_STALE_MS) {
            void refresh(key, load, failed, now).catch(() => undefined);
            return entry.good.value as T;
        }
    }
    return refresh(key, load, failed, now);
}

/** Forget every kept read (tests). */
export function clearPublicReads(): void {
    entries().clear();
    pending().clear();
}
