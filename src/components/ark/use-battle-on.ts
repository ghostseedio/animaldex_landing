"use client";

/** Whether the "Battle" button is on for the signed-in reader (`/api/ark/battle-on`): read once per tab, for every post on the page. */

import {useEffect, useState} from "react";

const reads = new Map<string, Promise<boolean>>();

function readBattleOn(viewerUserId: string): Promise<boolean> {
    let read = reads.get(viewerUserId);
    if (!read) {
        read = fetch("/api/ark/battle-on", {credentials: "same-origin", cache: "no-store"})
            .then((response) => (response.ok ? response.json() as Promise<{on?: unknown} | null> : null))
            .then((payload) => payload?.on === true)
            .catch(() => false);
        reads.set(viewerUserId, read);
    }
    return read;
}

/** Off until the server has said it is on; a null reader (signed out, their own post) asks nothing. */
export function useBattleOn(viewerUserId: string | null | undefined): boolean {
    const [on, setOn] = useState(false);
    useEffect(() => {
        setOn(false);
        if (!viewerUserId) return undefined;
        let cancelled = false;
        void readBattleOn(viewerUserId).then((value) => {
            if (!cancelled) setOn(value);
        });
        return () => {
            cancelled = true;
        };
    }, [viewerUserId]);
    return on;
}
