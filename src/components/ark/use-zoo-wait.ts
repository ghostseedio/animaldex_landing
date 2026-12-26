"use client";

/**
 * How long an animal still waits in the zoo (`lib/zoo-wait.ts`), one read for everything on the page that shows it. Nothing kept from
 * before decides it: it is asked as the first part that shows it opens and each time the person comes back to the page; a read that fails
 * shows no wait (the server still refuses). What the chat hears by itself (`talk.wait`, a 409) is noted here too.
 */

import {useCallback, useEffect, useSyncExternalStore} from "react";
import {useAppShellChrome} from "@/app/[locale]/(authenticated)/app/_components/app-shell-chrome";
import {ZOO_WAIT_WORDS_EN, decodeZooWait, type ZooWait, type ZooWaitWords} from "@/lib/zoo-wait";

type Entry = {wait: ZooWait | null; /** Goes up with every answer and every note: an older read that ends later changes nothing. */ version: number; listeners: Set<() => void>};
const entries = new Map<string, Entry>();

function entryOf(captureId: string): Entry {
    let entry = entries.get(captureId);
    if (!entry) entries.set(captureId, entry = {wait: null, version: 0, listeners: new Set()});
    return entry;
}

/** What the server just said about this animal; null: it does not wait. */
export function noteZooWait(captureId: string, wait: ZooWait | null): void {
    const entry = entryOf(captureId);
    entry.version += 1;
    if (entry.wait === wait) return;
    entry.wait = wait;
    entry.listeners.forEach((listener) => listener());
}

/** Asks the server again. */
export async function askZooWait(captureId: string): Promise<void> {
    const entry = entryOf(captureId);
    const version = entry.version += 1;
    let wait: ZooWait | null = null;
    try {
        const response = await fetch(`/api/ark/zoo-wait?capture=${encodeURIComponent(captureId)}`, {credentials: "same-origin", cache: "no-store"});
        if (response.ok) wait = decodeZooWait((await response.json() as {wait?: unknown} | null)?.wait);
    } catch {
        // No wait shown.
    }
    if (entry.version === version) noteZooWait(captureId, wait);
}

function onReturn() {
    if (document.visibilityState !== "visible") return;
    entries.forEach((entry, captureId) => {
        if (entry.listeners.size > 0) void askZooWait(captureId);
    });
}
let watching = false;

/** The wait of the reader's own card; null while unread, for an animal that does not wait, and with no `captureId`. */
export function useZooWait(captureId: string | null | undefined): ZooWait | null {
    const id = captureId?.toLowerCase() || null;
    const subscribe = useCallback((listener: () => void) => {
        if (!id) return () => undefined;
        const entry = entryOf(id);
        entry.listeners.add(listener);
        return () => {
            entry.listeners.delete(listener);
            // Nothing shows it any more: the next part to open asks for itself.
            if (entry.listeners.size === 0) noteZooWait(id, null);
        };
    }, [id]);
    const wait = useSyncExternalStore(subscribe, () => (id ? entryOf(id).wait : null), () => null);
    useEffect(() => {
        if (!id) return;
        if (!watching) {
            watching = true;
            document.addEventListener("visibilitychange", onReturn);
        }
        // The first part to show it asks, for all of them.
        if (entryOf(id).listeners.size <= 1) void askZooWait(id);
    }, [id]);
    return wait;
}

/** The wait's words in the reader's language (English outside the app). */
export function useZooWaitWords(): ZooWaitWords {
    return useAppShellChrome().companionWords?.ark.zooWait ?? ZOO_WAIT_WORDS_EN;
}
