"use client";

/**
 * SPEECH-BUBBLES (owner 2026-12-19): the Ark chat's hidden state and the "Speech bubbles" setting, beside the chat's own
 * store (`ark-talk-store.ts`, which the Ark's page loads: this one it does not, its first JavaScript is capped).
 *
 * - Hidden: the chat steps aside (still mounted), the Ark is full, its animal's words show over its head and the bar at
 *   the foot is what is left of the chat. Hidden is for the one chat it was hidden in: closing it, or a Talk on another
 *   animal, shows the next chat.
 * - The setting (on unless turned off on this device) and its words, from the page's own chunk (`ark-speech-host.tsx`);
 *   off, nothing hides into bubbles.
 */

import {useSyncExternalStore} from "react";
import {arkTalkNow, useArkTalkTarget} from "@/components/ark/ark-talk-store";

/**
 * `ark.bubbles` in the locale files. WEB-ARK-VOICE adds: `voice` (the bar's waveform, "Talk to {name} by voice"), `closeBar` and
 * `move` (the bar's cross and its grip), and `call`, the voice call's own words in the reader's language (the apps' strings,
 * `callCopyWith`).
 */
export type ArkBubbleWords = {
    label: string;
    hint: string;
    hide: string;
    open: string;
    placeholder: string;
    send: string;
    voice?: string;
    closeBar?: string;
    move?: string;
    call?: Partial<import("@/lib/ask-animaldex/call-copy").CallCopy>;
};

/** The setting, kept on this device. */
export const ARK_BUBBLES_KEY = "animaldex:ark:speech-bubbles";

let collapsedFor: unknown = null;
let bubbles: {words: ArkBubbleWords; on: boolean} | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());
// (Every Talk makes a new target (`arkTalkTargetOf`), so closing the chat or opening another shows the next one.)
const isCollapsed = () => collapsedFor !== null && collapsedFor === arkTalkNow().target;

function listen(listener: () => void) {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
}

/** Hide the chat or show it again. Nothing while no chat is open or the setting is off. */
export function setArkTalkCollapsed(next: boolean) {
    const target = arkTalkNow().target;
    const value = next && target && bubbles?.on ? target : null;
    if (value === collapsedFor) return;
    collapsedFor = value;
    emit();
}

export function arkTalkCollapsedNow(): boolean {
    return isCollapsed();
}

export function useArkTalkCollapsed(): boolean {
    // (Read again when the chat's target changes too.)
    useArkTalkTarget();
    return useSyncExternalStore(listen, isCollapsed, () => false);
}

/** The Ark's page says its words and the setting (null: not an Ark page with bubbles). */
export function setArkTalkBubbles(next: {words: ArkBubbleWords; on: boolean} | null) {
    if (next && bubbles && next.on === bubbles.on && next.words === bubbles.words) return;
    bubbles = next;
    if (!next?.on) collapsedFor = null;
    emit();
}

/** The More menu's switch: the setting flipped and kept on this device. */
export function toggleArkTalkBubbles() {
    if (!bubbles) return;
    const on = !bubbles.on;
    try {
        window.localStorage.setItem(ARK_BUBBLES_KEY, on ? "1" : "0");
    } catch {
        // For this visit.
    }
    setArkTalkBubbles({...bubbles, on});
}

export function useArkTalkBubbles(): {words: ArkBubbleWords; on: boolean} | null {
    return useSyncExternalStore(listen, () => bubbles, () => null);
}
