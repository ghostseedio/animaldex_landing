"use client";

/**
 * An Ark animal's surroundings, day, life and last 24 hours (`/api/ark/around-me` -> the apps' `ark-around-me`; `lib/ark-around-me.ts`):
 * the reader's own card's animal (its orders and mentions) or any animal aboard by its id (the public facts only: FOCUS-GAPS), one read
 * per subject, kept 30 s (the server's own cache) and drawn again, greyed, until it is 10 minutes old when a read fails. Every
 * view on screen shares the one read (the radar, the day, the life bar and the focus panel's dangers and goals). Asked again every
 * 31 s while a view is on screen and the tab is in front. A refusal, an older server or a failure is "nothing", never an error.
 */

import {useEffect, useState} from "react";
import {arkAroundSubjectKey, decodeArkAroundMe, type ArkAroundRead, type ArkAroundSubject} from "@/lib/ark-around-me";

export const ARK_AROUND_FRESH_MS = 30_000;
export const ARK_AROUND_RETRY_MS = 20_000;
export const ARK_AROUND_STALE_MS = 600_000;
const REFRESH_MS = ARK_AROUND_FRESH_MS + 1_000;

type Known = {read: ArkAroundRead | null; at: number; askedAt: number};
const known = new Map<string, Known>();
const inFlight = new Map<string, Promise<void>>();
const listeners = new Set<() => void>();

const keyOf = (subject: ArkAroundSubject, locale: string) => arkAroundSubjectKey(subject, locale);

/** What is known for a subject now: its last read, unless it is more than 10 minutes old. */
function current(key: string): ArkAroundRead | null {
    const entry = known.get(key);
    return entry && entry.read && Date.now() - entry.at < ARK_AROUND_STALE_MS ? entry.read : null;
}

async function ask(subject: ArkAroundSubject, locale: string, key: string): Promise<void> {
    try {
        const response = await fetch(`/api/ark/around-me?${subject.kind === "animal" ? "animal" : "capture"}=${encodeURIComponent(subject.id)}&locale=${encodeURIComponent(locale)}`, {credentials: "same-origin", cache: "no-store"});
        if (!response.ok) {
            // Not signed in, a bad id or a failing route: nothing for this subject; asked again soon.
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

/** A card's id as a subject (the reader's own card). */
export function arkAroundCard(captureId: string): ArkAroundSubject {
    return {kind: "capture", id: captureId.toLowerCase()};
}

/** An Ark animal's id as a subject (any animal aboard). */
export function arkAroundAnimal(animalId: string): ArkAroundSubject {
    return {kind: "animal", id: animalId.toLowerCase()};
}

/** Asks for a subject's read unless one is fresh or already on its way. */
export function loadArkAround(subject: ArkAroundSubject, locale: string, force = false): Promise<void> {
    const key = keyOf(subject, locale);
    const entry = known.get(key);
    if (!force && entry && Date.now() - entry.askedAt < ARK_AROUND_FRESH_MS) return Promise.resolve();
    const pending = inFlight.get(key);
    if (pending) return pending;
    const call = ask(subject, locale, key).finally(() => {
        inFlight.delete(key);
        for (const listener of listeners) listener();
    });
    inFlight.set(key, call);
    return call;
}

/**
 * The read for a subject: the reader's own card (a card id, or `{kind: "capture"}`) or any animal aboard (`{kind: "animal"}`). Null while
 * it loads, and for anything the server will not say; `loading` says which.
 */
export function useArkAround(subject: ArkAroundSubject | string | null | undefined, locale: string): {read: ArkAroundRead | null; loading: boolean} {
    const [, setTick] = useState(0);
    useEffect(() => {
        const listener = () => setTick((tick) => tick + 1);
        listeners.add(listener);
        return () => {
            listeners.delete(listener);
        };
    }, []);
    const kind = typeof subject === "string" ? "capture" : subject?.kind ?? null;
    const id = typeof subject === "string" ? subject : subject?.id ?? null;
    useEffect(() => {
        if (!id || !kind) return undefined;
        const target: ArkAroundSubject = {kind, id: id.toLowerCase()};
        void loadArkAround(target, locale);
        // Kept fresh while on screen, as the server's 30 s cache turns over.
        const timer = window.setInterval(() => {
            if (document.visibilityState === "visible") void loadArkAround(target, locale);
        }, REFRESH_MS);
        return () => window.clearInterval(timer);
    }, [kind, id, locale]);
    if (!id || !kind) return {read: null, loading: false};
    const key = keyOf({kind, id}, locale);
    const read = current(key);
    return {read, loading: !read && (inFlight.has(key) || !known.has(key))};
}
