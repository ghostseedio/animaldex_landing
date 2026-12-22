"use client";

/**
 * The pieces of an Ark photo in a chat (ARK-SNAPS 2026-12-14; SNAP-FIX 2026-12-19, the web port of iOS `AnimalChatSnapViews.swift`):
 *
 * - `ArkSnapPending`: the still being taken. The picture's own 4:5 slot (a film's 9:16 for a replay) with a slow sheen, and a
 *   caption row under it in the same place and style as the finished photo's, so the photo takes its place without anything
 *   moving. After 25 s the words say it is still developing; nothing ever says "error".
 * - `ArkSnapMissed`: the honest end when no clear shot came: one quiet line, and "Try again" when the chat can ask for a new photo.
 * - `ArkSnapFrame`: the finished photo: its 4:5 frame (the picture fades in over the sheen, no layout jump), a tap opens it
 *   full screen (`onOpen`), and the caption row under it opens the Ark on the animal.
 *
 * Edge to edge like the iOS block: no panel around the picture. Light on imports (the app's `Link` comes in as a prop), so it is
 * rendered in a unit test without a page around it.
 */

import React, {useEffect, useRef, useState, type ComponentType, type CSSProperties, type ReactNode} from "react";
import {ARK_SNAP_ASPECT, ARK_SNAP_CLIP_ASPECT, ARK_SNAP_LONG_DEVELOPING_MS, arkSnapDisplayAspect, type ArkSnap} from "@/lib/ark-snap";

/** The still's width cap: the reply column's width up to this, at 4:5. */
export const ARK_SNAP_MAX_WIDTH = 360;
/** A replay's (9:16 is tall, so narrower; iOS `clipMaxWidth`). */
export const ARK_SNAP_CLIP_MAX_WIDTH = 220;

const FRAME_RADIUS = "var(--r-inline)";
/** The slot's own hairline (iOS: white 8%, half a point). */
const FRAME_HAIRLINE = "inset 0 0 0 0.5px rgba(255, 255, 255, 0.08)";

/** What the frame asks of a link: the app's `Link` in the chat, a plain anchor in a test. */
export type ArkSnapLinkProps = {href: string; "aria-label": string; className: string; style: CSSProperties; children: ReactNode; "data-testid"?: string};

/** The slot's width cap: a call's small card gives one width for any kind. */
export function arkSnapSlotWidth(tall: boolean, compactWidth?: number | null): number {
    return compactWidth ?? (tall ? ARK_SNAP_CLIP_MAX_WIDTH : ARK_SNAP_MAX_WIDTH);
}

function useReducedMotion(): boolean {
    const [reduce, setReduce] = useState(false);
    useEffect(() => {
        if (typeof window === "undefined" || typeof window.matchMedia !== "function") return undefined;
        const query = window.matchMedia("(prefers-reduced-motion: reduce)");
        setReduce(query.matches);
        const onChange = () => setReduce(query.matches);
        query.addEventListener?.("change", onChange);
        return () => query.removeEventListener?.("change", onChange);
    }, []);
    return reduce;
}

/** A slow light passing over the dark slot (still with Reduce Motion). */
export function ArkSnapSheen({reduceMotion}: {reduceMotion?: boolean}) {
    const bandRef = useRef<HTMLSpanElement | null>(null);
    const reduced = useReducedMotion();
    const still = reduceMotion ?? reduced;
    useEffect(() => {
        const band = bandRef.current;
        if (!band || still || typeof band.animate !== "function") return undefined;
        const animation = band.animate(
            [{transform: "translateX(-130%) skewX(-18deg)"}, {transform: "translateX(130%) skewX(-18deg)"}],
            {duration: 2200, iterations: Infinity, easing: "linear"}
        );
        return () => animation.cancel();
    }, [still]);
    return (
        <span
            aria-hidden="true"
            className="absolute inset-0 block overflow-hidden"
            style={{background: "linear-gradient(to bottom, #12241b, #07100B)"}}
            data-testid="chat-snap-sheen"
        >
            <span
                ref={bandRef}
                className="absolute inset-y-0 left-[10%] block w-[80%]"
                style={{
                    background: "linear-gradient(to right, rgba(255,255,255,0), rgba(255,255,255,0.07), rgba(255,255,255,0))",
                    transform: still ? "translateX(0) skewX(-18deg)" : "translateX(-130%) skewX(-18deg)"
                }}
            />
        </span>
    );
}

