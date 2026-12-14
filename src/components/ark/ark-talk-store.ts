"use client";

/**
 * Which other person's Ark animal the visitor is talking to, if any. A tap on
 * the Ark (its card, or Ark Lite's list) sets it; the dock or sheet
 * (`ark-talk-host.tsx`) draws it. Kept this small: the Ark's page loads it.
 */

import {useSyncExternalStore} from "react";
import type {ArkSceneHandle} from "@/ark-scene/types";

/** The Ark page under the chat: its 3D scene (the talking animal's mouth moves there), and whether it is Ark Lite. */
export type ArkTalkStage = {scene: () => ArkSceneHandle | null; lite: boolean};

export type ArkTalkTarget = {animalId: string; name: string; modelSlug: string | null};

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

export function useArkTalkTarget(): ArkTalkTarget | null {
    return useSyncExternalStore(subscribe, () => target, () => null);
}

export function useArkTalkStage(): ArkTalkStage | null {
    return useSyncExternalStore(subscribe, () => stage, () => null);
}
