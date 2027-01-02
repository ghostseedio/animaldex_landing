"use client";

/**
 * The call screen: the web counterpart of the iOS `AnimalVoiceCallView`.
 *
 * Where the animal lives behind it (its habitat scene, fading to near black
 * under the words and the controls; the green studio until the scene
 * arrives), the animal itself (`TalkingModelView`), the exchange as a band
 * across the screen — their words, then the animal's, each word lit as it is
 * said and scrolling with it — and the microphone with the sound moving
 * round it, mute beside it and the red end button. Always dark, as the app's.
 */

import Link from "next/link";
import {useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode} from "react";
import {AiNoticePassing} from "@/components/ai-gate/ai-notices";
import TalkingModelView from "@/components/ask-animaldex/voice-call/talking-model-view";
import VoiceCallCards from "@/components/ask-animaldex/voice-call/voice-call-cards";
import AssistantMarkdown from "@/components/ask-animaldex/assistant-markdown";
import type {CompanionWords} from "@/lib/companion-bond";
import type {AnimalChatBlockContextValue} from "@/components/ask-animaldex/animal-chat-blocks";
import {CallTurnFailure, VoiceCallController, type CallAsk, type CallSpeak, type CallState, type CallStop} from "@/components/ask-animaldex/voice-call/voice-call-controller";
import {askSessionStore} from "@/components/ask-animaldex/ask-session-store";
import type {AskDrawerLabels} from "@/components/ask-animaldex/ask-conversation";
import {useAskDrawerLabels} from "@/components/ask-animaldex/ask-labels-store";
import type {CallOffer} from "@/lib/ask-animaldex/call-retry";
import {callTurnFailureOf, failedTurnSince} from "@/lib/ask-animaldex/call-turn-failure";
import {callAudioContext} from "@/components/ask-animaldex/voice-call/call-audio";
import {keepCallHum, loadCallHum} from "@/components/ask-animaldex/voice-call/call-hum-store";
import type {CallPrepare} from "@/lib/ask-animaldex/call-prepare";
import {transcribeOnServer} from "@/components/ask-animaldex/voice-call/call-server-listener";
import {CaptionsIcon, ChevronDownIcon, EllipsisIcon, HandIcon, MicIcon, MicSlashIcon, XMarkIcon} from "@/components/ask-animaldex/voice-call/call-icons";
import {callClock, callSpokenIndex, type CallSpokenWord} from "@/lib/ask-animaldex/call-events";
import {callCopy, callSpeechLanguage, type CallCopy} from "@/lib/ask-animaldex/call-copy";
import {WaveMeter} from "@/lib/talking-models/model-math";
import {talkingModelSceneUrl, type TalkingModelAsset} from "@/lib/talking-models/catalog";

const LIME = "#A7F432";
const PRIMARY_GREEN = "#21C05E";
const NEAR_BLACK = "#07100B";
const CAUTION = "rgb(250, 184, 61)";
const END_RED = "#FF453A";

const IDLE_STATE: CallState = {
    phase: "starting",
    failure: null,
    offer: null,
    notice: null,
    reconnecting: false,
    heard: "",
    said: "",
    spokenWords: [],
    timings: null,
    startedAt: Date.now(),
    isMuted: false,
    media: null,
    finished: null
};

const noSubscription = () => () => undefined;

/** Development only: `?callScript=first thing|second thing` says these instead of listening (iOS `ANIMALDEX_CALL_SCRIPT`). */
function developmentCallScript(): string[] | null {
    if (process.env.NODE_ENV === "production" || typeof window === "undefined") return null;
    const raw = new URLSearchParams(window.location.search).get("callScript");
    return raw ? raw.split("|").map((line) => line.trim()).filter(Boolean) : null;
}

