"use client";

import {useCallback, useEffect, useRef, useState, useSyncExternalStore} from "react";
import {createPortal} from "react-dom";
import Link from "@/app/[locale]/_components/link";
import ClipCaptions from "@/components/ark-moments/clip-captions-lazy";
import {useArkPhase2Words} from "@/app/[locale]/(authenticated)/app/_components/app-shell-chrome";
import {useAppLocale} from "@/components/ark/ark-life-tag";
import {isArkPro, onArkProChange, readArkPro} from "@/ark-scene/pro-gate";
import type {ArkMomentsWords} from "@/lib/ark-phase2-words";
import {videoWatchedEnough} from "@/lib/card-level";
import {fillPluralWords} from "@/lib/plural-words";
import {
    captureProofOutcomeLabel,
    captureVideoAccess,
    captureVideoKindLabel,
    decodeCaptureProofs,
    momentsTiles,
    type CaptureProof,
    captureVideoText,
    decodeCaptureVideosBody,
    formatClipSeconds,
    type CaptureVideo,
    type CaptureVideoAccess
} from "@/lib/capture-videos";

/**
 * The "Moments" strip on the owner's capture card (3.4 round 3): the card's animal's videos (its Ark moments, story clips,
 * the card's lesson video, videos the owner uploaded), newest first, as a row of posters. Read from
 * `/api/app/capture-videos` (`capture_videos_v1`); hidden entirely while there are none or the read is unavailable.
 *
 * The rule (SPEC): everyone sees every poster; the newest clip plays for free; older clips play only for a verified Pro,
 * and tapping one without Pro opens the paywall ("Watch with Pro": the existing Pro page). A tap opens a full-screen
 * player (controls, plays inline, never starts by itself); Share, Close, Escape.
 *
 * It sits in a `px-5` column and scrolls edge to edge (`-mx-5`).
 */

const subscribePro = (onChange: () => void) => onArkProChange(onChange);
const noPro = () => null;
const PRO_HREF = "/app/credits?from=moments#pro";

function PlayGlyph({className = "h-4 w-4"}: {className?: string}) {
    return (
        <svg viewBox="0 0 20 20" className={className} fill="currentColor" aria-hidden="true">
            <path d="M6.5 3.9v12.2a.9.9 0 0 0 1.38.76l9.2-6.1a.9.9 0 0 0 0-1.52l-9.2-6.1A.9.9 0 0 0 6.5 3.9Z" />
        </svg>
    );
}

function LockGlyph({className = "h-3.5 w-3.5"}: {className?: string}) {
    return (
        <svg viewBox="0 0 20 20" className={className} fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="4.5" y="9" width="11" height="8" rx="2" />
            <path d="M7 9V6.5a3 3 0 0 1 6 0V9" />
        </svg>
    );
}

