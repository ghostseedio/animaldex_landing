"use client";

import {useEffect, useSyncExternalStore} from "react";
import {cardLevelVersion, getCardLevelRead, getCardXp, seedCardXp, subscribeCardLevel} from "@/lib/card-level-client";
import type {CardLevelRead} from "@/lib/card-level";

/**
 * A card's XP as the page knows it: the feed row's / tile's / card's own number, moved on by the Level sheet's read and by
 * a lesson award (`lib/card-level-client.ts`), so every chip on the page agrees. Null while nothing knows it.
 */
export function useCardXp(captureId: string | null | undefined, seed?: number | null): number | null {
    useEffect(() => {
        if (captureId) seedCardXp(captureId, seed);
    }, [captureId, seed]);
    const stored = useSyncExternalStore(
        subscribeCardLevel,
        () => (captureId ? getCardXp(captureId) : null),
        () => null
    );
    if (stored === null) return typeof seed === "number" && Number.isFinite(seed) ? Math.max(0, Math.floor(seed)) : null;
    return typeof seed === "number" && Number.isFinite(seed) ? Math.max(stored, Math.floor(seed)) : stored;
}

/** The owner's last `capture_level_v1` read for the card (null until it landed, or for anyone else's card). */
export function useCardLevelRead(captureId: string | null | undefined): CardLevelRead | null {
    useSyncExternalStore(subscribeCardLevel, cardLevelVersion, () => 0);
    return captureId ? getCardLevelRead(captureId) : null;
}
