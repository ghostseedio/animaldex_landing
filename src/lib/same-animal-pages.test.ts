import assert from "node:assert/strict";
import {createRequire} from "node:module";
import test from "node:test";
import {getBlogPostsForSpecies} from "@/data/blog";
import closedSlugs from "@/data/closed-seo-namespace-slugs.json";
import {locationPages} from "@/data/locations";
import {getPlaceAnimals, placesWithAnimals} from "@/data/place-animals";
import {getPlaceSightings, placesWithSightings} from "@/data/place-sightings";
import publishedSlugs from "@/data/published-seo-slugs.json";
import {getRelatedSpecies, NEIGHBOURS_BY_HAND} from "@/data/species";
import {getBehaviorLessonBySlug, resolveSpeciesBehaviorProfileForPage} from "@/data/species-behavior-lessons";
import {getAnimalPageCards} from "@/lib/animal-page-cards";
import {parseComparisonSlug} from "@/lib/comparison-slug";
import {animalCatalogue, catalogueAnimal} from "@/lib/machine-copies/catalogue";
import {getNextPublishedLessonSlug} from "@/lib/published-seo-slugs";
import {qualityPageSlug} from "@/lib/quality-pages";
import {originalAddress, originalAnimalSlug, originalLessonSlug, SAME_ANIMAL_PAGES} from "@/lib/same-animal-pages";
import {isSpeciesPageIndexable} from "@/lib/species-indexability";
import {getPublishedSpeciesForContent} from "@/lib/static-species-overlay";

const load = createRequire(import.meta.url);
load.cache[load.resolve("server-only")] = {id: "server-only", loaded: true, exports: {}} as unknown as NodeModule;

const animals = publishedSlugs.animals as string[];
const page = (slug: string) => {
    const entry = getPublishedSpeciesForContent(slug);
    assert.ok(entry, `${slug} has no page`);
    return entry;
};

test("both pages of a pair exist, are about one species, and the original may be indexed", () => {
    for (const [double, original] of Object.entries(SAME_ANIMAL_PAGES)) {
        assert.ok(animals.includes(double) && animals.includes(original), `${double} and ${original} are both published`);
        const [one, other] = [page(double), page(original)];
        assert.equal(one.analysis.scientificName.toLowerCase(), other.analysis.scientificName.toLowerCase(), double);
        assert.ok(isSpeciesPageIndexable(other, original), `${original} is the original and must be indexable`);
        assert.equal(originalAnimalSlug(original), original, `${original} is not itself a second page`);
        assert.equal(originalLessonSlug(double), original);
    }
});

test("both pages of a pair teach one lesson", async () => {
    for (const [double, original] of Object.entries(SAME_ANIMAL_PAGES)) {
        const [one, other] = [double, original].map((slug) => resolveSpeciesBehaviorProfileForPage(slug));
        assert.deepEqual([one?.principle, one?.coreLesson, one?.motto, one?.bestFor], [other?.principle, other?.coreLesson, other?.motto, other?.bestFor], double);
        const [page, originalPage] = await Promise.all([double, original].map((slug) => getBehaviorLessonBySlug(slug)));
        assert.deepEqual([page?.principleName, page?.biologicalBasis], [originalPage?.principleName, originalPage?.biologicalBasis], double);
    }
});

test("no other two animals share a name: a new pair belongs in SAME_ANIMAL_PAGES", () => {
    const names = new Map<string, string[]>();
    for (const slug of animals) {
        if (originalAnimalSlug(slug) !== slug) continue;
        const name = page(slug).name.toLowerCase();
        names.set(name, [...(names.get(name) ?? []), slug]);
    }
    assert.deepEqual(Array.from(names.values()).filter((slugs) => slugs.length > 1), []);
});

test("the lists of all animals name each one once, under its original page", () => {
    const listed = animalCatalogue().map((animal) => animal.slug);
    assert.equal(new Set(listed).size, listed.length);
    assert.deepEqual(listed.filter((slug) => originalAnimalSlug(slug) !== slug), []);
    assert.equal(listed.length, animals.length - animals.filter((slug) => originalAnimalSlug(slug) !== slug).length);
    assert.equal(catalogueAnimal("pallas-cat")?.slug, "pallass-cat");
});

test("the places an animal lives in are kept under its original page, which would be empty of them otherwise", () => {
    const named = [
        ...placesWithAnimals.flatMap((place) => (getPlaceAnimals(place)?.animals ?? []).map((animal) => animal.slug)),
        ...placesWithSightings.flatMap((place) => getPlaceSightings(place).map((sighting) => sighting.slug)),
        ...locationPages.flatMap((page) => page.animalsToSpot.map((animal) => animal.speciesSlug))
    ];
    assert.deepEqual(Array.from(new Set(named)).filter((slug) => slug in SAME_ANIMAL_PAGES), []);
});

