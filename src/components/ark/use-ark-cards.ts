"use client";

/**
 * The reads behind the 3.6 surfaces that are not thread cards (lane WEB-CARDS; CONTRACT-CARDS §1.2): the needs strip, the
 * Circle, the return stack. Each reads through the signed-in person's own RPC (`lib/ark-cards/reads.ts`) in the reader's
 * language, only while its switch is on and only for the owner's own animal; a "hidden" answer (switch off, not aboard, not
 * theirs, under 13) draws nothing; a failed read keeps the last copy (the device's, marked as saved) and never blocks the
 * chat. The newest read wins (`seq` is the server's epoch seconds for these read-only cards). Chat chunk only.
 */

import {useCallback, useEffect, useRef, useState} from "react";
import {useAppFeatureFlag} from "@/components/use-app-feature-flag";
import {browserCardRpc, markReturnStackSeen, readCircle, readNeeds, readReturnStack, type CardRpc} from "@/lib/ark-cards/reads";
import type {ArkCircleCard, ArkNeedsCard, ArkReturnStackCard} from "@/lib/ark-cards/types";

/** Never delay the chat: the return stack is waited for this long, then drawn nothing. */
export const RETURN_STACK_WAIT_MS = 1_000;
/** The needs strip is read again when the tab comes back after this long. */
export const NEEDS_REFRESH_MS = 120_000;

const isObject = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const isText = (value: unknown): boolean => typeof value === "string";

/** Whether a copy kept on the device has the shape of the card it stands for (the copy is the DECODED card, as this build kept it). */
function copyLooksRight(card: unknown, variant: "needs" | "circle"): boolean {
    if (!isObject(card) || card.variant !== variant || !isText(card.id) || !isObject(card.animal) || !isText(card.animal.name) || !Array.isArray(card.actions)) return false;
    if (variant === "needs") {
        return Array.isArray(card.items) && card.items.every((item) => isObject(item) && isText(item.key) && isText(item.label) && isText(item.word) && isText(item.a11y));
    }
    return Array.isArray(card.bands) && card.bands.every((band) => isObject(band) && isText(band.key) && Array.isArray(band.entries) && band.entries.every((entry) => isObject(entry) && isObject(entry.other) && isText(entry.other.name) && Array.isArray(entry.lines) && Array.isArray(entry.actions)));
}

/**
 * The device's last copy of a card. A copy kept by another build, or cut off, that does not have the card's shape is no copy
 * (the components would throw on it while drawing).
 */
function cached<V extends "needs" | "circle">(key: string, variant: V): Extract<ArkNeedsCard | ArkCircleCard, {variant: V}> | null {
    try {
        const raw = window.localStorage.getItem(key);
        const card: unknown = raw ? JSON.parse(raw) : null;
        return copyLooksRight(card, variant) ? card as Extract<ArkNeedsCard | ArkCircleCard, {variant: V}> : null;
    } catch {
        return null;
    }
}

function keep(key: string, value: unknown): void {
    try {
        window.localStorage.setItem(key, JSON.stringify(value));
    } catch {
        // A full or private store: this page's copy is enough.
    }
}

let rpcPending: Promise<CardRpc | null> | null = null;
/** The browser's RPC, once per page. */
function rpc(): Promise<CardRpc | null> {
    // A client that cannot be made (a chunk that failed to load) is "no RPC", never a rejection the hooks would carry.
    rpcPending ??= browserCardRpc().catch(() => null);
    return rpcPending;
}

/** The needs strip: read on open, again when the tab returns after a while, and replaced by a newer card a turn brought. */
export function useArkNeeds({captureId, locale, enabled, pushed}: {
    captureId: string | null;
    locale: string;
    /** The person's own animal's chat. */
    enabled: boolean;
    /** The newest `needs` card a reply brought (`done.cards`); it replaces the strip when it is newer. */
    pushed: ArkNeedsCard | null;
}): {card: ArkNeedsCard | null; stale: boolean} {
    const cardsOn = useAppFeatureFlag("ark_cards", false, enabled);
    const needsOn = useAppFeatureFlag("ark_needs_ui", false, enabled);
    const on = enabled && cardsOn && needsOn && Boolean(captureId);
    const key = captureId ? `ark-needs:${captureId}` : null;
    const [card, setCard] = useState<ArkNeedsCard | null>(null);
    const [stale, setStale] = useState(false);
    const readAt = useRef(0);

    const read = useCallback(async () => {
        if (!captureId || !key) return;
        const call = await rpc();
        if (!call) return;
        const answer = await readNeeds(call, captureId, locale).catch((): Awaited<ReturnType<typeof readNeeds>> => ({state: "error"}));
        readAt.current = Date.now();
        if (answer.state === "ok" && answer.card) {
            setCard((now) => (now && now.seq > answer.card!.seq ? now : answer.card));
            setStale(false);
            keep(key, answer.card);
        } else if (answer.state === "hidden") {
            setCard(null);
            setStale(false);
        } else {
            // A failed read keeps what there was, marked as the last known.
            setStale(true);
        }
    }, [captureId, key, locale]);

    useEffect(() => {
        if (!on || !key) {
            setCard(null);
            return undefined;
        }
        const last = cached(key, "needs");
        if (last) {
            setCard(last);
            setStale(true);
        }
        void read();
        const onVisible = () => {
            if (!document.hidden && Date.now() - readAt.current > NEEDS_REFRESH_MS) void read();
        };
        document.addEventListener("visibilitychange", onVisible);
        return () => document.removeEventListener("visibilitychange", onVisible);
    }, [on, key, read]);

    useEffect(() => {
        if (!on || !pushed) return;
        setCard((now) => (now && now.seq > pushed.seq ? now : pushed));
        setStale(false);
        if (key) keep(key, pushed);
    }, [on, pushed, key]);

    return {card: on ? card : null, stale};
}

