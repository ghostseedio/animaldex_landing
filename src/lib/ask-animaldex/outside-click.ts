/**
 * A click on the page beside the open chat closes it, as its ✕ does (the owner, 2026-12-31). Pure: the drawer
 * (`ask-conversation.tsx`) says what was clicked and what is going on.
 */

/** What lies over the page without belonging to it: a button that opens the chat, and any menu, sheet or window. */
export const NOT_THE_PAGE = "[data-ask-open], [role='dialog'], [role='alertdialog'], [role='menu'], [role='listbox']";

export function outsideClickCloses(params: {
    /** The click fell inside the chat, or on something of `NOT_THE_PAGE`. */
    onSomethingElse: boolean;
    /** A sheet of the chat or a picture is open: that closes first. */
    sheetOpen: boolean;
    /** Words typed and not sent, and a call that would be cut off, are never thrown away by a click beside them. */
    unsentText: string;
    onCall: boolean;
    /** Text of the page that was just marked with the mouse: that was no click to close. */
    markedText: string;
}): boolean {
    return !params.onSomethingElse && !params.sheetOpen && !params.onCall && !params.unsentText.trim() && !params.markedText;
}
