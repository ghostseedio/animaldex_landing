"use client";

import {useEffect, useRef, useState, type ReactNode} from "react";

/**
 * The /about story (lane C34-ABOUT, owner 12-11: "way more visual and storytelling"): one real animal's path through
 * AnimalDex, told in pictures as the reader scrolls. The photo, the card, its lesson, its Trial, the Ark.
 *
 * The same mechanics as the home page's day on the Ark (`home-ark-day.tsx`): a tall track with a sticky stage; the
 * scroll's progress through the track picks the step, the pictures cross-fade, and a ruler under the words shows where
 * the reader is. A step's pictures mount one step ahead of the reader, so the page loads only the first two at the start.
 * Every step's words are in the page from the start (the inactive ones hidden), so the story reads without script.
 * With reduced motion the steps stand as plain bands, one under the other, with no sticky stage and no fades.
 */

export type AboutStoryStep = {
    key: string;
    kicker: ReactNode;
    title: string;
    body: ReactNode;
    /** The ruler's word for the step ("Photo", "Card"). */
    tick: string;
    /** The step's pictures, filling the stage (server-rendered). */
    media: ReactNode;
    /** What stands beside the words, in front of the shade that carries them: the card, the quote, the phone. */
    front?: ReactNode;
    /** The first step's title is the page's h1. */
    heading?: "h1" | "h2";
    /** Extra under the words (the first step's scroll cue). */
    extra?: ReactNode;
};

function Words({step, active}: {step: AboutStoryStep; active: boolean}) {
    const Heading = step.heading ?? "h2";
    return (
        <div
            aria-hidden={active ? undefined : true}
            className={`flex max-w-xl flex-col gap-3 [grid-area:1/1] transition-[opacity,transform] duration-500 ease-out motion-reduce:transition-none ${active ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-3 opacity-0"}`}
        >
            <div className="label-sm text-white [text-shadow:0_1px_8px_rgba(0,0,0,0.7)]">{step.kicker}</div>
            <Heading className="font-display text-[2.6rem] font-bold leading-[0.95] tracking-tight text-white [text-wrap:balance] md:text-7xl">{step.title}</Heading>
            <div className="text-base leading-relaxed text-white/85 md:text-lg">{step.body}</div>
            {step.extra}
        </div>
    );
}

export default function AboutStory({steps, label}: {steps: AboutStoryStep[]; label: string}) {
    const trackRef = useRef<HTMLDivElement | null>(null);
    const barRef = useRef<HTMLSpanElement | null>(null);
    const [index, setIndex] = useState(0);
    const [reach, setReach] = useState(1);
    const [still, setStill] = useState(false);

    useEffect(() => {
        const query = window.matchMedia("(prefers-reduced-motion: reduce)");
        const apply = () => setStill(query.matches);
        apply();
        query.addEventListener?.("change", apply);
        return () => query.removeEventListener?.("change", apply);
    }, []);

    useEffect(() => {
        if (still) return;
        let frame = 0;
        const measure = () => {
            frame = 0;
            const track = trackRef.current;
            if (!track) return;
            const box = track.getBoundingClientRect();
            const travel = Math.max(box.height - window.innerHeight, 1);
            const progress = Math.min(Math.max(-box.top / travel, 0), 0.9999);
            const next = Math.floor(progress * steps.length);
            setIndex(next);
            setReach((value) => Math.max(value, next + 1));
            if (barRef.current) barRef.current.style.transform = `scaleX(${progress})`;
        };
        const onScroll = () => {
            if (!frame) frame = requestAnimationFrame(measure);
        };
        measure();
        window.addEventListener("scroll", onScroll, {passive: true});
        window.addEventListener("resize", onScroll);
        return () => {
            window.removeEventListener("scroll", onScroll);
            window.removeEventListener("resize", onScroll);
            if (frame) cancelAnimationFrame(frame);
        };
    }, [still, steps.length]);

    if (still) {
        return (
            <div aria-label={label} role="group" className="theme-dark flex flex-col bg-[#06110b]">
                {steps.map((step) => (
                    <section key={step.key} className="relative flex min-h-[46rem] flex-col justify-end overflow-hidden border-b border-white/10 [--about-words:17rem] md:min-h-[44rem]">
                        <div className="absolute inset-0">{step.media}</div>
                        <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_top,rgba(4,10,8,0.92)_0%,rgba(4,10,8,0.55)_38%,rgba(4,10,8,0.35)_54%,rgba(4,10,8,0)_74%)]" />
                        {step.front ? <div className="absolute inset-0">{step.front}</div> : null}
                        <div className="relative mx-auto grid w-full max-w-[88rem] grid-cols-1 px-4 pb-10 md:px-8 md:pb-14">
                            <Words step={step} active />
                        </div>
                    </section>
                ))}
            </div>
        );
    }

    /** One step's pictures on the stage: seen while the reader is at it, mounted one step ahead. */
    const layer = (key: string, i: number, content: ReactNode) => (
        <div
            key={key}
            aria-hidden={i === index ? undefined : true}
            className={`absolute inset-0 transition-[opacity,transform] duration-700 ease-out ${i === index ? "scale-100 opacity-100" : "scale-[1.03] opacity-0"}`}
        >
            {i <= reach ? content : null}
        </div>
    );

    return (
        <div ref={trackRef} aria-label={label} role="group" className="relative" style={{height: `${steps.length * 85 + 15}svh`}}>
            <div className="theme-dark sticky top-16 h-[calc(100svh-4rem)] min-h-[32rem] w-full overflow-hidden bg-[#06110b]">
                {steps.map((step, i) => layer(step.key, i, step.media))}
                <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_top,rgba(4,10,8,0.92)_0%,rgba(4,10,8,0.6)_30%,rgba(4,10,8,0)_58%)] md:bg-[linear-gradient(to_top,rgba(4,10,8,0.9)_0%,rgba(4,10,8,0.55)_38%,rgba(4,10,8,0.35)_54%,rgba(4,10,8,0)_74%)]" />
                {steps.map((step, i) => (step.front ? layer(step.key, i, step.front) : null))}
                <div className="absolute inset-x-0 bottom-0 mx-auto flex w-full max-w-[88rem] flex-col gap-6 px-4 pb-24 md:px-8 md:pb-10">
                    <div className="grid" aria-live="polite">
                        {steps.map((step, i) => (
                            <Words key={step.key} step={step} active={i === index} />
                        ))}
                    </div>
                    {/* The story as a ruler: a tick for each step, the reader's place in neon. */}
                    <div className="flex flex-col gap-2" aria-hidden="true">
                        <div className="relative h-px w-full bg-white/25">
                            <span ref={barRef} className="absolute inset-0 origin-left scale-x-0 bg-primary-400" />
                        </div>
                        <ol className="label-sm grid" style={{gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))`}}>
                            {steps.map((step, i) => (
                                <li key={step.key} className={`truncate transition-colors duration-300 ${i === index ? "text-primary-200" : i < index ? "text-white/75" : "text-white/45"}`}>
                                    <span className="[font-variant-numeric:tabular-nums]">{String(i + 1).padStart(2, "0")}</span>
                                    <span className={i === index ? "ml-1.5" : "ml-1.5 hidden sm:inline"}>{step.tick}</span>
                                </li>
                            ))}
                        </ol>
                    </div>
                </div>
            </div>
        </div>
    );
}
