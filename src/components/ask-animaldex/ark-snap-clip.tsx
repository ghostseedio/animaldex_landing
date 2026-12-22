"use client";

/**
 * An animal's short film from the Ark in a chat (ARK-SNAPS contract v2 (5), kind "clip"; ARK-CLIPS 2026-12-19, iOS
 * `AnimalChatSnapClip`): in the photo's own 4:5 frame (a replay's 9:16), the poster first, then the film muted and looping inline,
 * playing only while most of it is on screen. A small "silent · 0:06" chip sits bottom left and an expand mark bottom right: a tap
 * opens it full screen with sound (`ArkSnapClipViewer`). Under it the same caption row as a photo ("On the Ark · 40 minutes ago"),
 * which opens the Ark. With Reduce Motion it stays a poster with a play mark until opened. A film that will not play is `onFail`
 * (the block then says it missed), never a broken player.
 */

import React, {useEffect, useRef, useState, type ComponentType} from "react";
import {ARK_SNAP_ASPECT, arkSnapDisplayAspect, arkSnapFilmLength, type ArkSnap} from "@/lib/ark-snap";
import {ArkSnapCaption, ArkSnapSheen, ArkSnapSlot, arkSnapSlotWidth, type ArkSnapLinkProps} from "@/components/ask-animaldex/ark-snap-frame";

/** The moments' own rule: the film plays while at least 60% of it is on screen. */
export const ARK_SNAP_CLIP_PLAY_RATIO = 0.6;

function MutedIcon() {
    return (
        <svg viewBox="0 0 24 24" className="h-[11px] w-[11px]" fill="currentColor" aria-hidden="true">
            <path d="M4 9v6h4l5 4V5L8 9Z" />
            <path d="m16 9 5 5m0-5-5 5" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" />
        </svg>
    );
}

function ExpandIcon() {
    return (
        <svg viewBox="0 0 24 24" className="h-[11px] w-[11px]" fill="none" stroke="currentColor" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7" />
        </svg>
    );
}

function PlayMark() {
    return (
        <span aria-hidden="true" className="absolute inset-0 grid place-items-center">
            <span className="grid h-[52px] w-[52px] place-items-center rounded-full bg-black/45 text-white">
                <svg viewBox="0 0 24 24" className="ml-0.5 h-[22px] w-[22px]" fill="currentColor"><path d="M8 5v14l11-7Z" /></svg>
            </span>
        </span>
    );
}

export default function ArkSnapClipFrame({snap, caption, label, href, link, onOpenArk, opensArk, onOpen, onFail, compactWidth = null}: {
    snap: ArkSnap;
    caption: string | null;
    /** What a screen reader says for the film (the animal, the caption). */
    label: string;
    href?: string | null;
    link?: ComponentType<ArkSnapLinkProps>;
    onOpenArk?: (() => void) | null;
    opensArk?: string | null;
    /** A tap on the film: full screen. */
    onOpen?: (() => void) | null;
    /** The film cannot be played. */
    onFail?: () => void;
    compactWidth?: number | null;
}) {
    const wrapRef = useRef<HTMLSpanElement | null>(null);
    const videoRef = useRef<HTMLVideoElement | null>(null);
    const [reduceMotion, setReduceMotion] = useState(false);
    const [showsPoster, setShowsPoster] = useState(true);
    const aspect = arkSnapDisplayAspect(snap);
    const tall = aspect < ARK_SNAP_ASPECT;
    const width = arkSnapSlotWidth(tall, compactWidth);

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

    // The poster (the film's own first frame) stays until the film has had a moment to start under it.
    useEffect(() => {
        if (reduceMotion) {
            setShowsPoster(true);
            return undefined;
        }
        const timer = window.setTimeout(() => setShowsPoster(false), 900);
        return () => window.clearTimeout(timer);
    }, [reduceMotion, snap.id]);

    // Set as a property: React does not reliably reflect `muted`.
    useEffect(() => {
        if (videoRef.current) videoRef.current.muted = true;
    }, []);

    const length = arkSnapFilmLength(snap.seconds);
    const poster = snap.posterUrl ?? snap.imageUrl;

    return (
        <div className="flex w-full flex-col gap-2" data-testid="chat-snap-clip" data-snap={snap.id}>
            <button
                type="button"
                onClick={onOpen ?? undefined}
                disabled={!onOpen}
                aria-label={label}
                className="block w-full text-left disabled:cursor-default"
                style={{maxWidth: width, borderRadius: "var(--r-inline)"}}
                data-testid="chat-snap-open"
            >
                <span ref={wrapRef} className="block w-full">
                    <ArkSnapSlot aspect={aspect} maxWidth={width} className="!bg-black">
                        <ArkSnapSheen />
                        {reduceMotion ? null : (
                            <video
                                ref={videoRef}
                                src={snap.videoUrl ?? undefined}
                                poster={poster}
                                muted
                                loop
                                playsInline
                                preload="metadata"
                                aria-hidden="true"
                                tabIndex={-1}
                                onError={onFail}
                                className="pointer-events-none absolute inset-0 h-full w-full bg-black object-cover"
                                data-testid="chat-snap-video"
                            />
                        )}
                        {/* The poster: the still, until the film is under it (and always with Reduce Motion). */}
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                            src={poster}
                            alt=""
                            decoding="async"
                            draggable={false}
                            onError={reduceMotion ? onFail : undefined}
                            className={`pointer-events-none absolute inset-0 block h-full w-full object-cover transition-opacity duration-300 ${showsPoster ? "opacity-100" : "opacity-0"}`}
                            data-testid="chat-snap-poster"
                        />
                        {reduceMotion ? <PlayMark /> : null}
                        <span className="pointer-events-none absolute inset-x-2 bottom-2 flex items-center justify-between">
                            <span className="inline-flex items-center gap-[5px] rounded-full bg-black/[0.46] px-[9px] py-1.5 text-white/90" data-testid="chat-snap-silent">
                                <MutedIcon />
                                {length ? <span className="text-[11px] font-medium leading-none tabular-nums">{length}</span> : null}
                            </span>
                            <span className="grid h-7 w-7 place-items-center rounded-full bg-black/[0.46] text-white/90"><ExpandIcon /></span>
                        </span>
                    </ArkSnapSlot>
                </span>
            </button>
            {caption ? <ArkSnapCaption text={caption} href={href} link={link} onOpenArk={onOpenArk} opensArk={opensArk} /> : null}
        </div>
    );
}

