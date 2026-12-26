/**
 * The zoo wait (26 December 2026): an animal in a zoo cannot be talked to, taught from or given a Trial until it is released. The server
 * decides who waits and until when, and says it in one shape everywhere (`zoo_wait_v1`, `talk.wait`, the chat's 409 `animal_waiting`);
 * nothing is worked out here but how it is drawn. Pure: no UI, no network.
 */

import {fillPluralWords} from "@/lib/plural-words";

/** The `supported_visuals` entry that says this page can draw the wait; without it the server does not stop a chat. */
export const ZOO_WAIT_VISUAL = "zoo_wait";

/** As the server sends it, and as it is passed on: reading it twice gives the same. */
export type ZooWait = {
    animal_id: string;
    since: string;
    release_at: string;
    days_left: number | null;
    /** Credits to release it now; null: there is no such offer, and nothing about Credits is drawn. */
    price: number | null;
    balance: number | null;
};

/** English, the source and the fallback key by key (`companions.ark.zooWait` in the locale files). */
export const ZOO_WAIT_WORDS_EN = {
    /** Under the bar. */
    inDays: "{days, plural, one {Released in # day} other {Released in # days}}",
    tomorrow: "Released tomorrow",
    today: "Released today",
    /** On a lesson or Trial button of an animal that waits: when it can be used. */
    after: "After its release",
    /** The button, only where the server names a price. */
    now: "{credits, plural, one {Release now · # Credit} other {Release now · # Credits}}"
};
export type ZooWaitWords = typeof ZOO_WAIT_WORDS_EN;

const DAY_MS = 86_400_000;

/** Null for anything that is not a whole wait: then nothing is locked here (the server still refuses). */
export function decodeZooWait(raw: unknown): ZooWait | null {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const {animal_id, since, release_at, days_left, price, balance} = raw as Record<string, unknown>;
    if (typeof animal_id !== "string" || !animal_id.trim() || typeof since !== "string" || typeof release_at !== "string") return null;
    if (!(Date.parse(release_at) > Date.parse(since))) return null;
    const whole = (value: unknown, least: number) => (typeof value === "number" && Number.isInteger(value) && value >= least ? value : null);
    return {animal_id: animal_id.trim(), since, release_at, days_left: whole(days_left, 0), price: whole(price, 1), balance: whole(balance, 0)};
}

/** The wait in a chat's refusal (409 `animal_waiting`); null for every other answer. */
export function zooWaitOfRefusal(status: number, body: unknown): ZooWait | null {
    const refusal = body && typeof body === "object" ? body as {error?: unknown; wait?: unknown} : null;
    return status === 409 && refusal?.error === "animal_waiting" ? decodeZooWait(refusal.wait) : null;
}

/** How much of the wait is over, 0 to 1. */
export function zooWaitShare(wait: Pick<ZooWait, "since" | "release_at">, now: number): number {
    const since = Date.parse(wait.since);
    return Math.min(1, Math.max(0, (now - since) / (Date.parse(wait.release_at) - since)));
}

/** "Released in 12 days"; the last two by the reader's own calendar: "Released tomorrow", "Released today". Never hours. */
export function zooWaitLine(wait: Pick<ZooWait, "release_at" | "days_left">, words: ZooWaitWords, locale: string, now: number): string {
    const release = Date.parse(wait.release_at);
    const midnight = (time: number) => new Date(time).setHours(0, 0, 0, 0);
    // (Rounded: a day on which the clocks change is an hour longer or shorter.)
    const nights = Math.round((midnight(release) - midnight(now)) / DAY_MS);
    if (nights <= 0) return words.today;
    if (nights === 1) return words.tomorrow;
    return fillPluralWords(words.inDays, {days: Math.max(2, wait.days_left ?? Math.ceil((release - now) / DAY_MS))}, locale);
}
