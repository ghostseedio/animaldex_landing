"use client";

/**
 * The Ark's own words in the reader's language (`/api/ark/words`, the same for everyone and cached for a day; English key by key where a
 * language lacks one), for the parts of the Ark panel that are the web card's own components (care from visitors, its brood, Practise
 * its Power, hearts, its photo, Life so far): they take their words from it as the Ark page does from its page messages. Null until
 * read, or when it cannot be (each part then says its English).
 */

import {useEffect, useState} from "react";
import type {ArkWords} from "@/lib/ark-words";

const bundles = new Map<string, Promise<ArkWords | null>>();

function readBundle(locale: string): Promise<ArkWords | null> {
    let read = bundles.get(locale);
    if (!read) {
        read = fetch(`/api/ark/words?lang=${encodeURIComponent(locale)}`)
            .then((response) => (response.ok ? response.json() as Promise<{ark?: ArkWords}> : null))
            .then((body) => (body?.ark && typeof body.ark === "object" ? body.ark : null), () => null);
        bundles.set(locale, read);
        // (A failed read is asked again the next time a panel opens.)
        void read.then((value) => {
            if (!value) bundles.delete(locale);
        });
    }
    return read;
}

export function useArkBundle(locale: string): ArkWords | null {
    const [words, setWords] = useState<ArkWords | null>(null);
    useEffect(() => {
        let live = true;
        void readBundle(locale).then((found) => {
            if (live && found) setWords(found);
        });
        return () => {
            live = false;
        };
    }, [locale]);
    return words;
}
