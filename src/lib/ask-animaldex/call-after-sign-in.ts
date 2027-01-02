/**
 * "Sign in" on the call screen (the owner, 2027-01-02): what brings the reader back to this animal's chat with the call, and with what they had
 * written. Kept in this browser only, for half an hour (an e-mailed link opens another tab, so not in the tab's own store), and taken once.
 * Only the thread, the page and the draft are in it.
 */

export const CALL_AFTER_SIGN_IN_KEY = "animaldex:ask:call-after-sign-in";
const KEPT_MS = 30 * 60_000;

export type CallAfterSignIn = {threadKey: string; path: string; draft: string};
type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

function browserStore(): Store | null {
    try {
        return typeof window === "undefined" ? null : window.localStorage;
    } catch {
        return null;
    }
}

export function keepCallForAfterSignIn(note: CallAfterSignIn, store = browserStore(), now = Date.now()) {
    try {
        store?.setItem(CALL_AFTER_SIGN_IN_KEY, JSON.stringify({...note, at: now}));
    } catch {
        // No room: they come back to the chat without the call.
    }
}

export function forgetCallAfterSignIn(store = browserStore()) {
    try {
        store?.removeItem(CALL_AFTER_SIGN_IN_KEY);
    } catch {
        // Nothing to forget.
    }
}

/** What is waiting, if anything; an old or broken note is thrown away. */
export function callAfterSignIn(store = browserStore(), now = Date.now()): CallAfterSignIn | null {
    try {
        const raw = store?.getItem(CALL_AFTER_SIGN_IN_KEY);
        if (!raw) return null;
        const note = JSON.parse(raw) as Partial<CallAfterSignIn> & {at?: number};
        const age = now - Number(note.at);
        if (typeof note.threadKey === "string" && typeof note.path === "string" && age >= 0 && age <= KEPT_MS) {
            return {threadKey: note.threadKey, path: note.path, draft: typeof note.draft === "string" ? note.draft : ""};
        }
    } catch {
        // Unreadable: nothing waits.
    }
    forgetCallAfterSignIn(store);
    return null;
}
