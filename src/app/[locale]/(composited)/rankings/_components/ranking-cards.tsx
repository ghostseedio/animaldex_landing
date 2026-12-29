"use client";

import {Fragment, type ReactNode} from "react";
import {usePlainLinks} from "@/app/[locale]/(composited)/locations/_components/use-plain-links";

/** An animal of a list up close. Only its texts: what a client component is given stands in the page a second time. */
export type RankingEntryCardRow = {
    rank: number;
    name: string;
    metric: string;
    reason: string;
    summary: string;
    href: string;
    icon: string;
};

/** What an animal of a list teaches: its principle, the lesson, what it is good for and the name of its lesson page. */
export type RankingLessonCardRow = {
    rank: number;
    name: string;
    slug: string;
    /** Its lesson, where that is not at the animal's own slug: the grizzly bear has one, but shares the brown bear's page. */
    lessonSlug?: string;
    principle: string;
    lesson: string;
    bestFor?: string;
    readLabel?: string;
};

// The looks of the cards, said once on their list instead of on every element of every card. They are bound to the
// list's own articles, because the app offer may stand between two of them.

/** A card's column, the name in it, and its last link with the line that grows under it (as `underline` on Link). */
const CARD = [
    "[&>article]:flex [&>article]:flex-col [&>article]:border",
    "[&>article_h3]:font-display [&>article_h3]:font-bold [&>article_h3]:leading-tight [&>article_h3]:text-white [&>article_h3>a]:transition-colors [&>article_h3>a:hover]:text-primary-100",
    "[&>article>a]:mt-auto [&>article>a]:w-fit [&>article>a]:text-sm [&>article>a]:font-semibold [&>article>a]:text-primary-200 [&>article>a]:transition-colors [&>article>a:hover]:text-primary-100",
    "after:[&>article>a]:mt-1 after:[&>article>a]:block after:[&>article>a]:h-1 after:[&>article>a]:scale-x-0 after:[&>article>a]:rounded-full after:[&>article>a]:bg-primary-200 after:[&>article>a]:transition-transform after:[&>article>a]:duration-300 after:[&>article>a]:ease-in-out after:[&>article>a]:content-[''] after:[&>article>a:hover]:scale-x-100",
    // The rank
    "[&>article_b]:rounded-md [&>article_b]:border [&>article_b]:border-primary-500/30 [&>article_b]:bg-primary-500/10 [&>article_b]:text-xs [&>article_b]:font-semibold [&>article_b]:uppercase [&>article_b]:tracking-[0.16em] [&>article_b]:text-primary-200"
].join(" ");

const ENTRY_CARD = [
    CARD,
    "[&>article]:gap-4 [&>article]:rounded-lg [&>article]:border-line-300 [&>article]:bg-surface-900/75 [&>article]:p-5",
    // The picture beside the rank, the number and the name
    "[&>article>div]:flex [&>article>div]:items-start [&>article>div]:gap-4 [&>article>div>div]:min-w-0 [&>article>div>div]:flex-1",
    "[&>article>div>a]:grid [&>article>div>a]:h-16 [&>article>div>a]:w-16 [&>article>div>a]:shrink-0 [&>article>div>a]:place-items-center [&>article>div>a]:overflow-hidden [&>article>div>a]:rounded-2xl [&>article>div>a]:border [&>article>div>a]:border-line-300 [&>article>div>a]:bg-canvas-950/70 [&>article>div>a]:p-2 [&>article>div>a]:transition-colors [&>article>div>a:hover]:border-primary-400/60",
    "[&>article_img]:h-full [&>article_img]:w-full [&>article_img]:object-contain [&>article_h3]:mt-3 [&>article_h3]:text-2xl",
    "[&>article>div_p]:flex [&>article>div_p]:flex-wrap [&>article>div_p]:items-center [&>article>div_p]:gap-2 [&>article_b]:px-3 [&>article_b]:py-1",
    "[&>article_b+span]:rounded-md [&>article_b+span]:border [&>article_b+span]:border-line-400 [&>article_b+span]:px-3 [&>article_b+span]:py-1 [&>article_b+span]:text-xs [&>article_b+span]:text-ink-200",
    // Why it stands there, and what it is
    "[&>article>p]:text-base [&>article>p]:leading-7 [&>article>p]:text-ink-200 [&>article>p+p]:text-sm [&>article>p+p]:leading-6 [&>article>p+p]:text-ink-300"
].join(" ");

