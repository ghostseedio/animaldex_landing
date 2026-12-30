import Link from "@/app/[locale]/_components/link";
import {RankingLessonCardList, type RankingLessonCardRow} from "@/app/[locale]/(composited)/rankings/_components/ranking-cards";
import type {RankingLifeLessons} from "@/data/ranking-life-lessons";

type RankingWhySectionProps = {
    lessons: RankingLifeLessons;
};

/** "Why do animals need to be strong?": the biology behind the ranked trait, a fold for the page's list of folds. */
export function RankingWhySection({lessons}: RankingWhySectionProps) {
    if (lessons.why.length === 0) {
        return null;
    }

    return (
        <details className="fold">
            <summary><h2>{lessons.whyTitle}</h2></summary>
            <div className="flex flex-col gap-4">
                {lessons.why.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
            </div>
        </details>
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

/** "How to copy the strongest animals' strengths in your life": one fold for each thing to try. */
export function RankingApplySection({title, intro, cards, meetAnimalLabel}: RankingApplySectionProps) {
    if (cards.length === 0) {
        return null;
    }

    return (
        <section className="max-w-3xl">
            <h2 className="part-title">{title}</h2>
            <p className="part-intro">{intro}</p>
            <div className="mt-5 border-t border-white/10">
                {cards.map((card) => (
                    <details key={card.title} className="fold">
                        <summary><h3>{card.title}</h3></summary>
                        <div>
                            <p>{card.body}</p>
                            {card.species ? (
                                <Link href={`/animals/${card.species.slug}`} className="link mt-3 inline-block">{meetAnimalLabel(card.species.name)}</Link>
                            ) : null}
                        </div>
                    </details>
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
        <section>
            <h2 className="part-title">{title}</h2>
            <p className="part-intro">{description}</p>
            <RankingLessonCardList cards={items} principleLabel={principleLabel} bestForLabel={bestForLabel} />
        </section>
    );
}
