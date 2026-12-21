"use client";

/**
 * The reads behind the 3.6 surfaces that are not thread cards (lane WEB-CARDS; CONTRACT-CARDS §1.2): the needs strip, the
 * Circle, the return stack. Each reads through the signed-in person's own RPC (`lib/ark-cards/reads.ts`) in the reader's
 * language, only while its switch is on and only for the owner's own animal; a "hidden" answer (switch off, not aboard, not
 * theirs, under 13) draws nothing; a failed read keeps the last copy (the device's, marked as saved) and never blocks the
 * chat. The newest read wins (`seq` is the server's epoch seconds for these read-only cards). Chat chunk only.
 */

import {useCallback, useEffect, useMemo, useRef, useState} from "react";
import {useAppFeatureFlag} from "@/components/use-app-feature-flag";
import {browserCardRpc, markReturnStackSeen, readCircle, readNeeds, readReturnStack, type CardRpc} from "@/lib/ark-cards/reads";
import {readSeenIds, recordShown, RETURN_SEEN_EVENT, stackForAll, stackForChat} from "@/lib/ark-cards/return-stack";
import type {ArkCircleCard, ArkNeedsCard, ArkReturnStackCard, ArkStackItem} from "@/lib/ark-cards/types";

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

/** How long a read of the return stack is shared: the chat and the drawer both ask when the person opens things in quick succession. */
const STACK_SHARE_MS = 30_000;
let stackRead: {locale: string; at: number; promise: Promise<Awaited<ReturnType<typeof readReturnStack>>>} | null = null;

/** One read of `ark_return_stack_v1` for the page, shared for 30 s; a read that did not work is not kept. */
function readStackShared(locale: string): Promise<Awaited<ReturnType<typeof readReturnStack>>> {
    if (stackRead && stackRead.locale === locale && Date.now() - stackRead.at < STACK_SHARE_MS) return stackRead.promise;
    const promise = rpc().then(async (call): Promise<Awaited<ReturnType<typeof readReturnStack>>> => {
        if (!call) return {state: "error"};
        const answer = await readReturnStack(call, locale).catch((): Awaited<ReturnType<typeof readReturnStack>> => ({state: "error"}));
        if (answer.state !== "ok" && stackRead?.promise === promise) stackRead = null;
        return answer;
    });
    stackRead = {locale, at: Date.now(), promise};
    return promise;
}

/** The ids of the items seen on this device, kept level with the other place that marks them (the chat and the drawer). */
function useReturnSeenIds(): string[] {
    const [ids, setIds] = useState<string[]>(() => (typeof window === "undefined" ? [] : readSeenIds(window.localStorage)));
    useEffect(() => {
        const sync = () => setIds(readSeenIds(window.localStorage));
        sync();
        window.addEventListener(RETURN_SEEN_EVENT, sync);
        window.addEventListener("storage", sync);
        return () => {
            window.removeEventListener(RETURN_SEEN_EVENT, sync);
            window.removeEventListener("storage", sync);
        };
    }, []);
    return ids;
}

/** A stack was finished or dismissed: its items are seen on this device, and the server hears of it only when nothing of its card is left unseen. */
function recordStackShown(server: ArkReturnStackCard | null, shown: readonly ArkStackItem[]): void {
    const report = recordShown(server, shown, window.localStorage);
    window.dispatchEvent(new Event(RETURN_SEEN_EVENT));
    if (!report.tellServer) return;
    stackRead = null;
    void rpc().then((call) => (call ? markReturnStackSeen(call) : undefined));
}

/**
 * The return stack in an animal's chat: asked once when the owner's chat opens; only THIS animal's items that were not seen on this device
 * (`stackForChat`); nothing to show (or a slow answer): nothing, the chat is never delayed. The stack that opened is kept as it was while it
 * is read (finishing it marks its items seen, which must not take its closing card away).
 */
export function useArkReturnStack({locale, enabled, captureId}: {locale: string; enabled: boolean; captureId: string | null}): {
    card: ArkReturnStackCard | null;
    seen: () => void;
    dismiss: () => void;
} {
    const cardsOn = useAppFeatureFlag("ark_cards", false, enabled);
    const stackOn = useAppFeatureFlag("ark_return_stack", false, enabled);
    const on = enabled && cardsOn && stackOn && Boolean(captureId);
    const [server, setServer] = useState<ArkReturnStackCard | null>(null);
    const [shown, setShown] = useState<ArkReturnStackCard | null>(null);
    const asked = useRef(false);

    useEffect(() => {
        if (!on || asked.current) return undefined;
        asked.current = true;
        let cancelled = false;
        const slow = setTimeout(() => {
            cancelled = true;
        }, RETURN_STACK_WAIT_MS);
        void readStackShared(locale).then((answer) => {
            clearTimeout(slow);
            if (cancelled) return;
            if (answer.state === "ok" && answer.card) {
                setServer(answer.card);
                setShown(stackForChat(answer.card, captureId, readSeenIds(window.localStorage)));
            }
        });
        return () => {
            cancelled = true;
            clearTimeout(slow);
            asked.current = false;
        };
    }, [on, locale, captureId]);

    const seen = useCallback(() => {
        if (shown) recordStackShown(server, shown.items);
    }, [server, shown]);
    const dismiss = useCallback(() => setShown(null), []);
    return {card: on ? shown : null, seen, dismiss};
}

/**
 * The chat drawer's "While you were away": every animal's items not yet seen on this device, read when the drawer opens. Null while there are
 * none (the row is not drawn). `seen` marks the stack the person was shown (all of it, when it is finished or dismissed).
 */
export function useArkReturnAway({locale, enabled}: {locale: string; enabled: boolean}): {
    card: ArkReturnStackCard | null;
    seen: (shown: ArkReturnStackCard) => void;
} {
    const cardsOn = useAppFeatureFlag("ark_cards", false, enabled);
    const stackOn = useAppFeatureFlag("ark_return_stack", false, enabled);
    const on = enabled && cardsOn && stackOn;
    const [server, setServer] = useState<ArkReturnStackCard | null>(null);
    const seenIds = useReturnSeenIds();

    useEffect(() => {
        if (!on) return undefined;
        let cancelled = false;
        void readStackShared(locale).then((answer) => {
            if (!cancelled && answer.state === "ok") setServer(answer.card);
        });
        return () => {
            cancelled = true;
        };
    }, [on, locale]);

    const card = useMemo(() => (on ? stackForAll(server, seenIds) : null), [on, server, seenIds]);
    const seen = useCallback((shown: ArkReturnStackCard) => recordStackShown(server, shown.items), [server]);
    return {card, seen};
}
