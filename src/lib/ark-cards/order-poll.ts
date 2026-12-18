/**
 * How the order card keeps up with its order (FLOWS 2.1, the web's `ArkOrderStore`): every 3 s for the first 90 s, then
 * every 30 s while the card is on screen; a settled order with its replay decided stops for good. It never gives up
 * silently: after 10 minutes with no settle the card says "Still on it", which is true (the order is still open).
 * Pure; the hook (`use-ark-order.ts`) owns the timers, the visibility and the network.
 */

export const ORDER_POLL_FAST_MS = 3_000;
export const ORDER_POLL_FAST_WINDOW_MS = 90_000;
export const ORDER_POLL_SLOW_MS = 30_000;
/** After this long open, the card says "Still on it". */
export const ORDER_STILL_ON_IT_MS = 10 * 60_000;
/** A card whose order is over a day old is read once, then left (the engine settles inside an Ark day). */
export const ORDER_POLL_GIVE_UP_MS = 24 * 3_600_000;
/** A settled order whose replay is still being made is read this often, for this long. */
export const REPLAY_POLL_MS = 3_000;
export const REPLAY_POLL_WINDOW_MS = 120_000;

export type OrderPollState = {
    /** Milliseconds since the order was made (or since the card first saw it, when the row has no time). */
    sinceOrderMs: number;
    /** The order has settled (done, partly, refused, own way, interrupted). */
    settled: boolean;
    /** The replay's state, when the order has one: `pending` is the only state that keeps the poll going after settle. */
    replay: "pending" | "ready" | "none" | "expired" | null;
    /** Milliseconds since it settled (0 when it has not). */
    sinceSettledMs: number;
};

/**
 * The wait before the next read, or null when the card has nothing left to wait for. `serverNextMs` is the read's own
 * `poll.next_ms` (null: the server says no more reads, undefined: it did not say); the server's word wins except that a
 * settled order whose replay is still being made is always read again for a while, and the client never reads faster than 3 s.
 */
export function orderPollDelay(state: OrderPollState, serverNextMs?: number | null): number | null {
    if (state.settled) {
        if (state.replay === "pending" && state.sinceSettledMs < REPLAY_POLL_WINDOW_MS) return Math.max(REPLAY_POLL_MS, serverNextMs ?? 0);
        return null;
    }
    if (state.sinceOrderMs >= ORDER_POLL_GIVE_UP_MS) return null;
    // 3 s for the first 90 s, 30 s after: the server may ask for longer, never for faster. An order still open is always
    // read again (a "no more reads" for an open order is the server being tidy, not the order being over).
    if (serverNextMs === null) return ORDER_POLL_SLOW_MS;
    const base = state.sinceOrderMs < ORDER_POLL_FAST_WINDOW_MS ? ORDER_POLL_FAST_MS : ORDER_POLL_SLOW_MS;
    return typeof serverNextMs === "number" ? Math.max(base, serverNextMs) : base;
}

/** Back-off after failed reads: 3 s, 6 s, 12 s … up to the slow beat, so an outage is not hammered. */
export function orderRetryDelay(failures: number): number {
    return Math.min(ORDER_POLL_SLOW_MS, ORDER_POLL_FAST_MS * 2 ** Math.max(0, failures - 1));
}
