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
import {primeCallAudio, warmCallMicrophone} from "@/components/ask-animaldex/voice-call/call-context";
import {armAnimalCall, disarmAnimalCall} from "@/lib/ark/animal-voice";

/** The Ark page under the chat: its 3D scene, where the talking animal's mouth moves (Ark Lite has none: it reads null). */
export type ArkTalkStage = {scene: () => ArkSceneHandle | null};

export type ArkTalkTarget = {
    animalId: string;
    name: string;
    modelSlug: string | null;
    /**
     * Talk to the animal's kind, in the same panel: the species' public chat, for a herd, or a reader the animals' own
     * chats are off for. Absent: the animal answers for itself where the server allows it, and the panel falls back to
     * its kind where it does not.
     */
    kindOnly?: boolean;
    /**
     * The reader's OWN animal: its own card's chat (the card this animal came aboard with), in the same panel. That is
     * the chat where Animal Bond works: the request carries the card's id and "intent" in `supported_visuals`, so the
     * animal can offer a wish as a chip. Never the species' public chat, which has neither (12-15: the owner's wolf spider
     * answered "walk forward" with prose and nothing moved).
     */
    own?: boolean;
    /** With `own`: the species ids the card may carry (the animal's own and its kind's), to find the card among the reader's. */
    speciesProfileIds?: string[];
};

/**
 * The target a Talk on this animal opens: the one place its shape is made. `kindOnly` asks for its kind's public chat (a
 * herd's, a switch off, "talk to its kind instead"); otherwise your own animal opens its own card's chat and anyone
 * else's the animal itself.
 */
export function arkTalkTargetOf(
    animal: {id: string; name: string; model_slug?: string | null; mine?: boolean; species_profile_id?: string | null; kind_species_profile_id?: string | null},
    kindOnly: boolean = false
): ArkTalkTarget {
    const base = {animalId: animal.id, name: animal.name, modelSlug: animal.model_slug || null};
    if (kindOnly) return {...base, kindOnly: true};
    if (animal.mine !== true) return base;
    const speciesProfileIds = [animal.species_profile_id, animal.kind_species_profile_id]
        .filter((id): id is string => typeof id === "string" && id.length > 0)
        .map((id) => id.toLowerCase());
    return {...base, own: true, speciesProfileIds: Array.from(new Set(speciesProfileIds))};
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

/**
 * WEB-ARK-VOICE (owner 2026-12-21: "it should be default voice-voice mode when clicking talk"): where this browser and reader can
 * hold a call (a signed-in reader, the calls switch on, a microphone and a recognizer: set by the page's lazy speech host,
 * `ark-speech-host.tsx`), Talk opens VOICE MODE straight away. This is the click: the call's sound is made and resumed here and
 * the microphone asked for here (browsers allow both only inside a gesture), while the chat and the call screen load; the call
 * button, when it is mounted, takes the held ask and opens. Without it (or `voice: false`) Talk opens the text chat as before.
 */
let voiceOffer: (() => boolean) | null = null;

export function setArkVoiceOffer(next: (() => boolean) | null) {
    voiceOffer = next;
}

export function arkVoiceOffered(): boolean {
    try {
        return voiceOffer?.() === true;
    } catch {
        return false;
    }
}

export function openArkTalk(next: ArkTalkTarget, options: {voice?: boolean} = {}) {
    if (options.voice !== false && next.modelSlug && arkVoiceOffered()) {
        primeCallAudio();
        warmCallMicrophone();
        armAnimalCall();
    } else disarmAnimalCall();
    set(next);
}

export function closeArkTalk() {
    disarmAnimalCall();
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
