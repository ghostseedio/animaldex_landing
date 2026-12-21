"use client";

/**
 * The replay inside a card (lane WEB-CARDS, FLOWS 2.4, CONTRACT-CARDS §5 and "Replay player"): the slim
 * `public/ark/replay.html` (lane R2-VIEWER; it mounts only the cast, never the 2,400-animal world) in a frame the card
 * grows into, one player at a time. The page owns its controls (skip 5 s, 2x, captions on by default, full screen); this
 * frame adds a close button and a full-screen button, and never a blank box: when the page is not on this site yet, the
 * browser has no WebGL (the page then draws the words replay itself), the page says it failed (`replay:failed`), or it says
 * nothing for 15 s, the card shows what happened as a beat list instead. Reduced motion needs nothing from us: the page
 * reads the same media query and never auto-plays.
 *
 * Page -> us (web: `parent.postMessage`): `replay:ready` {mode "3d"|"text", late?}, `replay:ended`, `replay:failed` {code},
 * `replay:state`, `replay:poster`. Us -> page: `replay:story` {lines, moment} (the order story, on every ready: the captions speak
 * in the animal's voice and the moment slows down), `replay:seek` {ms}, `replay:play`. When the replay ends, the poster comes back
 * with a play-again button and "What changed" over it (lane ORDER-EXPERIENCE; as iOS). It lives in a chat chunk, loaded when a
 * replay is first opened; nothing here reaches the Ark page's static bundle.
 */

import React, {useCallback, useEffect, useRef, useState} from "react";
import {ArkIcon} from "@/components/ark/ark-card-icons";
import {OrderIcon} from "@/components/ask-animaldex/order-icons";
import {BeatList, PosterPicture} from "@/components/ask-animaldex/order-parts";
import {ReplayEndCard} from "@/components/ask-animaldex/order-story-parts";
import type {ArkCardWords} from "@/lib/ark-cards/words";
import {fillCardWords} from "@/lib/ark-cards/words";
import type {ArkBeat, ArkReplay, ArkStoryChips} from "@/lib/ark-cards/types";

/** The player's page, on THIS site (the card's `viewer_url` is the public address of the same page). */
export const ARK_REPLAY_PAGE = "/ark/replay.html";
/**
 * The page posts `replay:ready` itself (late, in words, 10 s after its answer arrives); this is only for a page that says
 * nothing at all. (ORDER-CARD-FIX 12-21: 25 s, as the apps, so a slow answer plus the page's own 10 s is not cut short.)
 */
export const ARK_REPLAY_SILENCE_MS = 25_000;
const FRAME_MAX_WIDTH = 360;

/** The iframe's address: the page on this site with the card's view token and the reader's language; captions on by default. */
export function arkReplaySrc(replay: Pick<ArkReplay, "token" | "orderId">, locale: string): string {
    const params = new URLSearchParams({lang: locale || "en"});
    if (replay.token) params.set("token", replay.token);
    else if (replay.orderId) params.set("order", replay.orderId);
    return `${ARK_REPLAY_PAGE}?${params.toString()}`;
}

/** What the page tells the host, read leniently: a message that is not ours is nothing. */
export type ReplayPageMessage =
    | {type: "ready"; mode: "3d" | "text"; late: boolean}
    | {type: "ended"}
    | {type: "failed"; code: string}
    | {type: "state"; playing: boolean}
    | {type: "poster"}
    | null;

export function decodeReplayMessage(data: unknown): ReplayPageMessage {
    if (!data || typeof data !== "object") return null;
    const row = data as Record<string, unknown>;
    const type = typeof row.type === "string" ? row.type : "";
    switch (type) {
        case "replay:ready":
            return {type: "ready", mode: row.mode === "text" ? "text" : "3d", late: row.late === true};
        case "replay:ended":
            return {type: "ended"};
        case "replay:failed":
            return {type: "failed", code: typeof row.code === "string" ? row.code : "unavailable"};
        case "replay:state":
            return {type: "state", playing: row.playing === true};
        case "replay:poster":
            return {type: "poster"};
        default:
            return null;
    }
}

/** What the host does with one message from the page: what to show and what to send back (in order). */
export type ReplayHostStep = {
    /** The player is up (`ready`) or cannot run (`failed`): the card's state. Null: no change. */
    state: "playing" | "text" | null;
    /** The replay ended (the poster comes back with play-again and "What changed") or plays again. Null: no change. */
    ended: boolean | null;
    send: Array<Record<string, unknown>>;
};

