/**
 * The death card's "Watch what happened": `death.replay_id` is a `voyage_events.id`, played by the Ark's event replay
 * (`ark-scene/replay/event-replay.ts`). The replay knows old age, hunger and swatting by their own rows; an animal that
 * was eaten is played by the hunter's meal that ate it. Pure.
 */

type Row = {id?: unknown; kind?: unknown; at?: unknown; animal?: {id?: unknown} | null; other?: {id?: unknown} | null; prey?: {id?: unknown} | null};

/** An `eaten` row and its meal are written by the same step. */
const SAME_STEP_MS = 2 * 60_000;

/** The id of the row to replay for this event id: the meal that ate the animal, for an `eaten` row; else the id itself. */
export function survivalReplayEventId(events: readonly unknown[], id: string): string {
    const rows = events.filter((row): row is Row => Boolean(row) && typeof row === "object");
    const row = rows.find((candidate) => String(candidate.id) === id);
    if (!row || row.kind !== "eaten" || !row.animal?.id) return id;
    const at = Date.parse(String(row.at));
    const meal = rows.find((candidate) => candidate.kind === "meal" && (candidate.other?.id === row.animal!.id || candidate.prey?.id === row.animal!.id) && Math.abs(Date.parse(String(candidate.at)) - at) <= SAME_STEP_MS);
    return meal ? String(meal.id) : id;
}

/** The page a death's replay opens on (web and the apps' web view). `at`: when it died, so one read finds it. */
export function survivalReplayHref(replayId: string, at: string | null, days: number | null = null): string {
    const query = [at ? `at=${encodeURIComponent(at)}` : "", days !== null ? `days=${days}` : ""].filter(Boolean).join("&");
    return `/ark/moment/${encodeURIComponent(replayId)}${query ? `?${query}` : ""}`;
}
