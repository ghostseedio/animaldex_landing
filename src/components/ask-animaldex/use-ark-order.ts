"use client";

/**
 * Keeps an order card up with its order (lane WEB-CARDS; the web's `ArkOrderStore`, FLOWS 2.1): reads the order every 3 s
 * for 90 s and every 30 s after, only while the card is on screen and the tab is visible; the server's own `poll.next_ms`
 * may ask for longer, never for faster. It stops when the order and its replay are decided, backs off after a failed read,
 * waits for the network when offline, and remembers the last read per order (so a remount, or a reload with no
 * connection, draws the card as it was). A card only moves forward: a read older than what is shown (a lower `seq`) is
 * ignored. It never gives up silently: ten minutes open is "Still on it". While the card shows the beat it is doing now
 * (`order.live`) it stays at 3 s, and a settled order whose outcome photo is being taken is read every 5 s (lane ORDER-EXPERIENCE,
 * ORDER-ETA). `poke` reads at once (after the bell's tap).
 */

import {useCallback, useEffect, useRef, useState} from "react";
import {isNewerOrderCard, mergeOrderCard, orderIsSettled} from "@/lib/ark-cards/order-text";
import {orderPollDelay, orderRetryDelay} from "@/lib/ark-cards/order-poll";
import type {ArkOrderCard} from "@/lib/ark-cards/types";

import type {OrderRead} from "@/lib/ark-cards/reads";

export type OrderNet = "ok" | "offline" | "error";

const CACHE_PREFIX = "ark-order:";
const known = new Map<string, ArkOrderCard>();

const isObject = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === "object" && !Array.isArray(value);

/** Whether a copy kept on the device has the shape of an order card (the copy is the DECODED card; one of another build, or cut off, is no copy). */
export function orderCopyLooksRight(card: unknown, orderId: string): card is ArkOrderCard {
    if (!isObject(card) || card.variant !== "order" || typeof card.state !== "string" || typeof card.title !== "string" || typeof card.seq !== "number") return false;
    if (!isObject(card.order) || card.order.orderId !== orderId || !isObject(card.animal) || typeof card.animal.name !== "string" || !Array.isArray(card.actions)) return false;
    if (card.track !== null && !Array.isArray(card.track)) return false;
    const result = card.result;
    if (result === null || result === undefined) return card.state !== "result";
    return isObject(result) && typeof result.outcome === "string" && typeof result.outcomeLabel === "string" && Array.isArray(result.beats) && Array.isArray(result.actions);
}

/** The last read of an order, from this page or (a reload, no connection) the device. */
export function cachedOrder(orderId: string): ArkOrderCard | null {
    const here = known.get(orderId);
    if (here) return here;
    try {
        const raw = window.localStorage.getItem(`${CACHE_PREFIX}${orderId}`);
        if (!raw) return null;
        const card: unknown = JSON.parse(raw);
        return orderCopyLooksRight(card, orderId) ? card : null;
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
}): {card: ArkOrderCard; net: OrderNet; retry: () => void; poke: () => void} {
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
    /** Reads again at once (set while the watch runs). */
    const wakeNow = useRef<(() => void) | null>(null);
    const poke = useCallback(() => wakeNow.current?.(), []);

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
                live: current.state === "on_it" && Boolean(current.order.live),
                photo: current.result?.photo?.state ?? null,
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
            void read(latest.current).then((result) => {
                if (cancelled) return;
                if (!result) {
                    fail();
                    return;
                }
                failures.current = 0;
                setNet("ok");
                if (isNewerOrderCard(latest.current, result.card)) {
                    const merged = mergeOrderCard(latest.current, result.card);
                    remember(merged);
                    latest.current = merged;
                    setCard(merged);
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
        wakeNow.current = wake;
        const onVisible = () => {
            if (!document.hidden) wake();
        };
        const onOffline = () => setNet("offline");
        document.addEventListener("visibilitychange", onVisible);
        window.addEventListener("online", wake);
        window.addEventListener("offline", onOffline);
        return () => {
            cancelled = true;
            wakeNow.current = null;
            if (timer) clearTimeout(timer);
            document.removeEventListener("visibilitychange", onVisible);
            window.removeEventListener("online", wake);
            window.removeEventListener("offline", onOffline);
        };
    }, [read, active, tick, now]);

    return {card, net, retry, poke};
}
