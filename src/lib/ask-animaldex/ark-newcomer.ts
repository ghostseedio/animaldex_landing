// The apps' supabase/functions/_shared/ark-newcomer.ts, for the website's chat: an animal somebody has just brought aboard is awake for its
// first two hours, whatever its sleep hours say (owner, 26 December 2026). Afterwards it sleeps as every other does. The engine does not
// follow this, and the scene has its own copy (src/ark-scene/sleep-hours.ts).

export const ARK_NEWCOMER_AWAKE_MS = 2 * 60 * 60_000;

/** Whether it is still a newcomer at a moment, from when it came aboard (null, unreadable or long ago: never). Pure. */
export function newcomerAwake(aboardSince: string | null | undefined, ms: number): boolean {
    const since = aboardSince ? Date.parse(aboardSince) : NaN;
    return Number.isFinite(since) && ms >= since && ms < since + ARK_NEWCOMER_AWAKE_MS;
}

/** The same from the database's word for it: awake until then (null: no newcomer). Pure. */
export function newcomerAwakeUntil(awakeUntilMs: unknown, ms: number): boolean {
    return typeof awakeUntilMs === "number" && Number.isFinite(awakeUntilMs) && ms < awakeUntilMs && ms >= awakeUntilMs - ARK_NEWCOMER_AWAKE_MS;
}
