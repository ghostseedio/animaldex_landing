/**
 * Ark cards on the web's own chat turn (lane WEB-CARDS; CONTRACT-CARDS §1.1, the edge's `_shared/ark-cards/wire.ts`): a
 * turn from a client that lists `ark_card` (kept only for the owner's own thread: never a visitor, a public chat or a call)
 * asks the database ONCE, at `done`, for the cards the turn created: the card of the order it wrote (found by the put's
 * derived request id), the needs strip when the turn judged an order or was about the Ark, the Circle link when it was
 * about the Ark. It calls the same SQL RPC the edge function calls (`ark_cards_for_turn_v1`, service role) rather than
 * building cards here, so the words are the server's, in the person's language, and the two paths never disagree.
 *
 * `{}` without the capability: nothing is asked and `done` is exactly what it was. The database answers `cards: []` while
 * the switch is off for the account; a failure or a slow answer (1.5 s) is no card, never a failed turn.
 */

import {decodeArkCard} from "@/lib/ark-cards/decode";

export const ARK_CARD_VISUAL = "ark_card";
export const ARK_CARDS_PER_TURN = 4;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Whether the request says the client draws cards AND this is the owner's own chat turn (never a call, a hello, or a visitor). */
export function arkCardsWanted(params: {
    advertised: readonly unknown[] | null | undefined;
    ownerTurn: boolean;
    call: boolean;
    greeting: boolean;
    captureId: string | null | undefined;
}): boolean {
    return Array.isArray(params.advertised) && params.advertised.includes(ARK_CARD_VISUAL) && params.ownerTurn && !params.call && !params.greeting && Boolean(params.captureId && UUID.test(params.captureId));
}

export type TurnCardsRpc = (name: string, args: Record<string, unknown>) => PromiseLike<{data: unknown; error: {message: string} | null}>;

export type TurnCardsParams = {
    userId: string;
    captureId: string;
    /** The put's derived request id (`orderRequestId` of the turn's request id), when this turn judged an order. */
    orderRequestId: string | null;
    /** The client's own request id for this message, echoed on the order card so the client can anchor it to the message. */
    turnRequestId: string | null;
    /** The chat's language name ("Spanish"), else the person's app language. */
    languageName: string | null;
    /** An order was judged this turn, or the turn was about the Ark: refresh the needs strip. */
    wantNeeds: boolean;
    /** The turn was about the Ark and no order was judged: offer the Circle link (the database rate-limits it). */
    wantCircleLink: boolean;
    timeoutMs?: number;
};

/** The cards of an `ark_cards_for_turn_v1` answer that this build can decode, as the raw payloads the client will draw; at most 4, one per id. */
export function validTurnCards(data: unknown): unknown[] {
    const row = data && typeof data === "object" && !Array.isArray(data) ? data as Record<string, unknown> : null;
    if (!row || row.ok !== true || !Array.isArray(row.cards)) return [];
    const out: unknown[] = [];
    const seen = new Set<string>();
    for (const card of row.cards) {
        const decoded = decodeArkCard(card);
        if (!decoded || seen.has(decoded.id)) continue;
        seen.add(decoded.id);
        out.push(card);
        if (out.length >= ARK_CARDS_PER_TURN) break;
    }
    return out;
}

/** The valid cards this turn created; [] when there is nothing to add, the gate is off or anything fails. */
export async function loadTurnCards(rpc: TurnCardsRpc, params: TurnCardsParams): Promise<unknown[]> {
    if (!UUID.test(params.captureId)) return [];
    if (!params.orderRequestId && !params.wantNeeds && !params.wantCircleLink) return [];
    try {
        const call = Promise.resolve(rpc("ark_cards_for_turn_v1", {
            p_user: params.userId,
            p_capture: params.captureId,
            p_order_request: params.orderRequestId,
            p_turn_request: params.turnRequestId ? params.turnRequestId.slice(0, 120) : null,
            p_language_name: params.languageName ? params.languageName.slice(0, 40) : null,
            p_want: {needs: params.wantNeeds, circle_link: params.wantCircleLink}
        }));
        const slow = new Promise<null>((resolve) => setTimeout(() => resolve(null), params.timeoutMs ?? 1500));
        const answer = await Promise.race([call, slow]);
        if (!answer || answer.error) {
            if (answer?.error) console.warn("ark_cards_for_turn_v1 failed", answer.error.message);
            return [];
        }
        return validTurnCards(answer.data);
    } catch (error) {
        console.warn("ark cards unavailable", error instanceof Error ? error.message : String(error));
        return [];
    }
}

/** What a `done` event (or the JSON reply) merges in: `{cards}` when there are any, else NOTHING, so a turn with no card serializes as it always did. */
export function cardsExtras(cards: readonly unknown[]): Record<string, unknown> {
    return cards.length > 0 ? {cards: [...cards]} : {};
}
