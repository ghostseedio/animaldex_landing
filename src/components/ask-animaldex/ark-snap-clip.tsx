"use client";

/**
 * An animal's short film from the Ark in a chat (ARK-SNAPS contract v2 (5), kind "clip"): drawn the way the Ark moments'
 * clips are in the Discover feed (`ark-moment-post.tsx`): the poster first, then the film muted, looping, inline, playing
 * only while most of it is on screen, its sound following the feed's one sound setting (`feed-video-sound.ts`, switched
 * by a tap on the film: inside the tap, as a browser lets sound start only from a gesture). Under it the same caption as
 * a still ("On the Ark · 40 min. ago"), which is the link that opens the Ark on the animal. A film that will not play
 * draws nothing (`onFail`), never a broken player.
 */

import React, {useEffect, useRef, useState, type ComponentType, type CSSProperties} from "react";
import {setFeedVideoSoundEnabled, useFeedVideoSoundEnabled} from "@/lib/feed-video-sound";
import {ARK_SNAP_CLIP_ASPECT, type ArkSnap} from "@/lib/ark-snap";
import {ARK_SNAP_CLIP_MAX_WIDTH, ARK_SNAP_MAX_WIDTH, type ArkSnapLinkProps} from "@/components/ask-animaldex/ark-snap-frame";

/** The moments' own rule: the film plays while at least 60% of it is on screen. */
export const ARK_SNAP_CLIP_PLAY_RATIO = 0.6;

function SpeakerIcon({on}: {on: boolean}) {
    return (
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M4 9v6h4l5 4V5L8 9Z" />
            {on ? <path d="M16 9.5a4 4 0 0 1 0 5M19 7a8 8 0 0 1 0 10" /> : <path d="m16 9 5 5m0-5-5 5" />}
        </svg>
    );
}

export default function ArkSnapClipFrame({snap, caption, label, soundLabel, href, link: LinkTag, panelStyle, onFail}: {
    snap: ArkSnap;
    caption: string | null;
    /** What a screen reader says for the film and its link (the animal, the caption). */
    label: string;
    /** The sound switch's name ("Sound"). */
    soundLabel: string;
    href: string;
    link: ComponentType<ArkSnapLinkProps>;
    panelStyle: CSSProperties;
    /** The film cannot be played: the block removes itself. */
    onFail?: () => void;
}) {
    const wrapRef = useRef<HTMLDivElement | null>(null);
    const videoRef = useRef<HTMLVideoElement | null>(null);
    const soundOn = useFeedVideoSoundEnabled();
    const [reduceMotion, setReduceMotion] = useState(false);

    useEffect(() => {
        if (typeof window.matchMedia !== "function") return undefined;
        const query = window.matchMedia("(prefers-reduced-motion: reduce)");
        setReduceMotion(query.matches);
        const onChange = () => setReduceMotion(query.matches);
        query.addEventListener?.("change", onChange);
        return () => query.removeEventListener?.("change", onChange);
    }, []);

    // The film plays only while most of it is on screen (and never by itself under Reduce Motion: the poster stays).
    useEffect(() => {
        const node = wrapRef.current;
        const element = videoRef.current;
        if (!node || !element || reduceMotion || typeof IntersectionObserver === "undefined") return undefined;
        const observer = new IntersectionObserver((entries) => {
            const entry = entries[entries.length - 1];
            if (entry?.isIntersecting && entry.intersectionRatio >= ARK_SNAP_CLIP_PLAY_RATIO) void element.play().catch(() => undefined);
            else element.pause();
        }, {threshold: [0, ARK_SNAP_CLIP_PLAY_RATIO]});
        observer.observe(node);
        return () => {
            observer.disconnect();
            element.pause();
        };
    }, [snap.videoUrl, reduceMotion]);

    // Set as a property: React does not reliably reflect `muted`.
    useEffect(() => {
        if (videoRef.current) videoRef.current.muted = !soundOn;
    }, [soundOn]);

    const toggleSound = () => {
        const next = !soundOn;
        setFeedVideoSoundEnabled(next);
        const element = videoRef.current;
        if (!element) return;
        element.muted = !next;
        // A tap is also how a film that is held (Reduce Motion, or off screen) is started.
        if (element.paused) void element.play().catch(() => undefined);
    };

    // ARK-CLIPS (2026-12-19): a live clip is the stills' 4:5 (1080×1350), drawn in a photo's frame; a replay stays 9:16.
    const aspect = snap.width > 0 && snap.height > 0 ? snap.width / snap.height : ARK_SNAP_CLIP_ASPECT;
    const maxWidth = aspect < 0.7 ? ARK_SNAP_CLIP_MAX_WIDTH : ARK_SNAP_MAX_WIDTH;
    return (
        <div className="flex w-full flex-col gap-2" style={panelStyle} data-testid="chat-snap-clip" data-snap={snap.id}>
            <div
                ref={wrapRef}
                className="relative block w-full overflow-hidden bg-black"
                style={{borderRadius: "var(--r-inline)", maxWidth, aspectRatio: String(aspect)}}
            >
                <video
                    ref={videoRef}
                    src={snap.videoUrl ?? undefined}
                    poster={snap.posterUrl ?? snap.imageUrl}
                    muted
                    loop
                    playsInline
                    preload="metadata"
                    aria-label={label}
                    onError={onFail}
                    className="absolute inset-0 h-full w-full bg-black object-cover"
                    data-testid="chat-snap-video"
                />
                <button
                    type="button"
                    onClick={toggleSound}
                    aria-label={soundLabel}
                    aria-pressed={soundOn}
                    className="absolute inset-0 flex items-end justify-start p-2.5 text-white"
                    data-testid="chat-snap-sound"
                >
                    <span aria-hidden="true" className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-black/[0.46] ring-1 ring-white/[0.12]">
                        <SpeakerIcon on={soundOn} />
                    </span>
                </button>
            </div>
            {caption ? (
                <LinkTag href={href} aria-label={label} className="text-[11px] font-medium leading-4 text-ink-400" style={{}}>
                    {caption}
                    <span aria-hidden="true"> ▸</span>
                </LinkTag>
            ) : null}
        </div>
    );
}
