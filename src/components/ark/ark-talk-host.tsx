"use client";

/**
 * Draws the chat the Ark's page asked for (`ark-talk-store.ts`) in the one panel (`ark-talk-panel.tsx`): docked on the
 * right of the Ark on a wide window, over the screen on a narrow one, the same element either way. It moves the talking
 * animal's mouth with its words, on the page's own scene, and never mounts, keys or moves that scene. Mounted by the
 * site's chat surface, so the Ark's page never carries the chat's code.
 */

import {lazy, Suspense, useCallback, useEffect, useState} from "react";
import {createPortal} from "react-dom";
import {useHeaderAuth} from "@/app/[locale]/(composited)/_components/header-auth-provider";
import {useAskAnimalDex} from "@/components/ask-animaldex/ask-animaldex-provider";
import ArkTalkChat from "@/components/ark/ark-talk-chat";
// (GATHER-LIVE: loaded when a gathering opens, so the Ark page does not carry it.)
const ArkGatheringSheet = lazy(() => import("@/components/ark/ark-gathering-sheet"));
import ArkTalkPanel from "@/components/ark/ark-talk-panel";
import ArkTalkBar from "@/components/ark/ark-talk-bar";
import {closeArkTalk, useArkTalkStage, useArkTalkTarget} from "@/components/ark/ark-talk-store";
import {useArkTalkBubbles, useArkTalkCollapsed} from "@/components/ark/ark-talk-bubbles";
import {onAnimalVoice, voiceIsAbout} from "@/lib/ark/animal-voice";
import {ARK_TALK_DOCK_MIN_WIDTH, arkTalkPresentation, type ArkTalkPresentation} from "@/lib/ark-talk-layout";

export default function ArkTalkHost() {
    const {locale} = useAskAnimalDex();
    const signedIn = Boolean(useHeaderAuth().session?.user);
    const target = useArkTalkTarget();
    const stage = useArkTalkStage();
    const scene = stage?.scene ?? null;
    // SPEECH-BUBBLES (owner 2026-12-19): the chat hidden, its animal's words over its head in the Ark.
    const collapsed = useArkTalkCollapsed();
    const bubbles = useArkTalkBubbles();
    // Read at once (this component only ever draws after a tap, in the browser): no first frame as the wrong presentation.
    const [presentation, setPresentation] = useState<ArkTalkPresentation>(() => (typeof window === "undefined" ? "overlay" : arkTalkPresentation(window.innerWidth)));
    useEffect(() => {
        const query = window.matchMedia(`(min-width: ${ARK_TALK_DOCK_MIN_WIDTH}px)`);
        const update = () => setPresentation(arkTalkPresentation(window.innerWidth));
        update();
        query.addEventListener("change", update);
        return () => query.removeEventListener("change", update);
    }, []);
    const close = useCallback(() => closeArkTalk(), []);
    // In the Ark's full screen only what is inside its frame is drawn, so the chat goes in there.
    const [frame, setFrame] = useState<Element | null>(null);
    useEffect(() => {
        const update = () => setFrame(document.fullscreenElement ?? document.body);
        update();
        document.addEventListener("fullscreenchange", update);
        return () => document.removeEventListener("fullscreenchange", update);
    }, []);

    useEffect(() => {
        if (!target) return;
        const onKey = (event: KeyboardEvent) => {
            if (event.key === "Escape" && !event.defaultPrevented) close();
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [target, close]);

    useEffect(() => {
        const slug = target?.modelSlug;
        if (!target || !slug || !scene) return;
        const off = onAnimalVoice((event) => {
            const handle = scene();
            if (!handle || !voiceIsAbout(event, {slug, speciesProfileId: null})) return;
            if (event.kind === "voicewait") handle.voiceWait?.(event.on);
            else if (event.kind === "talking") handle.setTalking({slug, animalId: target.animalId, active: event.active});
            else if (event.kind === "text") handle.talkText(event.chunk);
            else if (event.kind === "said") handle.said?.(event.text);
            else {
                handle.talkPulse(0.9);
                if (typeof event.word === "number") handle.talkWord?.(event.word, event.text ?? null);
            }
        });
        return () => {
            off();
            scene()?.setTalking(null);
        };
    }, [target, scene]);

    // The scene shows the chat's words over the animal only while the chat is hidden.
    useEffect(() => {
        if (!scene) return;
        scene()?.setBubbles?.({chat: Boolean(target) && collapsed});
    }, [scene, target, collapsed]);
    useEffect(() => () => {
        scene?.()?.setBubbles?.({chat: false});
    }, [scene]);
    const setFoot = useCallback((pixels: number) => scene?.()?.setSpeechFoot?.(pixels), [scene]);

    if (!target || !frame) return null;
    // One panel and one chat, whatever the width: a resize or a switch of animal changes the panel's classes or the chat's
    // key, and nothing above the portal (the Ark's scene least of all) is rebuilt.
    return createPortal(
        <>
            <ArkTalkPanel label={target.name} presentation={presentation} collapsed={collapsed}>
                {target.gathering ? (
                    <Suspense fallback={null}>
                        <ArkGatheringSheet key={`${target.animalId}:gathering`} target={target.gathering.captureId ? {captureId: target.gathering.captureId} : {animalId: target.animalId}} name={target.name} locale={locale} onClose={close} docked />
                    </Suspense>
                ) : (
                    <ArkTalkChat key={`${target.animalId}:${target.kindOnly ? "kind" : target.own ? "own" : "self"}`} target={target} locale={locale} onClose={close} inPlace />
                )}
            </ArkTalkPanel>
            {/* SPEECH-BUBBLES: the chat hidden, its bar at the foot of the Ark. */}
            {collapsed && bubbles && (
                <ArkTalkBar name={target.name} slug={target.modelSlug} locale={locale} words={bubbles.words} signedIn={signedIn} onHeight={setFoot} />
            )}
        </>,
        frame
    );
}
