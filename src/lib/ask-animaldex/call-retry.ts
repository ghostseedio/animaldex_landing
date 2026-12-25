/**
 * TALK-WEB-CALLS: a voice call that does not break. When a turn of a call is asked again by itself, how its halves become one message, and
 * how a question left without its answer stays in the chat. Pure, so the rules are tested (`talk-web-calls.test.ts`).
 */

import {createAskMessage, type AskMessage} from "@/lib/ask-animaldex/thread";

/** What went wrong: the connection (it comes back), the answer (asked for once more), or a no that a second ask would only repeat. */
export type CallTrouble = "dropped" | "failed" | "final";

/** The waits before the tries after a dropped connection (listening: all three; a turn: `CALL_TURN_REPEATS` at most), then it is told. */
export const CALL_RECONNECT_WAITS_MS = [1_000, 2_000, 4_000] as const;
/**
 * How often one turn is asked again at most, whatever went wrong: the server answers two repeats under the same id for free, a third would
 * count as a new message (contract v1.6, the same on both phones).
 */
export const CALL_TURN_REPEATS = 2;
/** The wait before the one more ask after a failed answer. */
export const CALL_FAILED_WAIT_MS = 600;
/** Offline: how long one try waits for the connection before it asks anyway. */
export const CALL_ONLINE_WAIT_MS = 8_000;
/** Nothing at all from the server for this long: the connection is gone, whatever the browser says. */
export const CALL_STALL_MS = 20_000;
/** The same for a turn that is not streamed as voice (a whole answer in one piece takes longer to begin). */
export const CALL_STALL_WHOLE_MS = 45_000;
/** Listening again for this long without losing it: the recognizer is back. */
export const CALL_HEARING_BACK_MS = 1_500;

/** How often this turn was asked again so far, by kind. */
export type CallTries = {dropped: number; failed: number};

/** How long to wait before asking again; null: no more. */
export function callRetryWait(trouble: CallTrouble, tries: CallTries): number | null {
    if (tries.dropped + tries.failed >= CALL_TURN_REPEATS) return null;
    if (trouble === "dropped") return CALL_RECONNECT_WAITS_MS[tries.dropped] ?? null;
    if (trouble === "failed") return tries.failed === 0 ? CALL_FAILED_WAIT_MS : null;
    return null;
}

/** Waits, and while the browser is offline until it is back (`CALL_ONLINE_WAIT_MS` at most). Ends at once when `signal` aborts. */
export async function callRetryPause(ms: number, signal?: AbortSignal): Promise<void> {
    const wait = (time: number, until?: "online") => new Promise<void>((resolve) => {
        if (signal?.aborted) return resolve();
        const end = () => {
            clearTimeout(timer);
            signal?.removeEventListener("abort", end);
            if (until) window.removeEventListener(until, end);
            resolve();
        };
        const timer = setTimeout(end, time);
        signal?.addEventListener("abort", end);
        if (until) window.addEventListener(until, end);
    });
    await wait(ms);
    if (typeof window !== "undefined" && typeof navigator !== "undefined" && navigator.onLine === false) await wait(CALL_ONLINE_WAIT_MS, "online");
}

/** The recognizer lost its connection (the browser's own, or the server's that kept failing): listening again can bring it back. */
export function isLostHearing(reason: string): boolean {
    return reason === "network" || reason === "transcription_failed";
}

/**
 * They went on after a pause, before the animal had spoken: the first half (and what had been written under it) goes, and the message that
 * says it all remembers its id, so a later read of their history does not bring it back.
 */
export function withoutFirstHalf(thread: readonly AskMessage[]): {thread: AskMessage[]; joins: string[]} {
    let index = thread.length - 1;
    while (index >= 0 && thread[index].role !== "user") index -= 1;
    const half = thread[index];
    // (An answer that stands is never taken back.)
    if (!half || thread.slice(index + 1).some((message) => message.status === "complete")) return {thread: [...thread], joins: []};
    return {thread: thread.slice(0, index), joins: [...(half.joins ?? []), half.id]};
}

/** A call's question that got no answer keeps its place, with "Try again" under it. The same thread when there is nothing to add. */
export function withUnanswered(thread: readonly AskMessage[]): readonly AskMessage[] {
    const last = thread[thread.length - 1];
    return last?.role === "user" ? [...thread, createAskMessage("assistant", "", {status: "failed", failureKind: "unanswered"})] : thread;
}

/** Where Credits are bought. */
export const CREDITS_HREF = "/app/credits#credits";

/** A link that stands beside the reason a call stopped. */
export type CallOffer = {label: string; href: string};

/**
 * Why a call turn got no answer, in the reader's language (the chat's own words for it). `ends`: nothing more can be asked until
 * something changes (the day's messages or Credits are used up): the call stops listening and points at "Type instead", where the
 * chat shows what can be done. Otherwise (offline, a timeout, the model down) the line is shown and the call listens on.
 */
export class CallTurnFailure extends Error {
    constructor(message: string, readonly ends: boolean, readonly offer: CallOffer | null = null) {
        super(message);
        this.name = "CallTurnFailure";
    }
}
