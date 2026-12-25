import {cachedPublicRead} from "@/lib/public-read-cache";
import {isMissingArkFunction} from "@/lib/ark-story";
import {createSupabasePublicClient} from "@/lib/supabase/server";

/**
 * One shared answer for an Ark read that is the same for everybody, instead of one read per visitor (kept by
 * `public-read-cache.ts`). Always asked signed out, with the public client: nothing about the reader can be in it, so a
 * route must never use this for an answer it asked with the reader's session.
 *
 * `label` tells answers of one function apart; it becomes a key, so it must come from a fixed, small set, never from a
 * visitor's text as it is.
 */

export type ArkSharedAnswer = {data: unknown; error: {code?: string | null; message: string} | null};
type Kept = ArkSharedAnswer & {at: number};

/** A read that has not answered by then is a failed one: visitors who share it must not wait on it for ever. */
const TIMEOUT_MS = 15_000;

/** The reads on their way, for a caller whose kept answer is too old to show. */
const reading = new Map<string, Promise<Kept>>();

/**
 * `freshS`: how long the answer is served without asking again. `staleS`: how much older it may still be served while
 * the next read runs; older than that (nobody asked for a while), the caller waits for the new one. When a read fails,
 * the last good answer is served, whatever its age. Null when Supabase is not configured.
 */
export async function readArkShared(name: string, {label = "", args, freshS, staleS}: {label?: string; args?: () => Record<string, unknown>; freshS: number; staleS: number}): Promise<ArkSharedAnswer | null> {
    const supabase = createSupabasePublicClient();
    if (!supabase) return null;
    const key = `ark-shared:${name}:${label}`;

    const ask = async (): Promise<Kept> => {
        try {
            const {data, error} = await supabase.rpc(name, args?.()).abortSignal(AbortSignal.timeout(TIMEOUT_MS));
            if (error && !isMissingArkFunction(error)) console.warn(`[ark] ${name} failed`, error.message.slice(0, 200));
            return {data: error ? null : data, error: error ? {code: error.code, message: error.message} : null, at: Date.now()};
        } catch (error) {
            console.warn(`[ark] ${name} failed`, error instanceof Error ? error.message.slice(0, 200) : "read failed");
            return {data: null, error: {message: "read failed"}, at: Date.now()};
        }
    };
    const load = () => {
        const read = ask().finally(() => reading.delete(key));
        reading.set(key, read);
        return read;
    };

    const kept = await cachedPublicRead(key, freshS * 1000, load, (read) => read.error !== null);
    if (Date.now() - kept.at <= (freshS + staleS) * 1000) return kept;
    const next = await reading.get(key);
    return next && !next.error ? next : kept;
}
