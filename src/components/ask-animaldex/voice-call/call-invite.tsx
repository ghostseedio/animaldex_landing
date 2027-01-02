"use client";

/**
 * The call, before there is one (the owner, 2027-01-02: "it should still show but route people to login first"): the same full screen with the
 * living animal where it lives, saying one line, and one button.
 *
 * - signed out: "Sign in", and "Keep typing" as the quiet way out. No microphone is asked for and nothing is asked of the AI: the line is
 *   the site's own, its mouth moves to the line's words without a sound.
 * - back from signing in, in a browser that wants a press before it lets sound start: "Start talking".
 */

import {useCallback, useEffect, useMemo, useRef, useState} from "react";
import Link from "@/app/[locale]/_components/link";
import TalkingModelView from "@/components/ask-animaldex/voice-call/talking-model-view";
import {CallBackdrop, RoundButton, SpokenText, useCallScene} from "@/components/ask-animaldex/voice-call/voice-call-screen";
import {ChevronDownIcon} from "@/components/ask-animaldex/voice-call/call-icons";
import type {CallCopy} from "@/lib/ask-animaldex/call-copy";
import {silentSpeech, silentSpeechDecibels} from "@/lib/ask-animaldex/silent-speech";
import type {TalkingModelAsset} from "@/lib/talking-models/catalog";

/** The way to sign in, and what is kept for the way back. */
export type CallSignInWay = {href: string; onLeave: () => void};

const BUTTON = "grid min-h-12 w-full place-items-center rounded-control bg-primary-400 px-6 text-[15px] font-bold text-canvas-950 transition-colors hover:bg-primary-300 active:bg-primary-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white";

export default function CallInvite({animalName, lesson, asset, copy, signIn, onStart, onClose}: {
    animalName: string;
    lesson: string | null;
    asset: TalkingModelAsset;
    copy: CallCopy;
    /** Null: signed in already, the press starts the call. */
    signIn: CallSignInWay | null;
    onStart: () => void;
    onClose: () => void;
}) {
    const line = signIn ? copy.signInLine : copy.startTalkingLine;
    const words = useMemo(() => silentSpeech(line), [line]);
    const scene = useCallScene(asset.slug);
    const box = useRef<HTMLDivElement | null>(null);
    // It speaks once it stands there (again on a tap); with reduced motion the line simply stands.
    const [spoken, setSpoken] = useState<number | null>(null);
    const spokenRef = useRef(spoken);
    spokenRef.current = spoken;
    const say = useCallback(() => {
        if (!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) setSpoken(performance.now());
    }, []);
    const seconds = useCallback(() => {
        if (spokenRef.current === null) return null;
        const at = (performance.now() - spokenRef.current) / 1000;
        return at > words[words.length - 1].end + 0.1 ? null : at;
    }, [words]);
    const decibels = useCallback(() => silentSpeechDecibels(words, seconds()), [words, seconds]);

    useEffect(() => {
        const opener = document.activeElement;
        box.current?.querySelector<HTMLElement>("[data-primary]")?.focus({preventScroll: true});
        const overflow = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        return () => {
            document.body.style.overflow = overflow;
            if (opener instanceof HTMLElement) opener.focus({preventScroll: true});
        };
    }, []);
    const closeRef = useRef(onClose);
    closeRef.current = onClose;
    useEffect(() => {
        const onKey = (event: KeyboardEvent) => {
            if (event.key === "Escape") {
                // (This closes, and not the chat under it too.)
                event.stopPropagation();
                closeRef.current();
            } else if (event.key === "Tab") {
                const stops = Array.from(box.current?.querySelectorAll<HTMLElement>("button, a[href]") ?? []);
                const edge = event.shiftKey ? stops[0] : stops[stops.length - 1];
                if (document.activeElement === edge || !box.current?.contains(document.activeElement)) {
                    event.preventDefault();
                    (event.shiftKey ? stops[stops.length - 1] : stops[0])?.focus();
                }
            }
        };
        window.addEventListener("keydown", onKey, true);
        return () => window.removeEventListener("keydown", onKey, true);
    }, []);

    return (
        <div
            ref={box}
            role="dialog"
            aria-modal="true"
            aria-label={copy.talkTo.replace("{animal}", animalName)}
            className="theme-dark fixed inset-0 z-[90] overflow-hidden bg-[#07100B] text-white [color-scheme:dark]"
            data-testid="animal-call-invite"
        >
            <CallBackdrop scene={scene} />
            <div className="relative flex h-full flex-col" style={{paddingTop: "env(safe-area-inset-top)", paddingBottom: "env(safe-area-inset-bottom)"}}>
                <div className="flex items-start px-4 pt-1.5">
                    <RoundButton label={copy.keepTyping} size={44} onClick={onClose}>
                        <ChevronDownIcon size={16} />
                    </RoundButton>
                    <div className="min-w-0 flex-1 px-2 pt-1 text-center">
                        <p className="truncate text-[19px] font-semibold leading-tight">{animalName}</p>
                        {lesson ? <p className="mt-1 line-clamp-2 text-[13px] leading-4 text-white/75">{lesson}</p> : null}
                    </div>
                    <span aria-hidden="true" className="w-11 shrink-0" />
                </div>
                <div
                    className="relative min-h-[96px]"
                    style={{
                        flex: "0 1 56%",
                        WebkitMaskImage: "linear-gradient(to bottom, black 80%, transparent 100%)",
                        maskImage: "linear-gradient(to bottom, black 80%, transparent 100%)"
                    }}
                    aria-label={animalName}
                >
                    <TalkingModelView
                        asset={asset}
                        decibels={decibels}
                        unavailableLabel={copy.cantBeShown.replace("{animal}", animalName)}
                        onTap={say}
                        onReady={say}
                    />
                </div>
                <div className="border-y border-white/10 bg-black/[0.28]">
                    <div className="mx-auto w-full max-w-md px-5 py-4 text-[17px] font-medium leading-snug">
                        <p className="sr-only" role="status">{line}</p>
                        <div aria-hidden="true">{spoken === null ? <p className="py-0.5">{line}</p> : <SpokenText key={spoken} words={words} heard={seconds} />}</div>
                    </div>
                </div>
                <div className="mx-auto mt-auto flex w-full max-w-md flex-col items-center gap-1.5 px-5 pb-6 pt-5">
                    {signIn
                        ? <Link href={signIn.href} onClick={signIn.onLeave} className={BUTTON} data-primary="" data-testid="animal-call-sign-in">{copy.signIn}</Link>
                        : <button type="button" onClick={onStart} className={BUTTON} data-primary="" data-testid="animal-call-start">{copy.startTalking}</button>}
                    <button
                        type="button"
                        onClick={onClose}
                        className="min-h-11 rounded-control px-4 text-[14px] font-semibold text-white/75 transition-colors hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
                        data-testid="animal-call-keep-typing"
                    >
                        {copy.keepTyping}
                    </button>
                </div>
            </div>
        </div>
    );
}
