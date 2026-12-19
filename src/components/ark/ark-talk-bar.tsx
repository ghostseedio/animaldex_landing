"use client";

/**
 * SPEECH-BUBBLES (owner 2026-12-19): an Ark animal's chat, hidden. The chat steps aside (`ark-talk-panel.tsx` keeps it
 * mounted, out of sight) and the Ark has the whole screen: the animal's replies show over its head (the scene's
 * `speech-scene.ts`) and this bar at the foot is all that is left of the chat: its face (lit while it talks), a line to
 * say something (typed, or the mic: the words go in the line, never sent by themselves), Send, and Open chat.
 *
 * `ArkTalkHideButton` is the chat header's way in: shown only on the Ark's page with the "Speech bubbles" setting on.
 */

import {useEffect, useRef, useState} from "react";
import {DictationButton} from "@/components/ask-animaldex/dictation-views";
import {useDictation} from "@/components/ask-animaldex/use-dictation";
import {useArkTalkTarget} from "@/components/ark/ark-talk-store";
import {setArkTalkCollapsed, useArkTalkBubbles, type ArkBubbleWords} from "@/components/ark/ark-talk-bubbles";
import {callCopy, callSpeechLanguage} from "@/lib/ask-animaldex/call-copy";
import {onAnimalVoice, requestAnimalSay} from "@/lib/ark/animal-voice";
import {getSpeciesImageRoute} from "@/lib/species-image-public";

function fill(template: string, name: string): string {
    return template.replace("{name}", name);
}

/** The chat header's "Hide chat": the Ark full, the chat's words in bubbles. Nothing off the Ark's page. */
export function ArkTalkHideButton() {
    const target = useArkTalkTarget();
    const bubbles = useArkTalkBubbles();
    if (!target || !bubbles?.on) return null;
    return (
        <button
            type="button"
            onClick={() => setArkTalkCollapsed(true)}
            aria-label={bubbles.words.hide}
            title={bubbles.words.hide}
            className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-ink-300 transition-colors hover:bg-white/8 hover:text-white active:bg-white/12"
            data-testid="ark-talk-hide"
        >
            {/* Two corners drawn in: the chat folds away into the Ark. */}
            <svg viewBox="0 0 20 20" className="h-[17px] w-[17px]" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M3.5 8.5h4v-4M16.5 11.5h-4v4M7.5 8.5L3 4M12.5 11.5L17 16" />
            </svg>
        </button>
    );
}

export default function ArkTalkBar({name, slug, locale, words, signedIn, onHeight}: {
    name: string;
    slug: string | null;
    locale: string;
    words: ArkBubbleWords;
    signedIn: boolean;
    /** How tall the bar stands from the view's foot (px): the reader's own bubble rises above it. */
    onHeight?: (pixels: number) => void;
}) {
    const [text, setText] = useState("");
    const textRef = useRef(text);
    textRef.current = text;
    const [talking, setTalking] = useState(false);
    const [refused, setRefused] = useState(false);
    const input = useRef<HTMLInputElement | null>(null);
    const bar = useRef<HTMLFormElement | null>(null);
    const copy = callCopy(locale);
    const dictation = useDictation({
        language: callSpeechLanguage(locale),
        serverHearing: signedIn,
        getText: () => textRef.current,
        setText
    });

    // Its face is lit while it answers (typing or heard).
    useEffect(() => onAnimalVoice((event) => {
        if (event.kind === "talking" && (!slug || event.slug === slug)) setTalking(event.active);
    }), [slug]);

    useEffect(() => {
        const node = bar.current;
        if (!node || !onHeight) return;
        const measure = () => onHeight(window.innerHeight - node.getBoundingClientRect().top + 14);
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(node);
        window.addEventListener("resize", measure);
        return () => {
            observer.disconnect();
            window.removeEventListener("resize", measure);
        };
    }, [onHeight]);

    const send = () => {
        const said = text.trim();
        if (!said) return;
        if (dictation.active) void dictation.stop();
        // (The chat takes it unless it is still answering: then the words stay in the line.)
        if (requestAnimalSay(said)) {
            setText("");
            setRefused(false);
        } else setRefused(true);
    };

    return (
        <form
            ref={bar}
            aria-label={name}
            onSubmit={(event) => {
                event.preventDefault();
                send();
            }}
            className="ark-talk-bar fixed bottom-[max(0.9rem,calc(env(safe-area-inset-bottom)+0.6rem))] left-1/2 z-[61] flex w-[min(36rem,calc(100vw-1.25rem))] -translate-x-1/2 items-center gap-1.5 rounded-full border border-white/12 bg-[rgba(10,14,20,0.86)] py-1.5 pl-1.5 pr-1.5 shadow-[0_16px_44px_rgba(0,0,0,0.45)] backdrop-blur-xl"
            data-testid="ark-talk-bar"
        >
            <button
                type="button"
                onClick={() => setArkTalkCollapsed(false)}
                aria-label={words.open}
                title={words.open}
                className="group relative grid h-10 w-10 shrink-0 place-items-center rounded-full"
                data-testid="ark-talk-open"
            >
                <span aria-hidden="true" className={`absolute inset-0 rounded-full ring-2 transition-[box-shadow,opacity] duration-300 ${talking ? "animate-pulse ring-[#ffd666] shadow-[0_0_18px_rgba(255,214,102,0.55)]" : "ring-white/15"}`} />
                {slug ? (
                    // eslint-disable-next-line @next/next/no-img-element -- the artwork route redirects, which next/image refuses
                    <img src={getSpeciesImageRoute(slug)} alt="" className="h-9 w-9 rounded-full bg-white/5 object-contain p-0.5 transition-transform group-hover:scale-105" />
                ) : (
                    <span aria-hidden="true" className="h-9 w-9 rounded-full bg-white/10" />
                )}
                <span aria-hidden="true" className="absolute -right-0.5 -top-0.5 grid h-4 w-4 place-items-center rounded-full bg-[#c8fa63] text-[#0e140e] shadow">
                    <svg viewBox="0 0 12 12" className="h-2.5 w-2.5" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"><path d="M4 2.5h5.5V8M9.5 2.5L3 9" /></svg>
                </span>
            </button>
            <input
                ref={input}
                value={text}
                onChange={(event) => {
                    setText(event.target.value);
                    setRefused(false);
                }}
                enterKeyHint="send"
                aria-label={fill(words.placeholder, name)}
                placeholder={fill(words.placeholder, name)}
                aria-invalid={refused || undefined}
                className={`min-w-0 flex-1 bg-transparent px-2 text-[15px] text-white outline-none placeholder:text-ink-400 ${refused ? "text-ink-300" : ""}`}
                data-testid="ark-talk-bar-input"
            />
            {dictation.available ? (
                <DictationButton
                    active={dictation.phase === "starting" || dictation.phase === "listening"}
                    busy={dictation.phase === "transcribing"}
                    copy={copy}
                    onStart={() => void dictation.start()}
                    onStop={() => void dictation.stop()}
                />
            ) : null}
            <button
                type="submit"
                disabled={!text.trim()}
                aria-label={words.send}
                title={words.send}
                className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#c8fa63] text-[#0e140e] transition-[transform,opacity] hover:scale-105 active:scale-95 disabled:opacity-30 disabled:hover:scale-100"
                data-testid="ark-talk-bar-send"
            >
                <svg viewBox="0 0 20 20" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M10 15.5v-11M5 9.5l5-5 5 5" /></svg>
            </button>
        </form>
    );
}
