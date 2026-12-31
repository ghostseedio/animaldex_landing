"use client";

/**
 * Asks for the season (`lib/season.ts`) and keeps the last answer (season-known.ts): a short one for the menu, Discover and the reveal,
 * the whole one for the page, and one row for each card that was opened. While the switch `season` is off it asks nothing, and nothing of
 * it shows. The words come with the first answer: without one nobody hears the name.
 */

import {useEffect, useState} from "react";
import {changeSeason, seasonKnown, useSeason, type SeasonKnown} from "@/components/season/season-known";
import {loadAppFeatureFlag} from "@/components/use-app-feature-flag";
import {
    followedHall, readSeason, readSeasonHeart, readSeasonCard, readSeasonChoice, readSeasonHall, readSeasonStory, readSeasonWords, renewedHall, seasonStands,
    type Season, type SeasonHeartAnswer, type SeasonChoice, type SeasonNext, type SeasonStory
} from "@/lib/season";
import type {SeasonWords} from "@/lib/season-words";

const MINUTE = 60_000;
/** The small places look this often whether it is time to ask again. */
export const SEASON_LOOK_MS = MINUTE;
/** An answer the server put into the page is as good as asked now, up to this age. */
const FRESH_MS = 30_000;
const TOLD_KEY = "animaldex.season.told.v1";

let person: string | null | undefined;
/** Rises when everything is forgotten, so that a late answer to somebody else's question is dropped. */
let turn = 0;
let watchers = 0;
/** How far this device's clock is behind the server's. */
let ahead = 0;
let glancedAt: number | null = null;
let glancing = false;
let askingHall = false;
let wordsFor = "";
const cardsAskedAt = new Map<string, number>();

/** The server's time, whatever this device's clock says. */
export const seasonNow = (): number => Date.now() + ahead;

/** The server's time for a screen that shows it, drawn again every half minute. */
export function useSeasonNow(): number {
    const [, again] = useState(0);
    useEffect(() => {
        const timer = window.setInterval(() => again((count) => count + 1), MINUTE / 2);
        return () => window.clearInterval(timer);
    }, []);
    return seasonNow();
}

/** The next one that will start, for the lines that say what a lesson counts for. */
export function useSeasonComingUp(): {next: SeasonNext; words: SeasonWords} | null {
    const {glance, words} = useSeason();
    return glance?.next && words && glance.next.startsAt > seasonNow() ? {next: glance.next, words} : null;
}

function forget() {
    turn += 1;
    glancedAt = null;
    glancing = false;
    askingHall = false;
    wordsFor = "";
    cardsAskedAt.clear();
    changeSeason(null);
}

/** Whoever is signed in; somebody else, or nobody, knows nothing of what was there. */
export function seasonFor(who: string | null): () => void {
    watchers += 1;
    if (person !== undefined && person !== who) forget();
    person = who;
    return () => {
        watchers -= 1;
        // (Going from one part of the site to another takes the frame down and puts it up again.)
        window.setTimeout(() => {
            if (watchers === 0) forget();
        }, 2000);
    };
}

// Asking ---------------------------------------------------------------------------------------------------------------------------

const language = (): string => (/^\/id(\/|$)/.test(window.location.pathname) ? "id" : "en");

/** Null: it could not be asked, and what was known stands. */
async function ask(path: string, change?: Record<string, unknown>): Promise<Record<string, unknown> | null> {
    try {
        const response = await fetch(path, {
            cache: "no-store", credentials: "same-origin",
            ...(change ? {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify(change)} : {})
        });
        return response.ok ? await response.json() as Record<string, unknown> : null;
    } catch {
        return null;
    }
}

function hear(season: Season | null, words: unknown): Partial<SeasonKnown> {
    glancedAt = Date.now();
    if (!season) return {glance: null};
    ahead = season.now - Date.now();
    const heard = readSeasonWords(words);
    if (heard) wordsFor = language();
    return {glance: season, quiet: season.quiet, ...(heard ? {words: heard} : {})};
}

async function askSeason(full: boolean): Promise<{season: Season | null; words: unknown} | null> {
    const wants = seasonKnown().words && wordsFor === language() ? "" : `words=${language()}`;
    const query = [full ? "full=1" : "", wants].filter(Boolean).join("&");
    const body = await ask(`/api/season${query ? `?${query}` : ""}`);
    return body && {season: readSeason(body.season), words: body.words};
}

/** The short answer, unless it was asked a moment ago (in this language). */
export async function seasonGlance(): Promise<void> {
    const {glance} = seasonKnown();
    if (glancing || (glancedAt !== null && (!glance || wordsFor === language()) && Date.now() - glancedAt < seasonStands(glance) - 1000)) return;
    const mine = turn;
    glancing = true;
    try {
        if (!(await loadAppFeatureFlag("season"))) return;
        const answer = await askSeason(false);
        if (answer && mine === turn) changeSeason(hear(answer.season, answer.words));
    } finally {
        if (mine === turn) glancing = false;
    }
}

/** The whole answer, for the page. */
export async function seasonLoad(): Promise<void> {
    const mine = turn;
    const answer = await askSeason(true);
    if (mine !== turn) return;
    if (!answer) changeSeason({failed: seasonKnown().page === null});
    else changeSeason({...hear(answer.season, answer.words), page: answer.season, gone: answer.season === null, failed: false});
}

/** What the server put into the page. False: it is an old one (the browser went back to it), so it has to be asked again. */
export function seasonSeed(raw: unknown, words: SeasonWords): boolean {
    const season = readSeason(raw);
    if (!season) return false;
    const isFresh = Math.abs(Date.now() - season.now) < FRESH_MS, known = seasonKnown();
    if (!known.page || known.page.now < season.now) {
        // (Its age is not known while this device's clock may be wrong: the next answer sets the clock right.)
        if (isFresh || !known.glance) ahead = season.now - Date.now();
        wordsFor = language();
        if (isFresh) glancedAt = Date.now();
        changeSeason({page: season, glance: season, quiet: season.quiet, words, gone: false, failed: false});
    }
    return isFresh;
}

