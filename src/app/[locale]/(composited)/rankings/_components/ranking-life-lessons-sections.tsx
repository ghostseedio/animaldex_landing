import Link from "@/app/[locale]/_components/link";
import {RankingLessonCardList, type RankingLessonCardRow} from "@/app/[locale]/(composited)/rankings/_components/ranking-cards";
import type {RankingLifeLessons} from "@/data/ranking-life-lessons";

type RankingWhySectionProps = {
    lessons: RankingLifeLessons;
};

/** "Why do animals need to be strong?" — the biology behind the ranked trait. */
export function RankingWhySection({lessons}: RankingWhySectionProps) {
    if (lessons.why.length === 0) {
        return null;
    }

    return (
        <section className="rounded-lg border border-line-300 bg-surface-900/75 p-5 md:p-6">
            <h2 className="font-display text-3xl font-bold text-white md:text-4xl">{lessons.whyTitle}</h2>
            <div className="mt-4 flex max-w-4xl flex-col gap-4">
                {lessons.why.map((paragraph) => (
                    <p key={paragraph} className="text-base leading-7 text-ink-200 md:text-lg">
                        {paragraph}
                    </p>
                ))}
            </div>
        </section>
    );
}

type RankingApplyCard = {
    title: string;
    body: string;
    species?: {slug: string; name: string};
};

type RankingApplySectionProps = {
    title: string;
    intro: string;
    cards: RankingApplyCard[];
    meetAnimalLabel: (animalName: string) => string;
};

/** "How to copy the strongest animals' strengths in your life" — practical cards. */
export function RankingApplySection({title, intro, cards, meetAnimalLabel}: RankingApplySectionProps) {
    if (cards.length === 0) {
        return null;
    }

    return (
        <section className="flex flex-col gap-4">
            <div className="flex flex-col gap-2">
                <h2 className="font-display text-3xl font-bold text-white md:text-4xl">{title}</h2>
                <p className="max-w-4xl text-base leading-7 text-ink-300 md:text-lg">{intro}</p>
            </div>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                {cards.map((card) => (
                    <article key={card.title} className="flex flex-col gap-3 rounded-lg border border-line-300 bg-surface-900/75 p-5">
                        <h3 className="font-display text-2xl font-bold leading-tight text-white">{card.title}</h3>
                        <p className="text-base leading-7 text-ink-200">{card.body}</p>
                        {card.species ? (
                            <Link
                                href={`/animals/${card.species.slug}`}
                                className="mt-auto w-fit text-sm font-semibold text-primary-200 transition-colors hover:text-primary-100"
                                underline
                            >
                                {meetAnimalLabel(card.species.name)}
                            </Link>
                        ) : null}
                    </article>
                ))}
            </div>
        </section>
    );
}

type RankingTopTeachSectionProps = {
    title: string;
    description: string;
    principleLabel: string;
    bestForLabel: string;
    items: RankingLessonCardRow[];
};

/** Data-driven: each top-10 animal's AnimalDex principle and core lesson. */
export function RankingTopTeachSection({title, description, principleLabel, bestForLabel, items}: RankingTopTeachSectionProps) {
    if (items.length === 0) {
        return null;
    }

    return (
        <section className="rounded-lg border border-line-300 bg-surface-900/75 p-5 md:p-6">
            <h2 className="font-display text-3xl font-bold text-white md:text-4xl">{title}</h2>
            <p className="mt-3 max-w-4xl text-base leading-7 text-ink-300 md:text-lg">{description}</p>
            <RankingLessonCardList cards={items} principleLabel={principleLabel} bestForLabel={bestForLabel} />
        </section>
    );
}
