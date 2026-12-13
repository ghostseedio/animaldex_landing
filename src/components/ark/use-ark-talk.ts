"use client";

/**
 * May this reader talk to that Ark animal, with the words to show it in
 * (`/api/ark/talk/open`), read at most once a minute per animal.
 */

import {useCallback, useEffect, useState} from "react";
import {decodeArkTalkOpen, type ArkTalkOpen, type ArkTalkWords} from "@/lib/ark-talk";

export type ArkTalkAnswer = {open: ArkTalkOpen; words: ArkTalkWords};

const TTL_MS = 60_000;
const cache = new Map<string, {at: number; answer: Promise<ArkTalkAnswer | null>}>();

export function loadArkTalk(animalId: string, locale: string): Promise<ArkTalkAnswer | null> {
    const key = `${locale}:${animalId}`;
    const held = cache.get(key);
    if (held && Date.now() - held.at < TTL_MS) return held.answer;
    const answer = fetch(`/api/ark/talk/open?animal=${encodeURIComponent(animalId)}&locale=${encodeURIComponent(locale)}`, {headers: {Accept: "application/json"}})
        .then((response) => (response.ok ? response.json() as Promise<{open?: unknown; words?: ArkTalkWords}> : null))
        .then((payload) => {
            const open = decodeArkTalkOpen(payload?.open);
            return open && payload?.words ? {open, words: payload.words} : null;
        })
        .catch(() => null)
        .then((value) => {
            // A failed read is asked again next time.
            if (!value) cache.delete(key);
            return value;
        });
    cache.set(key, {at: Date.now(), answer});
    return answer;
}

/** `animalId` null asks nothing (the switch is off, or the animal is the reader's own). */
export function useArkTalk(animalId: string | null, locale: string) {
    const [state, setState] = useState<{animalId: string | null; answer: ArkTalkAnswer | null; failed: boolean}>({animalId: null, answer: null, failed: false});
    const [attempt, setAttempt] = useState(0);
    useEffect(() => {
        if (!animalId) return;
        let cancelled = false;
        setState({animalId, answer: null, failed: false});
        void loadArkTalk(animalId, locale).then((answer) => {
            if (!cancelled) setState({animalId, answer, failed: !answer});
        });
        return () => {
            cancelled = true;
        };
    }, [animalId, locale, attempt]);
    const current = state.animalId === animalId ? state : null;
    return {
        answer: current?.answer ?? null,
        failed: current?.failed ?? false,
        reload: useCallback(() => setAttempt((value) => value + 1), [])
    };
}