/** One animal's story. Undefined: it could not be asked. */
export async function seasonStory(season: number, n: number): Promise<SeasonStory | null | undefined> {
    const body = await ask(`/api/season/entry?season=${season}&n=${n}`);
    return body ? readSeasonStory(body.story) : undefined;
}

export async function seasonCardFor(captureId: string, force = false): Promise<void> {
    const id = captureId.toLowerCase();
    if (!force && Date.now() - (cardsAskedAt.get(id) ?? 0) < seasonStands(seasonKnown().glance) - 1000) return;
    if (!(await loadAppFeatureFlag("season"))) return;
    const mine = turn;
    const body = await ask(`/api/season/card?capture=${encodeURIComponent(id)}`);
    if (!body || mine !== turn) return;
    cardsAskedAt.set(id, Date.now());
    changeSeason({cards: {...seasonKnown().cards, [id]: readSeasonCard(body.card)}});
}

/** The Hall of Fame from its newest winner on, or the ones behind `before`. What was there stays while it asks. */
async function askHall(before: number | null): Promise<void> {
    if (askingHall) return;
    const mine = turn;
    askingHall = true;
    try {
        const body = await ask(`/api/season/hall${before === null ? "" : `?before=${new Date(before).toISOString()}`}`);
        if (mine !== turn) return;
        const {hall} = seasonKnown(), answer = readSeasonHall(body?.hall);
        if (!body) changeSeason({hallFailed: hall === null});
        else if (before === null) changeSeason({hall: answer && renewedHall(hall, answer), hallFailed: false, noHall: answer === null});
        else if (hall && answer) changeSeason({hall: followedHall(hall, answer)});
    } finally {
        if (mine === turn) askingHall = false;
    }
}

export const seasonHall = (): Promise<void> => askHall(null);

export async function seasonMoreOfHall(): Promise<void> {
    const {hall} = seasonKnown(), last = hall?.more ? hall.winners.at(-1) : undefined;
    if (last) await askHall(last.endsAt);
}

/** A lesson moved on: the next look at a card, the menu or the page asks again. */
export function seasonLessonMoved(): void {
    cardsAskedAt.clear();
    glancedAt = null;
}

/** True: that is what counts now. */
export async function seasonChoose(choice: SeasonChoice): Promise<boolean> {
    const id = seasonKnown().page?.id;
    if (id == null) return false;
    const body = await ask("/api/season/choose", {season: id, choice});
    if (!body) return false;
    await seasonLoad();
    return body.ok === true && readSeasonChoice(body.chosen) !== null;
}

export async function seasonSetQuiet(quiet: boolean): Promise<void> {
    const before = seasonKnown().quiet;
    changeSeason({quiet});
    if ((await ask("/api/season/quiet", {quiet}))?.ok !== true) changeSeason({quiet: before});
}

// A heart -------------------------------------------------------------------------------------------------------------------------

const HEART_KEY = "animaldex.season.heart.";
const heartKeys = new Map<string, string>();
const buying = new Set<string>();

/** The key of a purchase nobody has answered yet: the next press sends the same one, also after a reload, so nobody pays twice. */
function heartKey(which: string): string {
    let key = heartKeys.get(which) ?? null;
    try {
        key ??= window.sessionStorage.getItem(HEART_KEY + which);
    } catch {
        // (Kept in the page alone then.)
    }
    key ??= window.crypto.randomUUID();
    heartKeys.set(which, key);
    try {
        window.sessionStorage.setItem(HEART_KEY + which, key);
    } catch {
        // (As above.)
    }
    return key;
}

function answered(which: string): void {
    heartKeys.delete(which);
    try {
        window.sessionStorage.removeItem(HEART_KEY + which);
    } catch {
        // (Nothing was kept.)
    }
}

/** Buys one heart. Null: no definite answer came (or this one is already on its way), and nothing is known. */
export async function seasonBuyHeart(season: number, n: number, price: number): Promise<SeasonHeartAnswer | null> {
    const which = `${person ?? ""}/${season}/${n}`;
    if (buying.has(which)) return null;
    buying.add(which);
    try {
        const body = await ask("/api/season/heart", {season, n, key: heartKey(which), price});
        const answer = readSeasonHeart(body?.answer);
        if (!answer) return null;
        answered(which);
        // ("Credits" leads to the store and "moment" says try again: neither changes what the page shows.)
        if (answer.reason !== "credits" && answer.reason !== "moment") {
            cardsAskedAt.clear();
            glancedAt = null;
            await seasonLoad();
        }
        return answer;
    } finally {
        buying.delete(which);
    }
}

// What they have seen ----------------------------------------------------------------------------------------------------------------

function told(): string[] {
    try {
        const list: unknown = JSON.parse(window.localStorage.getItem(TOLD_KEY) ?? "[]");
        return Array.isArray(list) ? list.filter((item): item is string => typeof item === "string") : [];
    } catch {
        return [];
    }
}

/** The end of one of theirs is shown by itself once. True: it was not told before, and now it is. */
export function seasonTell(season: number, n: number): boolean {
    const id = `${season}:${n}`, before = told();
    if (before.includes(id)) return false;
    try {
        window.localStorage.setItem(TOLD_KEY, JSON.stringify([...before, id].slice(-60)));
    } catch {
        // (Where nothing can be kept it would open again and again.)
        return false;
    }
    return true;
}
