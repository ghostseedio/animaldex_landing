"use client";

/**
 * Draws the visitor chat the Ark's page asked for (`ark-talk-store.ts`): a
 * dock beside the 3D Ark on a wide window, else a sheet; and moves the
 * talking animal's mouth with its words, on the page's own scene. Mounted by
 * the site's chat surface, so the Ark's page never carries the chat's code.
 */

import {useCallback, useEffect, useState} from "react";
import {createPortal} from "react-dom";
import {useAskAnimalDex} from "@/components/ask-animaldex/ask-animaldex-provider";
import ArkTalkChat from "@/components/ark/ark-talk-chat";
import ArkTalkDock from "@/components/ark/ark-talk-dock";
import ArkTalkSheet from "@/components/ark/ark-talk-sheet";
import {closeArkTalk, useArkTalkStage, useArkTalkTarget} from "@/components/ark/ark-talk-store";
import {onAnimalVoice, voiceIsAbout} from "@/lib/ark/animal-voice";

export default function ArkTalkHost() {
    const {locale} = useAskAnimalDex();
    const target = useArkTalkTarget();
    const stage = useArkTalkStage();
    const scene = stage?.scene ?? null;
    const [wide, setWide] = useState(false);
    useEffect(() => {
        const query = window.matchMedia("(min-width: 1024px)");
        const update = () => setWide(query.matches);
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
            if (event.kind === "talking") handle.setTalking({slug, animalId: target.animalId, active: event.active});
            else if (event.kind === "text") handle.talkText(event.chunk);
            else handle.talkPulse(0.9);
        });
        return () => {
            off();
            scene()?.setTalking(null);
        };
    }, [target, scene]);

    if (!target || !frame) return null;
    const chat = <ArkTalkChat key={target.animalId} target={target} locale={locale} onClose={close} />;
    return createPortal(wide && !stage?.lite
        ? <ArkTalkDock label={target.name}>{chat}</ArkTalkDock>
        : <ArkTalkSheet label={target.name}>{chat}</ArkTalkSheet>, frame);
}
