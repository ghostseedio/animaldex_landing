"use client";

/**
 * A photo or film from the Ark, full screen (SNAP-FIX and ARK-CLIPS 2026-12-19; the web port of iOS `ArkSnapViewer` and
 * `ArkSnapClipViewer`):
 *
 * - a still, black and large: pinch or double-tap to zoom (up to 5x), drag to pan while zoomed, pull down to close while not
 *   (the way Photos does), Share (the system share sheet with the picture as a file; where the browser cannot share a file the
 *   picture is saved to the device), close;
 * - a film: its poster first and then the film looping, letterboxed (never cropped); sound starts on (opening it is the ask to
 *   watch) and the speaker button turns it off and on; pull down or the cross closes it; Share hands the film over the same way.
 *   On a call (`soundAllowed` false) the call keeps the sound: the film plays silent and there is no speaker button.
 *
 * A modal dialog: focus moves in and goes back to where it was, Escape closes. The numbers are `ark-snap-view.ts`'s.
 */

import React, {useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent} from "react";
import {createPortal} from "react-dom";
import {
    arkSnapFileName,
    snapDoubleTapZoom,
    snapIsZoomed,
    snapPinchZoom,
    snapPullCloses,
    snapPullOffset,
    snapPullScale
} from "@/lib/ark-snap-view";
import type {ArkSnap} from "@/lib/ark-snap";
import {ArkSnapCaptionLine} from "@/components/ask-animaldex/ark-snap-frame";
import ClipCaptions from "@/components/ark-moments/clip-captions-lazy";

/** What the viewer says: the reader's words (`snap*` match words). */
export type ArkSnapViewerWords = {close: string; share: string; soundOn: string; tapForSound: string};

const GLASS = "grid h-11 w-11 place-items-center rounded-full border border-white/15 bg-black/45 text-white backdrop-blur-md transition-colors hover:bg-black/60";

function XIcon() {
    return (
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2.6} strokeLinecap="round" aria-hidden="true">
            <path d="m6 6 12 12M18 6 6 18" />
        </svg>
    );
}

function ShareIcon() {
    return (
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M12 15V3m0 0L8 7m4-4 4 4M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7" />
        </svg>
    );
}

function SpeakerIcon({on}: {on: boolean}) {
    return (
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M4 9v6h4l5 4V5L8 9Z" fill="currentColor" />
            {on ? <path d="M16 9.5a4 4 0 0 1 0 5M19 7a8 8 0 0 1 0 10" /> : <path d="m16 9 5 5m0-5-5 5" />}
        </svg>
    );
}

/**
 * Hands the picture (or film) to the system's share sheet as a file; where the browser cannot share a file, saves it to the device.
 * "shared" (it went to the sheet, or the person closed the sheet), "saved" (downloaded), "failed" (the file could not be read: the
 * address opens in a new tab so it can still be saved by hand). Never throws.
 */
export async function shareArkSnapFile(url: string, fileName: string, title: string): Promise<"shared" | "saved" | "failed"> {
    try {
        const response = await fetch(url, {mode: "cors"});
        if (!response.ok) throw new Error("read failed");
        const blob = await response.blob();
        const type = blob.type || (fileName.endsWith(".mp4") ? "video/mp4" : "image/jpeg");
        const file = new File([blob], fileName, {type});
        const sharer = typeof navigator !== "undefined"
            ? navigator as Navigator & {canShare?: (data: {files?: File[]}) => boolean; share?: (data: {files?: File[]; title?: string}) => Promise<void>}
            : null;
        if (sharer && typeof sharer.canShare === "function" && typeof sharer.share === "function" && sharer.canShare({files: [file]})) {
            try {
                await sharer.share({files: [file], title});
            } catch (error) {
                // Closing the sheet is not a failure.
                if (!(error instanceof DOMException && error.name === "AbortError")) throw error;
            }
            return "shared";
        }
        const href = URL.createObjectURL(blob);
        const anchor = document.createElement("a");
        anchor.href = href;
        anchor.download = fileName;
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        window.setTimeout(() => URL.revokeObjectURL(href), 10_000);
        return "saved";
    } catch {
        window.open(url, "_blank", "noopener,noreferrer");
        return "failed";
    }
}

