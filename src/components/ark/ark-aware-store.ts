"use client";

/**
 * ARK-AWARE, where the person is present with their own animal (client contract ~/AnimalDex-work/ark-aware/SPEC.md section 1): a tiny
 * store the Ark page, the guide and the own-card chat each say a few facts to, and the one lazy host (`ark-aware-host.tsx`, mounted by the
 * site's chat surface, so the Ark's page never carries its code) reads. Kept this small: the Ark's page loads it.
 *
 *  - `focus`: the Ark scene is on screen focused on the person's OWN animal (its card is shown / followed), published by the host;
 *  - `guide`: guide mode on it (live or practice steering), with the guide's own controls when it has them, published by the host;
 *  - `chat`: that animal's own card chat is mounted (`AskConversation`) and what it can do for a line (show it, send a message, start its
 *    Warmup, accept a step), its state (typing, speaking, a call, whether it is on screen);
 *  - `tap`: the animal the person last tapped in the scene (it goes with their next message as `tapped_animal_id`).
 * Nothing here is sent anywhere. The Ark's page says nothing to it (the page's first JavaScript is at its budget): the lazy host reads the
 * Ark's own scene (`ark-talk-store.ts`'s stage) for who is in focus and whether they are steering.
 */

import {useEffect, useState, useSyncExternalStore} from "react";
import {useArkTalkStage} from "@/components/ark/ark-talk-store";
import type {AwareLine, AwareTap} from "@/lib/ark-aware";
import type {AwareScene} from "@/lib/ark-aware-view";

/** The scene as the aware code reads it: `AwareScene`'s methods, from the Ark's own handle. */
export type AwareSceneSource = () => (AwareScene & Record<string, unknown>) | null;

export type AwareFocus = {
    /** The Ark animal's id (its card is found from it, as the chat's own panel does). */
    animalId: string;
    name: string;
    modelSlug: string | null;
    /** The species ids the card may carry (the animal's own and its kind's). */
    speciesProfileIds: string[];
    scene: AwareSceneSource;
};

export type AwareGuideState = {
    mode: "live" | "practice" | "escape";
    /** When guiding began (ms): the look's `since_s`. */
    since: number;
    /** The guide's own controls, where this page has them: the sprint stopped (walk), the animal turned round / stopped heading at its target. */
    slow?: () => void;
    turnBack?: () => void;
};

/** What the own-card chat gives the host (`use-aware-chat.ts` registers it while the chat is mounted on an alive, aboard animal). */
export type AwareChatSink = {
    captureId: string;
    /** The Ark animal's id (where the others in view are measured from). */
    animalId: string | null;
    speciesProfileId: string | null;
    animalName: string;
    slug: string | null;
    /** The chat is on screen and foregrounded (not collapsed under the scene, not behind a sheet). */
    visible: () => boolean;
    /** A call is on, or dictation is listening. */
    voice: () => boolean;
    /** The composer has text or dictation is listening; the person is talking, or the animal is still speaking or streaming a reply. */
    busy: () => {typing: boolean; speaking: boolean};
    /** The person's last message was this long ago (ms); null: never in this chat. */
    lastInputAt: () => number | null;
    /** The animal's own line in the thread, with its chips under it; spoken when it should be. */
    append: (line: AwareLine) => void;
    /** The person's own message to the animal (the normal order path). */
    send: (text: string, tappedAnimalId?: string | null) => void;
    /** Starts the Warmup in the thread: the questions as the animal's messages. False: cannot start it here. */
    warmup: (speciesProfileId: string) => boolean;
    /** The animal says something short on its own (an Insist's "Okay… if you say so."). */
    say: (text: string, lineId?: string) => void;
    /** A pass or an accepted step: the chat's own small celebration and the level chip read again. */
    celebrate: () => void;
    /** The newest line it showed is no longer to be drawn with chips (answered, skipped or passed by). */
    settle: (lineId: string) => void;
};

/** A message an aware chip sent while no chat was open: the chat that opens for this animal sends it as it comes up. */
export type AwarePendingAsk = {animalId: string; text: string; tappedAnimalId: string | null; at: number};

