import "server-only";

/** Enough of a Supabase client for the one call. */
type Caller = {rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{data: unknown; error: unknown}>};

/** What `ark_card_hearts_v1` answers at once. */
const MOST = 200;

/**
 * Which of the signed-in reader's own cards have a half heart now (`ark_card_hearts_v1`: an animal on the Ark with a serious
 * wound still open), by lower-case card id. None from a server without it, or when it cannot be read: whole hearts, as before.
 */
export async function readHalfHearts(supabase: unknown, captureIds: readonly string[]): Promise<Set<string>> {
    const out = new Set<string>();
    if (!captureIds.length) return out;
    try {
        const {data, error} = await (supabase as Caller).rpc("ark_card_hearts_v1", {p_captures: Array.from(new Set(captureIds)).slice(0, MOST)});
        if (error || !Array.isArray(data)) return out;
        for (const row of data as Array<{capture_id?: unknown; half?: unknown} | null>) {
            if (row?.half === true && typeof row.capture_id === "string") out.add(row.capture_id.toLowerCase());
        }
    } catch {
        // Whole hearts.
    }
    return out;
}