export default function MomentsStrip({captureId, className = "", onLessonWatched, openLessonRequest = 0}: {
    captureId: string;
    className?: string;
    /** C34-LEVELS: the card's lesson video played to 80 % (the card tells the server: `watched_lesson_video`). */
    onLessonWatched?: () => void;
    /** C34-LEVELS: a number that goes up each time the Level sheet's "Watch its lesson video" is tapped: the lesson video opens. */
    openLessonRequest?: number;
}) {
    const words = useArkPhase2Words().moments;
    const locale = useAppLocale();
    const [videos, setVideos] = useState<CaptureVideo[]>([]);
    const [proofs, setProofs] = useState<CaptureProof[]>([]);
    const [open, setOpen] = useState<{id: string; access: CaptureVideoAccess} | null>(null);
    const [openProof, setOpenProof] = useState<string | null>(null);
    const pro = useSyncExternalStore(subscribePro, isArkPro, noPro);

    // `refresh`: a second read for the same card (a signed URL ran out); a failed one keeps what is shown.
    const load = useCallback(async (refresh: boolean, signal?: AbortSignal) => {
        try {
            const response = await fetch(`/api/app/capture-videos?capture=${encodeURIComponent(captureId)}`, {cache: "no-store", signal});
            const json: unknown = response.ok ? await response.json() : null;
            const body = json ? decodeCaptureVideosBody(json) : null;
            if (signal?.aborted) return;
            if (body?.available) {
                setVideos(body.videos);
                setProofs(decodeCaptureProofs(json));
            } else if (!refresh) {
                setVideos([]);
                setProofs([]);
            }
        } catch {
            if (!refresh && !signal?.aborted) {
                setVideos([]);
                setProofs([]);
            }
        }
    }, [captureId]);

    useEffect(() => {
        setVideos([]);
        setProofs([]);
        setOpen(null);
        setOpenProof(null);
        const controller = new AbortController();
        void load(false, controller.signal);
        return () => controller.abort();
    }, [load]);

    // Whether the viewer is Pro matters only with an older clip to lock.
    useEffect(() => {
        if (videos.length > 1) void readArkPro();
    }, [videos.length]);

    const close = useCallback(() => setOpen(null), []);
    const closeProof = useCallback(() => setOpenProof(null), []);
    // An older clip needs to know whether the viewer is Pro: when that is not read yet, read it before choosing player or paywall.
    const choose = useCallback((id: string, index: number) => {
        if (index > 0 && isArkPro() === null) void readArkPro().then(() => setOpen({id, access: captureVideoAccess(index, isArkPro())}));
        else setOpen({id, access: captureVideoAccess(index, isArkPro())});
    }, []);
    const refresh = useCallback(() => void load(true), [load]);

    // "Watch its lesson video" from the Level sheet: the card's lesson clip opens (once the strip has it).
    const handledRequest = useRef(openLessonRequest);
    useEffect(() => {
        if (openLessonRequest === handledRequest.current) return;
        const index = videos.findIndex((video) => video.kind === "lesson");
        if (index < 0) return;
        handledRequest.current = openLessonRequest;
        choose(videos[index].id, index);
    }, [openLessonRequest, videos, choose]);

    if (!videos.length && !proofs.length) return null;

    const opened = open ? videos.find((video) => video.id === open.id) ?? null : null;
    const openedProof = openProof ? proofs.find((proof) => proof.id === openProof) ?? null : null;
    const tiles = momentsTiles(videos, proofs);
    return (
        <section className={`min-w-0 ${className}`} aria-label={words.title} data-testid="moments-strip">
            <div className="flex items-baseline justify-between gap-3">
                <h2 className="text-sm font-bold text-white">{words.title}</h2>
                <span className="text-xs font-semibold text-white/45">{fillPluralWords(words.count, {n: videos.length}, locale)}</span>
            </div>
            <ul className="-mx-5 mt-2.5 flex gap-3 overflow-x-auto px-5 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" style={{scrollSnapType: "x proximity"}}>
                {tiles.map(({tile, clipIndex: index}) => {
                    if (tile.kind === "proof") {
                        return <ProofTile key={tile.proof.id} proof={tile.proof} words={words} onOpen={() => setOpenProof(tile.proof.id)} />;
                    }
                    const video = tile.video;
                    const access = captureVideoAccess(index, pro);
                    const locked = access === "pro";
                    const {title} = captureVideoText(video, words);
                    const length = formatClipSeconds(video.seconds);
                    return (
                        <li key={video.id} className="shrink-0" style={{scrollSnapAlign: "start"}}>
                            <button
                                type="button"
                                onClick={() => choose(video.id, index)}
                                aria-label={locked ? `${captureVideoKindLabel(video.kind, words)}: ${title}. ${words.watchWithPro}` : `${captureVideoKindLabel(video.kind, words)}: ${title}`}
                                data-testid="moments-strip-clip"
                                data-kind={video.kind}
                                data-locked={locked ? "1" : "0"}
                                className="group relative block aspect-[3/4] w-[7.25rem] overflow-hidden rounded-2xl border border-white/10 bg-white/[0.05] text-left transition-colors hover:border-white/25 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-300"
                            >
                                {video.posterUrl ? (
                                    <img src={video.posterUrl} alt="" loading="lazy" decoding="async" draggable={false} className="absolute inset-0 h-full w-full object-cover" />
                                ) : (
                                    <span className="absolute inset-0 bg-gradient-to-br from-white/[0.12] to-white/[0.02]" aria-hidden="true" />
                                )}
                                <span className="absolute inset-x-0 bottom-0 h-3/5 bg-gradient-to-t from-black/80 to-transparent" aria-hidden="true" />
                                {locked ? <span className="absolute inset-0 bg-black/25" aria-hidden="true" /> : null}
                                <span className="absolute left-1/2 top-1/2 grid h-10 w-10 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-black/55 pl-0.5 text-white backdrop-blur-sm transition-transform group-hover:scale-105">
                                    <PlayGlyph />
                                </span>
                                {locked ? (
                                    <span className="absolute right-1.5 top-1.5 grid h-6 w-6 place-items-center rounded-full bg-black/65 text-white" data-testid="moments-strip-lock">
                                        <LockGlyph />
                                    </span>
                                ) : null}
                                <span className="absolute inset-x-2 bottom-1.5 flex items-end justify-between gap-1 text-[11px] font-semibold leading-4 text-white">
                                    <span className="min-w-0 truncate">{captureVideoKindLabel(video.kind, words)}</span>
                                    {length ? <span className="shrink-0 text-white/70">{length}</span> : null}
                                </span>
                            </button>
                        </li>
                    );
                })}
            </ul>
            {openedProof ? <ProofOverlay proof={openedProof} words={words} locale={locale} onClose={closeProof} onExpired={refresh} /> : null}
            {opened && open ? <MomentsOverlay video={opened} access={open.access} words={words} locale={locale} onClose={close} onExpired={refresh} onLessonWatched={onLessonWatched} /> : null}
        </section>
    );
}

