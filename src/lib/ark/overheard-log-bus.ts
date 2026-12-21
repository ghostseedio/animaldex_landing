/**
 * OVERHEARD-LOG: the scene's speech layer (`ark-scene/speech-scene.ts`) says an ambient overheard conversation has begun; the live
 * log (`ark-scene/live/controller.ts`) draws it as a row. Both live in the scene's bundle; this is the whole of what is between them.
 * No imports beyond a type: nothing is sent anywhere.
 */

import type {ArkOverheardRow} from "@/lib/ark-overheard-log";

type Listener = (row: ArkOverheardRow) => void;

const listeners = new Set<Listener>();

export function emitOverheardRow(row: ArkOverheardRow): void {
    listeners.forEach((listener) => {
        try {
            listener(row);
        } catch {
            // A listener's trouble is its own.
        }
    });
}

export function onOverheardRow(listener: Listener): () => void {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
}
