/**
 * When the stream route starts a turn's model reads. Its own file so the rule can be run by a test: small talk ("hi",
 * "thanks") starts none, whatever is switched on.
 *
 * `kindVerdict` is the read the reply waits for. A plain imperative with Orders on needs none. For a survival person it
 * is then read for a standing plan in `planRead`, beside the reply, which never waits for it.
 */
export type TurnReadStart<T> = {
    /** The turn may be read at all (a typed turn to an animal speaking as itself; the route's own conditions). */
    canRead: boolean;
    smallTalk: boolean;
    /** The words or a chip already say the order (and nothing on screen or mentioned needs the model). */
    skipsRead: boolean;
    chip: boolean;
    /** Whether Orders are on for this account; null: not asked. */
    ordersGate: Promise<boolean> | null;
    /** `survival_talk_v1`: null unless survival_flow and survival_world are on for them. */
    survivalTalk: Promise<unknown>;
    plainReadOn: boolean;
    start: (withOrders: boolean) => Promise<T | null>;
};

export function startTurnReads<T>(turn: TurnReadStart<T>): {kindVerdict: Promise<T | null>; planRead: Promise<T | null> | null} {
    const {ordersGate, start} = turn;
    if (!turn.canRead || turn.smallTalk) return {kindVerdict: Promise.resolve(null), planRead: null};
    const kindVerdict = (turn.skipsRead && ordersGate
        // With Orders off, the read is asked as it always was.
        ? ordersGate.then((on) => (on ? null : start(false)), () => start(false))
        : start(Boolean(ordersGate))
    ).catch(() => null);
    const planRead = turn.skipsRead && !turn.chip && ordersGate && turn.plainReadOn
        ? turn.survivalTalk.then((talk) => (talk ? start(true) : null)).catch(() => null)
        : null;
    return {kindVerdict, planRead};
}