type State = {
    focus: AwareFocus | null;
    pending: AwarePendingAsk | null;
    guide: AwareGuideState | null;
    chat: AwareChatSink | null;
    tap: AwareTap | null;
    /** AWARE-FIX: the act of the order chip just tapped: it goes with the next message (`order_act`). */
    order: {act: string; at: number} | null;
    /** The Ark scene a chat request can read what is in view from, when the chat is the Ark's own panel. */
    scene: AwareSceneSource | null;
    version: number;
};

let state: State = {focus: null, pending: null, guide: null, chat: null, tap: null, order: null, scene: null, version: 0};
const listeners = new Set<() => void>();

function set(patch: Partial<Omit<State, "version">>) {
    state = {...state, ...patch, version: state.version + 1};
    listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
}

export const awareNow = (): Readonly<State> => state;

/** The Ark page: its scene is focused on the person's own animal (null: not). The same object again changes nothing. */
export function setAwareFocus(next: AwareFocus | null) {
    const was = state.focus;
    if (was === next || (was && next && was.animalId === next.animalId && was.scene === next.scene)) return;
    set({focus: next, ...(next ? {} : {guide: null})});
}

export function setAwareGuide(next: AwareGuideState | null) {
    const was = state.guide;
    if (was === next || (was && next && was.mode === next.mode && was.slow === next.slow && was.turnBack === next.turnBack)) return;
    set({guide: next});
}

export function setAwareChat(next: AwareChatSink | null) {
    if (state.chat === next) return;
    set({chat: next});
}

/** The Ark's scene for the chat's `visible_animals` (the panel's stage), set by whoever mounts the chat over it. */
export function setAwareScene(next: AwareSceneSource | null) {
    if (state.scene !== next) set({scene: next});
}

/** An aware chip's message waits for the chat of this animal to open (a minute at most). */
export function setAwarePendingAsk(next: Omit<AwarePendingAsk, "at"> | null) {
    set({pending: next ? {...next, at: Date.now()} : null});
}

/** The chat that has just come up for this animal takes the waiting message, once. */
export function takeAwarePendingAsk(animalIds: readonly (string | null | undefined)[]): AwarePendingAsk | null {
    const wanted = animalIds.filter((id): id is string => Boolean(id)).map((id) => id.toLowerCase());
    const pending = state.pending;
    if (!pending || Date.now() - pending.at > 60_000 || !wanted.includes(pending.animalId.toLowerCase())) return null;
    state = {...state, pending: null};
    return pending;
}

/** AWARE-FIX: an order chip was tapped: its act goes with the next message (`order_act`, for 30 s). */
export function noteAwareOrder(act: string | null | undefined) {
    const clean = typeof act === "string" ? act.trim() : "";
    set({order: clean ? {act: clean, at: Date.now()} : null});
}

/** The person tapped an animal in the scene: it goes with their next message. */
export function noteAwareTap(animalId: string | null) {
    set({tap: animalId ? {id: animalId.toLowerCase(), at: Date.now()} : null});
}

/**
 * Whether the host has anything to do: their own animal's chat is mounted, or they are on the Ark with an animal of their own aboard (the
 * scene lists the reader's own animals; read every few seconds, nothing is fetched).
 */
export function useAwareActive(): boolean {
    const chat = useSyncExternalStore(subscribe, () => state.chat !== null, () => false);
    const stage = useArkTalkStage();
    const [own, setOwn] = useState(false);
    useEffect(() => {
        if (!stage) {
            setOwn(false);
            return undefined;
        }
        const read = () => setOwn(Boolean(stage.scene()?.practiceRoster?.()?.length));
        read();
        const timer = window.setInterval(read, 4000);
        return () => window.clearInterval(timer);
    }, [stage]);
    return chat || own;
}

/** The whole state, for the host (changes with every fact said). */
export function useAwareState(): Readonly<State> {
    return useSyncExternalStore(subscribe, () => state, () => state);
}

/**
 * "Slow down" / "Turn back" on the web: whatever movement keys the person's guide holds are let go (the same as the window losing focus),
 * so the sprint stops and the animal stands; the next key press moves it again.
 */
export function awareReleaseInput(): void {
    if (typeof window !== "undefined") window.dispatchEvent(new Event("blur"));
}
