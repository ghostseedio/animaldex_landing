import {belugaWhale} from "@/data/lesson-breakdowns/beluga-whale";
import {chameleon} from "@/data/lesson-breakdowns/chameleon";
import {honeyBadger} from "@/data/lesson-breakdowns/honey-badger";
import {lion} from "@/data/lesson-breakdowns/lion";
import {orangutan} from "@/data/lesson-breakdowns/orangutan";
import {owl} from "@/data/lesson-breakdowns/owl";
import {polarBear} from "@/data/lesson-breakdowns/polar-bear";
import {snake} from "@/data/lesson-breakdowns/snake";
import {tiger} from "@/data/lesson-breakdowns/tiger";
import {treePangolin} from "@/data/lesson-breakdowns/tree-pangolin";
import type {LessonBreakdown} from "@/data/lesson-breakdowns/types";
import {wolf} from "@/data/lesson-breakdowns/wolf";
import {originalLessonSlug} from "@/lib/same-animal-pages";
import type {SourcedTable} from "@/lib/sourced-content";

export type {LessonBelief, LessonBreakdown, LessonFeature} from "@/data/lesson-breakdowns/types";

// Server only: a client component must not import this.

export const lessonBreakdowns: LessonBreakdown[] = [
    honeyBadger, snake, treePangolin, lion, polarBear, chameleon, owl, tiger, wolf, belugaWhale, orangutan
];

/** The sentence every breakdown carries, word for word. */
export const OWN_READING_SENTENCE = "This lesson is our own reading. It isn't an ancient teaching or a scientific finding.";

export function getLessonBreakdown(lessonSlug: string): LessonBreakdown | null {
    const slug = originalLessonSlug(lessonSlug);
    return lessonBreakdowns.find((entry) => entry.slug === slug) ?? null;
}

/** The breakdown whose beliefs stand in this blog article. */
export function getArticleBreakdown(articleSlug: string): LessonBreakdown | null {
    return lessonBreakdowns.find((entry) => entry.article?.slug === articleSlug) ?? null;
}

export function featureTable(data: LessonBreakdown): SourcedTable {
    return {
        id: "body-and-behaviour",
        title: "How its body and behaviour show it",
        intro: `${data.species} The second column is what has been reported about the animal. The third is AnimalDex's reading of it.`,
        columns: ["Feature", "What it does", "What it suggests to us"],
        rows: data.features.map((row) => ({cells: [row.feature, row.does, row.suggests], sources: row.sources}))
    };
}

export function beliefTable(data: LessonBreakdown): SourcedTable {
    return {
        id: "what-people-have-believed",
        title: data.article ? `What people have believed about the ${data.name}` : "What people have believed",
        columns: ["People", "Place", "When", "What was believed"],
        rows: data.beliefs.map((row) => ({cells: [row.people, row.place, row.period, row.belief], sources: row.sources})),
        note: data.notFound
    };
}
