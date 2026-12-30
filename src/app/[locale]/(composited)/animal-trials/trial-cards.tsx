"use client";

import {type CSSProperties, useEffect, useRef, useState} from "react";
import {usePlainLinks} from "@/app/[locale]/(composited)/locations/_components/use-plain-links";
import TrialMotion from "@/components/trial-motion/trial-motion";
import type {TrialCardRow} from "@/lib/trial-cards";
import {loadTrialMotionRuntime} from "@/lib/trial-motion/runtime";
import vocabulary from "@/lib/trial-motion/vocabulary.json";

type Drawings = Record<string, unknown>;

export type TrialCard = TrialCardRow & {
    /** The address of the animal's picture. */
    picture: string;
};

type TrialCardsProps = {
    cards: TrialCard[];
    /** `tempo`: the name of each frequency a card can carry. */
    words: {whyItHelps: string; tempo: Record<string, string>};
    /** Where the cards' drawings are (src/app/api/animal-trials/motion). */
    drawingsPath?: string;
    /** The drawings themselves, for a page that has them at hand (the dev preview). */
    drawings?: Drawings;
};

const {stageBottom, stageMid, stageTop} = vocabulary.colors;
/** The same ground as the drawing's own stage (trial-motion.tsx), so nothing changes colour when it starts. */
const STAGE = {"--trial-stage": `radial-gradient(120% 90% at 50% 100%, ${stageBottom} 0%, ${stageMid} 60%, ${stageTop} 100%)`} as CSSProperties;

/**
 * The looks of 60 Trials, said once on the list instead of on every element of every Trial. `.still` is a drawing that
 * has not arrived yet, and looks like trial-motion.tsx on its last step.
 */
const LOOKS = [
    // The animal's picture; beside it the Trial's name over the animal's
    "[&_.who]:grid [&_.who]:grid-cols-[3.5rem_minmax(0,1fr)_auto] [&_.who]:gap-x-3 [&_.who]:gap-y-0 [&_.who_h3]:self-end [&_.who>span]:col-start-2 [&_.who>span]:self-start [&_.who>span]:text-[0.9375rem] [&_.who>span]:font-normal [&_.who>span]:leading-5 [&_.who>span]:text-ink-300",
    "[&_summary::after]:col-start-3 [&_summary::after]:row-span-2 [&_summary::after]:row-start-1 [&_img]:row-span-2 [&_img]:h-14 [&_img]:w-14 [&_img]:self-center [&_img]:rounded-control [&_img]:bg-white/[0.06] [&_img]:object-contain [&_img]:p-1",
    // What it asks, and why it helps
    "[&_.words]:flex [&_.words]:flex-col [&_.words]:items-start [&_.words]:gap-3 [&_.words]:leading-7 [&_.words]:text-ink-200 [&_.words_b]:font-semibold [&_.words_b]:text-white [&_figure]:mb-5",
    // The drawing before it arrives
    "[&_.still]:flex [&_.still]:w-full [&_.still]:max-w-[560px] [&_.still]:flex-col [&_.still>div]:aspect-video [&_.still>div]:[background:var(--trial-stage)] [&_figure>div]:rounded-control",
    "[&_.still>ol]:mt-3 [&_.still>ol]:flex [&_.still>ol]:flex-col [&_.still>ol]:gap-1.5 [&_.still_li]:flex [&_.still_li]:items-start [&_.still_li]:gap-2.5 [&_.still_li]:text-sm [&_.still_li]:font-medium [&_.still_li]:leading-5 [&_.still_li]:text-ink-300 [&_.still_li:last-child]:font-bold [&_.still_li:last-child]:text-[rgb(var(--c-primary-text-400))]",
    "[&_.still_b]:mt-px [&_.still_b]:grid [&_.still_b]:h-[18px] [&_.still_b]:w-[18px] [&_.still_b]:shrink-0 [&_.still_b]:place-items-center [&_.still_b]:rounded-full [&_.still_b]:bg-[rgb(var(--c-white)/0.08)] [&_.still_b]:text-[10px] [&_.still_b]:font-black [&_.still_b]:tabular-nums [&_.still_li:last-child>b]:bg-[rgb(var(--c-primary-400))] [&_.still_li:last-child>b]:text-[#07100B]"
].join(" ");

/**
 * The Trials of one hub page: the first one whole, the others folded under their names. Every word is in the HTML, the
 * drawing's steps included; the drawings are read in one request when the list comes near the screen, into a frame that
 * already has their size.
 */
export default function TrialCards({cards, words, drawingsPath, drawings: given}: TrialCardsProps) {
    const openPlainLink = usePlainLinks();
    const list = useRef<HTMLDivElement>(null);
    const [drawings, setDrawings] = useState<Drawings | null>(given ?? null);

    useEffect(() => {
        if (!list.current || !drawingsPath) return undefined;
        let left = false;
        const nearby = new IntersectionObserver((entries) => {
            if (!entries.some((entry) => entry.isIntersecting)) return;
            nearby.disconnect();
            // The painter comes along, so that a drawing starts without an empty frame first. Without either, the
            // steps stay as they are: the Trial reads the same.
            Promise.all([
                fetch(drawingsPath).then((response) => response.ok ? response.json() as Promise<Drawings> : null),
                loadTrialMotionRuntime()
            ]).then(([found]) => {
                if (!left && found) setDrawings(found);
            }).catch(() => undefined);
        }, {rootMargin: "600px 0px"});
        nearby.observe(list.current);
        return () => {
            left = true;
            nearby.disconnect();
        };
    }, [drawingsPath]);

    const who = (card: TrialCard) => (
        <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={card.picture} alt="" width={56} height={56} loading="lazy" decoding="async" />
            <h3>{card.title}</h3>
            <span>{card.animal}</span>
        </>
    );
    const drawing = (card: TrialCard) => drawings?.[card.key]
        ? <TrialMotion storyboard={drawings[card.key]} captions={card.steps} />
        : card.steps.length ? (
            <figure className="still">
                <div />
                <ol>{card.steps.map((step, index) => <li key={`${index}-${step}`}><b>{index + 1}</b>{step}</li>)}</ol>
            </figure>
        ) : null;
    // What the Trial asks, then what it does for you. The animal's mechanism and rule stay on the species page.
    const text = (card: TrialCard) => (
        <div className="words">
            <p>{card.ask}</p>
            {card.benefit ? <p><b>{words.whyItHelps}</b> {card.benefit}</p> : null}
            <p className="label">{[words.tempo[card.frequency], ...card.facts].filter(Boolean).join(" · ")}</p>
            <a href={`/animals/${card.pageSlug ?? card.slug}`} className="link">{card.animal}</a>
        </div>
    );
    const [first, ...others] = cards;

    return (
        <div ref={list} onClick={openPlainLink} className={LOOKS} style={STAGE}>
            {first ? (
                <article className="max-w-6xl [&_h3]:part-title-sm">
                    <div className="who">{who(first)}</div>
                    <div className="mt-5 md:grid md:grid-cols-2 md:gap-10">
                        {drawing(first)}
                        {text(first)}
                    </div>
                </article>
            ) : null}
            <div className="mt-8 grid gap-x-8 border-t border-white/10 md:grid-cols-2 xl:grid-cols-3">
                {others.map((card) => (
                    <details key={card.key} className="fold">
                        <summary className="who">{who(card)}</summary>
                        <div>
                            {drawing(card)}
                            {text(card)}
                        </div>
                    </details>
                ))}
            </div>
        </div>
    );
}
