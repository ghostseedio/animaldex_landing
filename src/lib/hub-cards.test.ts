/** The cards the hub pages send short: the comparison library, the Pokémon table and the Trials with their drawings. */
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {dirname, join} from "node:path";
import test from "node:test";
import {fileURLToPath} from "node:url";
import {animalTrials} from "@/data/animal-behaviours";
import {comparisonLibraryFile, getPublishedComparisons} from "@/data/comparison-library";
import {animalTrialsPagination, comparisonsPagination} from "@/data/hub-pagination";
import {getPokemonAnimalEntriesByGeneration, pokemonAnimalGenerations} from "@/data/pokemon-animal-counterparts";
import {
    COMPARISON_DEFAULT_STATE,
    comparisonDirectoryPage,
    comparisonHref,
    comparisonStateFromLocation,
    readComparisonLibrary,
    type ComparisonDirectoryState
} from "@/lib/comparison-directory";
import {pageTrialsWords} from "@/lib/page-trials-words";
import {packPokemonIndex, unpackPokemonIndex} from "@/lib/pokemon-index";
import {originalAnimalSlug} from "@/lib/same-animal-pages";
import {trialCardKey, trialCardRow} from "@/lib/trial-cards";

const hubs = join(dirname(fileURLToPath(import.meta.url)), "../app/[locale]/(composited)");
const published = getPublishedComparisons();
const library = readComparisonLibrary(comparisonLibraryFile(published), "{animalA} and {animalB}");
const view = (change: Partial<ComparisonDirectoryState>) => comparisonDirectoryPage(library, {...COMPARISON_DEFAULT_STATE, ...change}, comparisonsPagination.perPage);

test("the comparison library holds every published comparison, in the hub's order", () => {
    assert.deepEqual(library.map((card) => card.slug), published.map((entry) => entry.slug));
    library.forEach((card, position) => {
        assert.equal(card.image, published[position].featuredImage.src, `${card.slug} keeps its picture`);
        assert.deepEqual(card.speciesSlugs, [published[position].animalASlug, published[position].animalBSlug]);
        assert.ok(card.statLabels.length <= 3);
    });
});

test("searching, filtering, sorting and paging the comparisons", () => {
    assert.equal(view({}).total, library.length);
    assert.equal(view({}).entries.length, comparisonsPagination.perPage);
    assert.equal(view({page: 9999}).currentPage, view({}).totalPages, "a page past the end shows the last one");

    const both = view({query: "Tiger"});
    assert.ok(both.total > 0 && both.total < library.length);
    assert.equal(view({query: "no such animal pair"}).total, 0);

    const animal = library[0].speciesSlugs[0];
    assert.equal(view({animal}).total, library.filter((card) => card.speciesSlugs.includes(animal)).length);
    assert.equal(view({quick: "birds"}).total, library.filter((card) => card.quick.includes("birds")).length);

    const titles = view({sort: "az"}).entries.map((card) => card.title);
    assert.deepEqual(titles, [...titles].sort((left, right) => left.localeCompare(right)));
});

test("an address and its view agree in both directions", () => {
    assert.equal(comparisonHref("/comparisons", COMPARISON_DEFAULT_STATE), "/comparisons");
    assert.equal(comparisonHref("/id/comparisons", {...COMPARISON_DEFAULT_STATE, page: 3}), "/id/comparisons/page/3");
    const states: Array<Partial<ComparisonDirectoryState>> = [{}, {page: 3}, {query: "polar bear"}, {quick: "birds", page: 2}, {sort: "az", comparisonType: library[0].comparisonType}, {animal: "tiger"}];
    for (const change of states) {
        const state = {...COMPARISON_DEFAULT_STATE, ...change};
        const url = new URL(comparisonHref("/comparisons", state), "https://example.test");
        assert.deepEqual(comparisonStateFromLocation(url.pathname, url.search), state);
    }
    assert.equal(comparisonStateFromLocation("/comparisons", "?page=3").page, 3, "the older ?page=3 still opens page 3");
    assert.equal(comparisonStateFromLocation("/comparisons", "?page=-1&sort=nonsense").sort, "popular");
});

test("the Pokémon table comes out as it went in, one row a number", () => {
    for (const generation of pokemonAnimalGenerations) {
        const entries = getPokemonAnimalEntriesByGeneration(generation.id).map((entry) => ({...entry, pageSlug: originalAnimalSlug(entry.speciesSlug)}));
        assert.ok(entries.length > 0);
        assert.deepEqual(
            unpackPokemonIndex(packPokemonIndex(entries)),
            entries.map((entry) => ({id: entry.id, slug: entry.slug, name: entry.name, speciesSlug: entry.speciesSlug, pageSlug: entry.pageSlug, animal: entry.animal, basis: entry.confidence}))
        );
    }
});

test("every Trial's card finds its own drawing, and the page itself carries none", () => {
    assert.equal(new Set(animalTrials.map(trialCardKey)).size, animalTrials.length, "no two Trials share a key");

    const words = pageTrialsWords(null);
    for (const locale of ["en", "id"]) {
        for (const trial of animalTrialsPagination.slice(animalTrials, 1)) {
            const row = trialCardRow(trial, locale, words);
            assert.equal(row.key, trialCardKey(trial));
            assert.ok(row.title && row.animal, `${row.key} has a title and an animal`);
            assert.ok(!trial.motionStoryboard || row.steps.length > 0, `${row.key} says its drawing in words`);
            assert.doesNotMatch(JSON.stringify(row), /motionStoryboard|"frames"|<svg/, `${row.key} carries no drawing`);
        }
    }

    // Only the dev preview puts drawings into the page; the hub names the file they are read from.
    const page = readFileSync(join(hubs, "animal-trials/animal-trials-view.tsx"), "utf8");
    assert.match(page, /<TrialCardList [^>]*drawingsPath=\{`\/api\/animal-trials\/motion\/\$\{page\}`\}/);
    assert.doesNotMatch(page, /posterMarkup/);
});
