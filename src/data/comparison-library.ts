/**
 * Every published comparison for the /comparisons hub, its later pages and the JSON file its search
 * box reads. Server only: it holds the whole comparison texts (a browser file must never import it).
 *
 * Hand-written pages come from src/data/challenges.ts, generated pairs from the build-time snapshot
 * (yarn refresh:published-seo), so nothing here reads the database.
 */

import {challengeEntries, type ChallengeEntry} from "@/data/challenges";
import {getSpeciesBySlug} from "@/data/species";
import {listSnapshotComparisons} from "@/lib/published-seo-page-data";
import {currentAddress} from "@/lib/current-address";
import {originalAnimalSlug} from "@/lib/same-animal-pages";
import {
    comparisonPairTitle,
    QUICK_CATEGORIES,
    type ComparisonCard,
    type ComparisonLibraryFile,
    type ComparisonLibraryRow,
    type QuickCategory
} from "@/lib/comparison-directory";

const IMAGE_BASE = "https://wwhsdzpczekgdlobwaej.supabase.co/storage/v1/object/public/animals/";

/** The pairs people know best, in this order at the top of the library. */
export const POPULAR_COMPARISON_SLUGS = [
    "tiger-vs-lion",
    "komodo-dragon-vs-king-cobra",
    "wolf-vs-hyena",
    "lion-vs-hyena",
    "crocodile-vs-shark",
    "gorilla-vs-tiger"
];

/** The two names a comparison shows: the catalog's, else the ones it was written with. */
export function comparisonAnimalNames(entry: ChallengeEntry): [string, string] {
    return [
        getSpeciesBySlug(entry.animalASlug)?.name || entry.animalADisplayName || entry.animalASlug.replace(/-/g, " "),
        getSpeciesBySlug(entry.animalBSlug)?.name || entry.animalBDisplayName || entry.animalBSlug.replace(/-/g, " ")
    ];
}

function popularityScore(entry: ChallengeEntry) {
    const place = POPULAR_COMPARISON_SLUGS.indexOf(entry.slug);
    const wellKnown = place === -1 ? 0 : (POPULAR_COMPARISON_SLUGS.length - place) * 100;
    return wellKnown + (entry.relatedChallengeSlugs?.length || 0) * 5 + entry.searchIntents.length;
}

let published: ChallengeEntry[] | null = null;

/** Every published comparison once, in the hub's order. The same in every language, so page 7 holds the same pairs in both. */
export function getPublishedComparisons(): ChallengeEntry[] {
    if (published) return published;
    const local = new Set(challengeEntries.map((entry) => entry.slug));
    published = [...challengeEntries, ...listSnapshotComparisons().filter((entry) => !local.has(entry.slug))]
        .map((entry) => ({entry, score: popularityScore(entry), title: comparisonPairTitle("{animalA} and {animalB}", ...comparisonAnimalNames(entry))}))
        .sort((left, right) => right.score - left.score || left.title.localeCompare(right.title))
        .map(({entry}) => entry);
    return published;
}

let byAnimal: Map<string, ChallengeEntry[]> | null = null;

/** The published comparisons an animal is in, best known first. An animal with two pages has those of both. */
export function getComparisonsOfAnimal(slug: string): readonly ChallengeEntry[] {
    if (!byAnimal) {
        byAnimal = new Map();
        for (const entry of getPublishedComparisons()) {
            for (const animal of new Set([entry.animalASlug, entry.animalBSlug].map(originalAnimalSlug))) {
                byAnimal.set(animal, [...byAnimal.get(animal) ?? [], entry]);
            }
        }
    }
    return byAnimal.get(originalAnimalSlug(slug)) ?? [];
}

/**
 * The published comparison of two animals, whatever its own address: a comparison keeps the one it was published under when
 * an animal's page gets another, so an address made of the two animals of today need not be it.
 */
export function publishedComparisonOf(animalA: string, animalB: string, type: ChallengeEntry["comparisonType"]): ChallengeEntry | null {
    const known = (slug: string) => originalAnimalSlug(currentAddress(slug));
    const [a, b] = [known(animalA), known(animalB)];
    return getComparisonsOfAnimal(a).find((entry) => entry.comparisonType === type
        && a !== b && [entry.animalASlug, entry.animalBSlug].map(known).includes(b)) ?? null;
}

/** The animal a comparison sets beside this one: its slug and name. */
export function otherAnimalOf(entry: ChallengeEntry, slug: string): {slug: string; name: string} {
    const [nameA, nameB] = comparisonAnimalNames(entry);
    return originalAnimalSlug(entry.animalASlug) === originalAnimalSlug(slug)
        ? {slug: entry.animalBSlug, name: nameB}
        : {slug: entry.animalASlug, name: nameA};
}

/** One entry as the grid's card. `pairTitle` is the page's "{animalA} and {animalB}". */
export function toComparisonCard(entry: ChallengeEntry, pairTitle: string): ComparisonCard {
    return {
        slug: entry.slug,
        title: comparisonPairTitle(pairTitle, ...comparisonAnimalNames(entry)),
        comparisonType: entry.comparisonType,
        image: entry.featuredImage.src,
        statLabels: entry.statCategories.slice(0, 3).map((stat) => stat.label)
    };
}

