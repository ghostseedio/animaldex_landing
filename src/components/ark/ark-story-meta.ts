"use client";

/**
 * The Ark story and farewell messages' meta in the browser (3.4 Companions C5, `ark_story_meta_v1` through
 * `/api/app/ark/story-meta`): the animal the "From the Ark" label opens Ark Lite on, and one stat chip per stat the
 * moment earned. The messages on screen are asked together (one call, at most 200 ids), each answer kept for the page.
 * No answer (signed out, a failure): the label shows without chips.
 */

import {useEffect, useSyncExternalStore} from "react";
import {ARK_STORY_META_MAX, decodeArkStoryMeta, isArkLifeId, type ArkStoryMeta} from "@/lib/ark-capture-lives";

const known = new Map<string, ArkStoryMeta | null>();
const pending = new Set<string>();
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setTimeout> | null = null;

async function flush() {
    timer = null;
    const ids = Array.from(pending).slice(0, ARK_STORY_META_MAX);
    for (const id of ids) pending.delete(id);
    if (!ids.length) return;
    let meta: Record<string, ArkStoryMeta> = {};
    try {
        const response = await fetch(`/api/app/ark/story-meta?messages=${ids.join(",")}`, {credentials: "same-origin", cache: "no-store"});
        if (response.ok) meta = decodeArkStoryMeta(await response.json());
    } catch {
        meta = {};
    }
    for (const id of ids) known.set(id, meta[id] ?? null);
    listeners.forEach((listener) => listener());
    if (pending.size) timer = setTimeout(() => void flush(), 120);
}

function request(id: string) {
    if (known.has(id) || pending.has(id)) return;
    pending.add(id);
    timer ??= setTimeout(() => void flush(), 120);
}

/** A message's meta: undefined while asking, null when there is none. */
export function useArkStoryMeta(messageId: string | null | undefined): ArkStoryMeta | null | undefined {
    const id = isArkLifeId(messageId) ? messageId.toLowerCase() : null;
    useEffect(() => {
        if (id) request(id);
    }, [id]);
    return useSyncExternalStore(
        (listener) => {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
        () => (id ? known.get(id) : null),
        () => undefined
    );
}
