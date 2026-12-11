"use client";

import {useEffect, useRef, useState} from "react";

export type AboutClipView = {id: string; title: string; videoUrl: string; posterUrl: string};

/**
 * Real Ark moment clips on /about (lane C34-ABOUT): flush 9:16 cells, hairlines between them, no rounded cards. Each
 * clip is muted (no sound ever starts by itself), shows its poster until it is on screen, downloads nothing before
 * (`preload="none"`), plays while at least half of it is in view and pauses when it leaves. With reduced motion, Save-Data
 * or a 2G/3G connection nothing plays by itself; a tap plays one.
 */
function Clip({clip, auto, words}: {clip: AboutClipView; auto: boolean; words: {play: string; pause: string}}) {
    const ref = useRef<HTMLVideoElement | null>(null);
    const [playing, setPlaying] = useState(false);

    useEffect(() => {
        const video = ref.current;
        if (!video || !auto || typeof IntersectionObserver === "undefined") return;
        const observer = new IntersectionObserver(
            ([entry]) => {
                if (entry.isIntersecting) video.play().catch(() => undefined);
                else video.pause();
            },
            {threshold: 0.5}
        );
        observer.observe(video);
        return () => observer.disconnect();
    }, [auto]);

    const toggle = () => {
        const video = ref.current;
        if (!video) return;
        if (video.paused) video.play().catch(() => undefined);
        else video.pause();
    };

    return (
        <li className="relative bg-[#06110b]">
            <figure className="relative aspect-[9/16] overflow-hidden">
                <video
                    ref={ref}
                    src={clip.videoUrl}
                    poster={clip.posterUrl}
                    muted
                    playsInline
                    loop
                    preload="none"
                    disablePictureInPicture
                    onPlay={() => setPlaying(true)}
                    onPause={() => setPlaying(false)}
                    aria-label={clip.title}
                    className="h-full w-full object-cover"
                />
                <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/80 via-black/30 to-transparent" />
                <figcaption className="pointer-events-none absolute inset-x-0 bottom-0 p-3 font-display text-[0.95rem] font-bold leading-tight text-white [text-wrap:balance] md:p-4 md:text-lg">{clip.title}</figcaption>
                <button
                    type="button"
                    onClick={toggle}
                    aria-label={(playing ? words.pause : words.play).replace("{title}", clip.title)}
                    className="absolute inset-0 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary-300"
                >
                    <span aria-hidden="true" className={`absolute right-3 top-3 grid h-9 w-9 place-items-center rounded-full bg-black/45 text-white transition-opacity ${playing ? "opacity-0" : "opacity-100"}`}>
                        <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current"><path d="M8 5v14l11-7z" /></svg>
                    </span>
                </button>
            </figure>
        </li>
    );
}

export default function AboutArkClips({clips, words}: {clips: AboutClipView[]; words: {play: string; pause: string}}) {
    const [auto, setAuto] = useState(false);
    useEffect(() => {
        const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        const connection = (navigator as Navigator & {connection?: {saveData?: boolean; effectiveType?: string}}).connection;
        const lite = Boolean(connection?.saveData) || /(^|-)(2g|3g)$/.test(connection?.effectiveType ?? "");
        setAuto(!reduce && !lite);
    }, []);
    return (
        <ul className="grid grid-cols-2 gap-px border-y border-white/10 bg-white/10 md:grid-cols-4">
            {clips.map((clip) => (
                <Clip key={clip.id} clip={clip} auto={auto} words={words} />
            ))}
        </ul>
    );
}
