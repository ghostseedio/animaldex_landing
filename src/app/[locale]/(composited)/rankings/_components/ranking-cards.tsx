"use client";

import {Fragment, type ReactNode} from "react";
import {usePlainLinks} from "@/app/[locale]/(composited)/locations/_components/use-plain-links";
import {SUMMARY_ARROW} from "@/app/[locale]/(composited)/rankings/_components/summary-arrow";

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
    icon: string;
    principle: string;
    lesson: string;
    bestFor?: string;
    readLabel?: string;
};

/**
 * What the cards look like, said once on their list instead of on every element of every card: the animal's picture (a
 * link), and beside it its name and one line, which open what there is to read. Bound to the list's own articles,
 * because the app offer may stand between two of them.
 */
const CARDS = [
    "grid items-start gap-x-10",
    "[&>article]:grid [&>article]:grid-cols-[4rem_minmax(0,1fr)] [&>article]:gap-x-4 [&>article]:border-t [&>article]:border-white/10 [&>article]:py-3",
    "[&>article>a]:h-16 [&>article_img]:h-16 [&>article_img]:w-16 [&>article_img]:rounded-control [&>article_img]:bg-white/[0.06] [&>article_img]:object-contain [&>article_img]:p-1",
    SUMMARY_ARROW,
    "[&_summary]:flex [&_summary]:min-h-[4rem] [&_summary]:flex-col [&_summary]:justify-center [&_summary]:[padding-inline-end:2rem] after:[&_summary]:top-[1.625rem]",
    "[&_summary>:first-child]:font-sans [&_summary>:first-child]:text-[1.0625rem] [&_summary>:first-child]:font-semibold [&_summary>:first-child]:leading-6 [&_summary>:first-child]:text-white [&_summary>span]:text-[0.9375rem] [&_summary>span]:leading-5 [&_summary>span]:text-ink-300",
    "[&_details>p]:mt-2 [&_details>p]:max-w-[44rem] [&_details>p]:text-base [&_details>p]:leading-7 [&_details>p]:text-ink-200",
    "[&_details>a]:mt-2 [&_details>a]:inline-block [&_details>a]:py-1 [&_details>a]:font-semibold [&_details>a]:text-primary-200 [&_details>a]:underline [&_details>a]:underline-offset-4"
].join(" ");

type RankingEntryCardListProps = {
    cards: RankingEntryCardRow[];
    readLabel: string;
    /** The names' heading level: "h2" for cards with no title over them. */
    heading?: "h2" | "h3";
    className?: string;
    /** Stands right under the first card: the app offer. */
    afterFirst?: ReactNode;
};

export function RankingEntryCardList({cards, readLabel, heading: Name = "h3", className = "md:grid-cols-2", afterFirst}: RankingEntryCardListProps) {
    const openPlainLink = usePlainLinks();

    return (
        <div className={`${CARDS} ${className}`}>
            {cards.map((card, index) => (
                <Fragment key={`${card.rank}-${card.href}`}>
                    <article onClick={openPlainLink}>
                        <a href={card.href}>
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={card.icon} alt={`${card.name} AnimalDex icon`} width={64} height={64} loading="lazy" decoding="async" />
                        </a>
                        <details>
                            <summary><Name>{`#${card.rank} ${card.name}`}</Name><span>{card.metric}</span></summary>
                            <p>{card.reason}</p>
                            {card.summary ? <p>{card.summary}</p> : null}
                            <a href={card.href}>{readLabel}</a>
                        </details>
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
        <div onClick={openPlainLink} className={`${CARDS} mt-5 md:grid-cols-2`}>
            {cards.map((card) => (
                <article key={`${card.rank}-${card.slug}`}>
                    <a href={`/animals/${card.slug}`}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={card.icon} alt={card.name} width={64} height={64} loading="lazy" decoding="async" />
                    </a>
                    <details>
                        <summary><h3>{`#${card.rank} ${card.name}`}</h3><span>{`${principleLabel}: ${card.principle}`}</span></summary>
                        <p>{card.lesson}</p>
                        {card.bestFor ? <p>{`${bestForLabel}: ${card.bestFor}`}</p> : null}
                        {card.readLabel ? <a href={`/animal-powers/${card.lessonSlug ?? card.slug}`}>{card.readLabel}</a> : null}
                    </details>
                </article>
            ))}
        </div>
    );
}