/** Focus moves into the dialog and goes back; Escape closes; the page behind does not scroll. */
function useViewerShell(onClose: () => void) {
    const closeRef = useRef(onClose);
    closeRef.current = onClose;
    const buttonRef = useRef<HTMLButtonElement | null>(null);
    useEffect(() => {
        const before = document.activeElement as HTMLElement | null;
        const overflow = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        buttonRef.current?.focus();
        const onKey = (event: KeyboardEvent) => {
            if (event.key === "Escape") {
                event.stopPropagation();
                closeRef.current();
            }
        };
        window.addEventListener("keydown", onKey, true);
        return () => {
            window.removeEventListener("keydown", onKey, true);
            document.body.style.overflow = overflow;
            before?.focus?.();
        };
    }, []);
    return buttonRef;
}

/** A still, full screen. */
export function ArkSnapViewer({snap, caption, label, words, onClose}: {
    snap: ArkSnap;
    caption: string | null;
    label: string;
    words: ArkSnapViewerWords;
    onClose: () => void;
}) {
    const closeRef = useViewerShell(onClose);
    const [scale, setScale] = useState(1);
    const [offset, setOffset] = useState({x: 0, y: 0});
    const [gesturing, setGesturing] = useState(false);
    const pointers = useRef(new Map<number, {x: number; y: number}>());
    const pinch = useRef<{distance: number; scale: number} | null>(null);
    const drag = useRef<{x: number; y: number; ox: number; oy: number} | null>(null);
    const lastTap = useRef<{time: number; x: number; y: number} | null>(null);
    const moved = useRef(false);
    const scaleRef = useRef(1);
    scaleRef.current = scale;
    const offsetRef = useRef(offset);
    offsetRef.current = offset;

    const reset = useCallback(() => {
        setScale(1);
        setOffset({x: 0, y: 0});
    }, []);

    const distance = () => {
        const [a, b] = [...pointers.current.values()];
        return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
    };

    const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
        event.currentTarget.setPointerCapture?.(event.pointerId);
        pointers.current.set(event.pointerId, {x: event.clientX, y: event.clientY});
        setGesturing(true);
        moved.current = false;
        if (pointers.current.size === 2) {
            pinch.current = {distance: distance(), scale: scaleRef.current};
            drag.current = null;
        } else if (pointers.current.size === 1) {
            drag.current = {x: event.clientX, y: event.clientY, ox: offsetRef.current.x, oy: offsetRef.current.y};
        }
    };

    const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
        if (!pointers.current.has(event.pointerId)) return;
        pointers.current.set(event.pointerId, {x: event.clientX, y: event.clientY});
        if (pinch.current && pointers.current.size >= 2 && pinch.current.distance > 0) {
            moved.current = true;
            setScale(snapPinchZoom(pinch.current.scale, distance() / pinch.current.distance));
            return;
        }
        const start = drag.current;
        if (!start) return;
        const dx = event.clientX - start.x;
        const dy = event.clientY - start.y;
        if (Math.hypot(dx, dy) > 6) moved.current = true;
        if (snapIsZoomed(scaleRef.current)) setOffset({x: start.ox + dx, y: start.oy + dy});
        else setOffset({x: 0, y: snapPullOffset(dy)});
    };

    const onPointerEnd = (event: ReactPointerEvent<HTMLDivElement>) => {
        if (!pointers.current.has(event.pointerId)) return;
        pointers.current.delete(event.pointerId);
        if (pointers.current.size > 0) {
            // One finger of a pinch is up: the other carries on as a pan from here.
            pinch.current = null;
            const [rest] = [...pointers.current.values()];
            drag.current = rest ? {x: rest.x, y: rest.y, ox: offsetRef.current.x, oy: offsetRef.current.y} : null;
            return;
        }
        pinch.current = null;
        drag.current = null;
        setGesturing(false);
        if (!snapIsZoomed(scaleRef.current)) {
            if (snapPullCloses(offsetRef.current.y)) {
                onClose();
                return;
            }
            reset();
        }
        if (!moved.current && event.type === "pointerup") {
            const now = Date.now();
            const last = lastTap.current;
            if (last && now - last.time < 320 && Math.hypot(event.clientX - last.x, event.clientY - last.y) < 24) {
                lastTap.current = null;
                const next = snapDoubleTapZoom(scaleRef.current);
                if (next === 1) reset();
                else setScale(next);
            } else {
                lastTap.current = {time: now, x: event.clientX, y: event.clientY};
            }
        }
    };

    const share = () => void shareArkSnapFile(snap.imageUrl, arkSnapFileName(snap.id, false), caption ?? label);
    const dim = snapIsZoomed(scale) ? 1 : Math.max(0, 1 - offset.y / 500);

    return createPortal(
        <div
            role="dialog"
            aria-modal="true"
            aria-label={label}
            className="theme-dark fixed inset-0 z-[100] select-none overflow-hidden text-white"
            style={{backgroundColor: `rgba(0, 0, 0, ${dim})`}}
            data-testid="chat-snap-viewer"
        >
            <div
                className="absolute inset-0 flex items-center justify-center"
                style={{touchAction: "none"}}
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerEnd}
                onPointerCancel={onPointerEnd}
            >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                    src={snap.imageUrl}
                    alt={label}
                    draggable={false}
                    className={`max-h-full max-w-full object-contain ${gesturing ? "" : "transition-transform duration-200 ease-out"}`}
                    style={{transform: `translate(${offset.x}px, ${offset.y}px) scale(${scale})`}}
                    data-testid="chat-snap-viewer-image"
                />
            </div>
            <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between px-4" style={{paddingTop: "calc(env(safe-area-inset-top) + 8px)"}}>
                <button ref={closeRef} type="button" onClick={onClose} aria-label={words.close} className={`pointer-events-auto ${GLASS}`} data-testid="chat-snap-viewer-close">
                    <XIcon />
                </button>
                <button type="button" onClick={share} aria-label={words.share} className={`pointer-events-auto ${GLASS}`} data-testid="chat-snap-share">
                    <ShareIcon />
                </button>
            </div>
            {caption ? (
                <div className="pointer-events-none absolute inset-x-0 bottom-0 flex justify-center" style={{paddingBottom: "calc(env(safe-area-inset-bottom) + 20px)"}}>
                    <span className="rounded-full border border-white/15 bg-black/45 px-3.5 py-2 backdrop-blur-md"><ArkSnapCaptionLine text={caption} /></span>
                </div>
            ) : null}
        </div>,
        document.body
    );
}

