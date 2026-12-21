"use client";

/**
 * The focus panel's words (`companions.ark.match`: MatchWords) for a surface outside the app shell (PARITY-GAPS): the Ark page's own animal card.
 * Inside the shell they are the shell's, already in the reader's language; elsewhere they are read once per language from `/api/ark/words?match=1`
 * (the same for everyone, cached) and the English ones stand in until they arrive or when they cannot be read.
 */

import {useContext, useEffect, useState} from "react";
import {AppShellChromeContext} from "@/app/[locale]/(authenticated)/app/_components/app-shell-chrome";
import {MATCH_WORDS_EN, type MatchWords} from "@/lib/match-words";

const reads = new Map<string, Promise<MatchWords | null>>();

function readMatchWords(locale: string): Promise<MatchWords | null> {
    let read = reads.get(locale);
    if (!read) {
        read = fetch(`/api/ark/words?lang=${encodeURIComponent(locale)}&match=1`)
            .then((response) => (response.ok ? response.json() as Promise<{match?: unknown}> : null))
            .then((body) => (body?.match && typeof body.match === "object" ? {...MATCH_WORDS_EN, ...(body.match as Partial<MatchWords>)} : null), () => null);
        reads.set(locale, read);
        // (A failed read is asked again the next time.)
        void read.then((value) => {
            if (!value) reads.delete(locale);
        });
    }
    return read;
}

export function useArkMatchWords(locale: string): MatchWords {
    const shell = useContext(AppShellChromeContext).matchWords ?? null;
    const [fetched, setFetched] = useState<{locale: string; words: MatchWords} | null>(null);
    useEffect(() => {
        if (shell || locale === "en") return undefined;
        let live = true;
        void readMatchWords(locale).then((words) => {
            if (live && words) setFetched({locale, words});
        });
        return () => {
            live = false;
        };
    }, [shell, locale]);
    if (shell) return shell;
    return fetched && fetched.locale === locale ? fetched.words : MATCH_WORDS_EN;
}
