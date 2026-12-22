/**
 * What an "@ Mention" hands to the chat it opens (the web-match pass, 2026-12-19; iOS `AnimalMessageTarget.mention`): the mention, the
 * ideas under the message bar, and which of their animals' chats it is for. Held in memory for a moment: the card or post that began
 * it navigates to the Talk tab, and the chat of that animal takes it once, when it is on screen. A hand-off nobody takes goes stale.
 */

import type {ArkMentionOpening} from "@/lib/ark-mention";

export type PendingMention = {
    /** The animal whose chat should take it. */
    speciesProfileId: string;
    /** Its own card, when known: the asker of `mention-suggestions`. */
    captureId: string | null;
    opening: ArkMentionOpening;
    at: number;
};

/** A hand-off older than this is not for the chat that happens to open next. */
export const MENTION_HANDOFF_MS = 2 * 60_000;

let pending: PendingMention | null = null;

export function setPendingMention(next: Omit<PendingMention, "at">, now = Date.now()) {
    pending = {...next, at: now};
}

/** Takes it, once, for the animal's chat (matched by species id, lower case); anything else, or a stale one, is left alone or dropped. */
export function takePendingMention(speciesProfileId: string | null | undefined, now = Date.now()): PendingMention | null {
    if (!pending) return null;
    if (now - pending.at > MENTION_HANDOFF_MS) {
        pending = null;
        return null;
    }
    if (!speciesProfileId || pending.speciesProfileId.toLowerCase() !== speciesProfileId.toLowerCase()) return null;
    const taken = pending;
    pending = null;
    return taken;
}

/** For the tests. */
export function clearPendingMention() {
    pending = null;
}
