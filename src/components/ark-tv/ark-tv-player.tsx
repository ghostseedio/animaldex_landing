"use client";

import {useCallback, useEffect, useMemo, useRef, useState, type ReactNode} from "react";
import Link from "@/app/[locale]/_components/link";
import ArkSpeciesIcon from "@/app/[locale]/(composited)/ark/ark-species-icon";
import {ARK_PLACEHOLDER_ICON} from "@/ark-scene/placeholder-icon";
import {arkNamedIconUrl} from "@/lib/ark-named-icon";
import {useArkTvConfig} from "@/components/ark-tv/use-ark-tv-config";
import {
    animalsAt,
    arkTvAnimalSlug,
    cueAt,
    decodeArkTvSidecar,
    formatArkTvTime,
    isLiveDuration,
    parseVtt,
    sidecarHasAnimals,
    youtubeEmbedUrl,
    type ArkTvConfig,
    type ArkTvCue,
    type ArkTvPlayerWords,
    type ArkTvSidecar
} from "@/lib/ark-tv";

/**
 * The Ark TV player at /ark/tv (ARK-TV-APP). Plain video, so it is light enough for a phone that struggles with the 3D Ark.
 * The source is the server's (`useArkTvConfig`): an mp4, an HLS stream (native where the browser plays it, else hls.js, loaded
 * only then) or a YouTube live embed. Captions (WebVTT, `captions_url`) are on by default, drawn here from the parsed cues, with a
 * CC switch that remembers the choice. "Who's this?" opens the animals of the part on screen (the sidecar JSON) with Open card,
 * Talk and Capture one, and pauses the film while it is open. Loaded lazily by `ark-tv-loader.tsx`: none of this is in /ark's JS.
 */

const CAPTIONS_KEY = "arktv.captions";
const FRAME = "relative aspect-video max-h-[82vh] w-full overflow-hidden rounded-card bg-black";
const ICON_BUTTON = "grid h-10 w-10 shrink-0 place-items-center rounded-full text-white transition-colors hover:bg-white/15 active:bg-white/25 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#c8fa63]";

function Icon({children}: {children: ReactNode}) {
    return <svg viewBox="0 0 24 24" className="h-[22px] w-[22px]" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>;
}

function Message({text, action}: {text: string; action?: ReactNode}) {
    return (
        <div className={`${FRAME} grid place-items-center px-6 text-center`} data-testid="ark-tv-message">
            <div className="max-w-sm">
                <p className="text-[15px] leading-6 text-ink-200">{text}</p>
                {action ? <div className="mt-4">{action}</div> : null}
            </div>
        </div>
    );
}

export default function ArkTvPlayer({words}: {words: ArkTvPlayerWords}) {
    const {state, config, reload} = useArkTvConfig();
    if (state === "loading") return <div className={FRAME} aria-busy="true"><div className="absolute inset-0 animate-pulse bg-white/[0.04]" /></div>;
    if (state === "error") {
        return <Message text={words.tv.failed} action={<button type="button" onClick={reload} className="inline-flex min-h-10 items-center rounded-pill bg-white/10 px-4 text-[14px] font-semibold text-white transition-colors hover:bg-white/15 active:bg-white/20">{words.retry}</button>} />;
    }
    if (!config) return <Message text={words.tv.off} />;
    if (config.kind === "youtube_live") {
        const embed = youtubeEmbedUrl(config.url);
        if (!embed) return <Message text={words.tv.off} />;
        return (
            <div className={FRAME}>
                <iframe
                    src={embed}
                    title={config.title}
                    allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                    allowFullScreen
                    referrerPolicy="strict-origin-when-cross-origin"
                    className="absolute inset-0 h-full w-full border-0"
                    data-testid="ark-tv-youtube"
                />
            </div>
        );
    }
    return <FilePlayer key={config.url} config={config} words={words} />;
}

type FullscreenVideo = HTMLVideoElement & {webkitEnterFullscreen?: () => void};

