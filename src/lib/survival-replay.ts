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

/**
 * The rows with the wanted one told as the replay knows it: a bite it got away from is an escape, and a fight (an injury,
 * a quarrel that came to blows, or one that ended a life) is the contest between the same two, its winner first.
 */
export function survivalReplayRows(events: readonly unknown[], id: string): unknown[] {
    return events.map((event) => {
        const row = event as (Row & {fight?: {winner?: unknown} | null; payload?: {fight?: {winner?: unknown} | null} | null}) | null;
        if (!row || typeof row !== "object" || String(row.id) !== id || !row.animal?.id || !row.other?.id) return event;
        if (row.kind === "wounded") return {...row, kind: "escaped"};
        const fight = row.fight ?? row.payload?.fight;
        if (row.kind !== "injured" && !((row.kind === "scuffle" || row.kind === "eaten") && fight)) return event;
        const lost = row.kind === "scuffle" && String(fight?.winner) === String(row.animal.id) ? row.other : row.animal;
        return {...row, kind: "contest", animal: lost === row.animal ? row.other : row.animal, other: lost, contest: {rivals: [lost.id], system: "contest"}};
    });
}

/** The fight this event is, by name: who won, who lost, and whether the loser died of it; else null. */
export function survivalFight(events: readonly unknown[], id: string): {winner: string; loser: string; died: boolean} | null {
    const row = events.find((event) => String((event as Row | null)?.id) === id) as Row | undefined;
    const told = survivalReplayRows([row], id)[0] as {kind?: unknown; animal?: {name?: unknown} | null; other?: {name?: unknown} | null} | undefined;
    if (!row || row.kind === "contest" || told?.kind !== "contest" || typeof told.animal?.name !== "string" || typeof told.other?.name !== "string") return null;
    return {winner: told.animal.name, loser: told.other.name, died: row.kind === "eaten"};
}

/** The page a death's replay opens on (web and the apps' web view). `at`: when it died, so one read finds it. */
export function survivalReplayHref(replayId: string, at: string | null, days: number | null = null): string {
    const query = [at ? `at=${encodeURIComponent(at)}` : "", days !== null ? `days=${days}` : ""].filter(Boolean).join("&");
    return `/ark/moment/${encodeURIComponent(replayId)}${query ? `?${query}` : ""}`;
}
