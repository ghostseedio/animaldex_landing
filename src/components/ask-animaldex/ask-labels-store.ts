"use client";

/**
 * The chat's words, as the site's layout gave them to the drawer, for a chat
 * mounted somewhere that was not handed them (the Ark's dock and sheet).
 */

import {useSyncExternalStore} from "react";
import type {AskDrawerLabels} from "@/components/ask-animaldex/ask-conversation";

let current: AskDrawerLabels | null = null;
const listeners = new Set<() => void>();

export function setAskDrawerLabels(labels: AskDrawerLabels) {
    if (current === labels) return;
    current = labels;
    listeners.forEach((listener) => listener());
}

export function useAskDrawerLabels(): AskDrawerLabels | null {
    return useSyncExternalStore(
        (listener) => {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
        () => current,
        () => null
    );
}
