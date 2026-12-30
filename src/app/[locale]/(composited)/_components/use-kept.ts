"use client";

import {useCallback, useEffect, useLayoutEffect, useState} from "react";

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