/** A film, full screen. */
export function ArkSnapClipViewer({snap, caption, label, words, soundAllowed = true, onClose}: {
    snap: ArkSnap;
    caption: string | null;
    label: string;
    words: ArkSnapViewerWords;
    /** False on a call: the call keeps the sound, the film plays silent and there is no speaker button. */
    soundAllowed?: boolean;
    onClose: () => void;
}) {
    const closeRef = useViewerShell(onClose);
    const videoRef = useRef<HTMLVideoElement | null>(null);
    const [muted, setMuted] = useState(false);
    const [showsPoster, setShowsPoster] = useState(true);
    const [pull, setPull] = useState(0);
    const startY = useRef<number | null>(null);
    const silent = muted || !soundAllowed;
    /** CLIP-CAPTIONS-UI: the top bar's place for the captions' "CC" button (only a film with caption files shows one). */
    const [captionSlot, setCaptionSlot] = useState<HTMLElement | null>(null);

    // Sound starts on (opening it is the ask to watch); a browser that holds sound back plays it silent, and the speaker says so.
    useEffect(() => {
        const element = videoRef.current;
        if (!element) return;
        element.muted = silent;
        void element.play().catch(() => {
            element.muted = true;
            setMuted(true);
            void element.play().catch(() => undefined);
        });
    }, [silent]);

    useEffect(() => {
        const timer = window.setTimeout(() => setShowsPoster(false), 700);
        return () => window.clearTimeout(timer);
    }, []);

    const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
        startY.current = event.clientY;
        event.currentTarget.setPointerCapture?.(event.pointerId);
    };
    const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
        if (startY.current === null) return;
        setPull(snapPullOffset(event.clientY - startY.current));
    };
    const onPointerEnd = () => {
        if (startY.current === null) return;
        startY.current = null;
        if (snapPullCloses(pull)) onClose();
        else setPull(0);
    };

    const share = () => void shareArkSnapFile(snap.videoUrl ?? snap.imageUrl, arkSnapFileName(snap.id, Boolean(snap.videoUrl)), caption ?? label);
    const poster = snap.posterUrl ?? snap.imageUrl;

    return createPortal(
        <div
            role="dialog"
            aria-modal="true"
            aria-label={label}
            className="theme-dark fixed inset-0 z-[100] select-none overflow-hidden bg-black text-white"
            data-testid="chat-snap-clip-viewer"
        >
            <div
                className="absolute inset-0 flex items-center justify-center"
                style={{touchAction: "none", transform: `translateY(${pull}px) scale(${snapPullScale(pull)})`, transition: startY.current === null ? "transform 200ms ease-out" : "none"}}
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerEnd}
                onPointerCancel={onPointerEnd}
            >
                <div className="relative max-h-full max-w-full" style={{aspectRatio: String(snap.width / Math.max(snap.height, 1)), height: "100%"}}>
                    <video
                        ref={videoRef}
                        src={snap.videoUrl ?? undefined}
                        poster={poster}
                        loop
                        playsInline
                        autoPlay
                        aria-label={label}
                        className="absolute inset-0 h-full w-full bg-black object-contain"
                        data-testid="chat-snap-clip-viewer-video"
                    />
                    {snap.videoUrl ? <ClipCaptions videoUrl={snap.videoUrl} videoRef={videoRef} buttonSlot={captionSlot} buttonClassName={GLASS} /> : null}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                        src={poster}
                        alt=""
                        draggable={false}
                        className={`pointer-events-none absolute inset-0 h-full w-full object-contain transition-opacity duration-300 ${showsPoster ? "opacity-100" : "opacity-0"}`}
                    />
                </div>
            </div>
            <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-2.5 px-4" style={{paddingTop: "calc(env(safe-area-inset-top) + 8px)", opacity: pull > 0 ? 0 : 1}}>
                <button ref={closeRef} type="button" onClick={onClose} aria-label={words.close} className={`pointer-events-auto ${GLASS}`} data-testid="chat-snap-viewer-close">
                    <XIcon />
                </button>
                <span className="flex-1" />
                <span ref={setCaptionSlot} className="contents" />
                {soundAllowed ? (
                    <button
                        type="button"
                        onClick={() => setMuted((current) => !current)}
                        aria-label={muted ? words.tapForSound : words.soundOn}
                        aria-pressed={!muted}
                        className={`pointer-events-auto ${GLASS}`}
                        data-testid="chat-snap-clip-sound"
                    >
                        <SpeakerIcon on={!muted} />
                    </button>
                ) : null}
                <button type="button" onClick={share} aria-label={words.share} className={`pointer-events-auto ${GLASS}`} data-testid="chat-snap-clip-share">
                    <ShareIcon />
                </button>
            </div>
            {caption ? (
                <div className="pointer-events-none absolute inset-x-0 bottom-0 flex justify-center" style={{paddingBottom: "calc(env(safe-area-inset-bottom) + 20px)", opacity: pull > 0 ? 0 : 1}}>
                    <span className="rounded-full border border-white/15 bg-black/45 px-3.5 py-2 backdrop-blur-md"><ArkSnapCaptionLine text={caption} /></span>
                </div>
            ) : null}
        </div>,
        document.body
    );
}
