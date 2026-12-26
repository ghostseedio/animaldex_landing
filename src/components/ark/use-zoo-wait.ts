"use client";

/**
 * How long an animal still waits in the zoo (`lib/zoo-wait.ts`), one read for everything on the page that shows it. Nothing kept from
 * before decides it: it is asked as the first part that shows it opens and each time the person comes back to the page; a read that fails
 * shows no wait (the server still refuses). What the chat hears by itself (`talk.wait`, a 409) is noted here too.
 */

import {useCallback, useContext, useEffect, useState, useSyncExternalStore} from "react";
import {AppShellChromeContext, useAppShellChrome} from "@/app/[locale]/(authenticated)/app/_components/app-shell-chrome";
import {ARK_LIFE_WORDS_EN, type ArkLifeWords} from "@/lib/ark-capture-lives";
import {ZOO_WAIT_WORDS_EN, decodeZooWait, type ZooWait, type ZooWaitWords} from "@/lib/zoo-wait";

type Entry = {/** Undefined: not answered yet. */ wait: ZooWait | null | undefined; /** Goes up with every answer and every note: an older read that ends later changes nothing. */ version: number; listeners: Set<() => void>};
const entries = new Map<string, Entry>();

function entryOf(captureId: string): Entry {
    let entry = entries.get(captureId);
    if (!entry) entries.set(captureId, entry = {wait: undefined, version: 0, listeners: new Set()});
    return entry;
}

/** What the server just said about this animal; null: it does not wait. */
export function noteZooWait(captureId: string, wait: ZooWait | null): void {
    settle(entryOf(captureId), wait);
}

function settle(entry: Entry, wait: ZooWait | null | undefined): void {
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

/** The wait of the reader's own card; null for an animal that does not wait and with no `captureId`, undefined while unread. */
export function useZooWaitRead(captureId: string | null | undefined): ZooWait | null | undefined {
    const id = captureId?.toLowerCase() || null;
    const subscribe = useCallback((listener: () => void) => {
        if (!id) return () => undefined;
        const entry = entryOf(id);
        entry.listeners.add(listener);
        return () => {
            entry.listeners.delete(listener);
            // Nothing shows it any more: the next part to open asks for itself.
            if (entry.listeners.size === 0) settle(entry, undefined);
        };
    }, [id]);
    const wait = useSyncExternalStore(subscribe, () => (id ? entryOf(id).wait : null), () => (id ? undefined : null));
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

/** The same where only a wait changes anything: null while unread too. */
export function useZooWait(captureId: string | null | undefined): ZooWait | null {
    return useZooWaitRead(captureId) ?? null;
}

/** The wait's words in the reader's language (English outside the app). */
export function useZooWaitWords(): ZooWaitWords {
    return useAppShellChrome().companionWords?.ark.zooWait ?? ZOO_WAIT_WORDS_EN;
}

export type ZooWaitPageWords = {zooWait: ZooWaitWords; lives: ArkLifeWords};
const ENGLISH: ZooWaitPageWords = {zooWait: ZOO_WAIT_WORDS_EN, lives: ARK_LIFE_WORDS_EN};
const pageWords = new Map<string, Promise<ZooWaitPageWords | null>>();

/**
 * The wait's words and the release's on a page outside the app (the public Ark), read once per language when there is a wait to show
 * (`/api/ark/words?wait=1`). Null until they are there; English when they cannot be read.
 */
export function useZooWaitPageWords(locale: string, wanted: boolean): ZooWaitPageWords | null {
    const shell = useContext(AppShellChromeContext);
    const inApp = shell.companionWords ? {zooWait: shell.companionWords.ark.zooWait, lives: shell.lifeWords ?? shell.companionWords.ark.lives} : null;
    const known = inApp ?? (locale === "en" ? ENGLISH : null);
    const [read, setRead] = useState<{locale: string; words: ZooWaitPageWords} | null>(null);
    const ask = wanted && !known;
    useEffect(() => {
        if (!ask) return undefined;
        let live = true;
        let words = pageWords.get(locale);
        if (!words) {
            words = fetch(`/api/ark/words?lang=${encodeURIComponent(locale)}&wait=1`)
                .then((response) => (response.ok ? response.json() as Promise<{wait?: ZooWaitPageWords}> : null))
                .then((body) => (body?.wait?.zooWait && body.wait.lives ? body.wait : null))
                .catch(() => null);
            pageWords.set(locale, words);
            // (A failed read is asked again the next time.)
            void words.then((value) => {
                if (!value) pageWords.delete(locale);
            });
        }
        void words.then((value) => {
            if (live) setRead({locale, words: value ?? ENGLISH});
        });
        return () => {
            live = false;
        };
    }, [ask, locale]);
    return known ?? (read?.locale === locale ? read.words : null);
}