/** The Circle: read when it is opened (not before), the last copy kept for offline ("Saved copy"). */
export function useArkCircle({captureId, locale, open}: {captureId: string | null; locale: string; open: boolean}): {
    card: ArkCircleCard | null;
    load: "loading" | "ok" | "error";
    saved: boolean;
    /** The Circle is on for this person (switch on, aboard, theirs). False: draw no entry point. */
    available: boolean;
    reload: () => void;
} {
    const cardsOn = useAppFeatureFlag("ark_cards", false, Boolean(captureId));
    const circleOn = useAppFeatureFlag("ark_circle", false, Boolean(captureId));
    const on = cardsOn && circleOn && Boolean(captureId);
    const key = captureId ? `ark-circle:${captureId}` : null;
    const [card, setCard] = useState<ArkCircleCard | null>(null);
    const [load, setLoad] = useState<"loading" | "ok" | "error">("loading");
    const [saved, setSaved] = useState(false);
    const [hidden, setHidden] = useState(false);
    const [tick, setTick] = useState(0);

    useEffect(() => {
        if (!on || !open || !captureId || !key) return undefined;
        let cancelled = false;
        const last = cached(key, "circle");
        if (last) {
            setCard(last);
            setSaved(true);
            setLoad("ok");
        } else {
            setLoad("loading");
        }
        void rpc().then(async (call) => {
            if (cancelled) return;
            if (!call) {
                setLoad((now) => (now === "loading" ? "error" : now));
                return;
            }
            const answer = await readCircle(call, captureId, locale).catch((): Awaited<ReturnType<typeof readCircle>> => ({state: "error"}));
            if (cancelled) return;
            if (answer.state === "ok" && answer.card) {
                setCard(answer.card);
                setSaved(false);
                setLoad("ok");
                setHidden(false);
                keep(key, answer.card);
            } else if (answer.state === "hidden") {
                setHidden(true);
                setCard(null);
            } else {
                setLoad((now) => (now === "loading" ? "error" : now));
            }
        });
        return () => {
            cancelled = true;
        };
    }, [on, open, captureId, key, locale, tick]);

    return {card, load, saved, available: on && !hidden, reload: () => setTick((n) => n + 1)};
}

/** The return stack: asked once when the owner's chat opens; nothing to show (or a slow answer): nothing, the chat is never delayed. */
export function useArkReturnStack({locale, enabled}: {locale: string; enabled: boolean}): {
    card: ArkReturnStackCard | null;
    seen: () => void;
    dismiss: () => void;
} {
    const cardsOn = useAppFeatureFlag("ark_cards", false, enabled);
    const stackOn = useAppFeatureFlag("ark_return_stack", false, enabled);
    const on = enabled && cardsOn && stackOn;
    const [card, setCard] = useState<ArkReturnStackCard | null>(null);
    const asked = useRef(false);

    useEffect(() => {
        if (!on || asked.current) return undefined;
        asked.current = true;
        let cancelled = false;
        const slow = setTimeout(() => {
            cancelled = true;
        }, RETURN_STACK_WAIT_MS);
        void rpc().then(async (call) => {
            if (!call || cancelled) return;
            const answer = await readReturnStack(call, locale).catch((): Awaited<ReturnType<typeof readReturnStack>> => ({state: "error"}));
            clearTimeout(slow);
            if (cancelled) return;
            if (answer.state === "ok" && answer.card) setCard(answer.card);
        });
        return () => {
            cancelled = true;
            clearTimeout(slow);
            asked.current = false;
        };
    }, [on, locale]);

    const seen = useCallback(() => {
        void rpc().then((call) => (call ? markReturnStackSeen(call) : undefined));
    }, []);
    const dismiss = useCallback(() => setCard(null), []);
    return {card: on ? card : null, seen, dismiss};
}
