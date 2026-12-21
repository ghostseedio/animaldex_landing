"use client";

/**
 * SPEECH-BUBBLES (owner 2026-12-19) on the Ark's page, in its own chunk (the page's static weight is capped): the
 * "Speech bubbles" setting (on unless turned off on this device, `ARK_BUBBLES_KEY`) and its words go to the chat's store
 * (the chat's Hide button, the hidden chat's bar, the More menu's switch) and to the scene (`setBubbles`); and, while the
 * reader steers or follows an animal, Talk nearby (`ark-talk-nearby.tsx`). And the scene's "Back to {name}" chip
 * (REFOCUS, owner 2026-12-20: it is told the chat's animal and its words, and a chat open holds the idle Watch).
 */

import {useCallback, useEffect, useMemo} from "react";
import type {ArkAnimal, ArkSceneHandle} from "@/ark-scene/types";
import ArkTalkNearby from "@/components/ark/ark-talk-nearby";
import {useHeaderAuth} from "@/app/[locale]/(composited)/_components/header-auth-provider";
import {arkTalkTargetOf, openArkTalk, setArkVoiceOffer, useArkTalkTarget} from "@/components/ark/ark-talk-store";
import {browserCanCall} from "@/components/ask-animaldex/voice-call/call-listener";
import {askCallsOffered} from "@/lib/ask-animaldex/call-gate";
import {ARK_BUBBLES_KEY, setArkTalkBubbles, setArkTalkCollapsed, useArkTalkBubbles, type ArkBubbleWords} from "@/components/ark/ark-talk-bubbles";

export default function ArkSpeechHost({scene, words, talk}: {
    scene: () => ArkSceneHandle | null;
    words: (Partial<ArkBubbleWords> & {back?: string}) | undefined;
    /** The Ark's "Talk" (`ark.simple.talk`). */
    talk: string;
}) {
    // WEB-ARK-VOICE (owner 2026-12-21): where this reader and browser can hold a call, Talk opens VOICE MODE (`openArkTalk`).
    const signedIn = Boolean(useHeaderAuth().session?.user);
    useEffect(() => {
        setArkVoiceOffer(() => askCallsOffered(signedIn) && browserCanCall({serverHearing: signedIn}));
        return () => setArkVoiceOffer(null);
    }, [signedIn]);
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
        voice: words?.voice ?? "Talk to {name} by voice",
        closeBar: words?.closeBar ?? "Close",
        move: words?.move ?? "Move",
        call: words?.call
    }), [words]);
    const bubbles = useArkTalkBubbles();
    const on = bubbles?.on ?? true;

    // REFOCUS: the scene's chip comes back to the chat's animal (else the one selected or followed), in the page's words;
    // while a chat is open the idle Watch stays off. (The scene may come up after this: asked again until it is there.)
    const chatAnimal = useArkTalkTarget()?.animalId ?? null;
    const backLabel = words?.back ?? "Back to {name}";
    useEffect(() => {
        const apply = () => {
            const handle = scene();
            if (!handle?.setRefocus) return false;
            handle.setRefocus({id: chatAnimal, label: backLabel});
            handle.holdWatch?.(chatAnimal !== null);
            return true;
        };
        if (apply()) return;
        const timer = window.setInterval(() => {
            if (apply()) window.clearInterval(timer);
        }, 1000);
        return () => window.clearInterval(timer);
    }, [chatAnimal, backLabel, scene]);
    useEffect(() => () => {
        const handle = scene();
        handle?.holdWatch?.(false);
        handle?.setRefocus?.({id: null, label: null});
    }, [scene]);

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

    if (!on) return null;
    return <ArkTalkNearby scene={scene} talk={talk} onTalk={onTalk} />;
}
