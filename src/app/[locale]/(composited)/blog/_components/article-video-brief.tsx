"use client";

import {useEffect, useRef, useState} from "react";
import {optimizedImageUrl} from "@/lib/optimized-image-url";

type Chapter = {start: number; label: string};

type ArticleVideoBriefProps = {
    videoUrl: string;
    posterUrl: string | null;
    durationSeconds: number | null;
    headline: string;
    chapters: Chapter[];
    /** Defaults suit an article; other pages pass their own. */
    kicker?: string;
    blurb?: string;
    footnote?: string;
};

function clock(seconds: number) {
    const whole = Math.max(0, Math.round(seconds));
    return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

/**
 * The page's short video, "the short version": its poster beside what it is about, and under them its key moments, each
 * of which jumps the player to it. Nothing plays by itself; the first tap plays with sound (the captions are burned in
 * for anyone who mutes it), and on a phone the picture then grows to the width of the screen.
 *
 * The module sits below the first screen, and a browser fetches a `poster` as soon as it reads the tag, ahead of the
 * page's own first picture. So the poster is asked for only once the reader is near it, at the size it is shown.
 */
export default function ArticleVideoBrief({
    videoUrl,
    posterUrl,
    durationSeconds,
    headline,
    chapters,
    kicker = "The short version",
    blurb = "This article in under a minute. Watch it here, then read on for the detail and sources.",
    footnote = "AI-narrated, with motion added to some photos. Photo credits are with each image in the article."
}: ArticleVideoBriefProps) {
    const videoRef = useRef<HTMLVideoElement>(null);
    const [started, setStarted] = useState(false);
    const [current, setCurrent] = useState(0);
    const [near, setNear] = useState(false);

    useEffect(() => {
        const video = videoRef.current;
        if (!video || typeof IntersectionObserver === "undefined") {
            setNear(true);
            return;
        }
        const observer = new IntersectionObserver((entries) => {
            if (!entries.some((entry) => entry.isIntersecting)) return;
            setNear(true);
            observer.disconnect();
        }, {rootMargin: "600px 0px"});
        observer.observe(video);
        return () => observer.disconnect();
    }, []);

    function play(at?: number) {
        const video = videoRef.current;
        if (!video) return;
        if (typeof at === "number") video.currentTime = at;
        setStarted(true);
        void video.play().catch(() => undefined);
    }

    const activeChapter = chapters.reduce((active, chapter, index) => (current + 0.05 >= chapter.start ? index : active), -1);

    return (
        <section aria-labelledby="article-video-heading" className="mb-10 md:mb-12">
            <div className={`grid gap-x-4 gap-y-3 md:grid-cols-[15rem_minmax(0,1fr)] md:grid-rows-[auto_1fr] md:gap-x-10 ${started ? "" : "grid-cols-[min(42%,11rem)_minmax(0,1fr)]"}`}>
                <div className={`relative self-start overflow-hidden rounded-control bg-black md:row-span-2 ${started ? "max-w-[20rem]" : ""}`}>
                    <video
                        ref={videoRef}
                        src={videoUrl}
                        poster={near && posterUrl ? optimizedImageUrl(posterUrl, 640) : undefined}
                        controls={started}
                        playsInline
                        preload="none"
                        onTimeUpdate={(event) => setCurrent(event.currentTarget.currentTime)}
                        onPlay={() => setStarted(true)}
                        className="block aspect-[9/16] w-full object-cover"
                    >
                        Your browser cannot play this video.
                    </video>
                    {!started ? (
                        <button
                            type="button"
                            onClick={() => play()}
                            aria-label={`Play the video: ${headline}`}
                            className="absolute inset-0 grid place-items-center"
                        >
                            <span className="grid h-14 w-14 place-items-center rounded-full bg-[#A7F432] text-[#07100B]">
                                <svg viewBox="0 0 24 24" aria-hidden="true" className="ml-1 h-7 w-7 fill-current"><path d="M8 5.14v13.72a1 1 0 0 0 1.52.85l10.6-6.86a1 1 0 0 0 0-1.7L9.52 4.29A1 1 0 0 0 8 5.14Z" /></svg>
                            </span>
                        </button>
                    ) : null}
                </div>

                <div className="min-w-0 self-center md:self-end">
                    <p className="label-sm !m-0">
                        {kicker}{durationSeconds ? ` · ${clock(durationSeconds)}` : ""}
                    </p>
                    <h2 id="article-video-heading" className="part-title-sm !mx-0 !mb-0 !mt-1.5 max-w-[24ch] md:max-w-[32ch]">
                        {headline}
                    </h2>
                    <p className="!mx-0 !mb-0 !mt-2 max-w-[48ch] text-[0.9375rem] leading-6 text-ink-300">
                        {blurb}
                    </p>
                </div>

                <div className="col-span-full min-w-0 md:col-span-1 md:col-start-2">
                    {chapters.length > 0 ? (
                        <ol className="rows !m-0 max-w-[36rem] list-none !p-0">
                            {chapters.map((chapter, index) => {
                                const active = started && index === activeChapter;
                                return (
                                    <li key={`${chapter.start}-${chapter.label}`} className="!m-0 !p-0">
                                        <button
                                            type="button"
                                            onClick={() => play(chapter.start)}
                                            aria-current={active ? "true" : undefined}
                                            className={`flex min-h-11 w-full items-center gap-3 py-2 text-left text-[0.9375rem] font-semibold leading-5 hover:text-white ${active ? "text-white" : "text-ink-200"}`}
                                        >
                                            <span className={`w-9 shrink-0 text-[0.8125rem] tabular-nums ${active ? "text-primary-400" : "text-ink-300"}`}>
                                                {clock(chapter.start)}
                                            </span>
                                            {chapter.label}
                                        </button>
                                    </li>
                                );
                            })}
                        </ol>
                    ) : null}
                    <p className="label-sm !mx-0 !mb-0 !mt-3 max-w-[36rem]">{footnote}</p>
                </div>
            </div>
        </section>
    );
}
