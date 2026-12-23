/**
 * The films of what happened to people's animals (`/ark/moment/<event>`): where they are kept, and which events have one.
 * They are filmed ahead of time by scripts/ark-death-films/job.mjs. Pure.
 */

export const DEATH_FILM_BUCKET = "ark-moment-clips";
/** The kinds of event a card can point at and the films can show. */
export const DEATH_FILM_KINDS: ReadonlySet<string> = new Set(["eaten", "starved", "swatted", "death_old", "escaped", "wounded", "scuffle", "meal", "injured"]);
/** How long between looks for a film that is being made (ms): soon at first, then seldom. */
export const filmLookAgain = (looks: number): number => (looks < 30 ? 15_000 : 60_000);

export const isFilmEventId = (id: string): boolean => /^\d{1,18}$/.test(id);

export type DeathFilm = {video: string; poster: string};

export function deathFilm(supabaseUrl: string | null | undefined, eventId: string): DeathFilm | null {
    if (!supabaseUrl || !isFilmEventId(eventId)) return null;
    const stem = `${supabaseUrl.replace(/\/+$/, "")}/storage/v1/object/public/${DEATH_FILM_BUCKET}/deaths/v1/${eventId}`;
    return {video: `${stem}.mp4`, poster: `${stem}.jpg`};
}
