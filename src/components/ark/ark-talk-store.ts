"use client";

/**
 * Which Ark animal the visitor is talking to, if any: the ONE way in to an animal's chat on /ark. Every Talk on the Ark
 * (the card's button, the 3D box's chat link, a herd's, Ark Lite's rows, a step link) calls `openArkTalk`; the single
 * panel (`ark-talk-host.tsx`) draws it, docked on the right of a wide window and over the screen on a narrow one, and
 * the Ark's scene is never touched (it is not mounted, keyed or re-parented by the chat). Kept this small: the Ark's
 * page loads it.
 */

import {useSyncExternalStore} from "react";
import type {ArkSceneHandle} from "@/ark-scene/types";

/** The Ark page under the chat: its 3D scene, where the talking animal's mouth moves (Ark Lite has none: it reads null). */
export type ArkTalkStage = {scene: () => ArkSceneHandle | null};

export type ArkTalkTarget = {
    animalId: string;
    name: string;
    modelSlug: string | null;
    /**
     * Talk to the animal's kind, in the same panel: the species' public chat, for the reader's own animal, a herd, or a
     * reader the animals' own chats are off for. Absent: the animal answers for itself where the server allows it, and
     * the panel falls back to its kind where it does not.
     */
    kindOnly?: boolean;
};

/** The target a Talk on this animal opens: the one place its shape is made. Your own animal has no chat as another's. */
export function arkTalkTargetOf(animal: {id: string; name: string; model_slug?: string | null; mine?: boolean}, kindOnly: boolean = animal.mine === true): ArkTalkTarget {
    return {animalId: animal.id, name: animal.name, modelSlug: animal.model_slug || null, ...(kindOnly ? {kindOnly: true} : {})};
}

let target: ArkTalkTarget | null = null;
let stage: ArkTalkStage | null = null;
const listeners = new Set<() => void>();

function emit() {
    listeners.forEach((listener) => listener());
}

function set(next: ArkTalkTarget | null) {
    target = next;
    emit();
}

export function setArkTalkStage(next: ArkTalkStage | null) {
    stage = next;
    emit();
}

export function openArkTalk(next: ArkTalkTarget) {
    set(next);
}

export function closeArkTalk() {
    set(null);
}

function subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
}

/** What the store holds now, for code outside React (the tests, the instrumented check). */
export function arkTalkNow(): {target: ArkTalkTarget | null; stage: ArkTalkStage | null} {
    return {target, stage};
}

export function useArkTalkTarget(): ArkTalkTarget | null {
    return useSyncExternalStore(subscribe, () => target, () => null);
}

export function useArkTalkStage(): ArkTalkStage | null {
    return useSyncExternalStore(subscribe, () => stage, () => null);
}
