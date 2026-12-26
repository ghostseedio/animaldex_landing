/**
 * What an "@ Mention" hands to the chat it opens (the web-match pass, 2026-12-19; iOS `AnimalMessageTarget.mention`): the mention, the
 * ideas under the message bar, and which of their animals' chats it is for. Held for a moment: the card or post that began
 * it navigates to the Talk tab, and the chat of that animal takes it once, when it is on screen. A hand-off nobody takes goes stale.
 */

import type {ArkMentionOpening} from "@/lib/ark-mention";
import {talkChatPath} from "@/lib/ask-animaldex/talk";

export type PendingMention = {
    /** The animal whose chat should take it. */
    speciesProfileId: string;
    /** Its own card, when known: the asker of `mention-suggestions`. */
    captureId: string | null;
    /** Only the chat of that very card takes it, wherever it opens (the Talk page, the card's drawer); else the Talk tab's, by its kind. */
    exactCard?: boolean;
    opening: ArkMentionOpening;
    at: number;
};

/** A hand-off older than this is not for the chat that happens to open next. */
export const MENTION_HANDOFF_MS = 2 * 60_000;

let pending: PendingMention | null = null;

/** One for an exact card leaves the app's own pages for the Talk page, which can load anew: this tab keeps it until it is taken. */
const KEPT_KEY = "animaldex.mention.handoff";

function keep(next: PendingMention | null) {
    pending = next;
    try {
        if (next?.exactCard) window.sessionStorage.setItem(KEPT_KEY, JSON.stringify(next));
        else window.sessionStorage.removeItem(KEPT_KEY);
    } catch {
        // No storage: in memory only.
    }
}

function kept(): PendingMention | null {
    try {
        const raw = JSON.parse(window.sessionStorage.getItem(KEPT_KEY) ?? "null") as PendingMention | null;
        return raw?.exactCard === true && typeof raw.at === "number" && typeof raw.captureId === "string" && typeof raw.opening?.mention?.token === "string" && Array.isArray(raw.opening.hints) ? raw : null;
    } catch {
        return null;
    }
}

export function setPendingMention(next: Omit<PendingMention, "at">, now = Date.now()) {
    keep({...next, at: now});
}

/** Where one exact card's chat opens: its Talk page, else the card itself with the chat. */
export function exactCardChatPath(captureId: string, slug: string | null | undefined): string {
    return slug ? talkChatPath({slug, captureId}) : `/app/capture/${encodeURIComponent(captureId)}?talk=1`;
}

/**
 * Takes it, once, for the chat on screen: one for an exact card by that card, any other in the Talk tab (`inTab`) by the animal's species
 * id (lower case). Anything else is left alone; a stale one is dropped.
 */
export function takePendingMention({speciesProfileId, captureId, inTab}: {speciesProfileId: string | null | undefined; captureId: string | null | undefined; inTab: boolean}, now = Date.now()): PendingMention | null {
    pending ??= kept();
    if (!pending) return null;
    if (now - pending.at > MENTION_HANDOFF_MS) {
        keep(null);
        return null;
    }
    const same = (a: string | null | undefined, b: string | null | undefined) => Boolean(a && b && a.toLowerCase() === b.toLowerCase());
    if (pending.exactCard ? !same(pending.captureId, captureId) : !inTab || !same(pending.speciesProfileId, speciesProfileId)) return null;
    const taken = pending;
    keep(null);
    return taken;
}

/** For the tests. */
export function clearPendingMention() {
    keep(null);
}
