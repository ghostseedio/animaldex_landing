"use client";

/**
 * What this tab knows about the season. Small, and all that the rest of the app loads of it: as long as nothing is known there is nothing
 * to show, and nothing else of the season comes down (see season-gate.tsx). Asking happens in season-store.ts.
 */

import {useSyncExternalStore} from "react";
import type {Season, SeasonCard, SeasonHall} from "@/lib/season";
import type {SeasonWords} from "@/lib/season-words";

export type SeasonKnown = {
    /** For the small places. Null: there is nothing to show. */
    glance: Season | null;
    page: Season | null;
    /** The server said there is nothing for them. */
    gone: boolean;
    /** The page has no answer and could not get one. */
    failed: boolean;
    cards: Readonly<Record<string, SeasonCard | null>>;
    /** The Hall of Fame, once it was asked for. */
    hall: SeasonHall | null;
    hallFailed: boolean;
    /** The server knows no hall: the leaderboards are as they were. */
    noHall: boolean;
    /** Their own switch for its notifications. */
    quiet: boolean;
    words: SeasonWords | null;
};

const NOTHING: SeasonKnown = {glance: null, page: null, gone: false, failed: false, cards: {}, hall: null, hallFailed: false, noHall: false, quiet: false, words: null};

let known = NOTHING;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
}

export const useSeason = (): SeasonKnown => useSyncExternalStore(subscribe, () => known, () => NOTHING);

/** What is known right now, outside of a drawing. */
export const seasonKnown = (): SeasonKnown => known;

/** Null: all of it is forgotten. */
export function changeSeason(change: Partial<SeasonKnown> | null) {
    if (change === null && known === NOTHING) return;
    known = change ? {...known, ...change} : NOTHING;
    listeners.forEach((listener) => listener());
}