/**
 * The host's answer to the page (CONTRACT-CARDS "Replay player"): on `ready`, the order's story first (the captions speak in the
 * animal's voice and the moment slows down; handing it over again on a late ready is harmless), then, once, where to start (a key
 * moment's tap) and play (the tap that opened the player is the person's "play", which calm motion would otherwise wait for, as
 * on iOS); on `ended`, the poster returns; on `state` playing, it goes; on `failed`, the words replay.
 */
export function replayHostStep(message: NonNullable<ReplayPageMessage>, options: {firstReady: boolean; story: Record<string, unknown> | null; startMs: number; reduceMotion?: boolean}): ReplayHostStep {
    const step: ReplayHostStep = {state: null, ended: null, send: []};
    switch (message.type) {
        case "ready":
            step.state = "playing";
            if (options.story) step.send.push(options.story);
            if (options.firstReady && options.startMs > 0) step.send.push({type: "replay:seek", ms: options.startMs});
            if (options.firstReady && (options.startMs > 0 || options.reduceMotion)) step.send.push({type: "replay:play"});
            break;
        case "failed":
            step.state = "text";
            break;
        case "ended":
            step.ended = true;
            break;
        case "state":
            if (message.playing) step.ended = false;
            break;
        default:
            break;
    }
    return step;
}

let pageKnown: Promise<boolean> | null = null;

/** Whether the replay page is on this site (a HEAD, once per page): a deploy without it shows the beat list. */
export function replayPageAvailable(get: typeof fetch = fetch): Promise<boolean> {
    pageKnown ??= get(ARK_REPLAY_PAGE, {method: "HEAD", cache: "force-cache"})
        .then((response) => response.ok)
        .catch(() => false);
    return pageKnown;
}