export default function VoiceCallScreen({
    animalName,
    asset,
    locale,
    ask,
    cancelAsk,
    speak,
    serverHearing = false,
    snapContext = null,
    closeLabel = "Close",
    info = null,
    copy: copyIn = null,
    focus = false,
    status: statusLine = null,
    onTypeInstead = null,
    voiceOffer = null,
    chatLabels = null,
    cardWords = null,
    prepare = null,
    humKey = null,
    onClose
}: {
    animalName: string;
    /** The animal's model files. */
    asset: TalkingModelAsset;
    locale: string;
    ask: CallAsk;
    cancelAsk: (stop: CallStop) => void;
    /** The whole reply's clip, for a turn whose voice did not stream. */
    speak?: CallSpeak;
    /** The server's recognizer may hear them (a signed-in reader): Firefox's turns, and talking over the animal where the browser's recognizer cannot. */
    serverHearing?: boolean;
    /**
     * The chat's own picture context: a photo, view or film the animal sends on the call shows over it (SNAP-FIX 2026-12-19). Left
     * out: no pictures on this call.
     */
    snapContext?: AnimalChatBlockContextValue | null;
    /** "Close", for the cross on that picture. */
    closeLabel?: string;
    /** The small "i" by the animal's name (iOS `AnimalCallInfoButton`): its lesson's explanation, ending on the AI notice. */
    info?: ReactNode;
    /** The call's words where the Ark's 45 languages have them (`callCopyWith`); the site's own two otherwise. */
    copy?: CallCopy | null;
    /**
     * WEB-ARK-VOICE: voice mode as the Ark's Talk opens it: the animal, the live listening and speaking indicator, "Type
     * instead" and the way out, nothing else (the captions are one tap away, not on).
     */
    focus?: boolean;
    /** What the animal is doing now ("Heading to the water…"), under the status: a guided animal's live line. */
    status?: (() => string | null) | null;
    /** "Type instead": the call ends and the text bar takes over (`note` says why when it was not asked for: the microphone is off). */
    onTypeInstead?: ((note: string | null) => void) | null;
    /** Today's voice used up: what gives more of it (Pro); null where nothing is offered. */
    voiceOffer?: CallOffer | null;
    /** The chat's own words, so a failed turn is told in them at once. */
    chatLabels?: AskDrawerLabels | null;
    /** `call_prepare`, and where this animal's "Hmm" is kept: its card or species, and the language. */
    prepare?: CallPrepare | null;
    humKey?: string | null;
    /** VOICE-PARITY: the chat's companion words, for the cards beside the call (a step, the Warmup, a Trial offer). */
    cardWords?: CompanionWords | null;
    onClose: () => void;
}) {
    const copy = copyIn ?? callCopy(locale);
    const copyRef = useRef(copy);
    copyRef.current = copy;
    const t = (text: string) => text.replace("{animal}", animalName);
    const [controller, setController] = useState<VoiceCallController | null>(null);
    const [showsCaptions, setShowsCaptions] = useState(!focus);
    const scene = useCallScene(asset.slug);
    const askRef = useRef(ask);
    askRef.current = ask;
    // The chat's words (the drawer's labels, where the site gave them): what a failed turn says on the call.
    const kept = useAskDrawerLabels(!chatLabels);
    const labels = chatLabels ?? kept;
    const labelsRef = useRef(labels);
    labelsRef.current = labels;
    const cancelRef = useRef(cancelAsk);
    cancelRef.current = cancelAsk;
    const speakRef = useRef(speak);
    speakRef.current = speak;
    const prepareRef = useRef(prepare);
    prepareRef.current = prepare;
    // (A ref: the species arriving late must not start the call over.)
    const humKeyRef = useRef(humKey);
    humKeyRef.current = humKey;

    // One controller per opening (made in the effect, so a remount gets a fresh one).
    useEffect(() => {
        const context = callAudioContext();
        if (!context) return;
        const call = new VoiceCallController({
            context,
            language: callSpeechLanguage(locale),
            hints: [animalName],
            copy: copyRef.current,
            // VOICE-CONTROL: a turn that failed says why on the call (the chat's own words for it), instead of a silent "Listening".
            ask: async (said, onEvent, turn) => {
                const asked = Date.now();
                const reply = await askRef.current(said, onEvent, turn);
                if (reply === null) {
                    const failed = failedTurnSince(askSessionStore.all(), asked);
                    if (failed) {
                        const failure = callTurnFailureOf(failed, labelsRef.current);
                        throw new CallTurnFailure(failure.message, failure.ends, failure.offer);
                    }
                }
                return reply;
            },
            cancelAsk: (stop) => cancelRef.current(stop),
            speak: (reply, signal) => speakRef.current?.(reply, signal) ?? Promise.resolve({kind: "none"}),
            prepare: (wantsHum, signal) => prepareRef.current?.(wantsHum, signal) ?? Promise.resolve(null),
            hum: {
                load: () => (humKeyRef.current ? loadCallHum(humKeyRef.current) : Promise.resolve(null)),
                keep: (hum) => (humKeyRef.current ? keepCallHum(humKeyRef.current, hum) : Promise.resolve())
            },
            transcribe: serverHearing ? transcribeOnServer : null,
            script: developmentCallScript()
        });
        setController(call);
        call.start();
        return () => call.end();
    }, [animalName, locale, serverHearing]);

    const state = useSyncExternalStore(
        controller?.subscribe ?? noSubscription,
        controller?.snapshot ?? (() => IDLE_STATE),
        () => IDLE_STATE
    );

    const end = useCallback(() => {
        controller?.end();
        onClose();
    }, [controller, onClose]);

    // "Type instead": the call ends (it holds the microphone and the sound) and the text bar takes over.
    const typeInstead = useCallback((note: string | null) => {
        controller?.end();
        onClose();
        onTypeInstead?.(note);
    }, [controller, onClose, onTypeInstead]);
    // The microphone is off for this site: the call cannot hear, so it hands over to the text bar, and says why (never a dead call).
    const micOff = state.phase === "failed" && state.failure === copy.allowMicrophone;
    useEffect(() => {
        if (!micOff || !onTypeInstead) return;
        const timer = window.setTimeout(() => typeInstead(t(copy.micOffTypeNote)), 1600);
        return () => window.clearTimeout(timer);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [micOff, onTypeInstead]);
    // The animal's live line (a guided animal: "Heading to the water…"), read a couple of times a second while it is on the call.
    const [live, setLive] = useState<string | null>(null);
    useEffect(() => {
        if (!statusLine) return;
        const read = () => setLive(statusLine());
        read();
        const timer = window.setInterval(read, 600);
        return () => window.clearInterval(timer);
    }, [statusLine]);

    useEffect(() => {
        const onKey = (event: KeyboardEvent) => {
            if (event.key === "Escape") end();
        };
        window.addEventListener("keydown", onKey);
        const overflow = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        return () => {
            window.removeEventListener("keydown", onKey);
            document.body.style.overflow = overflow;
        };
    }, [end]);

    const voiceDecibels = useCallback(() => controller?.voice.decibels() ?? -120, [controller]);

    const status = (() => {
        if (state.isMuted) return copy.muted;
        if (state.reconnecting) return copy.reconnecting;
        switch (state.phase) {
            case "starting":
                return copy.connecting;
            case "listening":
                // VOICE-CONTROL: the last turn got no answer: why, until they speak again.
                return state.heard ? copy.tapToSend : state.notice ?? copy.listening;
            case "thinking":
                return t(copy.thinking);
            case "speaking":
                return copy.tapToInterrupt;
            case "voiceUsedUp":
                return copy.voiceUsedUp;
            case "failed":
                return state.failure ?? copy.recognitionStopped;
        }
    })();
    const statusTint = state.phase === "failed" || state.phase === "voiceUsedUp" || (state.phase === "listening" && !state.isMuted && !state.heard && state.notice)
        ? CAUTION
        : state.phase === "listening" && !state.isMuted
            ? LIME
            : "rgba(255, 255, 255, 0.7)";
    // A long talk's reminder came with the last answer (`done.ai_line`): it stands under the name until the next answer.
    const reminder = typeof state.finished?.done?.ai_line === "string" ? state.finished.done.ai_line : null;
    // An emergency: the whole reply with its numbers to tap, also with the captions off. The animal steps aside and their own words go, to make room.
    const help = state.finished?.done?.turn_kind === "crisis" && typeof state.finished.done.chat_answer === "string" ? state.finished.done.chat_answer : null;
    const offer = state.phase === "failed" ? state.offer : state.phase === "voiceUsedUp" ? voiceOffer : null;
    const microphoneLabel = state.phase === "speaking" ? copy.interrupt : state.phase === "listening" ? copy.sendNow : copy.microphone;

    return (
        <div
            role="dialog"
            aria-modal="true"
            aria-label={t(copy.talkTo)}
            className="theme-dark fixed inset-0 z-[90] overflow-hidden text-white"
            style={{backgroundColor: NEAR_BLACK, colorScheme: "dark"}}
            data-testid="animal-voice-call"
        >
            <CallBackdrop scene={scene} />
            <div className="relative flex h-full flex-col" style={{paddingTop: "env(safe-area-inset-top)", paddingBottom: "env(safe-area-inset-bottom)"}}>
                {/* Top */}
                <div className="flex items-center px-4 pt-1.5">
                    <RoundButton label={copy.endCall} onClick={end}>
                        <ChevronDownIcon size={16} />
                    </RoundButton>
                    <div className="flex min-w-0 flex-1 flex-col items-center gap-1 px-2">
                        <div className="flex max-w-full items-center justify-center gap-1.5">
                            <p className="min-w-0 truncate text-[19px] font-semibold leading-tight text-white">{animalName}</p>
                            {/* The small "i" by the name, as in the chat's hero: the words about AI are behind it. */}
                            {info}
                        </div>
                        <div className="flex items-center gap-1.5">
                            <span className="h-1.5 w-1.5 rounded-full" style={{backgroundColor: LIME, boxShadow: `0 0 6px ${LIME}`}} />
                            <LiveClock startedAt={state.startedAt} format={copy.live} />
                        </div>
                    </div>
                    <RoundButton
                        label={showsCaptions ? copy.hideCaptions : copy.showCaptions}
                        onClick={() => setShowsCaptions((current) => !current)}
                    >
                        <CaptionsIcon size={18} filled={showsCaptions} />
                    </RoundButton>
                </div>
                <AiNoticePassing text={copy.aiNotice} />
                {reminder ? <p className="mx-auto max-w-md px-5 pt-1.5 text-center text-[11px] leading-4 text-white/70" role="status" data-testid="ai-reminder">{reminder}</p> : null}

                {/* The animal. The floor and its shadow fade out instead of ending at an edge.
                    (FABLE-UX-PERF: 42% of the screen while there is room, and the one part that gives way: with captions on
                    and a Warmup card up, a fixed 42% pushed the microphone and End off a 700 px screen, which cannot scroll.) */}
                <div
                    className={help ? "hidden" : "relative min-h-[96px]"}
                    style={{
                        flex: "0 1 42%",
                        WebkitMaskImage: "linear-gradient(to bottom, black 80%, transparent 100%)",
                        maskImage: "linear-gradient(to bottom, black 80%, transparent 100%)"
                    }}
                    aria-label={animalName}
                >
                    <TalkingModelView
                        asset={asset}
                        decibels={voiceDecibels}
                        unavailableLabel={t(copy.cantBeShown)}
                        onTap={() => controller?.interrupt()}
                    />
                </div>

                {/* What was said, as a band across the screen: their words, then the animal's. */}
                <div
                    className={`border-y border-white/10 bg-black/[0.28] transition-opacity duration-200 ${help ? "mt-2 flex min-h-0 flex-col" : showsCaptions ? "opacity-100" : "pointer-events-none h-0 overflow-hidden border-transparent opacity-0"}`}
                    data-testid="animal-voice-call-transcript"
                >
                    <div className="mx-auto flex min-h-0 w-full max-w-2xl flex-col gap-2.5 px-5 py-4">
                        {state.heard && !help ? (
                            <div className="flex flex-col gap-[3px]">
                                <p className="text-[11px] font-bold uppercase tracking-[0.07em] text-white/45">{copy.you}</p>
                                {/* Everything they say, in full, as live captions (owner, 2026-11-01). */}
                                <LiveCaption text={state.heard} className="max-h-[84px] text-[15px] leading-snug text-white/[0.72]" testId="animal-voice-call-heard" />
                            </div>
                        ) : null}
                        <div className="flex min-h-0 flex-col gap-[3px]">
                            <p className="text-[11px] font-bold uppercase tracking-[0.07em]" style={{color: LIME}}>{animalName}</p>
                            {help ? (
                                <div className="min-h-0 overflow-y-auto overscroll-contain" data-testid="animal-voice-call-help">
                                    <AssistantMarkdown text={help} compact />
                                </div>
                            ) : state.spokenWords.length === 0 ? (
                                <LiveCaption text={state.said || t(copy.sayHello)} className="max-h-[100px] text-[17px] font-medium leading-snug text-white" />
                            ) : (
                                <SpokenText words={state.spokenWords} heard={() => controller?.voice.heardSeconds() ?? null} />
                            )}
                        </div>
                        {process.env.NODE_ENV !== "production" && state.timings ? (
                            <p className="text-[10px] tabular-nums text-white/35" data-testid="animal-voice-call-timings">
                                first sound {state.timings.firstSound !== null ? `${state.timings.firstSound.toFixed(1)}s` : "–"} · whole reply {state.timings.reply.toFixed(1)}s
                            </p>
                        ) : null}
                    </div>
                </div>

                {/* VOICE-PARITY (owner 2026-12-22): the step, the Warmup, a Trial offer, the order and every picture, beside the call; each
                    closes with its own 44 px cross, and the call goes on. */}
                <VoiceCallCards
                    finished={state.finished}
                    animalName={animalName}
                    words={cardWords}
                    context={snapContext}
                    // (VOICE-CONTROL: a call that can take no turn has no live chips either.)
                    busy={state.phase === "thinking" || state.phase === "starting" || state.phase === "failed" || state.phase === "voiceUsedUp"}
                    closeLabel={closeLabel}
                    say={(words) => controller?.sendTapped(words)}
                />

                <div className="min-h-[8px] flex-1" />

                {/* Controls */}
                <div className="flex flex-col items-center gap-1.5 pb-3">
                    <p className="max-w-[86%] text-center text-sm font-semibold transition-colors" style={{color: statusTint}} role="status" data-testid="animal-voice-call-status">
                        {status}
                    </p>
                    {live ? <p className="max-w-[80%] truncate text-[13px] font-medium text-white/70" data-testid="animal-voice-call-live">{live}</p> : null}
                    {offer ? (
                        <Link href={offer.href} data-testid="animal-voice-call-offer" className="mb-0.5 rounded-card px-4 py-1.5 text-[13px] font-semibold text-black" style={{backgroundColor: LIME}}>
                            {offer.label}
                        </Link>
                    ) : null}
                    {onTypeInstead ? (
                        <button
                            type="button"
                            onClick={() => typeInstead(null)}
                            data-testid="animal-voice-call-type"
                            className="mb-0.5 rounded-full border border-white/20 bg-white/[0.08] px-4 py-1.5 text-[13px] font-semibold text-white/90 transition-colors hover:bg-white/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
                            style={state.phase === "voiceUsedUp" || state.phase === "failed" ? {borderColor: LIME, color: LIME} : undefined}
                        >
                            {copy.typeInstead}
                        </button>
                    ) : null}
                    <div className="flex w-full max-w-xl items-center">
                        <div className="flex flex-1 justify-center">
                            <RoundButton
                                label={state.isMuted ? copy.unmute : copy.mute}
                                size={54}
                                highlighted={state.isMuted}
                                onClick={() => controller?.toggleMute()}
                            >
                                <MicSlashIcon size={20} filled={state.isMuted} />
                            </RoundButton>
                        </div>
                        <div className="relative grid h-[210px] w-[210px] shrink-0 place-items-center">
                            <CallWaves
                                level={() => controller?.level() ?? -120}
                                tint={state.phase === "speaking" ? PRIMARY_GREEN : LIME}
                                calm={state.phase === "thinking" || state.phase === "starting"}
                            />
                            <button
                                type="button"
                                onClick={() => controller?.tapMicrophone()}
                                aria-label={microphoneLabel}
                                data-testid="animal-voice-call-microphone"
                                className="relative grid h-[88px] w-[88px] place-items-center rounded-full border border-white/35 text-black/85 transition-transform active:scale-95"
                                style={{
                                    background: state.isMuted
                                        ? "linear-gradient(135deg, rgb(89, 89, 89), rgb(56, 56, 56))"
                                        : `linear-gradient(135deg, ${LIME}, ${PRIMARY_GREEN})`,
                                    boxShadow: state.isMuted ? "none" : "0 0 36px rgba(167, 244, 50, 0.45)"
                                }}
                            >
                                {state.isMuted
                                    ? <MicSlashIcon size={30} filled />
                                    : state.phase === "speaking"
                                        ? <HandIcon size={30} />
                                        : state.phase === "thinking" || state.phase === "starting"
                                            ? <EllipsisIcon size={30} />
                                            : <MicIcon size={30} />}
                            </button>
                        </div>
                        <div className="flex flex-1 justify-center">
                            <RoundButton label={copy.endCall} size={54} tint={END_RED} onClick={end}>
                                <XMarkIcon size={20} />
                            </RoundButton>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}

/** Where the animal lives, once the picture has arrived. */
export function useCallScene(slug: string): string | null {
    const [scene, setScene] = useState<string | null>(null);
    useEffect(() => {
        let cancelled = false;
        void talkingModelSceneUrl(slug).then((url) => {
            if (!url || cancelled) return;
            // Shown once it has arrived, faded in.
            const image = new Image();
            image.onload = () => {
                if (!cancelled) setScene(url);
            };
            image.src = url;
        });
        return () => {
            cancelled = true;
        };
    }, [slug]);
    return scene;
}

export function RoundButton({
    label,
    onClick,
    children,
    size = 40,
    tint,
    highlighted = false
}: {
    label: string;
    onClick: () => void;
    children: React.ReactNode;
    size?: number;
    tint?: string;
    highlighted?: boolean;
}) {
    return (
        <button
            type="button"
            onClick={onClick}
            aria-label={label}
            title={label}
            className="grid shrink-0 place-items-center rounded-full transition-colors"
            style={{
                width: size,
                height: size,
                color: highlighted ? "#000" : "#fff",
                backgroundColor: tint ?? (highlighted ? "#fff" : "rgba(255, 255, 255, 0.10)"),
                border: tint ? "none" : "1px solid rgba(255, 255, 255, 0.14)"
            }}
        >
            {children}
        </button>
    );
}

function LiveClock({startedAt, format}: {startedAt: number; format: string}) {
    const [now, setNow] = useState(() => Date.now());
    useEffect(() => {
        const timer = setInterval(() => setNow(Date.now()), 1000);
        return () => clearInterval(timer);
    }, []);
    return (
        <span className="text-[13px] font-medium tabular-nums text-white/70">
            {format.replace("{clock}", callClock((now - startedAt) / 1000))}
        </span>
    );
}

/**
 * The animal's answer as it is spoken: each word lights up as it is heard,
 * the words already said stay bright and those to come are dim, and the
 * text scrolls to keep the word being said in view, however long it runs.
 */
/**
 * A caption that shows all of what was said: it grows to its area, then
 * scrolls inside it, always resting on the newest words, with the older
 * lines fading out at the top. Never clamped, never cut with an ellipsis.
 */
function LiveCaption({text, className, testId}: {text: string; className: string; testId?: string}) {
    const ref = useRef<HTMLDivElement | null>(null);
    const [overflows, setOverflows] = useState(false);
    useEffect(() => {
        const box = ref.current;
        if (!box) return;
        box.scrollTop = box.scrollHeight;
        setOverflows(box.scrollHeight > box.clientHeight + 1);
    }, [text]);
    return (
        <div
            ref={ref}
            className={`overflow-y-auto overscroll-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${className}`}
            style={overflows ? {WebkitMaskImage: "linear-gradient(to bottom, transparent 0, black 18px)", maskImage: "linear-gradient(to bottom, transparent 0, black 18px)"} : undefined}
            aria-live="polite"
            data-testid={testId}
        >
            <p className="whitespace-pre-wrap break-words">{text}</p>
        </div>
    );
}

export function SpokenText({words, heard}: {words: CallSpokenWord[]; heard: () => number | null}) {
    const [current, setCurrent] = useState(-1);
    const [finished, setFinished] = useState(false);
    const currentRef = useRef(-1);
    const finishedRef = useRef(false);
    const scrollRef = useRef<HTMLDivElement | null>(null);
    const wordsRef = useRef(words);
    wordsRef.current = words;
    const heardRef = useRef(heard);
    heardRef.current = heard;

    // Follows the voice every frame; a word changes a few times a second.
    useEffect(() => {
        let frame = 0;
        const follow = () => {
            frame = requestAnimationFrame(follow);
            const seconds = heardRef.current();
            if (seconds === null) {
                // The voice has stopped (finished or interrupted): all of it stands.
                if (currentRef.current >= 0 && !finishedRef.current) {
                    finishedRef.current = true;
                    setFinished(true);
                }
                return;
            }
            if (finishedRef.current) {
                finishedRef.current = false;
                setFinished(false);
            }
            const index = callSpokenIndex(wordsRef.current, seconds);
            if (index !== currentRef.current) {
                currentRef.current = index;
                setCurrent(index);
            }
        };
        frame = requestAnimationFrame(follow);
        return () => cancelAnimationFrame(frame);
    }, []);

    useEffect(() => {
        if (current < 0) return;
        const box = scrollRef.current;
        const word = box?.querySelector<HTMLElement>(`[data-word="${current}"]`);
        if (!box || !word) return;
        box.scrollTo({top: word.offsetTop - box.clientHeight / 2 + word.offsetHeight / 2, behavior: "smooth"});
    }, [current]);

    return (
        <div ref={scrollRef} className="relative max-h-[100px] overflow-y-auto overscroll-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" data-testid="animal-voice-call-words">
            {/* A normal space between words; the highlight reaches past the word without pushing its neighbours away. */}
            <p className="flex flex-wrap gap-x-[4.5px] py-0.5 text-[17px] font-medium leading-snug">
                {words.map((word, index) => (
                    <span
                        key={index}
                        data-word={index}
                        className="relative transition-colors duration-100"
                        style={{color: finished || index <= current ? "#fff" : "rgba(255, 255, 255, 0.45)"}}
                    >
                        {index === current ? (
                            <span aria-hidden="true" className="absolute -inset-x-[3px] -inset-y-px" style={{backgroundColor: "rgba(167, 244, 50, 0.28)"}} />
                        ) : null}
                        <span className="relative">{word.text}</span>
                    </span>
                ))}
            </p>
        </div>
    );
}

/** Rings of sound round the microphone that swell and ripple with how loud the voice is; slow and small while the animal thinks. */
function CallWaves({level, tint, calm}: {level: () => number; tint: string; calm: boolean}) {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const props = useRef({level, tint, calm});
    props.current = {level, tint, calm};

    useEffect(() => {
        const canvas = canvasRef.current;
        const context = canvas?.getContext("2d");
        if (!canvas || !context) return;
        const meter = new WaveMeter();
        const size = 210;
        const ratio = Math.min(window.devicePixelRatio || 1, 2);
        canvas.width = size * ratio;
        canvas.height = size * ratio;
        let frame = 0;
        const draw = () => {
            frame = requestAnimationFrame(draw);
            const {level: read, tint: color, calm: isCalm} = props.current;
            const time = performance.now() / 1000;
            const loud = isCalm ? 0.12 + 0.08 * Math.sin(time * 2.2) : meter.update(read(), time);
            context.setTransform(ratio, 0, 0, ratio, 0, 0);
            context.clearRect(0, 0, size, size);
            const center = size / 2;
            const orb = 44;
            // A soft glow that breathes with the voice.
            const glow = orb * (1.05 + 0.55 * loud);
            const gradient = context.createRadialGradient(center, center, Math.max(glow - 22, 0), center, center, glow + 22);
            gradient.addColorStop(0, withAlpha(color, 0.30 + 0.35 * loud));
            gradient.addColorStop(1, withAlpha(color, 0));
            context.fillStyle = gradient;
            context.beginPath();
            context.arc(center, center, glow + 22, 0, Math.PI * 2);
            context.fill();
            for (let ring = 0; ring < 4; ring++) {
                const base = orb + 10 + ring * 13;
                const swell = (3 + 26 * loud) * (1 - ring * 0.16);
                context.beginPath();
                for (let step = 0; step <= 120; step++) {
                    const a = step / 120 * 2 * Math.PI;
                    const ripple = 0.5 * Math.sin(3 * a + time * 1.9 + ring)
                        + 0.3 * Math.sin(5 * a - time * 2.7 + ring * 1.7)
                        + 0.2 * Math.sin(2 * a + time * 1.1 - ring);
                    const r = base + swell * (0.55 + 0.45 * ripple);
                    const x = center + r * Math.cos(a);
                    const y = center + r * Math.sin(a);
                    if (step === 0) context.moveTo(x, y);
                    else context.lineTo(x, y);
                }
                context.closePath();
                context.strokeStyle = withAlpha(color, (0.55 - ring * 0.11) * (0.55 + 0.45 * loud));
                context.lineWidth = 2 - ring * 0.35;
                context.stroke();
            }
        };
        frame = requestAnimationFrame(draw);
        return () => cancelAnimationFrame(frame);
    }, []);

    return <canvas ref={canvasRef} aria-hidden="true" className="pointer-events-none absolute inset-0 h-[210px] w-[210px]" />;
}

function withAlpha(hex: string, alpha: number): string {
    const value = hex.replace("#", "");
    const r = parseInt(value.slice(0, 2), 16);
    const g = parseInt(value.slice(2, 4), 16);
    const b = parseInt(value.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha)).toFixed(3)})`;
}

/**
 * Behind the animal: where it lives, softly out of focus, fading to near
 * black where the words and the controls are; the green studio until the
 * scene arrives, or when it has none. The scene's ground (the lower third of
 * each) lands where the animal stands.
 */
export function CallBackdrop({scene}: {scene: string | null}) {
    return (
        <div className="pointer-events-none absolute inset-0" aria-hidden="true">
            <div
                className="absolute inset-0"
                style={{
                    background: [
                        "radial-gradient(280px circle at 50% 26%, rgba(167, 244, 50, 0.16), transparent)",
                        `linear-gradient(to bottom, #1F7A42 0%, #0F4426 22%, #0A2615 42%, ${NEAR_BLACK} 62%, #040906 100%)`
                    ].join(", ")
                }}
            />
            <div className={`absolute inset-x-0 top-0 h-[62%] transition-opacity duration-[400ms] ${scene ? "opacity-100" : "opacity-0"}`}>
                {scene ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={scene} alt="" className="absolute inset-0 h-full w-full object-cover" />
                ) : null}
                <div
                    className="absolute inset-0"
                    style={{
                        background: `linear-gradient(to bottom, rgba(0,0,0,0.5) 0%, rgba(0,0,0,0.18) 14%, rgba(0,0,0,0) 26%, rgba(0,0,0,0.1) 70%, ${NEAR_BLACK} 100%)`
                    }}
                />
            </div>
        </div>
    );
}
