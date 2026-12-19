/**
 * Deals on the order card (lane ORDER-EXPERIENCE; iOS `ArkOrderDealStore`), pure. A refusal for a real need (a hunter near,
 * hungry, tired) or a tired partial ends with the animal's proposal and an "OK, deal" button. One tap sends `first` (the need:
 * "Go and eat something first") as the person's own message. Once an order of the same animal made after that tap has settled
 * done, partly or its own way, the card offers `then` (the original words) as the next tap, on the deal's own card and on the
 * first step's card. Both go through the same judge and caps as any order, and a deal is never made for an @mention order (the
 * server sends none). A deal agreed here is kept on this device for a day, then forgotten: the moment has passed.
 */

import type {ArkOrderCard, ArkOrderDeal} from "@/lib/ark-cards/types";

export const DEAL_STORAGE_KEY = "ark.order.deals.v1";
/** A deal older than this is forgotten. */
export const DEAL_MAX_AGE_MS = 86_400_000;
/** The first step's card is the first order of the same animal made after "OK, deal", within this long. */
export const DEAL_FOLLOW_UP_WITHIN_MS = 600_000;
/** An order made a little before the tap still counts (the tap sends a message that becomes the order a moment later). */
export const DEAL_BEFORE_SLACK_MS = 10_000;

export type StoredDeal = {then: string; thenLabel: string; captureId: string | null; agreedAt: number; done: boolean};
export type DealMap = Record<string, StoredDeal>;

/** What the deal's own card shows: the offer, the quiet "agreed" mark while the first step runs, the second step's button, or nothing more. */
export type DealStatus = "offer" | "agreed" | "then" | "done";

const isRecord = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === "object" && !Array.isArray(value);

/** The deals kept on the device, read leniently; any older than a day (or of a shape this build does not know) are dropped. */
export function loadDeals(raw: string | null | undefined, now: number): DealMap {
    if (!raw) return {};
    let parsed: unknown;
    try {
        parsed = JSON.parse(raw);
    } catch {
        return {};
    }
    if (!isRecord(parsed)) return {};
    const out: DealMap = {};
    for (const [cardId, value] of Object.entries(parsed)) {
        if (!isRecord(value)) continue;
        const {then, thenLabel, captureId, agreedAt, done} = value;
        if (typeof then !== "string" || !then || typeof agreedAt !== "number" || !Number.isFinite(agreedAt)) continue;
        if (now - agreedAt >= DEAL_MAX_AGE_MS) continue;
        out[cardId] = {then, thenLabel: typeof thenLabel === "string" && thenLabel ? thenLabel : then, captureId: typeof captureId === "string" ? captureId : null, agreedAt, done: done === true};
    }
    return out;
}

/** "OK, deal": the deal is agreed for the refused card (keyed by its card id). */
export function agreeDeal(deals: DealMap, cardId: string, deal: Pick<ArkOrderDeal, "then" | "thenLabel">, captureId: string | null, now: number): DealMap {
    return {...deals, [cardId]: {then: deal.then, thenLabel: deal.thenLabel, captureId, agreedAt: now, done: false}};
}

/** The second step was sent (or offered and taken): the deal is over. */
export function finishDeal(deals: DealMap, cardId: string): DealMap {
    const known = deals[cardId];
    return known ? {...deals, [cardId]: {...known, done: true}} : deals;
}

const WENT_WELL = new Set(["done", "partly", "own_way"]);

/** Settled done, partly or its own way: the first step went well enough for the second. */
function wentWell(card: ArkOrderCard): boolean {
    return card.state === "result" && card.result !== null && WENT_WELL.has(card.result.outcome);
}

function createdMs(card: ArkOrderCard): number | null {
    const at = Date.parse(card.order.createdAt ?? "");
    return Number.isFinite(at) ? at : null;
}

/** The first step is done: an order of the same animal, made after the deal, has settled as done, partly or its own way. */
export function firstStepDone(deals: DealMap, cardId: string, cards: Iterable<ArkOrderCard>): boolean {
    const deal = deals[cardId];
    if (!deal || deal.done) return false;
    for (const card of cards) {
        if (card.id === cardId || !wentWell(card) || card.animal.captureId !== deal.captureId) continue;
        const created = createdMs(card);
        if (created !== null && created >= deal.agreedAt - DEAL_BEFORE_SLACK_MS) return true;
    }
    return false;
}

/**
 * The deal whose first step is this card (the first order of the same animal made after "OK, deal", within 10 minutes), when
 * that step went well and the second step is still to send: the card then offers it right there, where the person is looking.
 */
export function followUpFor(deals: DealMap, card: ArkOrderCard): {cardId: string; deal: StoredDeal} | null {
    if (!wentWell(card)) return null;
    const created = createdMs(card);
    if (created === null) return null;
    let best: {cardId: string; deal: StoredDeal} | null = null;
    for (const [cardId, deal] of Object.entries(deals)) {
        if (cardId === card.id || deal.done || deal.captureId !== card.animal.captureId) continue;
        if (created < deal.agreedAt - DEAL_BEFORE_SLACK_MS || created - deal.agreedAt >= DEAL_FOLLOW_UP_WITHIN_MS) continue;
        if (!best || best.deal.agreedAt < deal.agreedAt) best = {cardId, deal};
    }
    return best;
}

/** What the deal's own card shows now. */
export function dealStatus(deals: DealMap, cardId: string, cards: Iterable<ArkOrderCard>): DealStatus {
    const agreed = deals[cardId];
    if (!agreed) return "offer";
    if (agreed.done) return "done";
    return firstStepDone(deals, cardId, cards) ? "then" : "agreed";
}
