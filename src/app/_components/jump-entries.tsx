"use client";

import {useEffect} from "react";

/**
 * Lets a link to a place on the page (`#top`) glide there (globals.css), and keeps Back working after it.
 *
 * The browser makes a history entry of its own for such a link, and it holds nothing. Next passes over an entry without its
 * state: Back from the next page then changes the address and leaves that next page standing. So the new entry gets the
 * state of the one the link was pressed on. It is the same page.
 */
export default function JumpEntries() {
    useEffect(() => {
        const page = () => window.location.pathname + window.location.search;
        let pressedOn: {page: string; state: object} | null = null;
        const note = () => {
            document.documentElement.dataset.glides = "";
            if (window.history.state) pressedOn = {page: page(), state: window.history.state};
        };
        const pass = () => {
            if (window.history.state || pressedOn?.page !== page()) return;
            // (All but the name that `KeepPlace` gives an entry when it is left: that stays with the other one.)
            window.history.replaceState({...pressedOn.state, entry: undefined}, "");
        };
        document.addEventListener("click", note, true);
        window.addEventListener("hashchange", pass);
        return () => {
            document.removeEventListener("click", note, true);
            window.removeEventListener("hashchange", pass);
        };
    }, []);

    return null;
}
