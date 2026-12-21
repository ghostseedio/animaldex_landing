"use client";

/**
 * WEB-ARK-VOICE, the part of Talk that is not in the Ark page's first JavaScript (`ark-talk-store.ts` is, and is capped; this is
 * installed by the lazy speech host, `ark-speech-host.tsx`, and read by the chat surface):
 *
 * - VOICE MODE ON TALK (owner 2026-12-21: "it should be default voice-voice mode when clicking talk"): where this browser and reader
 *   can hold a call (a signed-in reader, the calls switch on, a microphone and a recognizer: `setArkVoiceOffer`), Talk opens voice
 *   mode straight away. The hook runs inside the click: the call's sound is made and resumed and the microphone asked for (browsers
 *   allow both only inside a gesture) while the chat and the call screen load; the chat's call button takes the held ask
 *   (`animal-voice.ts`) and opens. Without it (or `voice: false`) Talk opens the text chat as before.
 * - A SLEEPER IS NOT TALKED TO (owner: "if animals are sleeping, they shouldn't allow talking"): the host says, for an animal, why it
 *   cannot be talked to now ("Asleep · Wakes about 06:30"), or null. Talk then opens no chat and no voice mode: it says so (the
 *   notice). Its kind (a herd, a species chat) is not it: not asked. A chat open on one that falls asleep shows the state in place of
 *   its input (`useArkTalkAsleep`: the bar and the conversation read it).
 */

import {useSyncExternalStore} from "react";
import type {ArkTalkTarget} from "@/components/ark/ark-talk-store";
import {setArkTalkHook} from "@/components/ark/ark-talk-store";
import {primeCallAudio, warmCallMicrophone} from "@/components/ask-animaldex/voice-call/call-context";
import {armAnimalCall, disarmAnimalCall} from "@/lib/ark/animal-voice";

let voiceOffer: (() => boolean) | null = null;
let talkGate: ((target: ArkTalkTarget) => string | null) | null = null;
let notice: string | null = null;
let noticeTimer: ReturnType<typeof setTimeout> | null = null;
/** The open chat's animal is asleep now (the line, or null): the bar and the chat show it in place of their input. */
let asleepLine: string | null = null;
const listeners = new Set<() => void>();

function emit() {
    listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
}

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

/** What it says now (for code outside React: the tests, the instrumented check). */
export function arkTalkNoticeNow(): string | null {
    return notice;
}

export function useArkTalkNotice(): string | null {
    return useSyncExternalStore(subscribe, () => notice, () => null);
}

export function useArkTalkAsleep(): string | null {
    return useSyncExternalStore(subscribe, () => asleepLine, () => null);
}

/** The store's hook (see `ark-talk-store.ts`): installed by the lazy speech host, taken away with it. Returns what takes it away. */
export function installArkTalkVoice(): () => void {
    setArkTalkHook((target, voice) => {
        if (!target) {
            disarmAnimalCall();
            setArkTalkAsleep(null);
            return true;
        }
        if (!target.kindOnly && talkGate) {
            let blocked: string | null = null;
            try {
                blocked = talkGate(target);
            } catch {
                blocked = null;
            }
            if (blocked) {
                disarmAnimalCall();
                setArkTalkNotice(blocked);
                return false;
            }
        }
        if (voice && target.modelSlug && arkVoiceOffered()) {
            primeCallAudio();
            warmCallMicrophone();
            armAnimalCall();
        } else disarmAnimalCall();
        return true;
    });
    return () => setArkTalkHook(null);
}
