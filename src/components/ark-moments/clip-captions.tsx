"use client";

/**
 * CLIP-CAPTIONS-UI: captions on an Ark moment clip's `<video>`, drawn like the daily films' (`lib/ark-clip-captions.ts`):
 * 1 to 4 words at a time, the word being said popped in its speaker's colour, the speaker's name small above. On by
 * default; a small "CC" button, remembered on this device, turns them off. A clip with no caption files (an older clip, a
 * failed upload, any other video) shows nothing at all: no button, no message.
 *
 * It sits beside a `<video>` inside one `relative` parent (the video's offset parent), finds that video (`videoRef`, else
 * the parent's first `<video>`), and follows its `currentTime` while it plays. Pointer events pass through to the player's
 * own controls. The captions are also given to the browser as a hidden "captions" text track so its full-screen player can
 * show them; this overlay steps aside whenever a text track is showing natively.
 *
 * Loaded lazily by every host (`clip-captions-lazy.tsx`), so nothing here is in a page's first JavaScript.
 */

import {useCallback, useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode, type RefObject} from "react";
import {createPortal} from "react-dom";
import {
    CAPTION_POP,
    CAPTION_POP_EMPHATIC,
    CAPTION_POP_SECONDS,
    CAPTION_Y_FEED,
    CAPTION_Y_FILM,
    activeCaptionIndex,
    activeWordIndex,
    arkClipCaptionUrls,
    captionFontPx,
    isEmphaticWord,
    parseClipCaptions,
    pictureRect,
    wordsSaid,
    type ClipCaptions
} from "@/lib/ark-clip-captions";
import {CaptionsIcon} from "@/components/ask-animaldex/voice-call/call-icons";
import type {ArkClipCaptionWords} from "@/lib/ark-clip-caption-words";

// ---------------------------------------------------------------------------------------------- the toggle's memory

const STORAGE_KEY = "animaldex.arkClipCaptions";
const CHANGE_EVENT = "animaldex-ark-clip-captions";
let remembered = true;

function readEnabled(): boolean {
    try {
        const stored = window.localStorage.getItem(STORAGE_KEY);
        if (stored !== null) remembered = stored !== "0";
    } catch {
        // (Storage refused: this page's own memory.)
    }
    return remembered;
}

function subscribeEnabled(onChange: () => void) {
    window.addEventListener(CHANGE_EVENT, onChange);
    window.addEventListener("storage", onChange);
    return () => {
        window.removeEventListener(CHANGE_EVENT, onChange);
        window.removeEventListener("storage", onChange);
    };
}

/** Captions on (the default) or off, kept per device and shared by every clip on the page. */
export function useClipCaptionsEnabled(): [boolean, (enabled: boolean) => void] {
    const enabled = useSyncExternalStore(subscribeEnabled, readEnabled, () => true);
    const set = useCallback((next: boolean) => {
        remembered = next;
        try {
            window.localStorage.setItem(STORAGE_KEY, next ? "1" : "0");
        } catch {
            // (Not kept past this page.)
        }
        window.dispatchEvent(new Event(CHANGE_EVENT));
    }, []);
    return [enabled, set];
}

// ---------------------------------------------------------------------------------------------- the files

const loads = new Map<string, Promise<ClipCaptions | null>>();

/** A clip's captions: fetched once per page (the answer "none" too), null for any failure or a clip with no files. */
export function loadClipCaptions(videoUrl: string): Promise<ClipCaptions | null> {
    const urls = arkClipCaptionUrls(videoUrl);
    if (!urls) return Promise.resolve(null);
    let load = loads.get(urls.words);
    if (!load) {
        const controller = new AbortController();
        const timer = window.setTimeout(() => controller.abort(), 6000);
        load = fetch(urls.words, {signal: controller.signal})
            .then((response) => (response.ok ? response.json() : null))
            .then((json) => parseClipCaptions(json))
            .catch(() => null)
            .finally(() => window.clearTimeout(timer));
        loads.set(urls.words, load);
    }
    return load;
}

// ---------------------------------------------------------------------------------------------- the overlay

type Frame = {left: number; top: number; width: number; height: number};
type Cursor = {chunk: number; word: number; said: number};
const NO_CURSOR: Cursor = {chunk: -1, word: -1, said: 0};

export type ClipCaptionsProps = {
    /** The clip's address: it decides where the caption files are. */
    videoUrl: string;
    /** The reader's language (the toggle's words); the page's own language when not given. */
    locale?: string;
    /** The video to follow; else the first `<video>` in this component's parent. */
    videoRef?: RefObject<HTMLVideoElement | null>;
    /** "feed": a full-bleed Discover post (words on a scrim below, so the captions sit higher); "film": the films' place. */
    position?: "film" | "feed";
    /** False until the clip may play (the files are fetched only then). */
    active?: boolean;
    /** Where the CC button goes: its own corner of the video (default), or an element the host offers (a header row). */
    buttonSlot?: HTMLElement | null | "corner";
    /** The host's own look for the CC button (its row's glass buttons); dimmed while captions are off. */
    buttonClassName?: string;
};