function MomentsOverlay({video, access, words, locale, onClose, onExpired, onLessonWatched}: {
    video: CaptureVideo;
    access: CaptureVideoAccess;
    words: ArkMomentsWords;
    locale: string;
    onClose: () => void;
    onExpired: () => void;
    onLessonWatched?: () => void;
}) {
    const watchedRef = useRef(false);
    const closeRef = useRef<HTMLButtonElement | null>(null);
    const [note, setNote] = useState<string | null>(null);
    const noteTimer = useRef<number | null>(null);
    const expiredOnce = useRef(false);
    const text = captureVideoText(video, words);

    useEffect(() => {
        const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        const overflow = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        closeRef.current?.focus();
        const onKey = (event: KeyboardEvent) => {
            if (event.key === "Escape") {
                event.stopPropagation();
                onClose();
            }
        };
        document.addEventListener("keydown", onKey);
        return () => {
            document.removeEventListener("keydown", onKey);
            document.body.style.overflow = overflow;
            if (noteTimer.current !== null) window.clearTimeout(noteTimer.current);
            previous?.focus?.();
        };
    }, [onClose]);

    const share = async () => {
        const url = video.shareUrl;
        if (!url) return;
        try {
            if (typeof navigator.share === "function") {
                await navigator.share({url});
                return;
            }
        } catch (error) {
            // The reader closed the share sheet: nothing more to do.
            if (error instanceof DOMException && error.name === "AbortError") return;
        }
        try {
            await navigator.clipboard.writeText(url);
            setNote(words.copied);
            if (noteTimer.current !== null) window.clearTimeout(noteTimer.current);
            noteTimer.current = window.setTimeout(() => setNote(null), 2400);
        } catch {
            // No clipboard either: the button does nothing rather than lie.
        }
    };

    const locked = access === "pro";
    return createPortal(
        <div
            className="fixed inset-0 z-[90] flex items-center justify-center bg-black/90 p-4 backdrop-blur-sm"
            role="dialog"
            aria-modal="true"
            aria-label={text.title}
            onClick={onClose}
            data-testid="moments-overlay"
            data-access={access}
        >
            <div className="flex max-h-full w-full max-w-md flex-col gap-3" onClick={(event) => event.stopPropagation()}>
                {locked ? (
                    <div className="relative grid aspect-[3/4] max-h-[62vh] w-full place-items-center overflow-hidden rounded-2xl border border-white/10 bg-[#101010]">
                        {video.posterUrl ? <img src={video.posterUrl} alt="" draggable={false} className="absolute inset-0 h-full w-full scale-105 object-cover opacity-60 blur-md" /> : null}
                        <span className="absolute inset-0 bg-black/45" aria-hidden="true" />
                        <div className="relative flex flex-col items-center gap-4 px-6 text-center">
                            <span className="grid h-12 w-12 place-items-center rounded-full bg-black/60 text-white"><LockGlyph className="h-6 w-6" /></span>
                            <Link
                                href={PRO_HREF}
                                className="inline-flex min-h-11 items-center rounded-full bg-primary-400 px-5 text-sm font-black text-black transition-colors hover:bg-primary-300 active:bg-primary-500"
                                data-testid="moments-watch-with-pro"
                            >
                                {words.watchWithPro}
                            </Link>
                        </div>
                    </div>
                ) : (
                    <div className="relative">
                        <video
                            key={video.playUrl}
                            src={video.playUrl}
                            poster={video.posterUrl ?? undefined}
                            controls
                            playsInline
                            preload="metadata"
                            className="max-h-[62vh] w-full rounded-2xl bg-black object-contain"
                            data-testid="moments-video"
                            onTimeUpdate={(event) => {
                                // The card's lesson video played to 80 %: `watched_lesson_video` (once; the server also keeps it once).
                                if (video.kind !== "lesson" || watchedRef.current || !onLessonWatched) return;
                                const element = event.currentTarget;
                                if (!videoWatchedEnough(element.currentTime, element.duration)) return;
                                watchedRef.current = true;
                                onLessonWatched();
                            }}
                            onError={() => {
                                // A signed URL (a lesson or uploaded video) can run out while the page stays open: read again, once.
                                if (expiredOnce.current) return;
                                expiredOnce.current = true;
                                onExpired();
                            }}
                        />
                        {/* CLIP-CAPTIONS-UI: a voiced Ark clip's captions (nothing for a clip without caption files). */}
                        {video.kind === "moment" || video.kind === "story" ? <ClipCaptions key={video.playUrl} videoUrl={video.playUrl} locale={locale} /> : null}
                    </div>
                )}
                <div className="min-w-0 px-1">
                    <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-white/50">{captureVideoKindLabel(video.kind, words)}</p>
                    <p className="mt-0.5 break-words text-base font-semibold leading-6 text-white">{text.title}</p>
                    {text.line ? <p className="mt-0.5 break-words text-sm leading-5 text-white/70">{text.line}</p> : null}
                </div>
                <div className="flex flex-wrap items-center gap-2 px-1">
                    {!locked && video.shareUrl ? (
                        <button
                            type="button"
                            onClick={() => void share()}
                            className="inline-flex min-h-11 items-center rounded-full border border-white/20 px-4 text-sm font-bold text-white transition-colors hover:bg-white/[0.08]"
                            data-testid="moments-share"
                        >
                            {words.share}
                        </button>
                    ) : null}
                    <button
                        ref={closeRef}
                        type="button"
                        onClick={onClose}
                        className="inline-flex min-h-11 items-center rounded-full border border-white/20 px-4 text-sm font-bold text-white transition-colors hover:bg-white/[0.08]"
                        data-testid="moments-close"
                    >
                        {words.close}
                    </button>
                    <span role="status" aria-live="polite" className="text-sm font-semibold text-primary-200">{note}</span>
                </div>
            </div>
        </div>,
        document.body
    );
}

