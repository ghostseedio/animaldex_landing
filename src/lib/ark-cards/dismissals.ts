/**
 * Cards the person closed ("Let Luna decide"): they stay closed after a reload (the last 200 ids), as on iOS (`ArkCardDismissals`).
 * Pure over a storage-like object so it is testable; the chat passes `window.localStorage`.
 */

export const ARK_CARD_DISMISSED_KEY = "animaldex.arkCards.dismissed.v1";
export const ARK_CARD_DISMISSED_MOST = 200;

type Store = Pick<Storage, "getItem" | "setItem">;

export function dismissedArkCards(store: Store | null | undefined): string[] {
    try {
        const raw = store?.getItem(ARK_CARD_DISMISSED_KEY);
        const list = raw ? JSON.parse(raw) as unknown : [];
        return Array.isArray(list) ? list.filter((id): id is string => typeof id === "string").slice(-ARK_CARD_DISMISSED_MOST) : [];
    } catch {
        return [];
    }
}

export function isArkCardDismissed(store: Store | null | undefined, id: string): boolean {
    return dismissedArkCards(store).includes(id);
}

/** Remembers one card as closed (newest last; the oldest beyond 200 are forgotten). Storage that refuses is not an error. */
export function dismissArkCard(store: Store | null | undefined, id: string): void {
    try {
        const ids = dismissedArkCards(store);
        if (ids.includes(id)) return;
        ids.push(id);
        store?.setItem(ARK_CARD_DISMISSED_KEY, JSON.stringify(ids.slice(-ARK_CARD_DISMISSED_MOST)));
    } catch {
        // (A private window: it closes for this page only.)
    }
}