function FilePlayer({config, words}: {config: ArkTvConfig; words: ArkTvPlayerWords}) {
    const t = words.tv;
    const boxRef = useRef<HTMLDivElement | null>(null);
    const videoRef = useRef<HTMLVideoElement | null>(null);
    const resumeRef = useRef(false);
    const [playing, setPlaying] = useState(false);
    const [time, setTime] = useState(0);
    const [duration, setDuration] = useState(Number.NaN);
    const [muted, setMuted] = useState(false);
    const [failed, setFailed] = useState(false);
    const [fullscreen, setFullscreen] = useState(false);
    const [cues, setCues] = useState<ArkTvCue[]>([]);
    const [cue, setCue] = useState<ArkTvCue | null>(null);
    const [captionsOn, setCaptionsOn] = useState(true);
    const [sidecar, setSidecar] = useState<ArkTvSidecar | null>(() => decodeArkTvSidecar(config.sidecar));
    const [sheetAt, setSheetAt] = useState<number | null>(null);

    const live = isLiveDuration(config.kind, duration);

    // The source: the file as it is; HLS natively where the browser plays it (Safari), else hls.js, imported only then.
    useEffect(() => {
        const video = videoRef.current;
        if (!video) return;
        let gone = false;
        let hls: {destroy: () => void} | null = null;
        setFailed(false);
        const start = () => {
            void video.play().catch(() => {
                // A browser that will not start with sound starts muted; the Unmute button is there.
                video.muted = true;
                setMuted(true);
                void video.play().catch(() => undefined);
            });
        };
        if (config.kind === "hls" && !video.canPlayType("application/vnd.apple.mpegurl")) {
            void import("hls.js").then(({default: Hls}) => {
                if (gone) return;
                if (!Hls.isSupported()) {
                    setFailed(true);
                    return;
                }
                const instance = new Hls();
                hls = instance;
                instance.on(Hls.Events.ERROR, (_event, data) => {
                    if (data.fatal) setFailed(true);
                });
                instance.on(Hls.Events.MANIFEST_PARSED, start);
                instance.loadSource(config.url);
                instance.attachMedia(video);
            }).catch(() => {
                if (!gone) setFailed(true);
            });
        } else {
            video.src = config.url;
            video.addEventListener("loadedmetadata", start, {once: true});
        }
        return () => {
            gone = true;
            video.removeEventListener("loadedmetadata", start);
            hls?.destroy();
        };
    }, [config.kind, config.url]);

    // Captions: the choice is remembered on this device; on by default.
    useEffect(() => {
        try {
            if (window.localStorage.getItem(CAPTIONS_KEY) === "0") setCaptionsOn(false);
        } catch {
            // no storage: on
        }
    }, []);
    const toggleCaptions = useCallback(() => {
        setCaptionsOn((on) => {
            try {
                window.localStorage.setItem(CAPTIONS_KEY, on ? "0" : "1");
            } catch {
                // no storage: the choice lasts this visit
            }
            return !on;
        });
    }, []);

    useEffect(() => {
        setCues([]);
        if (!config.captionsUrl) return;
        const abort = new AbortController();
        void fetch(config.captionsUrl, {signal: abort.signal})
            .then((response) => (response.ok ? response.text() : ""))
            .then((body) => setCues(parseVtt(body)))
            .catch(() => undefined);
        return () => abort.abort();
    }, [config.captionsUrl]);

    // The sidecar: inline in the row, else fetched; a failed fetch leaves no Who's this.
    useEffect(() => {
        const inline = decodeArkTvSidecar(config.sidecar);
        setSidecar(inline);
        if (inline || !config.sidecarUrl) return;
        const abort = new AbortController();
        void fetch(config.sidecarUrl, {signal: abort.signal})
            .then((response) => (response.ok ? response.json() : null))
            .then((body) => setSidecar(decodeArkTvSidecar(body)))
            .catch(() => undefined);
        return () => abort.abort();
    }, [config.sidecar, config.sidecarUrl]);

    // The caption under the playhead, checked every frame (a cue changes at a precise time; `timeupdate` is too coarse).
    useEffect(() => {
        if (!cues.length) {
            setCue(null);
            return;
        }
        const read = () => {
            const video = videoRef.current;
            if (!video) return;
            const next = cueAt(cues, video.currentTime);
            setCue((previous) => (previous === next ? previous : next));
        };
        read();
        // (FABLE-UX-PERF: every frame only while the film plays. Paused, the loop ran for the life of the page; now the
        // caption is read once, and again at each seek.)
        if (!playing) {
            const video = videoRef.current;
            video?.addEventListener("seeked", read);
            return () => video?.removeEventListener("seeked", read);
        }
        let frame = 0;
        const tick = () => {
            read();
            frame = requestAnimationFrame(tick);
        };
        frame = requestAnimationFrame(tick);
        return () => cancelAnimationFrame(frame);
    }, [cues, playing]);

    useEffect(() => {
        const onChange = () => setFullscreen(document.fullscreenElement === boxRef.current);
        document.addEventListener("fullscreenchange", onChange);
        return () => document.removeEventListener("fullscreenchange", onChange);
    }, []);

    const togglePlay = useCallback(() => {
        const video = videoRef.current;
        if (!video) return;
        if (video.paused) void video.play().catch(() => undefined);
        else video.pause();
    }, []);

    const toggleFullscreen = useCallback(() => {
        const box = boxRef.current;
        const video = videoRef.current as FullscreenVideo | null;
        if (document.fullscreenElement) {
            void document.exitFullscreen().catch(() => undefined);
        } else if (box?.requestFullscreen) {
            void box.requestFullscreen().catch(() => undefined);
        } else {
            video?.webkitEnterFullscreen?.();
        }
    }, []);

    const openSheet = useCallback(() => {
        const video = videoRef.current;
        resumeRef.current = !!video && !video.paused;
        video?.pause();
        setSheetAt(video?.currentTime ?? 0);
    }, []);
    const closeSheet = useCallback(() => {
        setSheetAt(null);
        if (resumeRef.current) void videoRef.current?.play().catch(() => undefined);
        resumeRef.current = false;
    }, []);

    const canWho = sidecarHasAnimals(sidecar);
    const hasCaptions = cues.length > 0;

    if (failed) return <Message text={t.failed} />;

    return (
        <div ref={boxRef} className={fullscreen ? "relative h-full w-full overflow-hidden bg-black" : FRAME} data-testid="ark-tv-player">
            <video
                ref={videoRef}
                poster={config.posterUrl ?? undefined}
                playsInline
                preload="auto"
                aria-label={config.title}
                className="absolute inset-0 h-full w-full bg-black object-contain"
                onClick={togglePlay}
                onPlay={() => setPlaying(true)}
                onPause={() => setPlaying(false)}
                onTimeUpdate={(event) => setTime(event.currentTarget.currentTime)}
                onDurationChange={(event) => setDuration(event.currentTarget.duration)}
                onVolumeChange={(event) => setMuted(event.currentTarget.muted)}
                onError={() => setFailed(true)}
            />

            <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center gap-2 bg-gradient-to-b from-black/70 to-transparent px-2 pb-6 pt-2">
                <Link href="/ark" aria-label={words.close} title={words.close} className={`${ICON_BUTTON} pointer-events-auto`} data-testid="ark-tv-close">
                    <Icon><path d="M6 6l12 12M18 6 6 18" /></Icon>
                </Link>
                <p className="min-w-0 flex-1 truncate text-[14px] font-semibold text-white">{config.title}</p>
                {live ? <span className="rounded-pill bg-red-600 px-2 py-0.5 text-[11px] font-black uppercase tracking-[0.1em] text-white">{words.live}</span> : null}
                {canWho ? (
                    <button
                        type="button"
                        onClick={openSheet}
                        data-testid="ark-tv-who"
                        className="pointer-events-auto inline-flex min-h-10 items-center rounded-pill bg-white/15 px-4 text-[14px] font-semibold text-white backdrop-blur transition-colors hover:bg-white/25 active:bg-white/30 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#c8fa63]"
                    >
                        {t.whoIsThis}
                    </button>
                ) : null}
            </div>

            {captionsOn && cue ? (
                <p className="pointer-events-none absolute inset-x-0 bottom-[64px] mx-auto w-fit max-w-[90%] whitespace-pre-line rounded-md bg-black/75 px-3 py-1.5 text-center text-[15px] leading-6 text-white sm:text-[17px]" data-testid="ark-tv-caption">
                    {cue.text}
                </p>
            ) : null}

            <div className="absolute inset-x-0 bottom-0 flex items-center gap-1 bg-gradient-to-t from-black/80 to-transparent px-2 pb-2 pt-8">
                <button type="button" onClick={togglePlay} aria-label={playing ? words.pause : words.play} className={ICON_BUTTON} data-testid="ark-tv-play">
                    <Icon>{playing ? <path d="M8 5v14M16 5v14" /> : <path d="m7 4.5 12 7.5-12 7.5z" />}</Icon>
                </button>
                {live ? (
                    <span className="flex-1" />
                ) : (
                    <>
                        <span className="w-11 shrink-0 text-center text-[12px] tabular-nums text-white/85" dir="ltr">{formatArkTvTime(time)}</span>
                        <input
                            type="range"
                            min={0}
                            max={Number.isFinite(duration) ? duration : 0}
                            step={0.1}
                            value={Math.min(time, Number.isFinite(duration) ? duration : 0)}
                            aria-label={config.title}
                            onChange={(event) => {
                                const video = videoRef.current;
                                if (video) video.currentTime = Number(event.target.value);
                                setTime(Number(event.target.value));
                            }}
                            className="h-1.5 min-w-0 flex-1 cursor-pointer accent-[#c8fa63]"
                            dir="ltr"
                            data-testid="ark-tv-seek"
                        />
                        <span className="w-11 shrink-0 text-center text-[12px] tabular-nums text-white/85" dir="ltr">{formatArkTvTime(duration)}</span>
                    </>
                )}
                {hasCaptions ? (
                    <button type="button" onClick={toggleCaptions} aria-pressed={captionsOn} aria-label={t.captions} title={t.captions} className={`${ICON_BUTTON} ${captionsOn ? "text-[#c8fa63]" : "text-white/70"}`} data-testid="ark-tv-cc">
                        <Icon><rect x="3" y="5.5" width="18" height="13" rx="2.5" /><path d="M10.3 10.2a2.2 2.2 0 1 0 0 3.6M16.3 10.2a2.2 2.2 0 1 0 0 3.6" /></Icon>
                    </button>
                ) : null}
                <button type="button" onClick={() => {
                    const video = videoRef.current;
                    if (video) video.muted = !video.muted;
                }} aria-label={muted ? words.unmute : words.mute} className={ICON_BUTTON} data-testid="ark-tv-mute">
                    <Icon>{muted ? <><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" /><path d="m16 9.5 5 5M21 9.5l-5 5" /></> : <><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" /><path d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.6 7.6 0 0 1 0 11" /></>}</Icon>
                </button>
                <button type="button" onClick={toggleFullscreen} aria-label={fullscreen ? words.exitFullscreen : words.fullscreen} className={ICON_BUTTON} data-testid="ark-tv-fullscreen">
                    <Icon>{fullscreen ? <path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" /> : <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />}</Icon>
                </button>
            </div>

            {sheetAt !== null ? <WhoSheet sidecar={sidecar} at={sheetAt} words={words} onClose={closeSheet} /> : null}
        </div>
    );
}

/** The animals of the part that was on screen when it opened: each with Open card, Talk and Capture one. */
function WhoSheet({sidecar, at, words, onClose}: {sidecar: ArkTvSidecar | null; at: number; words: ArkTvPlayerWords; onClose: () => void}) {
    const t = words.tv;
    const animals = useMemo(() => animalsAt(sidecar, at), [sidecar, at]);
    const closeRef = useRef<HTMLButtonElement | null>(null);
    useEffect(() => {
        closeRef.current?.focus();
        const onKey = (event: KeyboardEvent) => {
            if (event.key === "Escape") onClose();
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [onClose]);
    const action = "inline-flex min-h-9 items-center rounded-pill border border-white/15 bg-white/[0.06] px-3.5 text-[13px] font-semibold text-white transition-colors hover:bg-white/[0.12] active:bg-white/[0.18]";
    return (
        <div className="absolute inset-0 z-10 flex items-end bg-black/50" onClick={onClose} data-testid="ark-tv-sheet-backdrop">
            <div
                role="dialog"
                aria-modal="true"
                aria-label={t.scene}
                onClick={(event) => event.stopPropagation()}
                className="max-h-[80%] w-full overflow-y-auto rounded-t-sheet border-t border-white/10 bg-[#10141b] px-4 pb-4 pt-3"
                data-testid="ark-tv-sheet"
            >
                <div className="flex items-center gap-2">
                    <h2 className="min-w-0 flex-1 text-[15px] font-bold leading-6 text-white">{t.scene}</h2>
                    <button ref={closeRef} type="button" onClick={onClose} aria-label={words.close} title={words.close} className={ICON_BUTTON}>
                        <Icon><path d="M6 6l12 12M18 6 6 18" /></Icon>
                    </button>
                </div>
                {animals.length === 0 ? (
                    <p className="py-4 text-[14px] leading-5 text-ink-300">{t.nobody}</p>
                ) : (
                    <ul className="divide-y divide-white/10">
                        {animals.map((animal) => {
                            const slug = arkTvAnimalSlug(animal);
                            return (
                                <li key={animal.speciesId ?? animal.slug ?? animal.name} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
                                    <span className="flex min-w-0 flex-1 basis-40 items-center gap-3">
                                        <ArkSpeciesIcon src={slug ? arkNamedIconUrl(slug) : ARK_PLACEHOLDER_ICON} size={40} className="h-10 w-10 shrink-0 object-contain" />
                                        <span className="min-w-0 truncate text-[15px] font-semibold text-white">{animal.name}</span>
                                    </span>
                                    <span className="flex flex-wrap items-center gap-2">
                                        {slug ? <Link href={`/animals/${slug}`} className={action} data-testid="ark-tv-open-card">{t.openCard}</Link> : null}
                                        {slug ? <Link href={`/talk/${slug}`} className={action} data-testid="ark-tv-talk">{words.talk}</Link> : null}
                                        <Link href="/app/capture" className={action} data-testid="ark-tv-capture">{t.captureOne}</Link>
                                    </span>
                                </li>
                            );
                        })}
                    </ul>
                )}
            </div>
        </div>
    );
}
