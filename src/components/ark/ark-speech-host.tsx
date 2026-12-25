"use client";

/**
 * SPEECH-BUBBLES (owner 2026-12-19) on the Ark's page, in its own chunk (the page's static weight is capped): the
 * "Speech bubbles" setting (on unless turned off on this device, `ARK_BUBBLES_KEY`) and its words go to the chat's store
 * (the chat's Hide button, the hidden chat's bar, the More menu's switch) and to the scene (`setBubbles`); and, while the
 * reader steers or follows an animal, Talk nearby (`ark-talk-nearby.tsx`). And the scene's "Back to {name}" chip
 * (REFOCUS, owner 2026-12-20: it is told the chat's animal and its words, and a chat open holds the idle Watch).
 */

import {useCallback, useEffect, useMemo, useRef} from "react";
import {arkNamedIconUrl} from "@/lib/ark-named-icon";
import type {ArkAnimal, ArkSceneHandle} from "@/ark-scene/types";
import type {ArkActivityWords} from "@/lib/ark-animal-status";
import ArkTalkNearby from "@/components/ark/ark-talk-nearby";
import {arkTalkTargetOf, openArkTalk, useArkTalkTarget} from "@/components/ark/ark-talk-store";
import {installArkTalkVoice, setArkTalkAsleep, setArkTalkGate, setArkVoiceOffer, useArkTalkNotice} from "@/components/ark/ark-talk-voice";
import {browserCanCall} from "@/components/ask-animaldex/voice-call/call-listener";
import {askCallsOffered} from "@/lib/ask-animaldex/call-gate";
import {arkAsleepLine, type ArkAsleepWords} from "@/lib/ark-asleep";
import {disarmAnimalCall} from "@/lib/ark/animal-voice";
import {arkIslandTime} from "@/lib/ark-animal-status";
import {ARK_BUBBLES_KEY, setArkTalkBubbles, setArkTalkCollapsed, useArkTalkBubbles, type ArkBubbleWords} from "@/components/ark/ark-talk-bubbles";

