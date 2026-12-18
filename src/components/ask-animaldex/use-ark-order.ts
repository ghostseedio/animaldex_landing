"use client";

/**
 * Keeps an order card up with its order (lane WEB-CARDS; the web's `ArkOrderStore`, FLOWS 2.1): reads the order every 3 s
 * for 90 s and every 30 s after, only while the card is on screen and the tab is visible; the server's own `poll.next_ms`
 * may ask for longer, never for faster. It stops when the order and its replay are decided, backs off after a failed read,
 * waits for the network when offline, and remembers the last read per order (so a remount, or a reload with no
 * connection, draws the card as it was). A card only moves forward: a read older than what is shown (a lower `seq`) is
 * ignored. It never gives up silently: ten minutes open is "Still on it".
 */

import {useCallback, useEffect, useRef, useState} from "react";
import {orderIsSettled} from "@/lib/ark-cards/order-text";
import {orderPollDelay, orderRetryDelay} from "@/lib/ark-cards/order-poll";
import type {ArkOrderCard} from "@/lib/ark-cards/types";

/** One read of an order: its newest card and the server's wait (a number of ms, null: no more reads, undefined: not said). */
export type OrderReadResult = {card: ArkOrderCard; nextMs: number | null | undefined};
export type OrderRead = (orderId: string) => Promise<OrderReadResult | null>;
export type OrderNet = "ok" | "offline" | "error";

const CACHE_PREFIX = "ark-order:";
const known = new Map<string, ArkOrderCard>();

/** The last read of an order, from this page or (a reload, no connection) the device. */
export function cachedOrder(orderId: string): ArkOrderCard | null {
    const here = known.get(orderId);
    if (here) return here;
    try {
        const raw = window.localStorage.getItem(`${CACHE_PREFIX}${orderId}`);
        if (!raw) return null;
        const card = JSON.parse(raw) as ArkOrderCard;
        return card && card.variant === "order" && card.order?.orderId === orderId ? card : null;
    } catch {
        return null;
    }
}

function remember(card: ArkOrderCard): void {
    known.set(card.order.orderId, card);
    try {
        window.localStorage.setItem(`${CACHE_PREFIX}${card.order.orderId}`, JSON.stringify(card));
    } catch {
        // Private mode or a full store: this page's copy is enough.
    }
}

/** Whether `next` is newer than `shown` (a higher seq; the same seq replaces only to move forward in state). */
export function isNewerOrderCard(shown: ArkOrderCard, next: ArkOrderCard): boolean {
    if (next.seq !== shown.seq) return next.seq > shown.seq;
    if (orderIsSettled(shown) && !orderIsSettled(next)) return false;
    return true;
}

/** True while the element is on screen (or where there is no observer: always). */
export function useOnScreen(ref: React.RefObject<Element>): boolean {
    const [visible, setVisible] = useState(true);
    useEffect(() => {
        const element = ref.current;
        if (!element || typeof IntersectionObserver === "undefined") return undefined;
        const observer = new IntersectionObserver((entries) => {
            for (const entry of entries) setVisible(entry.isIntersecting);
        }, {rootMargin: "120px"});
        observer.observe(element);
        return () => observer.disconnect();
    }, [ref]);
    return visible;
}

export function useArkOrder({initial, read, active, now = Date.now}: {
    initial: ArkOrderCard;
    read: OrderRead | null;
    /** The card is on screen. */
    active: boolean;
    now?: () => number;
}): {card: ArkOrderCard; net: OrderNet; retry: () => void} {
    const [card, setCard] = useState<ArkOrderCard>(() => {
        const last = typeof window === "undefined" ? null : cachedOrder(initial.order.orderId);
        return last && isNewerOrderCard(initial, last) ? last : initial;
    });
    const [net, setNet] = useState<OrderNet>("ok");
    const [tick, setTick] = useState(0);
    const failures = useRef(0);
    const seenAt = useRef<number>(now());
    const settledAt = useRef<number | null>(null);
    const latest = useRef(card);
    latest.current = card;

    const retry = useCallback(() => {
        failures.current = 0;
        setTick((n) => n + 1);
    }, []);

    useEffect(() => {
        if (!read || !active) return undefined;
        let cancelled = false;
        let timer: ReturnType<typeof setTimeout> | null = null;

        const schedule = (delay: number | null) => {
            if (cancelled || delay === null) return;
            timer = setTimeout(run, delay);
        };

        const sinceOrder = () => {
            const started = Date.parse(latest.current.order.createdAt ?? latest.current.order.startedAt ?? "");
            return Math.max(0, now() - (Number.isFinite(started) ? started : seenAt.current));
        };

        const pollState = () => {
            const current = latest.current;
            const settled = orderIsSettled(current);
            if (settled && settledAt.current === null) settledAt.current = now();
            return {
                sinceOrderMs: sinceOrder(),
                settled,
                replay: current.result?.replay?.state ?? null,
                sinceSettledMs: settled && settledAt.current !== null ? now() - settledAt.current : 0
            };
        };

        const fail = () => {
            if (cancelled) return;
            failures.current += 1;
            if (failures.current >= 2) setNet("error");
            schedule(orderRetryDelay(failures.current));
        };

        const run = () => {
            if (cancelled) return;
            if (typeof document !== "undefined" && document.hidden) return; // resumed by `visibilitychange`
            if (typeof navigator !== "undefined" && navigator.onLine === false) {
                setNet("offline");
                return; // resumed by `online`
            }
            void read(latest.current.order.orderId).then((result) => {
                if (cancelled) return;
                if (!result) {
                    fail();
                    return;
                }
                failures.current = 0;
                setNet("ok");
                if (isNewerOrderCard(latest.current, result.card)) {
                    remember(result.card);
                    latest.current = result.card;
                    setCard(result.card);
                }
                schedule(orderPollDelay(pollState(), result.nextMs));
            }, fail);
        };

        // A settled order with its replay decided needs no read at all.
        const first = orderPollDelay(pollState());
        if (first === null && orderIsSettled(latest.current)) return undefined;
        schedule(first ?? 0);

        const wake = () => {
            if (timer) clearTimeout(timer);
            run();
        };
        const onVisible = () => {
            if (!document.hidden) wake();
        };
        const onOffline = () => setNet("offline");
        document.addEventListener("visibilitychange", onVisible);
        window.addEventListener("online", wake);
        window.addEventListener("offline", onOffline);
        return () => {
            cancelled = true;
            if (timer) clearTimeout(timer);
            document.removeEventListener("visibilitychange", onVisible);
            window.removeEventListener("online", wake);
            window.removeEventListener("offline", onOffline);
        };
    }, [read, active, tick, now]);

    return {card, net, retry};
}
