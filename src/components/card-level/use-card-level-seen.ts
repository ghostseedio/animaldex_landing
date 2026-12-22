"use client";

import {useEffect} from "react";
import {levelProgress} from "@/lib/card-level";
import {noteSeenLevel, type CardLevelUp} from "@/lib/card-level-perks";

/** The level-up moment's event and the hook that raises it (the moment itself is `level-up-moment.tsx`, loaded lazily). */
export const LEVEL_UP_EVENT = "animaldex:level-up";
export const FRESH_MS = 8000;

/** An own card's level is seen here: the moment rises once when it went up. */
export function useCardLevelSeen(captureId: string | null | undefined, xp: number | null | undefined, own: boolean): void {
    useEffect(() => {
        if (!own || !captureId || typeof xp !== "number" || typeof window === "undefined") return;
        let storage: Storage;
        try {
            storage = window.localStorage;
        } catch {
            return;
        }
        const up = noteSeenLevel(storage, captureId, levelProgress(xp).level);
        if (up) window.dispatchEvent(new CustomEvent<CardLevelUp & {at: number}>(LEVEL_UP_EVENT, {detail: {...up, at: Date.now()}}));
    }, [captureId, xp, own]);
}
