"use client";

/**
 * The replay inside the order card (lane WEB-CARDS, FLOWS 2.4): the slim `public/ark/replay.html` (lane R2-VIEWER; it
 * mounts only the cast, never the 2,400-animal world) in a frame the card grows into, one player at a time. Until that
 * page exists on the deployed site, or when the browser has no WebGL, or when the first frame has not come in 10 s, the
 * card shows the beat list instead: never a blank box (FLOWS 2.4 "Loading", 2.5 "failure"). Captions are the page's own
 * (on by default); reduced motion asks it for a fixed wide shot and no auto-play (`motion=reduced`).
 *
 * It lives in a chat chunk, loaded when a replay is first opened; nothing here reaches the Ark page's static bundle.
 */

import React, {useEffect, useRef, useState} from "react";
import {ArkIcon} from "@/components/ark/ark-card-icons";
import {BeatList} from "@/components/ask-animaldex/order-parts";
import type {ArkCardWords} from "@/lib/ark-cards/words";
import {fillCardWords} from "@/lib/ark-cards/words";
import type {ArkBeat, ArkReplay} from "@/lib/ark-cards/types";

/** The player's page and what it is asked (the contract between this card and R2-VIEWER's `replay.html`). */
export const ARK_REPLAY_PAGE = "/ark/replay.html";
/** No first frame by then: the beat list instead. */
export const ARK_REPLAY_FIRST_FRAME_MS = 10_000;
const FRAME_MAX_WIDTH = 360;

/** The iframe's address: the page on THIS site (the server's `viewer_url` is the public one), with the token it plays. */
export function arkReplaySrc(replay: Pick<ArkReplay, "token" | "orderId">, opts: {startMs: number; locale: string; reducedMotion: boolean}): string {
    const params = new URLSearchParams({embed: "1", lang: opts.locale || "en", captions: "1"});
    if (replay.token) params.set("token", replay.token);
    else if (replay.orderId) params.set("order", replay.orderId);
    if (opts.startMs > 0) params.set("t", String(Math.round(opts.startMs / 1000)));
    if (opts.reducedMotion) params.set("motion", "reduced");
    return `${ARK_REPLAY_PAGE}?${params.toString()}`;
}

let pageKnown: Promise<boolean> | null = null;

/** Whether the replay page is on this site (a HEAD, once per page): a deploy without it shows the beat list. */
export function replayPageAvailable(get: typeof fetch = fetch): Promise<boolean> {
    pageKnown ??= get(ARK_REPLAY_PAGE, {method: "HEAD", cache: "force-cache"})
        .then((response) => response.ok)
        .catch(() => false);
    return pageKnown;
}

function hasWebGL(): boolean {
    try {
        const canvas = document.createElement("canvas");
        return Boolean(canvas.getContext("webgl2") ?? canvas.getContext("webgl"));
    } catch {
        return false;
    }
}

export default function OrderReplayEmbed({replay, beats, words, locale, startMs, onClose, fullScreen}: {
    replay: ArkReplay;
    /** What happened, shown instead when the player cannot run. */
    beats: readonly ArkBeat[];
    words: ArkCardWords;
    locale: string;
    startMs: number;
    onClose: () => void;
    /** Opens the player as a sheet (the card's own full-screen button). */
    fullScreen?: boolean;
}) {
    const [state, setState] = useState<"checking" | "loading" | "playing" | "text">("checking");
    const frame = useRef<HTMLIFrameElement | null>(null);
    const box = useRef<HTMLDivElement | null>(null);
    const seconds = replay.durationMs ? replay.durationMs / 1000 : 0;

    useEffect(() => {
        let cancelled = false;
        void replayPageAvailable().then((ok) => {
            if (cancelled) return;
            setState(ok && hasWebGL() ? "loading" : "text");
        });
        return () => {
            cancelled = true;
        };
    }, []);

    // The page says when its first frame is up (`postMessage {source:"ark-replay", type:"ready"}`); silence for 10 s is the text.
    useEffect(() => {
        if (state !== "loading") return undefined;
        const onMessage = (event: MessageEvent) => {
            if (event.origin !== window.location.origin) return;
            const data = event.data as {source?: unknown; type?: unknown} | null;
            if (!data || data.source !== "ark-replay") return;
            if (data.type === "ready") setState("playing");
            if (data.type === "error") setState("text");
            if (data.type === "ended") setState("playing");
        };
        window.addEventListener("message", onMessage);
        const timer = setTimeout(() => setState((now) => (now === "loading" ? "text" : now)), ARK_REPLAY_FIRST_FRAME_MS);
        return () => {
            window.removeEventListener("message", onMessage);
            clearTimeout(timer);
        };
    }, [state]);

    useEffect(() => {
        box.current?.focus();
    }, []);

    const reducedMotion = typeof window !== "undefined" && (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false);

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
            aria-label={fillCardWords(words.replay.label, {seconds: Math.round(seconds)})}
            className="relative w-full overflow-hidden bg-black"
            style={{borderRadius: "var(--r-panel)", maxWidth: FRAME_MAX_WIDTH, aspectRatio: "4 / 5"}}
            data-testid="order-replay"
            data-state={state}
        >
            {state !== "checking" ? (
                <iframe
                    ref={frame}
                    title={fillCardWords(words.replay.label, {seconds: Math.round(seconds)})}
                    src={arkReplaySrc(replay, {startMs, locale, reducedMotion})}
                    className="absolute inset-0 h-full w-full border-0"
                    allow="fullscreen"
                    // The page is ours (same origin); nothing it opens leaves it.
                    sandbox="allow-scripts allow-same-origin allow-popups"
                />
            ) : null}
            {state !== "playing" ? (
                <div role="status" aria-live="polite" className="pointer-events-none absolute inset-0 grid place-items-center bg-black/55 text-[13px] font-medium text-white">
                    <span className="motion-safe:animate-pulse">{words.replay.loading}</span>
                </div>
            ) : null}
            <div className="absolute left-2 right-2 top-2 flex items-center justify-between">
                {fullScreen !== false ? (
                    <button type="button" onClick={goFull} aria-label={words.replay.full} className="grid h-11 w-11 place-items-center rounded-full bg-black/60 text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2">
                        <ArkIcon.full size={16} />
                    </button>
                ) : <span />}
                <button type="button" onClick={onClose} aria-label={words.replay.close} className="grid h-11 w-11 place-items-center rounded-full bg-black/60 text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2">
                    <ArkIcon.close size={16} />
                </button>
            </div>
        </div>
    );
}
