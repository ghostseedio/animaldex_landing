"use client";

/**
 * The reader's own animal's surroundings, day and life (`/api/ark/around-me` -> the apps' `ark-around-me`; `lib/ark-around-me.ts`):
 * one read per card, kept 30 s (the server's own cache) and drawn again, greyed, until it is 10 minutes old when a read fails. Every
 * view on screen shares the one read (the radar, the day, the life bar and the focus panel's dangers and goals). Asked again every
 * 31 s while a view is on screen and the tab is in front. A refusal, an older server or a failure is "nothing", never an error.
 */

import {useEffect, useState} from "react";
import {decodeArkAroundMe, type ArkAroundRead} from "@/lib/ark-around-me";

export const ARK_AROUND_FRESH_MS = 30_000;
export const ARK_AROUND_RETRY_MS = 20_000;
export const ARK_AROUND_STALE_MS = 600_000;
const REFRESH_MS = ARK_AROUND_FRESH_MS + 1_000;

type Known = {read: ArkAroundRead | null; at: number; askedAt: number};
const known = new Map<string, Known>();
const inFlight = new Map<string, Promise<void>>();
const listeners = new Set<() => void>();

const keyOf = (captureId: string, locale: string) => `${captureId.toLowerCase()}|${locale}`;

/** What is known for a card now: its last read, unless it is more than 10 minutes old. */
function current(key: string): ArkAroundRead | null {
    const entry = known.get(key);
    return entry && entry.read && Date.now() - entry.at < ARK_AROUND_STALE_MS ? entry.read : null;
}

async function ask(captureId: string, locale: string, key: string): Promise<void> {
    try {
        const response = await fetch(`/api/ark/around-me?capture=${encodeURIComponent(captureId)}&locale=${encodeURIComponent(locale)}`, {credentials: "same-origin", cache: "no-store"});
        if (!response.ok) {
            // Not signed in, a bad id or a failing route: nothing for this card; asked again soon.
            known.set(key, {read: null, at: 0, askedAt: Date.now() - ARK_AROUND_FRESH_MS + ARK_AROUND_RETRY_MS});
            return;
        }
        const read = decodeArkAroundMe(await response.json().catch(() => null));
        // `{ok: false}`: not theirs, not aboard, under 13, an older server: nothing is drawn.
        known.set(key, {read, at: Date.now(), askedAt: Date.now()});
    } catch {
        // Offline: the last read stays (greyed by its age), asked again soon.
        const previous = known.get(key);
        known.set(key, {read: previous?.read ?? null, at: previous?.at ?? 0, askedAt: Date.now() - ARK_AROUND_FRESH_MS + ARK_AROUND_RETRY_MS});
    }
}

/** Asks for a card's read unless one is fresh or already on its way. */
export function loadArkAround(captureId: string, locale: string, force = false): Promise<void> {
    const key = keyOf(captureId, locale);
    const entry = known.get(key);
    if (!force && entry && Date.now() - entry.askedAt < ARK_AROUND_FRESH_MS) return Promise.resolve();
    const pending = inFlight.get(key);
    if (pending) return pending;
    const call = ask(captureId, locale, key).finally(() => {
        inFlight.delete(key);
        for (const listener of listeners) listener();
    });
    inFlight.set(key, call);
    return call;
}

/** The read for one of the reader's cards (null while it loads, and for anything the server will not say), and whether it is loading. */
export function useArkAround(captureId: string | null | undefined, locale: string): {read: ArkAroundRead | null; loading: boolean} {
    const [, setTick] = useState(0);
    useEffect(() => {
        const listener = () => setTick((tick) => tick + 1);
        listeners.add(listener);
        return () => {
            listeners.delete(listener);
        };
    }, []);
    useEffect(() => {
        if (!captureId) return undefined;
        void loadArkAround(captureId, locale);
        // Kept fresh while on screen, as the server's 30 s cache turns over.
        const timer = window.setInterval(() => {
            if (document.visibilityState === "visible") void loadArkAround(captureId, locale);
        }, REFRESH_MS);
        return () => window.clearInterval(timer);
    }, [captureId, locale]);
    if (!captureId) return {read: null, loading: false};
    const key = keyOf(captureId, locale);
    const read = current(key);
    return {read, loading: !read && (inFlight.has(key) || !known.has(key))};
}
