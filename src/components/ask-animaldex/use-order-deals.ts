"use client";

/**
 * The deals on the order cards (lane ORDER-EXPERIENCE; iOS `ArkOrderDealStore`): which refused or tired cards the person said
 * "OK, deal" to, kept on this device for a day (`ark.order.deals.v1`), and every order card this page has drawn, so a card knows
 * when the first step of its deal has settled (the logic is pure: `lib/ark-cards/order-deals.ts`). Chat chunk only.
 */

import {useCallback, useEffect, useSyncExternalStore} from "react";
import {
    agreeDeal,
    DEAL_STORAGE_KEY,
    dealStatus,
    finishDeal,
    followUpFor,
    loadDeals,
    type DealMap,
    type DealStatus,
    type StoredDeal
} from "@/lib/ark-cards/order-deals";
import type {ArkOrderCard, ArkOrderDeal} from "@/lib/ark-cards/types";

/** Every order card this page has drawn, by card id: what "the first step has settled" is read from. */
const cards = new Map<string, ArkOrderCard>();
let deals: DealMap | null = null;
let version = 0;
const listeners = new Set<() => void>();

function emit(): void {
    version += 1;
    for (const listener of listeners) listener();
}

function current(): DealMap {
    if (deals === null) {
        try {
            deals = typeof window === "undefined" ? {} : loadDeals(window.localStorage.getItem(DEAL_STORAGE_KEY), Date.now());
        } catch {
            deals = {};
        }
    }
    return deals;
}

function save(next: DealMap): void {
    deals = next;
    try {
        window.localStorage.setItem(DEAL_STORAGE_KEY, JSON.stringify(next));
    } catch {
        // A full or private store: this page's copy is enough.
    }
    emit();
}

/** Remembers a card the page drew (a newer or equal `seq` replaces); wakes the cards only while a deal is open. */
export function noteOrderCard(card: ArkOrderCard): void {
    const known = cards.get(card.id);
    if (known && known.seq > card.seq) return;
    cards.set(card.id, card);
    if (Object.values(current()).some((deal) => !deal.done)) emit();
}

function subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
}

export type OrderDeals = {
    /** What this card's own deal shows (a card with no deal never reads it). */
    status: DealStatus;
    /** The second step of an earlier deal whose first step is this card, when it went well and it is still to send. */
    followUp: {cardId: string; deal: StoredDeal} | null;
    agree: (deal: ArkOrderDeal) => void;
    finish: (cardId: string) => void;
};

export function useOrderDeals(card: ArkOrderCard): OrderDeals {
    useSyncExternalStore(subscribe, () => version, () => 0);
    useEffect(() => {
        noteOrderCard(card);
    }, [card]);
    const all = current();
    const agree = useCallback((deal: ArkOrderDeal) => {
        save(agreeDeal(current(), card.id, deal, card.animal.captureId, Date.now()));
    }, [card.id, card.animal.captureId]);
    const finish = useCallback((cardId: string) => {
        save(finishDeal(current(), cardId));
    }, []);
    return {
        status: dealStatus(all, card.id, cards.values()),
        followUp: followUpFor(all, card),
        agree,
        finish
    };
}
