/**
 * The order card's logic and the few sentences the client adds, pure (lane WEB-CARDS). The card's words are the
 * server's (title, status line, outcome, reason, hint, account, step names); the client adds the time ("started 2 min.
 * ago"), "Still on it" when the Ark has been silent for ten minutes, and the beat list that stands in for a replay that is
 * not there. Nothing here invents an event (real data only) or looks ahead (decision 389).
 */

import {arkMomentAgo} from "@/lib/ark-moments";
import {ORDER_STILL_ON_IT_MS} from "@/lib/ark-cards/order-poll";
import {fillCardWords, type ArkCardWords} from "@/lib/ark-cards/words";
import type {ArkBeat, ArkMarker, ArkOrderCard} from "@/lib/ark-cards/types";

export type OrderStep = 1 | 2 | 3;

export function orderIsSettled(card: Pick<ArkOrderCard, "state">): boolean {
    return card.state === "result";
}

/** Refused and cannot are judged at once: there is no track to follow, only the answer. */
export function orderIsRefusal(card: Pick<ArkOrderCard, "result">): boolean {
    return card.result?.outcome === "refused" || card.result?.outcome === "cannot";
}

/** The track's step: 1 sent, 2 on it (also while waiting for the Ark's next turn), 3 done. */
export function orderStep(card: Pick<ArkOrderCard, "state">): OrderStep {
    return card.state === "result" ? 3 : card.state === "sent" || card.state === "waiting" ? 1 : 2;
}

/** "Partly done · dizzy": the outcome in the server's words, with the reason when there is one. */
export function outcomeLine(card: Pick<ArkOrderCard, "result">): string | null {
    const result = card.result;
    if (!result) return null;
    return result.reason ? `${result.outcomeLabel} · ${result.reason.label}` : result.outcomeLabel;
}

/** "started 2 min. ago" from the order's own time, or null without one. */
export function startedLine(card: Pick<ArkOrderCard, "order">, words: ArkCardWords, locale: string, now: number): string | null {
    const age = arkMomentAgo(card.order.startedAt, locale, now);
    return age ? fillCardWords(words.track.started, {age}) : null;
}

/** The order has been open for ten minutes with no word from the Ark. */
export function orderIsStillOnIt(card: Pick<ArkOrderCard, "state" | "order">, now: number): boolean {
    if (card.state === "result") return false;
    const from = Date.parse(card.order.startedAt ?? card.order.createdAt ?? "");
    return Number.isFinite(from) && now - from >= ORDER_STILL_ON_IT_MS;
}

/** The status line to show: the server's, or "Still on it" once it is that late and the server's line is still the bare start. */
export function orderStatusLine(card: ArkOrderCard, words: ArkCardWords, now: number): string | null {
    if (card.state === "waiting") return card.statusLine;
    if (orderIsStillOnIt(card, now)) return words.track.stillOnIt;
    return card.statusLine;
}

/** "0:04" for 4 seconds, "1:05" for 65. */
export function clock(ms: number): string {
    const total = Math.max(0, Math.round(ms / 1000));
    return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

/** "0:00 set off · 0:04 heard a crow · 0:09 ran": the beats as one line (an order with no replay). */
export function beatsLine(beats: readonly ArkBeat[]): string {
    return beats.map((beat) => `${clock(beat.tMs)} ${beat.text}`).join(" · ");
}

/** The beats worth showing in a list: the first, the last and the marked ones, at most 6. */
export function listedBeats(beats: readonly ArkBeat[]): ArkBeat[] {
    return beats.slice(0, 6);
}

/** The timeline markers a replay has (a warning, an escape, a catch), at most 4, earliest first. */
export function markedMoments(markers: readonly ArkMarker[]): ArkMarker[] {
    return [...markers].filter((marker) => marker.kind !== "other").sort((a, b) => a.tMs - b.tMs).slice(0, 4);
}

/** The card's screen-reader summary: the server's `a11y` (it says the order, where it stands, how it went), else built. */
export function orderSummary(card: ArkOrderCard): string {
    if (card.a11y) return card.a11y;
    return [card.title, orderIsSettled(card) ? outcomeLine(card) : card.statusLine, card.result?.account].filter(Boolean).join(". ");
}

/** Whether `next` replaces `shown`: a lower `seq` is a stale copy and is dropped; the same or a higher one replaces (CONTRACT-CARDS §0.3). */
export function isNewerOrderCard(shown: ArkOrderCard, next: ArkOrderCard): boolean {
    if (next.seq !== shown.seq) return next.seq > shown.seq;
    return !(orderIsSettled(shown) && !orderIsSettled(next));
}

/** The card to keep when `next` replaces `shown`: never overwrite a stored `turn_request_id` with a null one (§4.3). */
export function mergeOrderCard(shown: ArkOrderCard, next: ArkOrderCard): ArkOrderCard {
    if (next.order.turnRequestId === null && shown.order.turnRequestId !== null) {
        return {...next, order: {...next.order, turnRequestId: shown.order.turnRequestId}};
    }
    return next;
}
