"use client";

/**
 * The newest message of each chat on the account, by its card (`/api/ask/history?list=1`): what was said on another device, which this
 * browser's own threads do not have. One list for the tab; a failed read leaves what was there.
 */

import {useCallback, useEffect, useSyncExternalStore} from "react";
import {normalizeServerChatThreads} from "@/lib/ask-animaldex/chat-sync";
import {animalMessagePreviewText} from "@/lib/companion-rows";

export type ServerChatLast = {text: string; at: number};

const NONE: ReadonlyMap<string, ServerChatLast> = new Map();
let chats = NONE;
let readAt = 0;
let inFlight: Promise<void> | null = null;
const listeners = new Set<() => void>();

export function serverChatsByCard(raw: unknown): ReadonlyMap<string, ServerChatLast> {
    return new Map(normalizeServerChatThreads(raw).flatMap((chat): Array<[string, ServerChatLast]> => {
        const text = animalMessagePreviewText(chat.preview);
        return chat.captureId && text && chat.lastAt > 0 ? [[chat.captureId.toLowerCase(), {text, at: chat.lastAt}]] : [];
    }));
}

function read(): Promise<void> {
    inFlight ??= fetch("/api/ask/history?list=1", {headers: {Accept: "application/json"}, cache: "no-store"})
        .then((response) => (response.ok ? response.json() : null))
        .then((body: {available?: unknown; threads?: unknown} | null) => {
            if (body?.available !== true) return;
            chats = serverChatsByCard(body.threads);
            listeners.forEach((listener) => listener());
        })
        .catch(() => undefined)
        .finally(() => {
            readAt = Date.now();
            inFlight = null;
        });
    return inFlight;
}

const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
};

/** Read again on a new mount or `reload` only when what is held is older than `freshMs`. */
export function useServerChats(enabled: boolean, freshMs: number) {
    const held = useSyncExternalStore(subscribe, () => chats, () => NONE);
    const reload = useCallback(() => (Date.now() - readAt < freshMs ? Promise.resolve() : read()), [freshMs]);
    useEffect(() => {
        if (enabled) void reload();
    }, [enabled, reload]);
    return {chats: enabled ? held : NONE, reload};
}
