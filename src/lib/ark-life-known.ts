"use client";

import {useEffect, useState} from "react";

/**
 * Round 3 R5 on the Ark page's own-animal rows: does the alive tag's read (S1, `/api/app/ark/lives`) answer for this
 * card? Then the tag and its sheet are the revive path and the old "Restore a heart" row steps aside. A tiny read of its
 * own: the Ark page's static JavaScript is budgeted (ark-page-weight.test.ts), so the tag's store stays out of it.
 */
const known = new Map<string, Promise<boolean>>();

function ask(captureId: string): Promise<boolean> {
    let pending = known.get(captureId);
    if (!pending) {
        pending = fetch(`/api/app/ark/lives?captures=${encodeURIComponent(captureId)}`, {credentials: "same-origin", cache: "no-store"})
            .then((response) => (response.ok ? response.json() : null))
            .then((body: {available?: boolean; lives?: Record<string, unknown>} | null) => Boolean(body?.available && body.lives?.[captureId.toLowerCase()]))
            .catch(() => false);
        known.set(captureId, pending);
    }
    return pending;
}

export function useArkLifeKnown(captureId: string | null | undefined): boolean {
    const [value, setValue] = useState(false);
    useEffect(() => {
        if (!captureId) return undefined;
        let live = true;
        void ask(captureId).then((answer) => {
            if (live) setValue(answer);
        });
        return () => {
            live = false;
        };
    }, [captureId]);
    return value;
}
