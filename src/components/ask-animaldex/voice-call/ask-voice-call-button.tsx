"use client";

/**
 * The wave beside the message bar's mic that starts a voice call with the
 * animal (the iOS chat's `speakToAnimalCall`), where ChatGPT keeps its voice
 * mode (the owner, 2026-11-06). Shown only when the animal has a
 * talking model published as glTF and this browser can hold a call: a
 * microphone, Web Audio, and a recognizer, its own or (a signed-in reader:
 * Firefox has no Web Speech API) the call's on the server. The call screen,
 * and three.js with it, load only when it is pressed.
 *
 * Each call turn is a turn of this chat: what they said lands in the thread
 * like a typed message and the animal's answer comes back into it, so the
 * conversation carries on in text after the call (iOS `callTurn`). A turn
 * whose voice did not stream is spoken as one clip by the chat's own speech
 * route, from the reader's spoken replies (iOS `speakAnimalChatReply`).
 */

import {useCallback, useEffect, useRef, useState, type ReactNode} from "react";
import {createPortal} from "react-dom";
import type {CompanionWords} from "@/lib/companion-bond";
import dynamic from "next/dynamic";
import {askSessionStore} from "@/components/ask-animaldex/ask-session-store";
import {primeCallAudio} from "@/components/ask-animaldex/voice-call/call-audio";
import {browserCanCall} from "@/components/ask-animaldex/voice-call/call-listener";
import {WaveIcon} from "@/components/ask-animaldex/voice-call/call-icons";
import type {AnimalChatBlockContextValue} from "@/components/ask-animaldex/animal-chat-blocks";
import {useArkTalkBubbles} from "@/components/ark/ark-talk-bubbles";
import {callCopyWith} from "@/lib/ask-animaldex/call-copy";
import {onAnimalCallRequest} from "@/lib/ark/animal-voice";
import {withoutFirstHalf, withUnanswered} from "@/lib/ask-animaldex/call-retry";
import type {CallAskTurn, CallStop} from "@/components/ask-animaldex/voice-call/voice-call-controller";
import {callClipSource, type CallClip} from "@/lib/ask-animaldex/call-events";
import {
    loadTalkingModelManifest,
    talkingModelAsset,
    talkingModelSlugFor,
    type TalkingModelAsset
} from "@/lib/talking-models/catalog";

const loadVoiceCallScreen = () => import("@/components/ask-animaldex/voice-call/voice-call-screen");
const VoiceCallScreen = dynamic(loadVoiceCallScreen, {ssr: false});

type Send = (question: string, options?: {
    onCallEvent?: (frame: Record<string, unknown>) => void;
    onCallConnection?: CallAskTurn["onConnection"];
    joins?: readonly string[];
}) => Promise<string | null>;