function SailIcon() {
    return (
        <svg viewBox="0 0 24 24" className="h-[11px] w-[11px] shrink-0 text-primary-300" fill="currentColor" aria-hidden="true">
            <path d="M12 2v13H4Z" />
            <path d="M13.5 5 20 15h-6.5Z" opacity={0.8} />
            <path d="M3 17h18l-2.2 4H5.2Z" />
        </svg>
    );
}

function ChevronIcon() {
    return (
        <svg viewBox="0 0 24 24" className="h-[9px] w-[9px] shrink-0 text-ink-400" fill="none" stroke="currentColor" strokeWidth={3.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m9 5 7 7-7 7" />
        </svg>
    );
}

/** The caption row under a photo: the Ark's sail and short words ("On the Ark · 40 minutes ago"), with the chevron when a tap opens the Ark. */
export function ArkSnapCaptionLine({text, chevron = false}: {text: string; chevron?: boolean}) {
    return (
        <span className="inline-flex items-center gap-[5px]" data-testid="chat-snap-caption-line">
            <SailIcon />
            <span className="text-[11px] font-medium leading-4 text-ink-400">{text}</span>
            {chevron ? <ChevronIcon /> : null}
        </span>
    );
}

/**
 * The caption: the link that opens the Ark on the animal when the chat can open it (a `link` and an `href`, or `onOpenArk`), else
 * plain words. `opensArk` is its hint ("Opens the Ark").
 */
export function ArkSnapCaption({text, href, link: LinkTag, onOpenArk, opensArk}: {
    text: string;
    href?: string | null;
    link?: ComponentType<ArkSnapLinkProps>;
    onOpenArk?: (() => void) | null;
    opensArk?: string | null;
}) {
    if (onOpenArk) {
        return (
            <button
                type="button"
                onClick={onOpenArk}
                aria-label={text}
                title={opensArk ?? undefined}
                className="self-start rounded-inline text-left"
                data-testid="chat-snap-caption"
            >
                <ArkSnapCaptionLine text={text} chevron />
            </button>
        );
    }
    if (href && LinkTag) {
        return (
            <LinkTag href={href} aria-label={text} className="self-start rounded-inline" style={{}} data-testid="chat-snap-caption">
                <ArkSnapCaptionLine text={text} chevron />
            </LinkTag>
        );
    }
    return <ArkSnapCaptionLine text={text} />;
}

/** The slot's shell: the picture's own aspect ratio and width cap, at the inline radius, with the hairline over it. */
export function ArkSnapSlot({aspect, maxWidth, children, className = ""}: {aspect: number; maxWidth: number; children: ReactNode; className?: string}) {
    return (
        <span
            className={`relative block w-full overflow-hidden bg-black/20 ${className}`}
            style={{borderRadius: FRAME_RADIUS, maxWidth, aspectRatio: String(aspect)}}
        >
            {children}
            <span aria-hidden="true" className="pointer-events-none absolute inset-0 block" style={{borderRadius: FRAME_RADIUS, boxShadow: FRAME_HAIRLINE}} />
        </span>
    );
}

function CameraIcon({film}: {film: boolean}) {
    return (
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor" aria-hidden="true">
            {film ? (
                <path d="M3 7a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v2.4l4.4-2.6a.8.8 0 0 1 1.2.7v9a.8.8 0 0 1-1.2.7L15 14.6V17a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" />
            ) : (
                <path d="M9 4 7.6 6H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-2.6L15 4Zm3 4.2a4.3 4.3 0 1 1 0 8.6 4.3 4.3 0 0 1 0-8.6Z" />
            )}
        </svg>
    );
}

/**
 * While a still is being taken (the request form of the fence): the photo's own 4:5 slot (9:16 for a replay being made) with a
 * slow sheen and a camera (a film camera for a film) breathing in the middle, and the caption row under it saying "Taking a photo…"
 * ("Filming…"), then "Still developing…" after 25 s. A status, announced once as the first words. It becomes the photo, or the
 * honest "Couldn't get a clear shot" line, when the server answers.
 */
export function ArkSnapPending({label, developing, film = false, tall = false, compactWidth = null, startedAt}: {
    /** "Taking a photo…" or "Filming…". */
    label: string;
    /** "Still developing…", said after 25 s. */
    developing: string;
    film?: boolean;
    /** The tall 9:16 slot (a replay being made); a photo and a live clip take the 4:5 one. */
    tall?: boolean;
    compactWidth?: number | null;
    /** When the wait began (a remount keeps the same clock); left out: now. */
    startedAt?: number;
}) {
    const [begun] = useState(() => startedAt ?? Date.now());
    const [long, setLong] = useState(() => Date.now() - begun >= ARK_SNAP_LONG_DEVELOPING_MS);
    const reduceMotion = useReducedMotion();
    useEffect(() => {
        if (long) return undefined;
        const timer = window.setTimeout(() => setLong(true), Math.max(0, ARK_SNAP_LONG_DEVELOPING_MS - (Date.now() - begun)));
        return () => window.clearTimeout(timer);
    }, [begun, long]);
    const words = long ? developing : label;
    return (
        <div className="flex w-full flex-col gap-2" role="status" aria-live="polite" aria-label={label} data-testid="chat-snap-pending" data-film={film ? "true" : undefined}>
            <ArkSnapSlot aspect={tall ? ARK_SNAP_CLIP_ASPECT : ARK_SNAP_ASPECT} maxWidth={arkSnapSlotWidth(tall, compactWidth)}>
                <ArkSnapSheen reduceMotion={reduceMotion} />
                <span aria-hidden="true" className={`absolute inset-0 grid place-items-center text-primary-300/85 ${reduceMotion ? "" : "motion-safe:animate-pulse"}`}>
                    <CameraIcon film={film} />
                </span>
            </ArkSnapSlot>
            <span aria-hidden="true" className="transition-opacity duration-300">
                <ArkSnapCaptionLine text={words} />
            </span>
        </div>
    );
}

/**
 * One quiet line where the photo would have been ("Couldn't get a clear shot. Try again in a bit."), and "Try again" when the
 * chat can ask for a new photo of its own animal. Never says "error".
 */
export function ArkSnapMissed({text, tryAgain, film = false, onRetry, maxWidth = ARK_SNAP_MAX_WIDTH}: {
    text: string;
    tryAgain: string;
    film?: boolean;
    /** Null: no retry here (a gallery, someone else's animal). */
    onRetry?: (() => Promise<void> | void) | null;
    maxWidth?: number;
}) {
    const [retrying, setRetrying] = useState(false);
    const alive = useRef(true);
    useEffect(() => () => {
        alive.current = false;
    }, []);
    const retry = async () => {
        if (retrying || !onRetry) return;
        setRetrying(true);
        try {
            await onRetry();
        } finally {
            if (alive.current) setRetrying(false);
        }
    };
    return (
        <div className="flex w-full items-center gap-2.5 py-0.5" style={{maxWidth}} role="status" data-testid="chat-snap-missed">
            <span aria-hidden="true" className="shrink-0 text-ink-400">
                <svg viewBox="0 0 24 24" className="h-[13px] w-[13px]" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                    {film
                        ? <path d="M3 7.5A1.5 1.5 0 0 1 4.5 6h8A1.5 1.5 0 0 1 14 7.5v9a1.5 1.5 0 0 1-1.5 1.5h-8A1.5 1.5 0 0 1 3 16.5Zm11 3 6-3v9l-6-3" />
                        : <path d="M9 5 7.6 7H5a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-2.6L15 5Zm3 4a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7Z" />}
                </svg>
            </span>
            <span className="min-w-0 text-[11px] font-medium leading-4 text-ink-300">{text}</span>
            {onRetry ? (
                <button
                    type="button"
                    onClick={() => void retry()}
                    disabled={retrying}
                    aria-busy={retrying}
                    className="inline-flex min-h-[30px] shrink-0 items-center rounded-full border border-primary-300/20 bg-primary-300/[0.12] px-3 text-[11px] font-semibold leading-4 text-primary-300 transition-colors hover:bg-primary-300/[0.2] disabled:opacity-60"
                    data-testid="chat-snap-try-again"
                >
                    {retrying ? <span aria-hidden="true" className="h-3 w-3 animate-spin rounded-full border-2 border-primary-300/30 border-t-primary-300" /> : null}
                    <span className={retrying ? "sr-only" : undefined}>{tryAgain}</span>
                </button>
            ) : null}
        </div>
    );
}

/**
 * The photo, finished: in the developing slot's own frame, fading in over the sheen as it loads (nothing moves), a tap opens it
 * full screen (`onOpen`), the caption row under it opens the Ark on the animal. A picture that will not load is `onPictureFailed`
 * (the block then says it missed).
 */
export default function ArkSnapFrame({snap, caption, label, href, link, onOpenArk, opensArk, onOpen, onPictureFailed, compactWidth = null}: {
    snap: ArkSnap;
    caption: string | null;
    /** What a screen reader says for the photo (the animal, the caption, what it is). */
    label: string;
    href?: string | null;
    link?: ComponentType<ArkSnapLinkProps>;
    onOpenArk?: (() => void) | null;
    opensArk?: string | null;
    /** A tap on the picture: full screen. Without it the picture is not a button. */
    onOpen?: (() => void) | null;
    onPictureFailed?: () => void;
    compactWidth?: number | null;
}) {
    const [loaded, setLoaded] = useState(false);
    const imageRef = useRef<HTMLImageElement | null>(null);
    const reduceMotion = useReducedMotion();
    // A picture already in the browser's cache has loaded before React attached `onLoad`.
    useEffect(() => {
        const image = imageRef.current;
        if (image?.complete && image.naturalWidth > 0) setLoaded(true);
    }, [snap.imageUrl]);
    const tall = arkSnapDisplayAspect(snap) < ARK_SNAP_ASPECT;
    const picture = (
        <>
            {loaded ? null : <ArkSnapSheen />}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
                ref={imageRef}
                src={snap.imageUrl}
                alt=""
                width={snap.width}
                height={snap.height}
                decoding="async"
                draggable={false}
                onLoad={() => setLoaded(true)}
                onError={onPictureFailed}
                className={`absolute inset-0 block h-full w-full object-cover ${reduceMotion ? "" : "transition-[opacity,transform] duration-[450ms] ease-out"} ${loaded ? "scale-100 opacity-100" : "scale-[1.03] opacity-0"}`}
            />
        </>
    );
    return (
        <div className="flex w-full flex-col gap-2" data-testid="chat-snap" data-snap={snap.id}>
            {onOpen ? (
                <button
                    type="button"
                    onClick={onOpen}
                    aria-label={label}
                    className="block w-full text-left"
                    style={{maxWidth: arkSnapSlotWidth(tall, compactWidth), borderRadius: FRAME_RADIUS}}
                    data-testid="chat-snap-open"
                >
                    <ArkSnapSlot aspect={arkSnapDisplayAspect(snap)} maxWidth={arkSnapSlotWidth(tall, compactWidth)}>{picture}</ArkSnapSlot>
                </button>
            ) : (
                <div role="img" aria-label={label} style={{maxWidth: arkSnapSlotWidth(tall, compactWidth)}}>
                    <ArkSnapSlot aspect={arkSnapDisplayAspect(snap)} maxWidth={arkSnapSlotWidth(tall, compactWidth)}>{picture}</ArkSnapSlot>
                </div>
            )}
            {caption ? <ArkSnapCaption text={caption} href={href} link={link} onOpenArk={onOpenArk} opensArk={opensArk} /> : null}
        </div>
    );
}
