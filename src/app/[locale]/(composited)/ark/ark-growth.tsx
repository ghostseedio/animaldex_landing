"use client";

import React, {useEffect, useState} from "react";
import ArkMomentClipButton from "@/app/[locale]/(composited)/ark/ark-moment-clip-button";
import ArkProOffer, {setArkProOfferWords} from "@/app/[locale]/(composited)/ark/ark-pro-offer";
import {isArkPro, onArkProChange, onArkProOffer, openArkProOffer, readArkPro, setArkProOfferCounter, type ArkProOfferReason} from "@/ark-scene/pro-gate";
import {setPhotoProGate, setPhotoTracker} from "@/ark-scene/photo-pro";
import type {ArkSceneHandle} from "@/ark-scene/types";
import type {ArkWords} from "@/lib/ark-words";
import type {trackArk} from "@/lib/ark-measure-client";
import ArkSpeechHost from "@/components/ark/ark-speech-host";

/**
 * GROWTH's part of the Ark page, one component loaded after the page (the page's first JavaScript stays in its budget,
 * `ark-page-weight.test.ts`): the clip button (item 3), the one Pro offer showing under it (item 4) with photo mode's
 * gate and counts (lane LOOK's `photo-pro.ts` seam), and the installable Ark's service worker (item 5). And SPEECH-BUBBLES'
 * part (`ark-speech-host.tsx`: the "Speech bubbles" setting, Talk nearby).
 */


/** Photo mode through the Ark's gate: its Pro filters and mark-off open the offer; Pro is read when it first asks
 * (photo mode listens on opening); a photo taken and how it left are counted (no filter or frame: `detail` holds only
 * how it left, `web_ark_events`). */
export function wireArkPhotoMode(track: typeof trackArk): void {
    setPhotoProGate({
        isPro: isArkPro,
        onChange: (listener) => {
            void readArkPro();
            return onArkProChange(() => listener());
        },
        offer: (reason) => void openArkProOffer(reason)
    });
    setPhotoTracker((photo) => {
        if (photo.event === "ark_photo_taken") track("ark_photo_taken");
        else track("ark_photo_shared", photo.how === "link" ? {} : {detail: photo.how});
    });
}

/** The service worker: a shell that caches only an offline page and answers nothing live (public/ark-sw.js). */
function registerArkWorker(): void {
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator) || window.self !== window.top) return;
    navigator.serviceWorker.register("/ark-sw.js", {scope: "/ark"}).catch(() => undefined);
}

type Props = {
    scene: () => ArkSceneHandle | null;
    /** What is being watched or steered, for the clip's first seconds, or null. */
    subject: string | null;
    locale: string;
    fixture: boolean;
    /** The page's own `ARK_GLASS` and `trackArk`: handed in so this lazy part imports nothing the page loads (a module
     * both loads would be counted twice over in the page's budget, `ark-page-weight.test.ts`). */
    glass: string;
    track: typeof trackArk;
    /** The page's Ark words: the Clip button's, the Pro offer's and the steering HUD's (`ark.clip`, `proOffer`, `steer`). */
    words?: ArkWords | null;
    /** /ark's More menu: a new number starts a clip (the button shows only while it films). */
    clipAsk?: number;
    /** The reader is signed in (the page's own read): voice mode on Talk needs an account (the call's replies are the reader's own). */
    signedIn?: boolean;
};

/** The clip button, and the one Pro offer showing (steering's daily limit from the scene's control notes, photo mode,
 * anyone's `openArkProOffer`)
 * after it in the Ark's stack: one line and a button, never a wall. */
export default function ArkGrowth({scene, subject, locale, fixture, glass, track, words, clipAsk, signedIn = false}: Props) {
    const [offer, setOffer] = useState<ArkProOfferReason | null>(null);
    setArkProOfferWords(words?.proOffer);
    // The steering HUD and the steered cards in the reader's language (`ark.steer`, English key by key where absent).
    useEffect(() => {
        if (words?.steer) scene()?.setSteerWords?.(words.steer);
    }, [scene, words]);
    useEffect(() => onArkProOffer((reason) => setOffer(reason)), []);
    useEffect(() => {
        setArkProOfferCounter((event, reason) => track(event, {detail: reason}));
        wireArkPhotoMode(track);
        if (!fixture) registerArkWorker();
    }, [fixture, track]);
    return (
        <>
            <ArkMomentClipButton scene={scene} subject={subject} glass={glass} track={track} words={words?.clip} ask={clipAsk} />
            {offer ? <ArkProOffer reason={offer} locale={locale} onClose={() => setOffer(null)} /> : null}
            {/* SPEECH-BUBBLES (owner 2026-12-19): the setting's words for the chat and the scene, and Talk nearby. */}
            <ArkSpeechHost scene={scene} signedIn={signedIn} words={words?.bubbles} talk={words?.simple?.talk ?? "Talk"} activity={words?.activity ?? null} asleepWords={words?.activity?.sleeping && words?.card?.wakes ? {asleep: words.activity.sleeping, wakes: words.card.wakes} : null} />
        </>
    );
}