test("neither page offers the same animal under its other name as a related one", () => {
    for (const [double, original] of Object.entries(SAME_ANIMAL_PAGES)) {
        for (const slug of [double, original]) {
            const related = getRelatedSpecies(slug, 6).map((entry) => entry.slug);
            assert.deepEqual(related.filter((other) => originalAnimalSlug(other) === original), [], `/animals/${slug}`);
        }
    }
});

test("neighbours named by hand stand on the animal's page, whatever words its range text shares with others", () => {
    for (const [slug, names] of Object.entries(NEIGHBOURS_BY_HAND)) {
        assert.deepEqual(getRelatedSpecies(slug, 6).map((entry) => entry.slug), names, `/animals/${slug}`);
    }
});

test("the cards on an animal's page show every animal once, on its original page, and never the page's own", () => {
    for (const slug of animals) {
        const quality = resolveSpeciesBehaviorProfileForPage(slug)?.bestFor.map(qualityPageSlug).find(Boolean) ?? null;
        const {related, sameQuality} = getAnimalPageCards(slug, quality);
        const shown = [...related, ...sameQuality].map((entry) => entry.slug);
        assert.deepEqual(shown, shown.map(originalAnimalSlug), `/animals/${slug}`);
        assert.equal(new Set([originalAnimalSlug(slug), ...shown]).size, shown.length + 1, `/animals/${slug}: ${shown.join(", ")}`);
    }
});

test("a finished comparison is linked from both of its animals, whichever of their names it was written under", async () => {
    const {getComparisonsOfAnimal, getPublishedComparisons} = await import("@/data/comparison-library");
    const published = new Map(getPublishedComparisons().map((entry) => [entry.slug, entry]));
    for (const slug of closedSlugs.comparisons) {
        if (parseComparisonSlug(slug)?.comparisonType !== "battle") continue;
        const entry = published.get(slug);
        assert.ok(entry, `${slug} is not in the library`);
        for (const animal of [entry.animalASlug, entry.animalBSlug].map(originalAnimalSlug)) {
            assert.ok(getComparisonsOfAnimal(animal).includes(entry), `${slug} is not linked from ${animal}`);
        }
    }
});

test("the next lesson is always another animal's, on its original page, and no original is left out", () => {
    const lessons = publishedSlugs.lessons as string[];
    const offered = new Map(lessons.map((slug) => [slug, getNextPublishedLessonSlug(slug)]));
    assert.deepEqual(lessons.filter((slug) => {
        const next = offered.get(slug);
        return !next || originalLessonSlug(next) !== next || next === originalLessonSlug(slug);
    }), []);
    const reached = new Set(offered.values());
    assert.deepEqual(lessons.filter((slug) => originalLessonSlug(slug) === slug && !reached.has(slug)), []);
    assert.equal(offered.get("drill"), offered.get("drill-monkey"));
});

test("an article about an animal is linked from both of its pages, whichever name it is tagged with", () => {
    for (const [double, original] of Object.entries(SAME_ANIMAL_PAGES)) {
        const [one, other] = [double, original].map((slug) => getBlogPostsForSpecies(slug, 50).map((post) => post.slug));
        assert.deepEqual(other, one, original);
    }
    assert.deepEqual(getBlogPostsForSpecies("pit-trapping-antlion").map((post) => post.slug), ["antlion-symbolism"]);
});

test("a link to a second page leads to the original, any other link stays as it is", () => {
    const leads = {
        "/animals/cat": "/animals/domestic-cat",
        "/animals/cat?from=blog#facts": "/animals/domestic-cat?from=blog#facts",
        "https://animaldex.app/animals/antlion": "https://animaldex.app/animals/pit-trapping-antlion",
        "/animal-powers/cat": "/animal-powers/domestic-cat",
        "/animals/grizzly-bear": "/animals/brown-bear"
    };
    for (const [address, original] of Object.entries(leads)) assert.equal(originalAddress(address), original);
    const stay = ["/animals/domestic-cat", "/animals/catfish", "/animals/cat.md", "/animal-powers/grizzly-bear", "/comparisons/cat-vs-dog", "/blog/cat-symbolism", "https://example.org/animals/cat", "#cat"];
    assert.deepEqual(stay.map(originalAddress), stay);
});

test("a page that forwards does so with a real redirect, not in the browser", async () => {
    const config = load("../../next.config.js") as {redirects: () => Promise<Array<{source: string; destination: string; permanent: boolean}>>};
    const rule = (await config.redirects()).find((entry) => entry.source === "/animals/grizzly-bear");
    assert.deepEqual(rule && [rule.destination, rule.permanent], ["/animals/brown-bear", true]);
    assert.equal(originalLessonSlug("grizzly-bear"), "grizzly-bear", "its lesson page is its own");
});
