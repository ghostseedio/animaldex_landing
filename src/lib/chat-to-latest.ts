/**
 * When a conversation offers its round "to the newest message" button. One rule for the chat with an animal and for the gatherings: the
 * thread follows its newest words while the reader is within 72 px of them; further up it leaves them alone and the button shows.
 */

export const CHAT_FOLLOW_PX = 72;

export type ThreadPlace = {
    /** The thread goes along with new words. */
    follows: boolean;
    /** The button is there. */
    shows: boolean;
    top: number;
};

export const THREAD_AT_LATEST: ThreadPlace = {follows: true, shows: false, top: 0};

/**
 * Where the thread stands after a scroll, or after what is in it changed size. Only the reader's own way up ends the following: on the way
 * down to the newest words (the button's smooth scroll, a new line coming into view) it goes on, and a button that shows stays until they
 * are reached.
 */
export function threadPlace(before: ThreadPlace, box: {scrollTop: number; scrollHeight: number; clientHeight: number}): ThreadPlace {
    const near = box.scrollHeight - box.scrollTop - box.clientHeight <= CHAT_FOLLOW_PX;
    const follows = near || (before.follows && box.scrollTop >= before.top);
    return {follows, shows: !near && (before.shows || !follows), top: box.scrollTop};
}

/** To the newest words: smoothly, or at once for a reader who prefers reduced motion. */
export function scrollThreadToLatest(scroller: HTMLElement, behavior: ScrollBehavior = "auto") {
    const reduced = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    scroller.scrollTo({top: scroller.scrollHeight, behavior: reduced ? "auto" : behavior});
}
