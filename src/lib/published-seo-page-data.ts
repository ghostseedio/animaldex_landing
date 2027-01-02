import type {ChallengeEntry} from "@/data/challenges";
import type {SpeciesBehaviorLesson} from "@/data/species-behavior-lessons";
import type {SpeciesEntry} from "@/data/species";
import animalSnapshot from "@/data/published-seo-animal-pages.json";
import lessonSnapshot from "@/data/published-seo-lesson-pages.json";
import comparisonSnapshot from "@/data/published-seo-comparison-pages.json";
import publishedSeoSlugs from "@/data/published-seo-slugs.json";
import closedSeoNamespaceSlugs from "@/data/closed-seo-namespace-slugs.json";
import {withReadableRangeText} from "@/data/native-range";
import {OUTDATED_NUMBER_TEXTS} from "@/data/outdated-number-texts";
import {repairedFieldGuide, withCatalogueAnimalFacts} from "@/lib/catalogue-animal-facts";
import {withExactRange} from "@/lib/exact-animal-ranges";
import {besidesLesson} from "@/lib/lesson-lines";
import {readableTraits} from "@/lib/species-field-guide";

type SnapshotFile<T> = {
    generatedAt: string;
    source: string;
    note: string;
    entries: T[];
};

const animalPages = animalSnapshot as SnapshotFile<SpeciesEntry>;
const lessonPages = lessonSnapshot as SnapshotFile<SpeciesBehaviorLesson>;

const snapshotAnimalsBySlug = new Map(
    animalPages.entries.map(withCatalogueAnimalFacts).map((entry) => [entry.slug, withExactRange({
        ...entry,
        analysis: withReadableRangeText({...entry.analysis, identification: readableTraits(entry.analysis.identification)}),
        premiumDetails: {...entry.premiumDetails, behaviorTraits: readableTraits(entry.premiumDetails.behaviorTraits)},
        ...(entry.databaseSource ? {databaseSource: {...entry.databaseSource, fieldGuide: repairedFieldGuide(entry.databaseSource.fieldGuide)}} : {})
    })] as const)
);
const snapshotLessonsBySlug = new Map(
    lessonPages.entries.map((entry) => [entry.slug, {...entry, principleExpression: besidesLesson(entry.principleExpression, entry.coreLesson)}] as const)
);
/**
 * A pair of two entries for the same animal (Kirk's dik-dik): its text could only call them "Animal A" and "Animal B".
 * It says that A is the bigger and B the more careful one.
 */
function withReadableSides(entry: ChallengeEntry): ChallengeEntry {
    if (entry.slug !== "dik-dik-1637-vs-kirks-dik-dik") return entry;
    const names = {A: "bigger dik-dik", B: "smaller dik-dik"};
    return JSON.parse(JSON.stringify(entry)
        .replace("Would Kirk's dik-dik A beat Kirk's dik-dik B?", "Would the bigger Kirk's dik-dik beat the smaller one?")
        .replace(" and a little rarer in the data, which helps", ", which helps")
        .replace("Animal A, the bigger, faster", "the bigger, faster")
        .replace("Animal A wins: it is larger, faster", "Animal A wins: it is also faster")
        .replace("Animal A is larger, faster", "Animal A is also faster")
        .replace(/(^|"|[.!?] )?Animal ([AB])\b/g, (_, start: string | undefined, side: "A" | "B") => `${start ? `${start}The` : "the"} ${names[side]}`));
}

function withCurrentNumbers(entry: ChallengeEntry): ChallengeEntry {
    const texts = OUTDATED_NUMBER_TEXTS[entry.slug];
    return texts ? JSON.parse(texts.reduce((all, [saved, shown]) => all.replaceAll(saved, shown), JSON.stringify(entry))) : entry;
}

const comparisonPages: SnapshotFile<ChallengeEntry> = {
    ...(comparisonSnapshot as SnapshotFile<ChallengeEntry>),
    entries: (comparisonSnapshot as SnapshotFile<ChallengeEntry>).entries.map(withReadableSides).map(withCurrentNumbers)
};
const snapshotComparisonsBySlug = new Map(
    comparisonPages.entries.map((entry) => [entry.slug, entry] as const)
);

export function getSnapshotSpeciesBySlug(slug: string) {
    const normalized = slug.trim().toLowerCase();
    return snapshotAnimalsBySlug.get(normalized) ?? null;
}

/** Every database catalog species in the published snapshot (not the hand-coded ones). */
export function listSnapshotSpecies() {
    return Array.from(snapshotAnimalsBySlug.values());
}

export function getSnapshotLessonBySlug(slug: string) {
    const normalized = slug.trim().toLowerCase();
    return snapshotLessonsBySlug.get(normalized) ?? null;
}

export function listSnapshotAnimalSlugs() {
    return animalPages.entries.map((entry) => entry.slug);
}

export function listSnapshotLessonSlugs() {
    return lessonPages.entries.map((entry) => entry.slug);
}

export function getPublishedEnglishAnimalStaticParams() {
    return publishedSeoSlugs.animals.map((slug) => ({locale: "en", slug}));
}

export function getPublishedEnglishLessonStaticParams() {
    return publishedSeoSlugs.lessons.map((slug) => ({locale: "en", slug}));
}

export function getSnapshotComparisonBySlug(slug: string) {
    const normalized = slug.trim().toLowerCase();
    return snapshotComparisonsBySlug.get(normalized) ?? null;
}

/** Published DB comparisons (generated pairs promoted by the last snapshot refresh). */
export function listSnapshotComparisons(): ChallengeEntry[] {
    return comparisonPages.entries;
}

export function getPublishedEnglishComparisonStaticParams() {
    const slugs = (closedSeoNamespaceSlugs.comparisons ?? []);
    return slugs.map((slug) => ({locale: "en", slug}));
}

export function getPublishedSeoSnapshotMeta() {
    return {
        animals: {
            generatedAt: animalPages.generatedAt,
            source: animalPages.source,
            count: animalPages.entries.length
        },
        lessons: {
            generatedAt: lessonPages.generatedAt,
            source: lessonPages.source,
            count: lessonPages.entries.length
        },
        comparisons: {
            generatedAt: comparisonPages.generatedAt,
            source: comparisonPages.source,
            count: comparisonPages.entries.length
        }
    };
}
