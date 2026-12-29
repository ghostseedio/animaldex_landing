"use client";

import {type CSSProperties, useEffect, useRef, useState} from "react";
import {usePlainLinks} from "@/app/[locale]/(composited)/locations/_components/use-plain-links";
import TrialMotion from "@/components/trial-motion/trial-motion";
import {getSpeciesArtworkRoute} from "@/data/species-artwork";
import type {TrialCardRow} from "@/lib/trial-cards";
import {loadTrialMotionRuntime} from "@/lib/trial-motion/runtime";
import vocabulary from "@/lib/trial-motion/vocabulary.json";

type Drawings = Record<string, unknown>;

type TrialCardsProps = {
    cards: TrialCardRow[];
    words: {theTrial: string; whyItHelps: string};
    /** Where the cards' drawings are (src/app/api/animal-trials/motion). */
    drawingsPath?: string;
    /** The drawings themselves, for a page that has them at hand (the dev preview). */
    drawings?: Drawings;
};

const {stageBottom, stageMid, stageTop} = vocabulary.colors;
/** The same ground as the drawing's own stage (trial-motion.tsx), so nothing changes colour when it starts. */
const STAGE = {"--trial-stage": `radial-gradient(120% 90% at 50% 100%, ${stageBottom} 0%, ${stageMid} 60%, ${stageTop} 100%)`} as CSSProperties;

/**
 * The looks of 60 cards, said once on the list instead of on every element of every card: that alone was a third of the
 * page. `.still` is a drawing that has not arrived yet, and looks like trial-motion.tsx on its last step.
 */
const LOOKS = [
    "grid gap-px border border-line-300 bg-line-300 md:grid-cols-2 xl:grid-cols-3",
    "[&>article]:flex [&>article]:flex-col [&>article]:gap-4 [&>article]:bg-canvas-950 [&>article]:p-6",
    // Title and tempo
    "[&>article>div:first-child]:flex [&>article>div:first-child]:items-baseline [&>article>div:first-child]:justify-between [&>article>div:first-child]:gap-3",
    "[&_h3]:font-display [&_h3]:text-xl [&_h3]:leading-tight [&_h3]:text-white",
    "[&_h3+span]:shrink-0 [&_h3+span]:border [&_h3+span]:border-primary-500/30 [&_h3+span]:bg-primary-400/10 [&_h3+span]:px-2 [&_h3+span]:py-0.5 [&_h3+span]:font-mono [&_h3+span]:text-[11px] [&_h3+span]:font-bold [&_h3+span]:tracking-wide [&_h3+span]:text-primary-200",
    // The animal
    "[&_a]:flex [&_a]:w-fit [&_a]:items-center [&_a]:gap-3 [&_a]:text-[11px] [&_a]:font-semibold [&_a]:uppercase [&_a]:tracking-[0.14em] [&_a]:text-ink-400 [&_a]:underline-offset-4 [&_a]:transition-colors [&_a:hover]:text-primary-200 [&_a:hover>span+span]:underline",
    "[&_a>span:first-child]:h-10 [&_a>span:first-child]:w-10 [&_a>span:first-child]:shrink-0 [&_a>span:first-child]:overflow-hidden [&_a>span:first-child]:border [&_a>span:first-child]:border-line-300 [&_a>span:first-child]:bg-white/[0.04]",
    "[&_img]:h-full [&_img]:w-full [&_img]:object-contain [&_img]:p-1 [&_img]:transition [&_img]:duration-300 [&_a:hover_img]:scale-105",
    // What it asks, and why it helps
    "[&_a~div]:border-l-2 [&_a~div]:pl-4 [&_a+div]:border-primary-500/40 [&_a+div+div]:border-line-300",
    "[&_a~div>p:first-of-type]:text-[11px] [&_a~div>p:first-of-type]:font-semibold [&_a~div>p:first-of-type]:uppercase [&_a~div>p:first-of-type]:tracking-[0.14em] [&_a+div>p:first-of-type]:text-primary-300 [&_a+div+div>p:first-of-type]:text-ink-400",
    "[&_a~div>p+p]:mt-1.5 [&_a~div>p+p]:text-sm [&_a~div>p+p]:leading-6 [&_a+div>p+p]:text-ink-100 [&_a+div+div>p+p]:text-ink-200",
    // Minutes and difficulty
    "[&>article>p]:mt-auto [&>article>p]:flex [&>article>p]:flex-wrap [&>article>p]:items-center [&>article>p]:gap-x-4 [&>article>p]:gap-y-1 [&>article>p]:pt-1 [&>article>p]:text-xs [&>article>p]:text-ink-400",
    // The drawing before it arrives
    "[&_.still]:mb-4 [&_.still]:flex [&_.still]:w-full [&_.still]:max-w-[560px] [&_.still]:flex-col [&_.still>div]:aspect-video [&_.still>div]:[background:var(--trial-stage)]",
    "[&_.still>ol]:mt-3 [&_.still>ol]:flex [&_.still>ol]:flex-col [&_.still>ol]:gap-1.5 [&_.still_li]:flex [&_.still_li]:items-start [&_.still_li]:gap-2.5 [&_.still_li]:text-sm [&_.still_li]:font-medium [&_.still_li]:leading-5 [&_.still_li]:text-[rgb(var(--c-white)/0.5)] [&_.still_li:last-child]:font-bold [&_.still_li:last-child]:text-[rgb(var(--c-primary-text-400))]",
    "[&_.still_b]:mt-px [&_.still_b]:grid [&_.still_b]:h-[18px] [&_.still_b]:w-[18px] [&_.still_b]:shrink-0 [&_.still_b]:place-items-center [&_.still_b]:rounded-full [&_.still_b]:bg-[rgb(var(--c-white)/0.08)] [&_.still_b]:text-[10px] [&_.still_b]:font-black [&_.still_b]:tabular-nums [&_.still_b]:text-[rgb(var(--c-white)/0.45)] [&_.still_li:last-child>b]:bg-[rgb(var(--c-primary-400))] [&_.still_li:last-child>b]:text-[#07100B]"
].join(" ");

