"use client";

/**
 * The chat's words, for the drawer and for a chat mounted somewhere that was not handed them (the Ark's dock and
 * sheet, a voice call). They are not in the pages: hardly any visit opens a chat, so they are read once: when a chat
 * opens, when a finger or the pointer comes to a control that opens one, or, on an animal's own page, once it is idle.
 */

import {useEffect, useSyncExternalStore} from "react";
import type {AskDrawerLabels} from "@/components/ask-animaldex/ask-conversation";
import {useAskAnimalDex} from "@/components/ask-animaldex/ask-animaldex-provider";

/** The waits before the second and third try (ms). */
const RETRY_MS = [400, 1500];

const kept = new Map<string, AskDrawerLabels>();
const reading = new Map<string, Promise<AskDrawerLabels>>();
const listeners = new Set<() => void>();

async function read(locale: string): Promise<AskDrawerLabels> {
    for (let attempt = 0; ; attempt += 1) {
        try {
            const response = await fetch(`/api/ask/words?locale=${encodeURIComponent(locale)}`);
            if (!response.ok) throw new Error(`chat words: ${response.status}`);
            return await response.json() as AskDrawerLabels;
        } catch (error) {
            if (attempt >= RETRY_MS.length) throw error;
            await new Promise((resolve) => setTimeout(resolve, RETRY_MS[attempt]));
        }
    }
}

/** The words in this language: kept, on their way, or asked for now. Rejects after three failed tries; the next call asks again. */
export function loadAskDrawerLabels(locale: string): Promise<AskDrawerLabels> {
    const have = kept.get(locale);
    if (have) return Promise.resolve(have);
    const under = reading.get(locale);
    if (under) return under;
    const promise = read(locale).then((labels) => {
        kept.set(locale, labels);
        listeners.forEach((listener) => listener());
        return labels;
    }).finally(() => reading.delete(locale));
    reading.set(locale, promise);
    return promise;
}

/** The chat's words, null until they are here. Using this asks for them, unless `wanted` is false. */
export function useAskDrawerLabels(wanted = true): AskDrawerLabels | null {
    const {locale} = useAskAnimalDex();
    useEffect(() => {
        if (wanted) void loadAskDrawerLabels(locale).catch(() => undefined);
    }, [wanted, locale]);
    return useSyncExternalStore(
        (listener) => {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
        () => kept.get(locale) ?? null,
        () => null
    );
}
