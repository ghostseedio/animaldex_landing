/**
 * Whether this account was let into the new Talk the last time, as the phones remember it. The public switch only says that the new Talk
 * exists; the server's answer (`/api/ask/order-hints`, asked with `talk: true`) says whether this person has it. So the new head stands
 * before the answer only for an account that had it last time; everybody else keeps today's from the first moment.
 *
 * Kept per account, never for the browser as a whole, and gone on signing out.
 */

const PREFIX = "animaldex.talk.let-in.";

export type TalkLetInStore = Pick<Storage, "getItem" | "setItem" | "removeItem" | "key" | "length">;

function browserStore(): TalkLetInStore | null {
    try {
        return typeof window === "undefined" ? null : window.localStorage;
    } catch {
        return null;
    }
}

/** What an answer says about the person: let in, not let in, or nothing (no answer, the server could not be reached, or it says itself that it
 * could not read the new Talk this time). */
export function talkAnswerSays(payload: unknown): "in" | "refused" | "nothing" {
    const answer = payload && typeof payload === "object" && !Array.isArray(payload) ? payload as {ok?: unknown; talk?: unknown; talk_unread?: unknown} : null;
    if (!answer) return "nothing";
    if (answer.talk === true) return answer.ok === true ? "in" : "nothing";
    if (answer.talk_unread === true) return "nothing";
    // The route says `talk: false` where the server answered without it; `ok: false` alone is a read that failed.
    return answer.ok === true || answer.talk === false ? "refused" : "nothing";
}

export function wasLetIntoTalk(userId: string | null | undefined, store: TalkLetInStore | null = browserStore()): boolean {
    if (!userId || !store) return false;
    try {
        return store.getItem(PREFIX + userId) === "1";
    } catch {
        return false;
    }
}

/** Keeps what an answer said for the account it was given to; an answer that says nothing changes nothing. */
export function keepTalkLetIn(payload: unknown, store: TalkLetInStore | null = browserStore()): void {
    const userId = (payload as {viewer_id?: unknown} | null | undefined)?.viewer_id;
    const says = talkAnswerSays(payload);
    if (typeof userId !== "string" || !userId || says === "nothing" || !store) return;
    try {
        if (says === "in") store.setItem(PREFIX + userId, "1");
        else store.removeItem(PREFIX + userId);
    } catch {
        // No storage: today's head until the answer is there.
    }
}

/** Signing out: nothing is kept of any account. */
export function forgetTalkLetIn(store: TalkLetInStore | null = browserStore()): void {
    if (!store) return;
    try {
        const keys = Array.from({length: store.length}, (_, index) => store.key(index)).filter((key): key is string => key?.startsWith(PREFIX) === true);
        for (const key of keys) store.removeItem(key);
    } catch {
        // Nothing could be kept either.
    }
}

/**
 * Whether the new head and menu stand: once the server has let the person in, or, for an account it let in the last time, while it is being
 * asked or could not be reached.
 */
export function talkHeadStands({phase, unanswered, letInBefore}: {phase: "off" | "asking" | "on"; /** The read came to nothing. */ unanswered: boolean; letInBefore: boolean}): boolean {
    return phase === "on" || (letInBefore && (phase === "asking" || unanswered));
}
