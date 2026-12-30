"use client";

import {useEffect, useState} from "react";

/** What our own API said in this visit, by address. Filled in the browser only: the first drawing has to be the server's. */
const said = new Map<string, unknown>();

/**
 * Asks our own API for JSON once the page is up. `undefined` until it has answered, `null` when it could not; without an
 * address nothing is asked.
 *
 * Back draws a page anew. What was said before is then there at once, so that the page is as long as the reader left it and
 * they land where they were. It is asked again all the same, for what has changed since.
 */
export function useAnswer<T>(address: string | null): T | null | undefined {
    const [latest, setLatest] = useState<{address: string; answer: T | null} | null>(null);

    useEffect(() => {
        if (!address) return undefined;
        const controller = new AbortController();
        fetch(address, {headers: {Accept: "application/json"}, signal: controller.signal})
            .then((response) => {
                if (!response.ok) throw new Error(`${address}: ${response.status}`);
                return response.json() as Promise<T>;
            })
            .then((answer) => {
                said.set(address, answer);
                setLatest({address, answer});
            })
            .catch(() => {
                if (!controller.signal.aborted) setLatest({address, answer: (said.get(address) as T | undefined) ?? null});
            });
        return () => controller.abort();
    }, [address]);

    if (!address) return undefined;
    return latest?.address === address ? latest.answer : (said.get(address) as T | undefined);
}
