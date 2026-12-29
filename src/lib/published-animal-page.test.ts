import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {dirname, join} from "node:path";
import test from "node:test";
import {fileURLToPath} from "node:url";

import {getSpeciesDirectoryPage, type SpeciesEntry} from "@/data/species";
import {animalsWithPages, createAnimalPageLookup, publishedAnimalPageSlug} from "@/lib/published-animal-page";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (relativePath: string) => readFileSync(join(root, relativePath), "utf8");

// Made-up pages: which slugs are really published changes with every snapshot refresh.
const SERVED = ["test-crow", "corvus-testus", "test-lion", "test-cat", "cat-duplicate"];
const lookup = createAnimalPageLookup({
    serves: (slug) => SERVED.includes(slug),
    byProfile: () => [
        ["id-renamed", "corvus-testus"],
        ["id-cat", "never-built"],
        ["id-cat", "test-cat"],
        ["id-cat", "cat-duplicate"]
    ],
    foldedInto: (slug) => (slug === "african-test-lion" ? "test-lion" : slug)
});

function liveAnimal(slug: string, speciesProfileId: string, animalDexNumber: number): SpeciesEntry {
    return {
        slug,
        speciesProfileId,
        name: slug.replace(/-/g, " "),
        heroTitle: slug,
        publishedAt: "2026-01-01",
        updatedAt: "2026-01-01",
        featuredImage: {src: "/test.png", alt: slug, width: 1200, height: 630},
        searchIntents: [slug],
        analysis: {summary: slug, scientificName: slug, category: "Animal", identification: [slug], habitat: slug, nativeRange: slug, rarityScore: 50, rarityReason: "test"},
        premiumDetails: {behaviorTraits: [], whyInteresting: [], respectfulSpotting: [], lookalikes: []},
        relatedSpecies: [],
        databaseSource: {
            animalDexNumber,
            identityKind: "species",
            canonicalGameStats: null,
            seoIndexable: true,
            fieldGuideVersion: null,
            fieldGuide: {dietSummary: null, predatorsSummary: null, sleepPattern: null, lifespanEstimate: null, femaleOffspringNotes: null, sexDifferenceNotes: null}
        }
    };
}

test("an animal's page is its own slug when that is published", () => {
    assert.equal(lookup({slug: "test-crow", speciesProfileId: "id-crow"}), "test-crow");
    assert.equal(lookup({slug: " Test-Crow ", speciesProfileId: null}), "test-crow");
    // Its own page wins over another page of the same species.
    assert.equal(lookup({slug: "test-crow", speciesProfileId: "id-renamed"}), "test-crow");
});

test("an animal renamed since the last refresh keeps the page it was published at", () => {
    assert.equal(lookup({slug: "test-heron", speciesProfileId: "id-renamed"}), "corvus-testus");
    assert.equal(lookup({slug: "test-heron", speciesProfileId: "ID-Renamed"}), "corvus-testus");
    // Several pages: the first one that is really served.
    assert.equal(lookup({slug: "domestic-test-cat", speciesProfileId: "id-cat"}), "test-cat");
});

test("an animal folded into another one shares its page", () => {
    assert.equal(lookup({slug: "african-test-lion", speciesProfileId: "id-lion"}), "test-lion");
});

test("an animal with two pages is linked by its original one, and keeps its own slug for its picture", () => {
    assert.equal(publishedAnimalPageSlug({slug: "cat"}), "domestic-cat");
    assert.equal(publishedAnimalPageSlug({slug: "domestic-cat"}), "domestic-cat");
    const {listed, pageSlugs} = animalsWithPages([{slug: "cat"}, {slug: "red-fox"}]);
    assert.deepEqual([listed.map((animal) => animal.slug), Array.from(pageSlugs)], [["cat", "red-fox"], [["cat", "domestic-cat"]]]);
});

test("an animal numbered since the last refresh has no page", () => {
    assert.equal(lookup({slug: "brand-new-animal", speciesProfileId: "id-new"}), null);
    assert.equal(lookup({slug: "brand-new-animal"}), null);
    assert.equal(lookup({slug: "", speciesProfileId: ""}), null);
    assert.equal(publishedAnimalPageSlug({slug: "definitely-not-a-real-animaldex-slug", speciesProfileId: "00000000-0000-4000-8000-000000000000"}), null);
});

test("the directory pages and counts only the animals it can open", () => {
    const live = [
        liveAnimal("test-crow", "id-crow", 1),
        liveAnimal("brand-new-animal", "id-new", 2),
        liveAnimal("test-heron", "id-renamed", 3),
        liveAnimal("test-cat", "id-cat", 4)
    ];
    const {listed, pageSlugs} = animalsWithPages(live, lookup);

    // The catalog slug stays (artwork and captures are keyed on it); only the link differs.
    assert.deepEqual(listed.map((entry) => entry.slug), ["test-crow", "test-heron", "test-cat"]);
    assert.deepEqual(Array.from(pageSlugs), [["test-heron", "corvus-testus"]]);

    const page = getSpeciesDirectoryPage({entries: listed, pageSize: 2});
    assert.equal(page.total, 3);
    assert.equal(page.totalPages, 2);
    assert.deepEqual(page.entries.map((entry) => entry.slug), ["test-crow", "test-heron"]);
});

test("the directory and the search results link through the page lookup", () => {
    const list = read("data/species-directory-list.ts");
    const directory = read("app/api/animals/directory/route.ts");
    const tiles = read("app/[locale]/(composited)/animals/species-directory.tsx");
    const search = read("app/api/animals/search/route.ts");
    const results = read("app/[locale]/(composited)/animals/_components/universal-search-results.tsx");

    // Before paging, or the totals count tiles nobody sees. The /animals page and the API share this list.
    const filtered = list.indexOf("animalsWithPages(");
    assert.ok(filtered > 0 && filtered < list.indexOf("getSpeciesDirectoryPage({"));
    assert.match(list, /entries: listed\b/);
    assert.match(directory, /pageSlug: pageSlugs\.get\(entry\.slug\)/);
    assert.match(tiles, /href=\{`\/animals\/\$\{entry\.pageSlug \?\? entry\.slug\}`\}/);
    assert.match(search, /page_slug: publishedAnimalPageSlug\(/);
    assert.match(results, /hit\.page_slug \? `\/animals\/\$\{hit\.page_slug\}` : null/);
});