export default function ArkSpeechHost({scene, words, talk, activity, asleepWords = null, signedIn = false}: {
    scene: () => ArkSceneHandle | null;
    /** "Asleep" and "Wakes about {time}" (`ark.activity.sleeping`, `ark.card.wakes`): what stands in place of Talk while the animal sleeps. */
    asleepWords?: ArkAsleepWords | null;
    /** The reader is signed in (given by the page, which has read it: the lazy chunk adds no import of the header's provider). */
    signedIn?: boolean;
    words: (Partial<ArkBubbleWords> & {back?: string}) | undefined;
    /** The Ark's "Talk" (`ark.simple.talk`). */
    talk: string;
    /** The Ark's activity words (`ark.activity`): what the chat's animal is doing, said on the chip when it is asleep out of sight. */
    activity?: ArkActivityWords | null;
}) {
    // WEB-ARK-VOICE (owner 2026-12-21): where this reader and browser can hold a call, Talk opens VOICE MODE (`openArkTalk`).
    useEffect(() => installArkTalkVoice(), []);
    useEffect(() => {
        setArkVoiceOffer(() => askCallsOffered(signedIn) && browserCanCall({serverHearing: signedIn}));
        return () => setArkVoiceOffer(null);
    }, [signedIn]);
    // WEB-ARK-VOICE (owner 2026-12-21: "if animals are sleeping, they shouldn't allow talking"): Talk on a sleeper says so ("Asleep ·
    // Wakes about 06:30") instead of opening a chat, and a chat open on one that falls asleep shows it in place of its input.
    const asleepRef = useRef<ArkAsleepWords | null>(asleepWords);
    asleepRef.current = asleepWords;
    const localeOf = () => (typeof document !== "undefined" && document.documentElement.lang) || "en";
    useEffect(() => {
        setArkTalkGate((target) => arkAsleepLine(scene()?.animalStatus?.(target.animalId) ?? null, asleepRef.current, localeOf(), arkIslandTime));
        return () => setArkTalkGate(null);
    }, [scene]);
    const notice = useArkTalkNotice();
    // Straight into the bubbles: its words over its head, the bar at the foot.
    const onTalk = useCallback((animal: ArkAnimal) => {
        openArkTalk(arkTalkTargetOf(animal));
        setArkTalkCollapsed(true);
    }, []);
    const full = useMemo<ArkBubbleWords>(() => ({
        label: words?.label ?? "Speech bubbles",
        hint: words?.hint ?? "What animals say shows above their heads while the chat is hidden.",
        hide: words?.hide ?? "Hide chat",
        open: words?.open ?? "Open chat",
        placeholder: words?.placeholder ?? "Say something to {name}…",
        send: words?.send ?? "Send",
        voice: words?.voice ?? "Call {name}",
        closeBar: words?.closeBar ?? "Close",
        move: words?.move ?? "Move",
        call: words?.call
    }), [words]);
    const bubbles = useArkTalkBubbles();
    const on = bubbles?.on ?? true;

    // REFOCUS: the scene's chip comes back to the chat's animal (only while its chat is open), in the page's words;
    // while a chat is open the idle Watch stays off. (The scene may come up after this: asked again until it is there.)
    // (Whatever layout the chat is drawn in, the side drawer, the focus panel's chat or the bar: it is the one store's target.)
    const chat = useArkTalkTarget();
    const chatOpen = chat !== null;
    // A chat open on an animal that falls asleep shows its state in place of its input (WEB-ARK-VOICE).
    useEffect(() => {
        if (!chat || chat.kindOnly) {
            setArkTalkAsleep(null);
            // (The chat closed: a call held for its Talk is spent, it never opens by itself later.)
            if (!chat) disarmAnimalCall();
            return;
        }
        const read = () => setArkTalkAsleep(arkAsleepLine(scene()?.animalStatus?.(chat.animalId) ?? null, asleepRef.current, localeOf(), arkIslandTime));
        read();
        const timer = window.setInterval(read, 2500);
        return () => window.clearInterval(timer);
    }, [chat, scene]);
    // (A chat with its KIND, a herd's or "talk to its kind instead", is not with an animal: no chip, the idle Watch still stays off.)
    const chatAnimal = chat && !chat.kindOnly ? chat.animalId : null;
    const chatName = chat && !chat.kindOnly ? chat.name : null;
    const chatSlug = chat && !chat.kindOnly ? chat.modelSlug : null;
    const backLabel = words?.back ?? "Back to {name}";
    useEffect(() => {
        const apply = () => {
            const handle = scene();
            if (!handle?.setRefocus) return false;
            // (Its name and icon go with it: the scene may not have the animal yet, the other island's before the town has joined,
            // and the chip is still about it, never about another animal. The chat opening flies the camera to it unless it is in sight.)
            handle.setRefocus({id: chatAnimal, label: backLabel, name: chatName, icon: chatSlug ? arkNamedIconUrl(chatSlug) : null});
            handle.holdWatch?.(chatOpen);
            return true;
        };
        if (apply()) return;
        const timer = window.setInterval(() => {
            if (apply()) window.clearInterval(timer);
        }, 1000);
        return () => window.clearInterval(timer);
    }, [chatAnimal, chatOpen, chatName, chatSlug, backLabel, scene]);
    useEffect(() => () => {
        const handle = scene();
        handle?.holdWatch?.(false);
        handle?.setRefocus?.({id: null, label: null});
    }, [scene]);
    // What the chat's animal is doing, in these words, a couple of times a second at most: said on the chip when it is asleep out of sight.
    useEffect(() => {
        if (!chatAnimal || !activity) return undefined;
        const read = () => {
            const handle = scene();
            const status = handle?.animalStatus?.(chatAnimal) ?? null;
            const line = status ? status.line ?? (status.activity ? activity[status.activity] || null : null) : null;
            handle?.setRefocus?.({where: line});
        };
        read();
        const timer = window.setInterval(read, 2000);
        return () => window.clearInterval(timer);
    }, [chatAnimal, activity, scene]);

    useEffect(() => {
        let kept = true;
        try {
            kept = window.localStorage.getItem(ARK_BUBBLES_KEY) !== "0";
        } catch {
            // On, then.
        }
        setArkTalkBubbles({words: full, on: kept});
        return () => setArkTalkBubbles(null);
        // (The setting is read once; the words follow the page's language.)
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    useEffect(() => {
        if (bubbles && bubbles.words !== full) setArkTalkBubbles({words: full, on: bubbles.on});
    }, [full, bubbles]);
    // The scene follows the setting (it may come up after this: asked again until it is there).
    useEffect(() => {
        if (scene()?.setBubbles) {
            scene()!.setBubbles!({enabled: on});
            return;
        }
        const timer = window.setInterval(() => {
            const handle = scene();
            if (!handle?.setBubbles) return;
            handle.setBubbles({enabled: on});
            window.clearInterval(timer);
        }, 1000);
        return () => window.clearInterval(timer);
    }, [on, scene]);

    return (
        <>
            {on ? <ArkTalkNearby scene={scene} talk={talk} onTalk={onTalk} /> : null}
            {notice ? (
                <div className="pointer-events-none fixed inset-x-0 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-[63] flex justify-center px-3">
                    <p role="status" className="rounded-full border border-white/12 bg-[rgba(10,14,20,0.92)] px-4 py-2 text-[13.5px] font-semibold text-ink-100 shadow-[0_10px_30px_rgba(0,0,0,0.4)]" data-testid="ark-talk-notice">{notice}</p>
                </div>
            ) : null}
        </>
    );
}