export default function OrderReplayEmbed({replay, beats, words, locale, startMs, seekNonce = 0, onClose, story = null, changed = null, posterUrl = null, artUrl = null}: {
    replay: ArkReplay;
    /** What happened, shown instead when the player cannot run. */
    beats: readonly ArkBeat[];
    words: ArkCardWords;
    locale: string;
    /** Where the replay starts (a key moment's tap), in ms. */
    startMs: number;
    /** A new value asks the open player to jump to `startMs` (a key moment tapped while it plays). */
    seekNonce?: number;
    onClose: () => void;
    /** The `replay:story` message for the page (`replayStoryMessage`): handed over when the page says it is ready. */
    story?: Record<string, unknown> | null;
    /** "What changed", shown over the poster once the replay has ended. */
    changed?: ArkStoryChips | null;
    /** The replay's poster (or the order's still), else the species art: the picture under the play-again button. */
    posterUrl?: string | null;
    artUrl?: string | null;
}) {
    const [state, setState] = useState<"checking" | "loading" | "playing" | "text">("checking");
    const [ended, setEnded] = useState(false);
    const storyRef = useRef(story);
    storyRef.current = story;
    const startRef = useRef(startMs);
    startRef.current = startMs;
    const frame = useRef<HTMLIFrameElement | null>(null);
    const box = useRef<HTMLDivElement | null>(null);
    const ready = useRef(false);
    const seconds = replay.durationMs ? replay.durationMs / 1000 : 0;
    const label = fillCardWords(words.replay.label, {seconds: Math.round(seconds)});

    const post = useCallback((message: Record<string, unknown>) => {
        frame.current?.contentWindow?.postMessage(message, window.location.origin);
    }, []);

    useEffect(() => {
        let cancelled = false;
        void replayPageAvailable().then((ok) => {
            if (!cancelled) setState(ok ? "loading" : "text");
        });
        return () => {
            cancelled = true;
        };
    }, []);

    // The page says when its first frame (or its words replay) is up; silence is the text, a failure is the text. Once it plays, we
    // go on listening for its end (the poster comes back) and for it playing again.
    useEffect(() => {
        if (state !== "loading" && state !== "playing") return undefined;
        const onMessage = (event: MessageEvent) => {
            if (event.source !== frame.current?.contentWindow) return;
            const message = decodeReplayMessage(event.data);
            if (!message) return;
            const reduceMotion = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
            const step = replayHostStep(message, {firstReady: !ready.current, story: storyRef.current, startMs: startRef.current, reduceMotion});
            if (message.type === "ready") ready.current = true;
            if (step.state) setState(step.state);
            if (step.ended !== null) setEnded(step.ended);
            for (const next of step.send) post(next);
        };
        window.addEventListener("message", onMessage);
        const timer = state === "loading" ? setTimeout(() => setState((now) => (now === "loading" ? "text" : now)), ARK_REPLAY_SILENCE_MS) : null;
        return () => {
            window.removeEventListener("message", onMessage);
            if (timer) clearTimeout(timer);
        };
    }, [state, post]);

    // A key moment tapped while the player is open: jump there.
    useEffect(() => {
        if (seekNonce > 0 && ready.current) {
            setEnded(false);
            post({type: "replay:seek", ms: startMs});
            post({type: "replay:play"});
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [seekNonce, post]);

    useEffect(() => {
        box.current?.focus();
    }, []);

    // The poster says "play again": from the start, as a tap on the first poster does.
    const again = () => {
        setEnded(false);
        post({type: "replay:seek", ms: 0});
        post({type: "replay:play"});
    };

    const goFull = () => {
        const element = box.current;
        if (element?.requestFullscreen) void element.requestFullscreen().catch(() => undefined);
    };

    if (state === "text") {
        return (
            <div className="flex flex-col gap-2" data-testid="order-replay-text">
                <p className="m-0 text-[12px] font-medium leading-4 text-ink-400">{words.replay.noPlayer}</p>
                <BeatList beats={beats} />
                <button type="button" onClick={onClose} className="inline-flex min-h-[44px] w-fit items-center gap-1.5 rounded-full border border-[color:var(--ask-hairline)] px-3.5 text-[12px] font-semibold text-ink-300">
                    <ArkIcon.close size={12} />{words.replay.close}
                </button>
            </div>
        );
    }

    return (
        <div
            ref={box}
            tabIndex={-1}
            role="group"
            aria-label={label}
            className="relative w-full overflow-hidden bg-black"
            style={{borderRadius: "var(--r-inline)", maxWidth: FRAME_MAX_WIDTH, aspectRatio: "4 / 5"}}
            data-testid="order-replay"
            data-state={state}
        >
            {state !== "checking" ? (
                <iframe
                    ref={frame}
                    title={label}
                    src={arkReplaySrc(replay, locale)}
                    className="absolute inset-0 h-full w-full border-0"
                    allow="fullscreen"
                    // The page is ours (same origin); nothing it opens leaves it.
                    sandbox="allow-scripts allow-same-origin allow-popups"
                />
            ) : null}
            {ended && state === "playing" ? (
                <div className="absolute inset-0" style={{background: "linear-gradient(to bottom, #12241b, #07100B)"}} data-testid="order-replay-ended">
                    <PosterPicture url={posterUrl} artUrl={artUrl} />
                    <button type="button" onClick={again} aria-label={words.replay.play} className="absolute inset-0 grid place-items-center text-[#ffffff] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-4px]" data-testid="order-replay-again">
                        <span aria-hidden="true" className="grid h-[52px] w-[52px] place-items-center rounded-full bg-black/55"><OrderIcon.again size={22} /></span>
                    </button>
                    {changed ? <ReplayEndCard changed={changed} /> : null}
                </div>
            ) : null}
            {state !== "playing" ? (
                <div role="status" aria-live="polite" className="pointer-events-none absolute inset-0 grid place-items-center bg-black/55 text-[13px] font-medium text-[#ffffff]">
                    <span className="motion-safe:animate-pulse">{words.replay.loading}</span>
                </div>
            ) : null}
            <div className="pointer-events-none absolute left-2 right-2 top-2 flex items-center justify-between">
                <button type="button" onClick={goFull} aria-label={words.replay.full} className="pointer-events-auto grid h-11 w-11 place-items-center rounded-full bg-black/60 text-[#ffffff] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2">
                    <ArkIcon.full size={16} />
                </button>
                <button type="button" onClick={onClose} aria-label={words.replay.close} className="pointer-events-auto grid h-11 w-11 place-items-center rounded-full bg-black/60 text-[#ffffff] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2">
                    <ArkIcon.close size={16} />
                </button>
            </div>
        </div>
    );
}
