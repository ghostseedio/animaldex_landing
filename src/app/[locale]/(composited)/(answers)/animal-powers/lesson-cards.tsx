"use client";

import {usePlainLinks} from "@/app/[locale]/(composited)/locations/_components/use-plain-links";
import AnimalPowerIcon from "@/components/animal-detail/animal-powers/animal-power-icon";

/** What a lesson's row shows, and nothing else of the lesson: this is written into the page a second time. */
export type LessonCardRow = {
    slug: string;
    name: string;
    principle: string;
    line: string;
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

/** The hub's collections: rows with the animal's picture. Plain links with one click handler; the lessons are in English in both languages. */
export default function LessonCollections({collections}: {collections: LessonCollectionRow[]}) {
    const openPlainLink = usePlainLinks();

    return (
        <div onClick={openPlainLink} className="flex flex-col gap-12 md:gap-16">
            {collections.map((collection) => collection.lessons.length ? (
                <section key={collection.key}>
                    <h2 className="part-title">{collection.title}</h2>
                    {collection.description ? <p className="part-intro">{collection.description}</p> : null}
                    <ul className="picks mt-4">
                        {collection.lessons.map((lesson) => (
                            <li key={lesson.slug}>
                                <a href={`/animal-powers/${lesson.slug}`}>
                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                    <img src={lesson.picture} alt={lesson.alt} width={64} height={64} loading="lazy" decoding="async" />
                                    <div>
                                        <h3>{lesson.name}</h3>
                                        <p><AnimalPowerIcon svg={lesson.icon ?? null} />{lesson.principle}</p>
                                        <p>{lesson.line}</p>
                                    </div>
                                </a>
                            </li>
                        ))}
                    </ul>
                </section>
            ) : null)}
        </div>
    );
}
