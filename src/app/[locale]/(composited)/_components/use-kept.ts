"use client";

import {useCallback, useEffect, useLayoutEffect, useRef, useState} from "react";

/** An effect before the first paint in the browser; a plain one on the server, where there is no paint. */
export const useBeforePaint = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** What the address keeps under a name: `lion` for `q` in `?q=lion`. In the browser only. */
export const keptInAddress = (name: string) => new URLSearchParams(window.location.search).get(name);

/**
 * `useState` for what a reader typed or picked over a list, kept in the address (`?q=lion`). So Back from an animal, a
 * reload and a shared link show the list as it was left. The page is stored without it: the address is read in the browser.
 * `none` is the value that needs no keeping. Not for words that may be personal, such as a question to the help pages.
 */
export function useKept(name: string, none = ""): [value: string, keep: (value: string) => void] {
    const [value, setValue] = useState(none);

    useBeforePaint(() => {
        const kept = keptInAddress(name);
        if (kept) setValue(kept);
    }, [name]);

    const keep = useCallback((next: string) => {
        setValue(next);
        const address = new URL(window.location.href);
        if (next === none) address.searchParams.delete(name);
        else address.searchParams.set(name, next);
        try {
            // The router's own entry travels along. With an empty one, Back from an animal changes the address and leaves the animal on the screen.
            window.history.replaceState(window.history.state, "", address);
        } catch {
            // Safari takes a hundred of these in half a minute, and then no more. The list is right all the same.
        }
    }, [name, none]);

    return [value, keep];
}

/** What lists held when their page was left, by the name of the page's entry in the browser's history. For this visit only. */
const held = new Map<string, unknown>();

/**
 * For a list that is more than a word in the address (filters, an order, how much of it is drawn). It says what it holds
 * `now`; after Back, `takeBack` gets what it held when the reader left the page, before the first paint. By the browser's
 * Navigation API, as in `KeepPlace`: a browser from before 2026 has none, and starts the list anew.
 */
export function useHeld<Held>(name: string, now: Held, takeBack: (was: Held) => void) {
    const latest = useRef(now);
    const asked = useRef(false);

    useBeforePaint(() => {
        if (asked.current) return;
        asked.current = true;
        const entry = `${name} ${window.navigation?.currentEntry?.key}`;
        const was = held.get(entry);
        held.delete(entry);
        if (was) takeBack(was as Held);
    });

    useEffect(() => { latest.current = now; });

    useEffect(() => {
        const {navigation} = window;
        if (!navigation) return undefined;
        const note = ({navigationType}: {navigationType: string}) => {
            // A new address for the same entry leaves nothing.
            if (navigationType !== "replace" && navigation.currentEntry) held.set(`${name} ${navigation.currentEntry.key}`, latest.current);
        };
        navigation.addEventListener("navigate", note);
        return () => navigation.removeEventListener("navigate", note);
    }, [name]);
}
