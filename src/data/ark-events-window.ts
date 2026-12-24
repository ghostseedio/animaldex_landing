import "server-only";
import type {ArkTrendWindow} from "@/lib/ark-species-trend";
import {cachedPublicRead, publicReadTtlMs} from "@/lib/public-read-cache";
import {readFailed, readSupabaseRpc, type ReadInit, type SupabaseRead, type SupabaseReadGap} from "@/lib/supabase-http";

/**
 * The Ark's event log, read here for everything on the server that needs it: /api/ark/events ("while you were away"),
 * the home page's populations (`ark-landing.ts`) and the last week's figures (`readArkEventsWindow`). Read as a visitor
 * reads it (kinds, times, species, public animals, never a user), so nothing on a page is personal.
 *
 * The database gives a page at a time (`{events, next_since, more}`, never cut inside a commit), and `followArkLog` is
 * the one loop that follows them: a page after the one before it, never several at once.
 */

type ArkLogPage = {events?: unknown; next_since?: unknown; more?: unknown; hearts_rules?: unknown};
/** One page of the log, from just after `since`. */
export type AskArkLog = (since: string) => Promise<SupabaseRead<ArkLogPage | null>>;

/** Every row, as /ark replays them; the database gives 500 a page at most. */
export const wholeArkLog = (limit: number, init: ReadInit): AskArkLog => (since) => readSupabaseRpc("voyage_events_since_v1", {p_since: since, p_limit: limit}, init);

/** (The database gives up to 5,000, but Next keeps an answer of 2 MB at most and those were 1.93 on 2026-12-24.) */
const COUNTED_PAGE = 4_000;
/**
 * Only the rows that change who is aboard, cut to what a count reads: about 7 of every 100 (a week was 88,000 rows on
 * 2026-12-24, and 6,100 of these). `missing` until the database has the function (handoff/animaldex-migrations).
 */
export const countedArkLog = (init: ReadInit): AskArkLog => (since) => readSupabaseRpc("voyage_population_events_v1", {p_since: since, p_limit: COUNTED_PAGE}, init);

export type ArkLogRead<Row> = {
    rows: Row[];
    /** Where the next read starts: everything up to here has been read. */
    cursor: string;
    /** `end`: read up to now. `pages`: there is more than `maxPages` hold. Otherwise why a page had no answer. */
    stopped: "end" | "pages" | SupabaseReadGap;
    /** The rule the server runs for a heart, where the log says it. */
    heartsRules: unknown;
};

/** Reads the log from `since`, at most `maxPages` pages, keeping what `take` makes of each row (null: not kept). What was read before a page failed is kept, and `stopped` says so. */
export async function followArkLog<Row>(ask: AskArkLog, since: string, maxPages: number, take: (row: unknown) => Row | null): Promise<ArkLogRead<Row>> {
    const read: ArkLogRead<Row> = {rows: [], cursor: since, stopped: "pages", heartsRules: null};
    for (let page = 0; page < maxPages; page++) {
        const answer = await ask(read.cursor);
        if (!answer.ok) return {...read, stopped: answer.gap};
        const {events, next_since: next, more, hearts_rules: heartsRules} = answer.value ?? {};
        if (!Array.isArray(events)) return {...read, stopped: "failed"};
        for (const event of events) {
            const row = take(event);
            if (row !== null) read.rows.push(row);
        }
        read.heartsRules ??= heartsRules ?? null;
        const from = read.cursor;
        if (typeof next === "string") read.cursor = next;
        if (more !== true) return {...read, stopped: "end"};
        if (read.cursor === from) break;
    }
    return read;
}

const WEEK_PAGES = 10;
const DAY_MS = 86_400_000;

async function loadWindow(since: string, revalidate: number): Promise<SupabaseRead<ArkTrendWindow | null>> {
    const read = await followArkLog(countedArkLog({next: {revalidate, tags: ["ark-events-window"]}}), since, WEEK_PAGES, (row) => row);
    if (read.stopped === "end") return {ok: true, value: {since, until: new Date(Date.now()).toISOString(), complete: true, events: read.rows}};
    if (read.stopped !== "pages") return {ok: false, gap: read.stopped};
    console.warn(`[ark] the log since ${since} is longer than ${WEEK_PAGES} pages: the pages say nothing about the week`);
    return {ok: true, value: null};
}

/**
 * The rows that change who is aboard over the last `days` whole days up to now, for the species pages' "In the Ark"
 * (SEO lane S3) and the survival pages; null when they cannot be read whole, and the pages then say nothing about them.
 *
 * From a UTC midnight, so every page built on one day asks the same question, and kept in the process as one answer:
 * it is refreshed as one read, a page after another (kept page by page it was refreshed 30 pages at the same moment,
 * past the database's limit, Dec 2026). The whole log is never read for it: a week of that no longer fits.
 */
export async function readArkEventsWindow(days = 7, revalidate = 86_400): Promise<ArkTrendWindow | null> {
    const since = new Date(Math.floor(Date.now() / DAY_MS) * DAY_MS - days * DAY_MS).toISOString();
    const read = await cachedPublicRead(`ark-events-window:${since}`, publicReadTtlMs(revalidate), () => loadWindow(since, revalidate), readFailed);
    return read.ok ? read.value : null;
}