export default function AskVoiceCallButton({
    threadKey,
    animalName,
    captureId,
    speciesProfileId,
    serverHearing,
    names,
    locale,
    disabled,
    send,
    stop,
    onOpen,
    onCallChange,
    snapContext = null,
    closeLabel,
    info = null,
    beforeOpen = null,
    onTypeInstead = null,
    status = null,
    asText = null,
    arkFocus = false,
    cardWords = null
}: {
    threadKey: string;
    animalName: string;
    /** Whose voice a whole clip is in: the card, or the species (as the chat's own voice). */
    captureId: string | null;
    speciesProfileId: string | null;
    /** The server's recognizer may hear this reader (signed in): where the browser has none, and over the animal. */
    serverHearing: boolean;
    /** The names its model may be published under, best first (a breed, the species, its slug). */
    names: Array<string | null | undefined>;
    locale: string;
    disabled: boolean;
    send: Send;
    /** Stops the reply in flight, keeping `keepText` of it; `unanswered`: its question stays, to be asked again. */
    stop: (keepText?: string, unanswered?: boolean) => void;
    /** The call is opening: the chat's own voice and sounds stop. */
    onOpen?: () => void;
    /** Whether a call is open, so the chat stays quiet under it (iOS holds its sounds and voice). */
    onCallChange?: (open: boolean) => void;
    /** VOICE-PARITY: the chat's companion words, for the cards beside the call (a step, the Warmup, a Trial offer). */
    cardWords?: CompanionWords | null;
    /** The chat's own picture context: a photo, view or film the animal sends on the call shows over it (SNAP-FIX 2026-12-19). */
    snapContext?: AnimalChatBlockContextValue | null;
    /** "Close", for the cross on that picture. */
    closeLabel?: string;
    /** The small "i" by the animal's name on the call (its lesson's explanation, or the AI notice alone). */
    info?: ReactNode;
    /**
     * Asked before a call opens (the age check and the AI consent, which come before any message, SPEC 3.1: asked here rather than
     * under the call screen on its first turn). False: no call; the chat stays as it is.
     */
    beforeOpen?: (() => Promise<boolean>) | null;
    /** "Type instead" on the call (or the microphone off): the chat's line takes the cursor; `note` says why when it was not asked for. */
    onTypeInstead?: ((note: string | null) => void) | null;
    /** What the animal is doing now (a guided animal's "Heading to the water…"), read while the call is up. */
    status?: (() => string | null) | null;
    /**
     * Its person is guiding this animal: what they say is an ORDER, so it goes the way a typed one does (the server's orders path
     * and the order card, the page acting it) and the answer is spoken as one clip, not a call's turn (a call turn takes no orders).
     */
    asText?: (() => boolean) | null;
    /** The Ark's voice mode (WEB-ARK-VOICE): the minimal focus view, in the Ark's words, drawn inside the Ark's full screen too. */
    arkFocus?: boolean;
}) {
    const [asset, setAsset] = useState<TalkingModelAsset | null>(null);
    const [open, setOpen] = useState(false);
    const onCallChangeRef = useRef(onCallChange);
    onCallChangeRef.current = onCallChange;
    useEffect(() => {
        onCallChangeRef.current?.(open);
    }, [open]);
    useEffect(() => () => onCallChangeRef.current?.(false), []);
    const asTextRef = useRef(asText);
    asTextRef.current = asText;
    const nameKey = names.filter(Boolean).join("|");

    useEffect(() => {
        if (!browserCanCall({serverHearing})) return;
        let cancelled = false;
        void loadTalkingModelManifest().then((manifest) => {
            if (cancelled) return;
            setAsset(talkingModelAsset(manifest, talkingModelSlugFor(manifest, nameKey.split("|"))));
        });
        return () => {
            cancelled = true;
        };
    }, [nameKey, serverHearing]);

    /**
     * One turn of a call: what they said goes in the thread like a typed
     * message, and the answer's text comes back, its voice streaming to
     * `onEvent` as it is spoken. They carried on after a pause before the
     * animal answered: the call sends the whole thing, so the unanswered start
     * of it goes.
     */
    const ask = useCallback(async (said: string, onEvent: (frame: Record<string, unknown>) => void, turn: CallAskTurn) => {
        let joins: string[] = [];
        if (turn.wentOn) {
            const rest = withoutFirstHalf(askSessionStore.messages(threadKey));
            joins = rest.joins;
            askSessionStore.replace(threadKey, rest.thread);
        }
        const options = {onCallConnection: turn.onConnection, ...(joins.length > 0 ? {joins} : {})};
        // (A guided animal: its person's words are an order: the typed path, whose reply is then spoken whole.)
        if (asTextRef.current?.()) return send(said, options);
        return send(said, {...options, onCallEvent: onEvent});
    }, [threadKey, send]);

    /**
     * The whole reply as one clip, when its voice did not stream: the chat's
     * speech route (the reader's own spoken replies; none without an account).
     */
    const speak = useCallback(async (reply: string, signal: AbortSignal): Promise<CallClip> => {
        if (!captureId && !speciesProfileId) return {kind: "none"};
        const response = await fetch("/api/ask/speech", {
            method: "POST",
            headers: {"Content-Type": "application/json"},
            body: JSON.stringify({text: reply, captureId, speciesProfileId}),
            signal
        });
        const source = callClipSource(response.ok, await response.json().catch(() => null));
        if (source.kind === "inline") {
            const audio = new ArrayBuffer(source.bytes.byteLength);
            new Uint8Array(audio).set(source.bytes);
            return {kind: "audio", audio};
        }
        if (source.kind !== "url") return source;
        const clip = await fetch(source.url, {signal});
        return clip.ok ? {kind: "audio", audio: await clip.arrayBuffer()} : {kind: "none"};
    }, [captureId, speciesProfileId]);

    /** The turn in flight stops: what the animal had said stays in the thread; before it spoke, the question alone (`CallStop`). */
    const cancelAsk = useCallback((how: CallStop) => {
        if (how !== "keeps") {
            stop(undefined, how === "unanswered");
            const now = askSessionStore.messages(threadKey);
            const left = how === "unanswered" ? withUnanswered(now) : now;
            if (left !== now) askSessionStore.replace(threadKey, [...left]);
            return;
        }
        const thread = askSessionStore.messages(threadKey);
        const replying = [...thread].reverse().find((message) => message.role === "assistant" && message.status === "streaming");
        stop(replying?.text);
    }, [threadKey, stop]);

    // The Ark's words for the call (45 languages) lie over the site's own two.
    const arkCall = useArkTalkBubbles()?.words.call;
    const copy = callCopyWith(locale, arkCall);

    const openRef = useRef<() => Promise<boolean>>(async () => false);
    openRef.current = async () => {
        if (!asset || disabled || open) return false;
        // Sound may only start from a gesture: the call's audio starts here (the Ark's Talk did it in its own click already).
        primeCallAudio();
        onOpen?.();
        if (beforeOpen && !(await beforeOpen())) return false;
        setOpen(true);
        return true;
    };
    // The Ark's Talk and the hidden chat's waveform open it from outside (`requestAnimalCall`), once the chat has this button.
    const ready = Boolean(asset);
    useEffect(() => {
        if (!ready) return;
        return onAnimalCallRequest(() => {
            if (disabledRef.current || openedRef.current) return false;
            void openRef.current();
            return true;
        });
    }, [ready]);
    const disabledRef = useRef(disabled);
    disabledRef.current = disabled;
    const openedRef = useRef(open);
    openedRef.current = open;
    // Its code is fetched while the reader looks at the chat, so the click finds it ready (three.js and the model viewer are heavy).
    useEffect(() => {
        if (!ready) return;
        const idle = (window as unknown as {requestIdleCallback?: (run: () => void) => number}).requestIdleCallback;
        if (idle) idle(() => void loadVoiceCallScreen());
        else void loadVoiceCallScreen();
    }, [ready]);

    if (!asset) return null;
    // "Call Luna": the call beside the mic (the mic only dictates, DECISIONS section 9).
    const label = copy.call.replace("{animal}", animalName);

    return (
        <>
            <button
                type="button"
                // The press leaves the cursor in the text field: losing it moves this row, and the press would end beside the button.
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => void openRef.current()}
                disabled={disabled}
                aria-label={label}
                title={label}
                data-testid="ask-voice-call"
                className="mb-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white/[0.08] text-ink-300 transition-colors hover:bg-white/12 hover:text-white active:bg-white/16 disabled:pointer-events-none disabled:opacity-35"
            >
                <WaveIcon size={17} />
            </button>
            {open && typeof document !== "undefined"
                ? createPortal(
                    <VoiceCallScreen
                        animalName={animalName}
                        asset={asset}
                        locale={locale}
                        ask={ask}
                        cancelAsk={cancelAsk}
                        speak={speak}
                        serverHearing={serverHearing}
                        snapContext={snapContext}
                        closeLabel={closeLabel}
                        info={info}
                        copy={copy}
                        focus={arkFocus}
                        status={status}
                        onTypeInstead={onTypeInstead}
                        cardWords={cardWords}
                        onClose={() => setOpen(false)}
                    />,
                    // (In the Ark's full screen only what is inside its frame is drawn.)
                    document.fullscreenElement ?? document.body
                )
                : null}
        </>
    );
}
