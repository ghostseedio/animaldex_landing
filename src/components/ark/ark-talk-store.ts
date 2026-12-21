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

/**
 * WEB-ARK-VOICE (owner 2026-12-21: "if animals are sleeping, they shouldn't allow talking"): the page's speech host says, for an
 * animal, why it cannot be talked to now ("Asleep · Wakes about 06:30"), or null. Talk then does not open a chat (nor voice mode):
 * it says so (`useArkTalkNotice`). Talking to the animal's KIND (a herd, a species chat) is not talking to it: not asked.
 */
let talkGate: ((target: ArkTalkTarget) => string | null) | null = null;
let notice: string | null = null;
let noticeTimer: ReturnType<typeof setTimeout> | null = null;
/** The open chat's animal is asleep now (the line, or null): the bar and the chat show it in place of their input. */
let asleepLine: string | null = null;

export function setArkTalkGate(next: ((target: ArkTalkTarget) => string | null) | null) {
    talkGate = next;
}

export function setArkTalkNotice(line: string | null) {
    if (noticeTimer) clearTimeout(noticeTimer);
    noticeTimer = null;
    notice = line;
    emit();
    if (line) {
        noticeTimer = setTimeout(() => {
            noticeTimer = null;
            notice = null;
            emit();
        }, 5000);
    }
}

export function setArkTalkAsleep(line: string | null) {
    if (asleepLine === line) return;
    asleepLine = line;
    emit();
}

export function openArkTalk(next: ArkTalkTarget, options: {voice?: boolean} = {}) {
    if (!next.kindOnly && talkGate) {
        let blocked: string | null = null;
        try {
            blocked = talkGate(next);
        } catch {
            blocked = null;
        }
        if (blocked) {
            disarmAnimalCall();
            setArkTalkNotice(blocked);
            return;
        }
    }
    if (options.voice !== false && next.modelSlug && arkVoiceOffered()) {
        primeCallAudio();
        warmCallMicrophone();
        armAnimalCall();
    } else disarmAnimalCall();
    set(next);
}

export function closeArkTalk() {
    disarmAnimalCall();
    asleepLine = null;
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

/** What the store says now (for code outside React: the tests, the instrumented check). */
export function arkTalkNoticeNow(): string | null {
    return notice;
}

export function useArkTalkNotice(): string | null {
    return useSyncExternalStore(subscribe, () => notice, () => null);
}

export function useArkTalkAsleep(): string | null {
    return useSyncExternalStore(subscribe, () => asleepLine, () => null);
}

export function useArkTalkTarget(): ArkTalkTarget | null {
    return useSyncExternalStore(subscribe, () => target, () => null);
}

export function useArkTalkStage(): ArkTalkStage | null {
    return useSyncExternalStore(subscribe, () => stage, () => null);
}
