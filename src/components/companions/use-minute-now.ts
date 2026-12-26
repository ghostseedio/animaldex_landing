"use client";

/** The time for "3m ago" labels, moved on twice a minute while one is shown: one clock for all of them. Null on the server and for the first paint. */

import {useSyncExternalStore} from "react";

const STEP_MS = 30_000;
let now: number | null = null;
let timer: number | undefined;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
    listeners.add(listener);
    if (listeners.size === 1) {
        now = Date.now();
        timer = window.setInterval(() => {
            now = Date.now();
            listeners.forEach((each) => each());
        }, STEP_MS);
    }
    return () => {
        listeners.delete(listener);
        if (listeners.size > 0) return;
        window.clearInterval(timer);
        now = null;
    };
}

export function useMinuteNow(): number | null {
    return useSyncExternalStore(subscribe, () => now, () => null);
}
