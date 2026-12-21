/**
 * The return stack's rules (lane STACK-FIX, owner 2026-12-21: in the web chat with his Cockroach the top of the chat showed a Brahminy Kite's
 * order result, "Your order · I did it · Brahminy Kite · 3 hr. ago": the stack (`ark_return_stack_v1`) is about ALL the person's animals, and
 * the chat drew it inside whichever animal's chat was open). Pure, so it is tested without a browser:
 *
 *   - Inside an animal's chat the stack shows only items about THAT animal (`item.animal.captureId` is this chat's capture, any case); an item
 *     with no animal id is never shown in a chat; with none left, nothing is drawn.
 *   - Which items were shown is kept on this device (`animaldex.arkReturnSeen`, the last 200 ids) and filtered everywhere. The server is told
 *     the stack was seen (`ark_return_stack_seen_v1` marks the whole offer) only once EVERY item of its card is seen on this device, so the
 *     other animals' items survive for the neutral place: the chat drawer's "While you were away".
 */

import type {ArkReturnStackCard, ArkStackItem} from "@/lib/ark-cards/types";

export const RETURN_SEEN_KEY = "animaldex.arkReturnSeen";
export const RETURN_SEEN_CAP = 200;
/** Fired on the window after the seen ids changed, so the chat and the drawer agree without a reload. */
export const RETURN_SEEN_EVENT = "animaldex:return-seen";

export type SeenStorage = Pick<Storage, "getItem" | "setItem"> | null;

/** The ids kept on this device, oldest first; anything that is not a list of strings reads as none. */
export function readSeenIds(storage: SeenStorage): string[] {
    try {
        const raw = storage?.getItem(RETURN_SEEN_KEY);
        const parsed: unknown = raw ? JSON.parse(raw) : [];
        return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string" && id.length > 0 && id.length <= 120).slice(-RETURN_SEEN_CAP) : [];
    } catch {
        return [];
    }
}

/** Adds ids (each once, newest last), keeps the last 200, stores them; the list that results (a full or private store: still this page's list). */
export function addSeenIds(storage: SeenStorage, ids: readonly string[]): string[] {
    const known = readSeenIds(storage);
    const have = new Set(known);
    const next = [...known, ...ids.filter((id, index) => id && !have.has(id) && ids.indexOf(id) === index)].slice(-RETURN_SEEN_CAP);
    try {
        storage?.setItem(RETURN_SEEN_KEY, JSON.stringify(next));
    } catch {
        // (Not kept: the server's own seen still covers a stack that was finished.)
    }
    return next;
}

const asSet = (seen: ReadonlySet<string> | readonly string[]): ReadonlySet<string> => (seen instanceof Set ? seen : new Set(seen as readonly string[]));

/** Whether an item is about this animal's card. An item with no animal id is about nobody a chat can name. */
export function itemIsAbout(item: ArkStackItem, captureId: string | null | undefined): boolean {
    const mine = item.animal?.captureId;
    return Boolean(captureId && mine && mine.toLowerCase() === captureId.toLowerCase());
}

/** This chat's items: about this animal, not yet seen on this device. */
export function itemsForChat(card: ArkReturnStackCard | null, captureId: string | null | undefined, seen: ReadonlySet<string> | readonly string[]): ArkStackItem[] {
    if (!card) return [];
    const done = asSet(seen);
    return card.items.filter((item) => itemIsAbout(item, captureId) && !done.has(item.id));
}

/**
 * The stack for one animal's chat: the server's card with only this animal's unseen items; null when none are left (nothing is drawn).
 * The card-level sentence for a screen reader described the whole offer, so it is dropped (the stack's own label names this animal).
 */
export function stackForChat(card: ArkReturnStackCard | null, captureId: string | null | undefined, seen: ReadonlySet<string> | readonly string[]): ArkReturnStackCard | null {
    const items = itemsForChat(card, captureId, seen);
    return card && items.length > 0 ? {...card, items, a11y: ""} : null;
}

/** Every animal's items not yet seen on this device (the drawer's "While you were away"). */
export function unseenItems(card: ArkReturnStackCard | null, seen: ReadonlySet<string> | readonly string[]): ArkStackItem[] {
    if (!card) return [];
    const done = asSet(seen);
    return card.items.filter((item) => !done.has(item.id));
}

/** The full unseen stack across animals, or null when everything has been seen. */
export function stackForAll(card: ArkReturnStackCard | null, seen: ReadonlySet<string> | readonly string[]): ArkReturnStackCard | null {
    const items = unseenItems(card, seen);
    return card && items.length > 0 ? {...card, items, a11y: ""} : null;
}

/** Whether every item of the server's card is seen on this device. */
export function allItemsSeen(card: ArkReturnStackCard | null, seen: ReadonlySet<string> | readonly string[]): boolean {
    return Boolean(card) && unseenItems(card, seen).length === 0;
}

/**
 * A stack was finished or dismissed: its items become seen on this device, and the server is told only when that leaves NOTHING of its card
 * unseen (the chat's own animal done, the others' items still to be seen: not yet).
 */
export function recordShown(card: ArkReturnStackCard | null, shown: readonly ArkStackItem[], storage: SeenStorage): {seen: string[]; tellServer: boolean} {
    const seen = addSeenIds(storage, shown.map((item) => item.id));
    return {seen, tellServer: allItemsSeen(card, seen)};
}

/** The row of the roster a "Talk to {name}" opens: the one whose card (or life card) is the item's animal; null when it is not in the list. */
export function talkTargetFor<E>(entries: readonly E[], captureIdsOf: (entry: E) => ReadonlyArray<string | null | undefined>, item: ArkStackItem): E | null {
    const wanted = item.animal?.captureId?.toLowerCase();
    if (!wanted) return null;
    return entries.find((entry) => captureIdsOf(entry).some((id) => id?.toLowerCase() === wanted)) ?? null;
}