/**
 * The Trials of one hub page. Every word is in the HTML, the drawing's steps included; the drawings are read in one
 * request when the list comes near the screen, into a frame that already has their size.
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

    return (
        <div ref={list} onClick={openPlainLink} className={LOOKS} style={STAGE}>
            {cards.map((card) => (
                <article key={card.key}>
                    <div>
                        <h3>{card.title}</h3>
                        <span>{card.frequency}</span>
                    </div>
                    <a href={`/animals/${card.pageSlug ?? card.slug}`}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <span><img src={getSpeciesArtworkRoute(card.slug, 96)} alt="" loading="lazy" decoding="async" /></span>
                        <span>{card.animal}</span>
                    </a>
                    {/* What the Trial asks, then what it does for you. The animal's mechanism and rule stay on the species page. */}
                    <div>
                        {drawings?.[card.key]
                            ? <TrialMotion storyboard={drawings[card.key]} captions={card.steps} className="mb-4" />
                            : card.steps.length ? (
                                <figure className="still">
                                    <div />
                                    <ol>{card.steps.map((step, index) => <li key={`${index}-${step}`}><b>{index + 1}</b>{step}</li>)}</ol>
                                </figure>
                            ) : null}
                        <p>{words.theTrial}</p>
                        <p>{card.ask}</p>
                    </div>
                    {card.benefit ? (
                        <div>
                            <p>{words.whyItHelps}</p>
                            <p>{card.benefit}</p>
                        </div>
                    ) : null}
                    <p>{card.facts.map((fact) => <span key={fact}>{fact}</span>)}</p>
                </article>
            ))}
        </div>
    );
}
