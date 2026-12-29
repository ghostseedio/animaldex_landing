"use client";

import {usePlainLinks} from "@/app/[locale]/(composited)/locations/_components/use-plain-links";
import AnimalPowerIcon from "@/components/animal-detail/animal-powers/animal-power-icon";

/** What a lesson's card shows, and nothing else of the lesson: this is written into the page a second time. */
export type LessonCardRow = {
    slug: string;
    name: string;
    principle: string;
    line: string;
    uses: string[];
    /** The picture's address. */
    picture: string;
    alt: string;
    /** The Power's icon, as SVG. */
    icon?: string;
};

export type LessonCollectionRow = {
    key: string;
    title: string;
    description: string;
    lessons: LessonCardRow[];
};

/**
 * The looks of the 50 cards, said once on the list instead of on every element of every card, which was half the page.
 * The first card of a grid, and every ninth after it, is twice as wide.
 */
const LOOKS = [
    "[&_article]:overflow-hidden [&_article]:border [&_article]:border-white/10 [&_article]:bg-white/[0.035] [&_article]:transition [&_article]:duration-300 [&_article:hover]:-translate-y-1 [&_article:hover]:border-primary-400/35 [&_article:hover]:shadow-[0_20px_50px_rgba(0,0,0,0.3)] md:[&_article:nth-child(9n+1)]:col-span-2",
    // The picture, with the name laid over its foot
    "[&_article>a]:relative [&_article>a]:block [&_article>a]:overflow-hidden",
    "[&_article>a>div:first-child]:relative [&_article>a>div:first-child]:h-64 [&_article>a>div:first-child]:w-full [&_article>a>div:first-child]:overflow-hidden [&_article>a>div:first-child]:bg-surface-800/60 [&_article>a>div:first-child]:transition-transform [&_article>a>div:first-child]:duration-700 [&_article:hover>a>div:first-child]:scale-105 [&_article:nth-child(9n+1)>a>div:first-child]:h-72 md:[&_article:nth-child(9n+1)>a>div:first-child]:h-80",
    // The whole animal, sitting above the name
    "[&_img]:absolute [&_img]:inset-0 [&_img]:h-full [&_img]:w-full [&_img]:object-contain [&_img]:px-[8%] [&_img]:pb-24 [&_img]:pt-5 [&_article:nth-child(9n+1)_img]:pb-28",
    "[&_article>a>div+div]:absolute [&_article>a>div+div]:inset-0 [&_article>a>div+div]:flex [&_article>a>div+div]:flex-col [&_article>a>div+div]:justify-end [&_article>a>div+div]:bg-gradient-to-t [&_article>a>div+div]:from-black [&_article>a>div+div]:via-black/5 [&_article>a>div+div]:to-transparent [&_article>a>div+div]:p-5 md:[&_article>a>div+div]:p-6",
    "[&_article>a_p]:text-[0.68rem] [&_article>a_p]:font-bold [&_article>a_p]:uppercase [&_article>a_p]:tracking-[0.18em] [&_article>a_p]:text-primary-100",
    "[&_h3]:mt-2 [&_h3]:font-display [&_h3]:text-3xl [&_h3]:font-bold [&_h3]:leading-none [&_h3]:text-white [&_article:nth-child(9n+1)_h3]:text-4xl [&_article:nth-child(9n+1)_h3]:leading-none",
    // The words under it
    "[&_article>div]:flex [&_article>div]:min-h-[9.5rem] [&_article>div]:flex-col [&_article>div]:p-5",
    "[&_article>div>p]:line-clamp-2 [&_article>div>p]:text-sm [&_article>div>p]:leading-6 [&_article>div>p]:text-ink-200",
    "[&_article>div>div]:mt-4 [&_article>div>div]:flex [&_article>div>div]:gap-2 [&_article>div>div]:overflow-hidden [&_article>div_span]:shrink-0 [&_article>div_span]:rounded-full [&_article>div_span]:border [&_article>div_span]:border-white/10 [&_article>div_span]:px-2.5 [&_article>div_span]:py-1 [&_article>div_span]:text-xs [&_article>div_span]:text-ink-300",
    "[&_article>div>a]:mt-auto [&_article>div>a]:pt-4 [&_article>div>a]:text-sm [&_article>div>a]:font-bold [&_article>div>a]:text-primary-200 [&_article>div>a]:transition [&_article:hover>div>a]:translate-x-0.5"
].join(" ");

function LessonGrid({lessons, readLabel}: {lessons: LessonCardRow[]; readLabel: string}) {
    return (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
            {lessons.map((lesson) => (
                <article key={lesson.slug}>
                    <a className="theme-dark" href={`/animal-powers/${lesson.slug}`}>
                        <div>
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={lesson.picture} alt={lesson.alt} loading="lazy" decoding="async" />
                        </div>
                        <div>
                            <p><AnimalPowerIcon svg={lesson.icon ?? null} size="1.6em" gap="0.45em" />{lesson.principle}</p>
                            <h3>{lesson.name}</h3>
                        </div>
                    </a>
                    <div>
                        <p>{lesson.line}</p>
                        {lesson.uses.length ? <div>{lesson.uses.map((use) => <span key={use}>{use}</span>)}</div> : null}
                        <a href={`/animal-powers/${lesson.slug}`}>{`${readLabel} →`}</a>
                    </div>
                </article>
            ))}
        </div>
    );
}

/** The hub's collections. Plain links with one click handler; the lessons are in English in both languages. */
export default function LessonCollections({collections, readLabel}: {collections: LessonCollectionRow[]; readLabel: string}) {
    const openPlainLink = usePlainLinks();

    return (
        <div onClick={openPlainLink} className={`space-y-16 ${LOOKS}`}>
            {collections.map((collection) => collection.lessons.length ? (
                <section key={collection.key}>
                    <div className="mb-5 max-w-2xl">
                        <h2 className="font-display text-3xl font-bold tracking-tight text-white md:text-4xl">{collection.title}</h2>
                        <p className="mt-2 text-sm leading-6 text-ink-300 md:text-base">{collection.description}</p>
                    </div>
                    <LessonGrid lessons={collection.lessons} readLabel={readLabel} />
                </section>
            ) : null)}
        </div>
    );
}