const OUTLINE: CSSProperties = {WebkitTextStroke: "0.2em #000", paintOrder: "stroke fill", textShadow: "0 0.06em 0.12em rgba(0,0,0,0.55)"};

export default function ClipCaptionsOverlay({videoUrl, locale, videoRef, position = "film", active = true, buttonSlot = "corner", buttonClassName}: ClipCaptionsProps) {
    const rootRef = useRef<HTMLDivElement | null>(null);
    const [video, setVideo] = useState<HTMLVideoElement | null>(null);
    const [loaded, setLoaded] = useState<{url: string; captions: ClipCaptions | null} | null>(null);
    const [enabled, setEnabled] = useClipCaptionsEnabled();
    const [frame, setFrame] = useState<Frame | null>(null);
    const [cursor, setCursor] = useState<Cursor>(NO_CURSOR);
    const [nativeShowing, setNativeShowing] = useState(false);
    const [words, setWords] = useState<ArkClipCaptionWords | null>(null);
    const captions = loaded?.url === videoUrl ? loaded.captions : null;

    useEffect(() => {
        setVideo(videoRef?.current ?? rootRef.current?.parentElement?.querySelector("video") ?? null);
    }, [videoRef, videoUrl]);

    useEffect(() => {
        if (!active) return undefined;
        let current = true;
        void loadClipCaptions(videoUrl).then((result) => {
            if (current) setLoaded({url: videoUrl, captions: result});
        });
        return () => {
            current = false;
        };
    }, [videoUrl, active]);

    // The toggle's words, only once there are captions to toggle.
    useEffect(() => {
        if (!captions) return undefined;
        let current = true;
        void import("@/lib/ark-clip-caption-words").then((module) => {
            if (current) setWords(module.arkClipCaptionWordsFor(locale ?? document.documentElement.lang));
        });
        return () => {
            current = false;
        };
    }, [captions, locale]);

    // The picture's frame: where the captions are laid out (the video's own box, and its picture inside under contain).
    useEffect(() => {
        if (!video || !captions) return undefined;
        const measure = () => {
            const fit = getComputedStyle(video).objectFit === "cover" ? "cover" : "contain";
            const rect = pictureRect(video.offsetWidth, video.offsetHeight, video.videoWidth, video.videoHeight, fit);
            setFrame({left: video.offsetLeft + rect.left, top: video.offsetTop + rect.top, width: rect.width, height: rect.height});
        };
        measure();
        const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
        observer?.observe(video);
        video.addEventListener("loadedmetadata", measure);
        window.addEventListener("resize", measure);
        return () => {
            observer?.disconnect();
            video.removeEventListener("loadedmetadata", measure);
            window.removeEventListener("resize", measure);
        };
    }, [video, captions]);

    // Follow the playing time: every frame while it plays, once on a seek or a pause.
    useEffect(() => {
        if (!video || !captions || !enabled) {
            setCursor(NO_CURSOR);
            return undefined;
        }
        let raf = 0;
        const tick = () => {
            const t = video.currentTime;
            const chunk = activeCaptionIndex(captions, t);
            const word = chunk >= 0 ? activeWordIndex(captions.chunks[chunk], t) : -1;
            const said = chunk >= 0 ? wordsSaid(captions.chunks[chunk], t) : 0;
            setCursor((previous) => (previous.chunk === chunk && previous.word === word && previous.said === said ? previous : {chunk, word, said}));
            raf = video.paused ? 0 : requestAnimationFrame(tick);
        };
        const start = () => {
            cancelAnimationFrame(raf);
            tick();
        };
        const events = ["play", "playing", "pause", "seeked", "seeking", "timeupdate", "loadeddata", "emptied"] as const;
        for (const name of events) video.addEventListener(name, start);
        start();
        return () => {
            cancelAnimationFrame(raf);
            for (const name of events) video.removeEventListener(name, start);
        };
    }, [video, captions, enabled]);

    // The browser's own player (full screen) gets them as a hidden captions track; ours steps aside while one shows.
    useEffect(() => {
        if (!video || !captions) return undefined;
        let track: TextTrack | null = null;
        if (typeof VTTCue !== "undefined" && typeof video.addTextTrack === "function") {
            try {
                // (The one this component made before on this video, if any, is filled again, never a second one.)
                track = Array.from(video.textTracks).find((item) => item.kind === "captions" && item.label === "Captions") ?? video.addTextTrack("captions", "Captions", "en");
                for (const cue of Array.from(track.cues ?? [])) track.removeCue(cue);
                for (const chunk of captions.chunks) track.addCue(new VTTCue(chunk.t0, chunk.t1, chunk.words.map((word) => word.w).join(" ")));
                track.mode = "hidden";
            } catch {
                track = null;
            }
        }
        const check = () => setNativeShowing(Array.from(video.textTracks).some((item) => item.mode === "showing"));
        video.textTracks.addEventListener("change", check);
        check();
        return () => {
            video.textTracks.removeEventListener("change", check);
            if (track) {
                try {
                    track.mode = "disabled";
                    for (const cue of Array.from(track.cues ?? [])) track.removeCue(cue);
                } catch {
                    // (Nothing to undo.)
                }
            }
            setNativeShowing(false);
        };
    }, [video, captions]);

    const root = (children: ReactNode) => (
        <div
            ref={rootRef}
            className="pointer-events-none absolute"
            style={frame && captions ? {left: 0, top: 0, right: 0, bottom: 0} : {display: "none"}}
            data-testid="clip-captions"
        >
            {children}
        </div>
    );

    if (!captions || !frame) return root(null);

    const chunk = enabled && !nativeShowing && cursor.chunk >= 0 ? captions.chunks[cursor.chunk] : null;
    const speaker = chunk ? captions.speakers[chunk.speaker] : null;
    const font = captionFontPx(frame.width);
    const y = position === "feed" ? CAPTION_Y_FEED : CAPTION_Y_FILM;

    const button = words ? (
        <button
            type="button"
            onClick={() => setEnabled(!enabled)}
            aria-pressed={enabled}
            aria-label={enabled ? words.captionsOff : words.captionsOn}
            className={
                buttonClassName
                    ? `pointer-events-auto text-[12px] font-black leading-none ${enabled ? "" : "opacity-60"} ${buttonClassName}`
                    : `pointer-events-auto inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[11px] font-black leading-none tracking-tight ring-1 backdrop-blur-md transition-colors ${
                        enabled ? "bg-white/90 text-black ring-white/30" : "bg-white/[0.16] text-white ring-white/[0.18]"
                    }`
            }
            data-testid="clip-captions-toggle"
        >
            {/* (FABLE-UX: the captions mark the voice screen uses, filled while on, not the letters "CC": one sign for captions
                on clips, the call and the apps.) */}
            <CaptionsIcon size={18} filled={enabled} />
        </button>
    ) : null;

    return root(
        <>
            {chunk && speaker ? (
                <div
                    aria-hidden="true"
                    className="absolute flex flex-col items-center text-center"
                    style={{
                        left: frame.left + frame.width * 0.1,
                        width: frame.width * 0.8,
                        top: frame.top + frame.height * y,
                        transform: "translateY(-50%)",
                        fontSize: font,
                        lineHeight: 1.25,
                        fontFamily: "ui-rounded, 'SF Pro Rounded', 'Arial Rounded MT Bold', 'Nunito', system-ui, sans-serif"
                    }}
                    data-testid="clip-caption"
                >
                    {speaker.name ? (
                        <span className="mb-[0.3em] font-black" style={{...OUTLINE, color: speaker.colour, fontSize: "0.46em", letterSpacing: "0.02em"}}>{speaker.name}</span>
                    ) : null}
                    <span className="flex flex-wrap items-baseline justify-center gap-x-[0.28em]">
                        {chunk.words.map((word, index) => {
                            const now = index === cursor.word;
                            const emphatic = isEmphaticWord(word.w);
                            return (
                                <span
                                    key={`${chunk.t0}-${index}`}
                                    className="inline-block font-extrabold motion-reduce:transition-none"
                                    style={{
                                        ...OUTLINE,
                                        color: now ? speaker.colour : index < cursor.said ? "rgba(255,255,255,0.92)" : "rgba(255,255,255,0.8)",
                                        fontWeight: now && emphatic ? 900 : undefined,
                                        transform: now ? `scale(${emphatic ? CAPTION_POP_EMPHATIC : CAPTION_POP})` : undefined,
                                        transition: `transform ${CAPTION_POP_SECONDS * 1000}ms ease-out`
                                    }}
                                >
                                    {word.w}
                                </span>
                            );
                        })}
                    </span>
                </div>
            ) : null}
            {button && buttonSlot === "corner" ? <div className="pointer-events-none absolute flex justify-end" style={{left: frame.left, top: frame.top + 8, width: frame.width, paddingRight: 8}}>{button}</div> : null}
            {button && buttonSlot instanceof HTMLElement ? createPortal(button, buttonSlot) : null}
        </>
    );
}