function ProofBadge({proof, words}: {proof: CaptureProof; words: ArkMomentsWords}) {
    return (
        <span className="inline-flex max-w-full items-center gap-1 rounded-full bg-primary-400 px-2 py-0.5 text-[10px] font-black leading-4 text-black" data-testid="moments-proof-badge">
            <svg viewBox="0 0 20 20" className="h-3 w-3 shrink-0" fill="currentColor" aria-hidden="true">
                <path d="M10 1.5l2.2 1.6 2.7-.1.9 2.6 2.2 1.6-.8 2.6.8 2.6-2.2 1.6-.9 2.6-2.7-.1L10 18.5l-2.2-1.6-2.7.1-.9-2.6-2.2-1.6.8-2.6-.8-2.6 2.2-1.6.9-2.6 2.7.1L10 1.5Zm-1.1 11.6 5-5-1.2-1.2-3.8 3.8-1.8-1.8-1.2 1.2 3 3Z" />
            </svg>
            <span className="truncate">{proof.isTrial ? words.kindTrial : words.kindStep}</span>
        </span>
    );
}

/** Owner 12-11: a Trial / step proof tile (never locked): its first photo, or its video's first frame. */
function ProofTile({proof, words, onOpen}: {proof: CaptureProof; words: ArkMomentsWords; onOpen: () => void}) {
    const first = proof.media[0];
    const label = proof.isTrial ? words.kindTrial : words.kindStep;
    return (
        <li className="shrink-0" style={{scrollSnapAlign: "start"}}>
            <button
                type="button"
                onClick={onOpen}
                aria-label={proof.title ? `${label}: ${proof.title}` : label}
                data-testid="moments-strip-proof"
                className="group relative block aspect-[3/4] w-[7.25rem] overflow-hidden rounded-2xl border border-white/10 bg-white/[0.05] text-left transition-colors hover:border-white/25 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-300"
            >
                {first.isVideo ? (
                    <video src={`${first.url}#t=0.5`} muted playsInline preload="metadata" className="absolute inset-0 h-full w-full object-cover" aria-hidden="true" />
                ) : (
                    <img src={first.url} alt="" loading="lazy" decoding="async" draggable={false} className="absolute inset-0 h-full w-full object-cover" />
                )}
                <span className="absolute inset-x-0 bottom-0 h-3/5 bg-gradient-to-t from-black/80 to-transparent" aria-hidden="true" />
                <span className="absolute left-1.5 top-1.5 max-w-[calc(100%-0.75rem)]"><ProofBadge proof={proof} words={words} /></span>
                {first.isVideo ? (
                    <span className="absolute left-1/2 top-1/2 grid h-10 w-10 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-black/55 pl-0.5 text-white backdrop-blur-sm transition-transform group-hover:scale-105">
                        <PlayGlyph />
                    </span>
                ) : null}
                <span className="absolute inset-x-2 bottom-1.5 truncate text-[11px] font-semibold leading-4 text-white">{proof.title || label}</span>
            </button>
        </li>
    );
}