/** [slug, name] of every animal in a published comparison, by slug. */
export function comparisonAnimals(entries: readonly ChallengeEntry[]): Array<[slug: string, name: string]> {
    const names = new Map<string, string>();
    for (const entry of entries) {
        const [nameA, nameB] = comparisonAnimalNames(entry);
        if (!names.has(entry.animalASlug)) names.set(entry.animalASlug, nameA);
        if (!names.has(entry.animalBSlug)) names.set(entry.animalBSlug, nameB);
    }
    return Array.from(names).sort((left, right) => left[0].localeCompare(right[0]));
}

function quickFilterText(entry: ChallengeEntry) {
    const species = entry.speciesSlugs.map((slug) => getSpeciesBySlug(slug));
    return [
        entry.title,
        entry.description,
        entry.quickVerdict,
        entry.slug,
        ...entry.searchIntents,
        ...entry.statCategories.flatMap((stat) => [stat.key, stat.label, stat.takeaway]),
        ...species.flatMap((animal) => animal ? [animal.name, animal.analysis.category, animal.analysis.habitat, animal.analysis.nativeRange] : [])
    ].join(" ").toLowerCase();
}

export function comparisonQuickCategories(entry: ChallengeEntry): QuickCategory[] {
    const species = entry.speciesSlugs.map((slug) => getSpeciesBySlug(slug)).filter(Boolean);
    const categories = species.map((animal) => animal?.analysis.category.toLowerCase() || "").join(" ");
    const habitats = species.map((animal) => `${animal?.analysis.habitat || ""} ${animal?.analysis.nativeRange || ""}`.toLowerCase()).join(" ");
    const text = quickFilterText(entry);
    const matches: Record<Exclude<QuickCategory, "popular">, boolean> = {
        predators: /predator|carnivore|hunter|ambush|apex|bird of prey/.test(text),
        reptiles: categories.includes("reptile"),
        mammals: categories.includes("mammal"),
        birds: categories.includes("bird"),
        marine: /marine|ocean|sea|reef|coast|estuary|saltwater/.test(`${categories} ${habitats}`),
        venomous: /venom|cobra|viper|scorpion|spider/.test(text),
        fastest: entry.comparisonType === "speed" || /speed|fast|acceleration|sprint/.test(text),
        defence: entry.comparisonType === "durability" || /defen|armor|armour|shell|durability|protection/.test(text),
        strength: entry.comparisonType === "strength" || /strength|power|force|grappl|bite/.test(text)
    };
    return QUICK_CATEGORIES.filter((key) => key !== "popular" && matches[key]);
}

/**
 * The phrases a search can match that the row does not already carry. A phrase inside a longer one is
 * dropped: "tiger vs lion" is found in "tiger vs lion: who would win in a fight?".
 */
function extraSearchWords(entry: ChallengeEntry, names: [string, string]) {
    const carried = [entry.slug, `${names[0]} ${names[1]} ${names[0]} ${names[1]}`.toLowerCase()];
    // The names it was written with, side by side: "addax lesser egyptian jerboa" finds Addax and Jerboa.
    const writtenNames = [entry.animalADisplayName, entry.animalBDisplayName].filter(Boolean).join(" ");
    const phrases = Array.from(new Set(
        [entry.title, writtenNames, ...entry.searchIntents]
            .filter(Boolean)
            .map((phrase) => phrase.toLowerCase())
    ));
    return phrases
        .filter((phrase) => !carried.some((text) => text.includes(phrase)) && !phrases.some((other) => other !== phrase && other.includes(phrase)))
        .join(" ");
}

/** Each distinct value once, and where it stands. */
function indexed(values: readonly string[]) {
    const list = Array.from(new Set(values));
    const positions = new Map(list.map((value, index) => [value, index]));
    return {list, at: (value: string) => positions.get(value) as number};
}

/** What /api/comparisons/library answers: every card and its search words, as short lists. */
export function comparisonLibraryFile(entries: readonly ChallengeEntry[] = getPublishedComparisons()): ComparisonLibraryFile {
    const animals = comparisonAnimals(entries);
    const animalAt = new Map(animals.map(([slug], index) => [slug, index]));
    const types = indexed(entries.map((entry) => entry.comparisonType));
    const stats = indexed(entries.flatMap((entry) => entry.statCategories.map((stat) => stat.label)));
    const dateOf = (entry: ChallengeEntry) => entry.updatedAt || entry.publishedAt;
    const dates = indexed(entries.map(dateOf).sort((left, right) => left.localeCompare(right)));

    return {
        imageBase: IMAGE_BASE,
        animals,
        types: types.list,
        stats: stats.list,
        quick: [...QUICK_CATEGORIES],
        cards: entries.map((entry) => {
            const row: ComparisonLibraryRow = [
                entry.slug,
                animalAt.get(entry.animalASlug) as number,
                animalAt.get(entry.animalBSlug) as number,
                types.at(entry.comparisonType),
                entry.statCategories.map((stat) => stats.at(stat.label)),
                comparisonQuickCategories(entry).reduce((bits, key) => bits | (1 << QUICK_CATEGORIES.indexOf(key)), 0),
                dates.at(dateOf(entry)),
                extraSearchWords(entry, comparisonAnimalNames(entry))
            ];
            const image = entry.featuredImage.src.replace(IMAGE_BASE, "");
            if (image !== `comparisons/${entry.slug}.webp`) row.push(image);
            return row;
        })
    };
}