const LESSON_CARD = [
    "mt-5 grid gap-3 md:grid-cols-2",
    CARD,
    "[&>article]:gap-2 [&>article]:rounded-md [&>article]:border-line-400 [&>article]:bg-canvas-900/40 [&>article]:p-4",
    "[&>article>div]:flex [&>article>div]:flex-wrap [&>article>div]:items-center [&>article>div]:gap-2 [&>article_b]:px-2.5 [&>article_b]:py-0.5 [&>article_h3]:text-xl",
    // The principle, the lesson, what it is good for
    "[&>article>p]:text-sm [&>article>p]:leading-6 [&>article>p]:text-ink-300 [&>article>div+p+p]:text-base [&>article>div+p+p]:leading-7 [&>article>div+p+p]:text-ink-200",
    "[&_strong]:font-semibold [&_strong]:text-ink-200 [&>article>div+p>span]:text-ink-100 [&>article>div+p>strong]:uppercase [&>article>div+p>strong]:tracking-[0.14em] [&>article>div+p>strong]:text-primary-200"
].join(" ");

type RankingEntryCardListProps = {
    cards: RankingEntryCardRow[];
    readLabel: string;
    className?: string;
    /** Stands right under the first card: the app offer. */
    afterFirst?: ReactNode;
};

export function RankingEntryCardList({cards, readLabel, className = "grid grid-cols-1 gap-4 md:grid-cols-2", afterFirst}: RankingEntryCardListProps) {
    const openPlainLink = usePlainLinks();

    return (
        <div className={`${className} ${ENTRY_CARD}`}>
            {cards.map((card, index) => (
                <Fragment key={`${card.rank}-${card.href}`}>
                    <article onClick={openPlainLink}>
                        <div>
                            <a href={card.href} aria-label={card.name}>
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img src={card.icon} alt={`${card.name} AnimalDex icon`} width={96} height={96} loading="lazy" decoding="async" />
                            </a>
                            <div>
                                <p><b>{`#${card.rank}`}</b><span>{card.metric}</span></p>
                                <h3><a href={card.href}>{card.name}</a></h3>
                            </div>
                        </div>
                        <p>{card.reason}</p>
                        <p>{card.summary}</p>
                        <a href={card.href}>{readLabel}</a>
                    </article>
                    {index === 0 ? afterFirst : null}
                </Fragment>
            ))}
        </div>
    );
}

export function RankingLessonCardList({cards, principleLabel, bestForLabel}: {cards: RankingLessonCardRow[]; principleLabel: string; bestForLabel: string}) {
    const openPlainLink = usePlainLinks();

    return (
        <div onClick={openPlainLink} className={LESSON_CARD}>
            {cards.map((card) => (
                <article key={`${card.rank}-${card.slug}`}>
                    <div>
                        <b>{`#${card.rank}`}</b>
                        <h3><a href={`/animals/${card.slug}`}>{card.name}</a></h3>
                    </div>
                    <p><strong>{`${principleLabel}:`}</strong> <span>{card.principle}</span></p>
                    <p>{card.lesson}</p>
                    {card.bestFor ? <p><strong>{`${bestForLabel}:`}</strong>{` ${card.bestFor}`}</p> : null}
                    {card.readLabel ? <a href={`/animal-powers/${card.lessonSlug ?? card.slug}`}>{card.readLabel}</a> : null}
                </article>
            ))}
        </div>
    );
}
