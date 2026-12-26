/**
 * `advice_done` on the closing frame of a reply (CONTRACT-QUALITIES §4): the reader's advice fitted their animal's
 * lesson and was paid XP just now. `{xp, level, level_before, ask, kind}`; without it, nothing changes.
 */

import {LEVEL_UP_EVENT} from "@/components/card-level/use-card-level-seen";
import {showAppToast} from "@/lib/app-toast";
import {addCardXp, getCardXp, readCardLevel} from "@/lib/card-level-client";
import {noteSeenLevel} from "@/lib/card-level-perks";

export type AdviceDone = {xp: number; level: number | null; levelBefore: number | null};

const whole = (value: unknown): number | null => typeof value === "number" && Number.isFinite(value) ? Math.floor(value) : null;

/** Null unless it paid something. */
export function decodeAdviceDone(raw: unknown): AdviceDone | null {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const row = raw as Record<string, unknown>;
    const xp = whole(row.xp);
    if (xp === null || xp <= 0) return null;
    return {xp, level: whole(row.level), levelBefore: whole(row.level_before)};
}

/**
 * The note ("+10 XP" and "Your advice fits its lesson"), the card's XP on this page at once, and the level-up moment
 * when the level rose. The level read then brings the server's own total.
 */
export function noteAdviceDone(captureId: string, advice: AdviceDone, words: {lead: string; text: string}): void {
    showAppToast(words);
    // The level is remembered before the XP moves, so the level chip raises no second moment.
    if (advice.level !== null && advice.levelBefore !== null && advice.level > advice.levelBefore) {
        try {
            const storage = window.localStorage;
            noteSeenLevel(storage, captureId, advice.levelBefore);
            const up = noteSeenLevel(storage, captureId, advice.level);
            if (up) window.dispatchEvent(new CustomEvent(LEVEL_UP_EVENT, {detail: {...up, at: Date.now()}}));
        } catch {
            // Private window: no moment.
        }
    }
    if (getCardXp(captureId) !== null) addCardXp(captureId, advice.xp);
    void readCardLevel(captureId);
}
