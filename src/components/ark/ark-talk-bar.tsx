"use client";

/**
 * SPEECH-BUBBLES (owner 2026-12-19): an Ark animal's chat, hidden. The chat steps aside (`ark-talk-panel.tsx` keeps it
 * mounted, out of sight) and the Ark has the whole screen: the animal's replies show over its head (the scene's
 * `speech-scene.ts`) and this bar at the foot is all that is left of the chat: its face (lit while it talks), a line to
 * say something (typed, or the mic: the words go in the line, never sent by themselves), Send, and Open chat.
 *
 * WEB-ARK-VOICE (owner 2026-12-21): the bar also has the waveform of the apps' composers (voice mode, the live spoken conversation,
 * shown where this chat can hold a call), a cross that closes it (it does not come back by itself: Talk brings it), and a grip
 * the reader drags to put it where it is out of the way (kept on this device, snapped to the edges and the centre, put back to
 * its place when the window no longer fits it). It stands clear of the live log and the guide bar, which stand on it.
 *
 * `ArkTalkHideButton` is the chat header's way in: shown only on the Ark's page with the "Speech bubbles" setting on.
 */

import {useCallback, useEffect, useRef, useState, useSyncExternalStore} from "react";
import {DictationButton} from "@/components/ask-animaldex/dictation-views";
import {useDictation} from "@/components/ask-animaldex/use-dictation";
import {afterSentEcho} from "@/lib/ask-animaldex/sent-field";
import {closeArkTalk, useArkTalkTarget} from "@/components/ark/ark-talk-store";
import {useArkTalkAsleep} from "@/components/ark/ark-talk-voice";
import {setArkTalkCollapsed, useArkTalkBubbles, type ArkBubbleWords} from "@/components/ark/ark-talk-bubbles";
import {primeCallAudio, warmCallMicrophone} from "@/components/ask-animaldex/voice-call/call-context";
import {WaveIcon} from "@/components/ask-animaldex/voice-call/call-icons";
import {callCopyWith, callSpeechLanguage} from "@/lib/ask-animaldex/call-copy";
import {animalCallOffered, onAnimalCallOffered, onAnimalTypeRequest, onAnimalVoice, requestAnimalCall, requestAnimalSay} from "@/lib/ark/animal-voice";
import {ARK_GUIDE_BAR_EVENT, ARK_TALK_BAR_HEIGHT_VAR} from "@/lib/ark-guide-bar-layout";
import {
    ARK_BAR_KEY,
    arkBarClamp,
    arkBarFits,
    arkBarFootHeight,
    arkBarIsDefault,
    arkBarRead,
    arkBarSnap,
    arkBarWrite,
    type ArkBarOffset
} from "@/lib/ark-talk-bar-pos";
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
    /** The message just sent: a keyboard may still write it back (`sent-field.ts`). */
    const sentRef = useRef({sent: "", sentAt: 0});
    const [talking, setTalking] = useState(false);
    const [refused, setRefused] = useState(false);
    const [note, setNote] = useState<string | null>(null);
    const input = useRef<HTMLInputElement | null>(null);
    const bar = useRef<HTMLFormElement | null>(null);
    const copy = callCopyWith(locale, words.call);
    const dictation = useDictation({
        language: callSpeechLanguage(locale),
        serverHearing: signedIn,
        getText: () => textRef.current,
        setText
    });
    // Voice mode's waveform: only where this chat can hold a call (its call button is mounted in the hidden chat).
    const voiceOffered = useSyncExternalStore(onAnimalCallOffered, animalCallOffered, () => false);
    // A sleeping animal takes no message and no call (owner 2026-12-21): its state stands where the line was.
    const asleep = useArkTalkAsleep();

    // Its face is lit while it answers (typing or heard).
    useEffect(() => onAnimalVoice((event) => {
        if (event.kind === "talking" && (!slug || event.slug === slug)) setTalking(event.active);
    }), [slug]);

    // "Type instead" on the call (or a microphone that is off): the cursor comes here, with the reason.
    useEffect(() => onAnimalTypeRequest((why) => {
        setNote(why);
        window.setTimeout(() => input.current?.focus(), 60);
        return true;
    }), []);
    useEffect(() => {
        if (!note) return;
        const timer = window.setTimeout(() => setNote(null), 12_000);
        return () => window.clearTimeout(timer);
    }, [note]);

    // MARK: Where it stands (WEB-ARK-VOICE: moveable)
    const [offset, setOffset] = useState<ArkBarOffset>({dx: 0, dy: 0});
    const offsetRef = useRef(offset);
    offsetRef.current = offset;
    const [dragging, setDragging] = useState(false);
    const boxOf = useCallback(() => {
        const rect = bar.current?.getBoundingClientRect();
        return {width: rect?.width ?? 0, height: rect?.height ?? 0};
    }, []);
    const viewOf = () => ({width: window.innerWidth, height: window.innerHeight});
    useEffect(() => {
        let kept = {dx: 0, dy: 0};
        try {
            kept = arkBarRead(window.localStorage.getItem(ARK_BAR_KEY));
        } catch {
            // The default place.
        }
        const box = boxOf();
        // (A place that does not fit this window is not used, and forgotten.)
        if (!arkBarIsDefault(kept) && box.width > 0 && arkBarFits(kept, box, viewOf())) setOffset(kept);
        else if (!arkBarIsDefault(kept)) forget();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    const forget = () => {
        try {
            window.localStorage.removeItem(ARK_BAR_KEY);
        } catch {
            // For this visit.
        }
    };
    const keep = (next: ArkBarOffset) => {
        try {
            if (arkBarIsDefault(next)) window.localStorage.removeItem(ARK_BAR_KEY);
            else window.localStorage.setItem(ARK_BAR_KEY, arkBarWrite(next));
        } catch {
            // For this visit.
        }
    };
    // A window that no longer fits where it was put (a smaller screen, a phone turned): back to its place.
    useEffect(() => {
        const onResize = () => {
            const current = offsetRef.current;
            if (arkBarIsDefault(current)) return;
            if (!arkBarFits(current, boxOf(), viewOf())) {
                setOffset({dx: 0, dy: 0});
                forget();
            }
        };
        window.addEventListener("resize", onResize);
        return () => window.removeEventListener("resize", onResize);
    }, [boxOf]);
    const drag = useRef<{id: number; x: number; y: number; from: ArkBarOffset} | null>(null);
    const move = (to: ArkBarOffset, snap: boolean) => {
        const next = snap ? arkBarSnap(to, boxOf(), viewOf()) : arkBarClamp(to, boxOf(), viewOf());
        setOffset(next);
        return next;
    };

    useEffect(() => {
        const node = bar.current;
        if (!node) return;
        const root = document.documentElement;
        const measure = () => {
            const rect = node.getBoundingClientRect();
            onHeight?.(window.innerHeight - rect.top + 14);
            // The live log and the guide bar stand on it while it is in the lower part of the view (the same corner).
            const foot = arkBarFootHeight(rect, window.innerHeight);
            const value = foot > 0 ? `${foot + 8}px` : "0px";
            if (root.style.getPropertyValue(ARK_TALK_BAR_HEIGHT_VAR) !== value) {
                root.style.setProperty(ARK_TALK_BAR_HEIGHT_VAR, value);
                window.dispatchEvent(new Event(ARK_GUIDE_BAR_EVENT));
            }
        };
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(node);
        window.addEventListener("resize", measure);
        return () => {
            observer.disconnect();
            window.removeEventListener("resize", measure);
            root.style.removeProperty(ARK_TALK_BAR_HEIGHT_VAR);
            window.dispatchEvent(new Event(ARK_GUIDE_BAR_EVENT));
        };
    }, [onHeight]);
    // (Measured again where it was put: the foot it stands on changes with its place.)
    useEffect(() => {
        const node = bar.current;
        if (!node) return;
        const root = document.documentElement;
        const rect = node.getBoundingClientRect();
        onHeight?.(window.innerHeight - rect.top + 14);
        const foot = arkBarFootHeight(rect, window.innerHeight);
        const value = foot > 0 ? `${foot + 8}px` : "0px";
        if (root.style.getPropertyValue(ARK_TALK_BAR_HEIGHT_VAR) !== value) {
            root.style.setProperty(ARK_TALK_BAR_HEIGHT_VAR, value);
            window.dispatchEvent(new Event(ARK_GUIDE_BAR_EVENT));
        }
    }, [offset, onHeight]);

    const send = () => {
        const said = text.trim();
        if (!said) return;
        // (The chat takes it unless it is still answering: then the words stay in the line.)
        if (requestAnimalSay(said)) {
            dictation.finish();
            sentRef.current = {sent: said, sentAt: Date.now()};
            setText("");
            setRefused(false);
            setNote(null);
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
            style={{transform: `translate(calc(-50% + ${offset.dx}px), ${offset.dy}px)`}}
            className={`ark-talk-bar fixed bottom-[max(0.9rem,calc(env(safe-area-inset-bottom)+0.6rem))] left-1/2 z-[61] flex w-[min(36rem,calc(100vw-1.25rem))] items-center gap-1.5 rounded-full border border-white/12 bg-[rgba(10,14,20,0.86)] py-1.5 pl-1 pr-1.5 shadow-[0_16px_44px_rgba(0,0,0,0.45)] backdrop-blur-xl ${dragging ? "" : "transition-transform duration-150 ease-out motion-reduce:transition-none"}`}
            data-testid="ark-talk-bar"
        >
            {note ? (
                <p
                    role="status"
                    className="absolute inset-x-2 bottom-full mb-2 rounded-2xl border border-white/12 bg-[rgba(10,14,20,0.92)] px-3 py-2 text-[13px] leading-5 text-ink-100 shadow-[0_10px_30px_rgba(0,0,0,0.4)]"
                    data-testid="ark-talk-bar-note"
                >
                    {note}
                </p>
            ) : null}
            {/* The grip: drag it anywhere, or use the arrow keys; double tap puts the bar back. */}
            <button
                type="button"
                aria-label={words.move ?? "Move"}
                title={words.move ?? "Move"}
                data-testid="ark-talk-bar-grip"
                className={`grid h-10 w-4 shrink-0 touch-none select-none place-items-center rounded-full text-ink-400 transition-colors hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-white ${dragging ? "cursor-grabbing text-white" : "cursor-grab"}`}
                onPointerDown={(event) => {
                    if (event.button !== 0 && event.pointerType === "mouse") return;
                    event.currentTarget.setPointerCapture(event.pointerId);
                    drag.current = {id: event.pointerId, x: event.clientX, y: event.clientY, from: offsetRef.current};
                    setDragging(true);
                }}
                onPointerMove={(event) => {
                    const held = drag.current;
                    if (!held || held.id !== event.pointerId) return;
                    move({dx: held.from.dx + event.clientX - held.x, dy: held.from.dy + event.clientY - held.y}, false);
                }}
                onPointerUp={(event) => {
                    const held = drag.current;
                    if (!held || held.id !== event.pointerId) return;
                    drag.current = null;
                    setDragging(false);
                    keep(move({dx: held.from.dx + event.clientX - held.x, dy: held.from.dy + event.clientY - held.y}, true));
                }}
                onPointerCancel={() => {
                    drag.current = null;
                    setDragging(false);
                }}
                onDoubleClick={() => {
                    setOffset({dx: 0, dy: 0});
                    keep({dx: 0, dy: 0});
                }}
                onKeyDown={(event) => {
                    const step = event.shiftKey ? 48 : 16;
                    const by = event.key === "ArrowLeft" ? {dx: -step, dy: 0} : event.key === "ArrowRight" ? {dx: step, dy: 0} : event.key === "ArrowUp" ? {dx: 0, dy: -step} : event.key === "ArrowDown" ? {dx: 0, dy: step} : null;
                    if (event.key === "Home") {
                        event.preventDefault();
                        setOffset({dx: 0, dy: 0});
                        keep({dx: 0, dy: 0});
                    } else if (by) {
                        event.preventDefault();
                        keep(move({dx: offsetRef.current.dx + by.dx, dy: offsetRef.current.dy + by.dy}, false));
                    }
                }}
            >
                <svg viewBox="0 0 8 16" className="h-4 w-2" fill="currentColor" aria-hidden="true">
                    <circle cx="2" cy="3" r="1.1" /><circle cx="6" cy="3" r="1.1" /><circle cx="2" cy="8" r="1.1" /><circle cx="6" cy="8" r="1.1" /><circle cx="2" cy="13" r="1.1" /><circle cx="6" cy="13" r="1.1" />
                </svg>
            </button>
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
            {asleep ? (
                <p role="status" className="min-w-0 flex-1 truncate px-2 text-[14px] font-semibold text-ink-200" data-testid="ark-talk-bar-asleep">{asleep}</p>
            ) : (
                <input
                    ref={input}
                    value={text}
                    onChange={(event) => {
                        const {value} = event.target;
                        setText(afterSentEcho({...sentRef.current, before: textRef.current, value, inputType: (event.nativeEvent as InputEvent).inputType}) ?? value);
                        setRefused(false);
                    }}
                    enterKeyHint="send"
                    aria-label={fill(words.placeholder, name)}
                    placeholder={fill(words.placeholder, name)}
                    aria-invalid={refused || undefined}
                    className={`min-w-0 flex-1 bg-transparent px-2 text-[15px] text-white outline-none placeholder:text-ink-400 ${refused ? "text-ink-300" : ""}`}
                    data-testid="ark-talk-bar-input"
                />
            )}
            {dictation.available && !asleep ? (
                <DictationButton
                    active={dictation.phase === "starting" || dictation.phase === "listening"}
                    busy={dictation.phase === "transcribing"}
                    copy={copy}
                    onStart={() => void dictation.start()}
                    onStop={() => void dictation.stop()}
                />
            ) : null}
            {voiceOffered && !asleep ? (
                // Voice mode, as the apps' composers have it: a live spoken conversation with the animal, in its own voice.
                <button
                    type="button"
                    onClick={() => {
                        // (Inside the click: browsers allow the sound, and the microphone's prompt, only from a gesture.)
                        primeCallAudio();
                        warmCallMicrophone();
                        requestAnimalCall();
                    }}
                    aria-label={fill(words.voice ?? "Call {name}", name)}
                    title={fill(words.voice ?? "Call {name}", name)}
                    className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white/[0.1] text-white transition-colors hover:bg-white/[0.18] active:bg-white/[0.24]"
                    data-testid="ark-talk-bar-voice"
                >
                    <WaveIcon size={18} />
                </button>
            ) : null}
            <button
                type="submit"
                disabled={!text.trim() || Boolean(asleep)}
                aria-label={words.send}
                title={words.send}
                className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#c8fa63] text-[#0e140e] transition-[transform,opacity] hover:scale-105 active:scale-95 disabled:opacity-30 disabled:hover:scale-100"
                data-testid="ark-talk-bar-send"
            >
                <svg viewBox="0 0 20 20" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M10 15.5v-11M5 9.5l5-5 5 5" /></svg>
            </button>
            {/* The cross hides the bar for good: Talk brings it back, it never comes by itself. */}
            <button
                type="button"
                onClick={() => closeArkTalk()}
                aria-label={words.closeBar ?? "Close"}
                title={words.closeBar ?? "Close"}
                className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-ink-300 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
                data-testid="ark-talk-bar-close"
            >
                <svg viewBox="0 0 20 20" className="h-[15px] w-[15px]" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true"><path d="M5 5l10 10M15 5L5 15" /></svg>
            </button>
        </form>
    );
}