/** A proof full screen: its photos / videos, then the person's own words, the step's name, how it went and when. */
function ProofOverlay({proof, words, locale, onClose, onExpired}: {
    proof: CaptureProof;
    words: ArkMomentsWords;
    locale: string;
    onClose: () => void;
    onExpired: () => void;
}) {
    const closeRef = useRef<HTMLButtonElement | null>(null);
    const expiredOnce = useRef(false);
    const [page, setPage] = useState(0);
    const label = proof.isTrial ? words.kindTrial : words.kindStep;
    const outcome = captureProofOutcomeLabel(proof.outcome, words);
    let date: string | null = null;
    try {
        date = new Intl.DateTimeFormat(locale, {day: "numeric", month: "short", year: "numeric"}).format(new Date(proof.doneAt));
    } catch {
        date = null;
    }
    const line = [outcome, date].filter(Boolean).join(" · ");
    const item = proof.media[Math.min(page, proof.media.length - 1)];

    useEffect(() => {
        const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        const overflow = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        closeRef.current?.focus();
        const onKey = (event: KeyboardEvent) => {
            if (event.key === "Escape") {
                event.stopPropagation();
                onClose();
            }
        };
        document.addEventListener("keydown", onKey);
        return () => {
            document.removeEventListener("keydown", onKey);
            document.body.style.overflow = overflow;
            previous?.focus?.();
        };
    }, [onClose]);

    const expired = () => {
        // A signed URL can run out while the page stays open: read again, once.
        if (expiredOnce.current) return;
        expiredOnce.current = true;
        onExpired();
    };

    return createPortal(
        <div
            className="fixed inset-0 z-[90] flex items-center justify-center bg-black/90 p-4 backdrop-blur-sm"
            role="dialog"
            aria-modal="true"
            aria-label={proof.title || label}
            onClick={onClose}
            data-testid="moments-proof-overlay"
        >
            <div className="flex max-h-full w-full max-w-md flex-col gap-3" onClick={(event) => event.stopPropagation()}>
                {item.isVideo ? (
                    <video key={item.url} src={item.url} controls playsInline preload="metadata" className="max-h-[56vh] w-full rounded-2xl bg-black object-contain" onError={expired} />
                ) : (
                    <img key={item.url} src={item.url} alt="" draggable={false} className="max-h-[56vh] w-full rounded-2xl bg-black object-contain" onError={expired} />
                )}
                {proof.media.length > 1 ? (
                    <div className="flex justify-center gap-2">
                        {proof.media.map((m, index) => (
                            <button
                                key={m.url}
                                type="button"
                                onClick={() => setPage(index)}
                                aria-label={`${index + 1} / ${proof.media.length}`}
                                aria-current={index === page}
                                className={`h-2.5 w-2.5 rounded-full ${index === page ? "bg-white" : "bg-white/35"}`}
                            />
                        ))}
                    </div>
                ) : null}
                <div className="min-w-0 space-y-1.5 px-1">
                    <ProofBadge proof={proof} words={words} />
                    {proof.title ? <p className="break-words text-sm font-semibold leading-5 text-white/75" data-testid="moments-proof-title">{proof.title}</p> : null}
                    {proof.account ? (
                        <p className="max-h-40 overflow-y-auto whitespace-pre-line break-words text-base font-semibold leading-6 text-white" data-testid="moments-proof-account">{proof.account}</p>
                    ) : null}
                    {line ? <p className="text-xs font-semibold text-white/55" data-testid="moments-proof-outcome">{line}</p> : null}
                </div>
                <div className="flex flex-wrap items-center gap-2 px-1">
                    <button
                        ref={closeRef}
                        type="button"
                        onClick={onClose}
                        className="inline-flex min-h-11 items-center rounded-full border border-white/20 px-4 text-sm font-bold text-white transition-colors hover:bg-white/[0.08]"
                        data-testid="moments-proof-close"
                    >
                        {words.close}
                    </button>
                </div>
            </div>
        </div>,
        document.body
    );
}
