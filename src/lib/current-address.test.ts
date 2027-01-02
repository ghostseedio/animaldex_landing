/**
 * A release and the change of an address in the database never happen in the same second, and answers are kept for a day.
 * So what the site loads by address at run time has to be found with the database as it was and as it will be, under the
 * new address and under the old one. The lookups are the real ones; only the network is stood in for.
 */
import test from "node:test";
import assert from "node:assert/strict";

process.env.SUPABASE_URL = "https://testref.supabase.co";
process.env.SUPABASE_ANON_KEY = "anon-key";
delete process.env.ADEX_SEO_SSG_NO_REMOTE;

const stub = (name: string, exports: unknown) => {
    const id = require.resolve(name);
    require.cache[id] = {id, filename: id, loaded: true, exports} as unknown as NodeModule;
};
stub("server-only", {});
stub("next/headers", {cookies: () => ({getAll: () => [], get: () => undefined, set() {}}), headers: () => new Headers()});

const OLD = "hottentot-teal", NEW = "blue-billed-teal", KEY = "spatula_hottentota", ID = "a842d7e1-34f5-45bd-b33f-badc5b387c75";

type Row = Record<string, unknown>;
/** The database with the animal under `address`; an empty twin without a number has the new one before the change. */
const database = (address: string): Record<string, Row[]> => ({
    animal_cases: [{
        slug: address, animal_name: "Teal", word: "Nobody Goes There", sentence: "Look where nobody looks.", motto: "Look there.", kind: "case", status: "published",
        sections: {lesson: "new", story: [{key: "does", title: "It dabbles", paragraphs: [{text: "It looks for food where the water is shallow."}]}]}, sources: {}
    }],
    species_catalog_v1: [
        {landing_page_slug: address, display_name: "Teal", species_profile_id: ID, normalized_identity_key: KEY, animaldex_number: 2024, catalog_status: "active", principle_name: "Nobody Goes There", core_lesson: "Look where nobody looks."},
        ...address === OLD ? [{landing_page_slug: NEW, display_name: "Empty twin", species_profile_id: "00000000-0000-4000-8000-000000000001", normalized_identity_key: "twin", animaldex_number: null, catalog_status: "active", principle_name: "Twin", core_lesson: "Twin."}] : []
    ],
    species_subtitles: [{slug: address, locale: "en", descriptor: "Small and quiet", subtitle_story: "A story."}],
    species_comparisons_feed_v1: [{id: "1", slug: `lion-vs-${OLD}`, animal_a_slug: "lion", animal_b_slug: address, animal_a_display_name: "Lion", animal_b_display_name: "Teal", comparison_type: "battle", published_at: "2026-10-01"}]
});

let tables = database(OLD);
const matches = (value: unknown, filter: string): boolean => {
    if (filter === "gte.1") return Number(value ?? 0) >= 1;
    if (filter === "not.is.null") return value !== null && value !== undefined;
    const [, operator, wanted] = /^(eq|in)\.\(?(.*?)\)?$/.exec(filter) ?? [];
    return operator ? wanted.replace(/"/g, "").split(",").includes(String(value)) : true;
};
globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = new URL(String(input instanceof Request ? input.url : input));
    assert.equal(url.host, "testref.supabase.co", `an unexpected request: ${url}`);
    let rows = tables[url.pathname.split("/").at(-1) ?? ""] ?? [];
    for (const [column, filter] of url.searchParams) {
        if (column === "or") {
            const parts = filter.slice(1, -1).match(/[a-z_]+\.(?:eq\.[^,]+|in\.\([^)]*\))/g) ?? [];
            rows = rows.filter((row) => parts.some((part) => matches(row[part.slice(0, part.indexOf("."))], part.slice(part.indexOf(".") + 1))));
        } else if (!["select", "order", "limit", "offset"].includes(column) && rows.some((row) => column in row)) {
            rows = rows.filter((row) => matches(row[column], filter));
        }
    }
    if (url.searchParams.get("order")?.startsWith("animaldex_number")) rows = [...rows].sort((a, b) => Number(a.animaldex_number ?? Infinity) - Number(b.animaldex_number ?? Infinity));
    const limit = Number(url.searchParams.get("limit") ?? 1000), offset = Number(url.searchParams.get("offset") ?? 0);
    return new Response(JSON.stringify(rows.slice(offset, offset + limit)));
}) as typeof fetch;

const {addressesOf, addressFilter, currentAddress, rowAtAddress} = require("@/lib/current-address") as typeof import("@/lib/current-address");
const cases = require("@/lib/animal-cases-server") as typeof import("@/lib/animal-cases-server");
const {hasNewLesson} = require("@/lib/ask-animaldex/old-lesson") as typeof import("@/lib/ask-animaldex/old-lesson");
const {getSpeciesSubtitle} = require("@/data/species-subtitles") as typeof import("@/data/species-subtitles");
const {resolveSpeciesBehaviorProfile} = require("@/data/species-behavior-lessons") as typeof import("@/data/species-behavior-lessons");
const {getDatabaseSpeciesBySlug} = require("@/data/database-species-pages") as typeof import("@/data/database-species-pages");
const {fetchSpeciesComparisonsForAnimal} = require("@/data/species-comparisons") as typeof import("@/data/species-comparisons");
const {publishedComparisonOf} = require("@/data/comparison-library") as typeof import("@/data/comparison-library");
const {publishedAnimalAddress, isPublishedAnimalSlug} = require("@/lib/published-seo-slugs") as typeof import("@/lib/published-seo-slugs");

test("an address knows today's and the ones from before; one that never changed is asked for as it always was", () => {
    assert.equal(currentAddress(OLD), NEW);
    assert.equal(currentAddress(NEW), NEW);
    assert.deepEqual(addressesOf(NEW), [NEW, OLD]);
    assert.deepEqual(addressesOf(OLD), [OLD, NEW]);
    assert.deepEqual(addressesOf("aardvark"), ["aardvark"]);
    assert.equal(addressFilter("aardvark"), "eq.aardvark");
    assert.equal(addressFilter(NEW), `in.(${NEW},${OLD})`);
    assert.deepEqual(rowAtAddress([{slug: OLD}, {slug: NEW}], NEW, (row) => row.slug), {slug: NEW});
    assert.equal(rowAtAddress([{slug: "aardvark"}], NEW, (row) => row.slug), undefined);
});

for (const [when, address] of [["before", OLD], ["after", NEW]] as const) {
    test(`${when} the change in the database, the story, the new lesson, the subtitle, the lesson and the comparisons are found under both addresses`, async () => {
        tables = database(address);
        cases.forgetNewLessonSlugs();
        const newLessons = await cases.fetchNewLessonSlugs();
        for (const asked of [NEW, OLD]) {
            assert.equal((await cases.fetchAnimalCase(asked, {revalidate: 60}))?.word, "Nobody Goes There", asked);
            assert.ok(hasNewLesson(newLessons, asked), asked);
            assert.equal((await getSpeciesSubtitle(asked)).descriptor, "Small and quiet", asked);
            assert.equal((await resolveSpeciesBehaviorProfile(asked))?.principle, "Nobody Goes There", asked);
            const [comparison] = await fetchSpeciesComparisonsForAnimal(asked);
            assert.equal(comparison?.animalBSlug, NEW, asked);
            const entry = await getDatabaseSpeciesBySlug(asked);
            assert.deepEqual([entry?.slug, entry?.speciesProfileId], [NEW, ID], asked);
        }
        assert.equal(hasNewLesson(newLessons, "lion"), false);
        assert.equal(await cases.fetchAnimalCase("lion", {revalidate: 60}), null);
    });

    test(`${when} the change, /talk/<new address> opens the chat and the old one leads there, never back`, async () => {
        tables = database(address);
        cases.forgetNewLessonSlugs();
        delete require.cache[require.resolve("@/data/talk-animals")];
        const talk = require("@/data/talk-animals") as typeof import("@/data/talk-animals");
        const opened = await talk.resolveTalkPage(NEW);
        assert.deepEqual([opened.kind, opened.animal?.slug, opened.animal?.name], ["catalog", NEW, "Teal"]);
        assert.deepEqual(await talk.resolveTalkPage(OLD), {kind: "redirect", slug: NEW});
        assert.equal(await talk.talkSlugForSpeciesPage(NEW), NEW);
        assert.equal((await talk.talkSlugsForSpecies([ID])).get(ID), NEW);
        assert.deepEqual((await talk.getTalkCatalog()).animals.map((animal) => animal.slug), [NEW]);
    });
}

test("before the change, an animal that has no address in the catalogue yet opens its own chat, not an empty entry's", async () => {
    tables = {...database(OLD), species_catalog_v1: [
        {landing_page_slug: null, display_name: "Gulf Fritillary", species_profile_id: ID, normalized_identity_key: "agraulis_vanillae", animaldex_number: 2506, catalog_status: "active"},
        {landing_page_slug: "gulf-fritillary", display_name: "Empty twin", species_profile_id: "00000000-0000-4000-8000-000000000001", normalized_identity_key: "twin", animaldex_number: null, catalog_status: "active", principle_name: "Twin"}
    ]};
    cases.forgetNewLessonSlugs();
    delete require.cache[require.resolve("@/data/talk-animals")];
    const talk = require("@/data/talk-animals") as typeof import("@/data/talk-animals");
    const opened = await talk.resolveTalkPage("gulf-fritillary");
    assert.deepEqual([opened.kind, opened.animal?.slug, opened.animal?.name], ["species", "gulf-fritillary", "Gulf Fritillary"]);
    assert.deepEqual(await talk.resolveTalkPage("agraulis-vanillae"), {kind: "redirect", slug: "gulf-fritillary"});
});

test("a page that had another address once is still found by its identity where the catalogue files it under a third name", async () => {
    assert.ok(addressesOf("lion").length > 1);
    tables = {species_catalog_v1: [{landing_page_slug: "african-lion", display_name: "African Lion", species_profile_id: ID, normalized_identity_key: "lion", animaldex_number: 9, principle_name: "Teamwork", core_lesson: "Hunt together."}]};
    assert.equal((await getDatabaseSpeciesBySlug("lion"))?.name, "African Lion");
    assert.equal((await resolveSpeciesBehaviorProfile("lion"))?.principle, "Teamwork");
});

test("a list read before the change still finds the row that has moved since", async () => {
    tables = database(OLD);
    const real = globalThis.fetch;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const answer = await real(input, init);
        tables = database(NEW);
        return answer;
    }) as typeof fetch;
    try {
        assert.equal((await cases.fetchAnimalCase(NEW, {revalidate: 60}))?.slug, NEW);
    } finally {
        globalThis.fetch = real;
    }
});

test("an old address, a catalogue name and a model of the Ark lead to the animal's page", () => {
    for (const name of [OLD, "spatula-hottentota", NEW]) assert.equal(publishedAnimalAddress(name), NEW, name);
    assert.equal(publishedAnimalAddress("no-such-animal"), null);
    assert.equal(isPublishedAnimalSlug(OLD), false);
});

test("a comparison keeps its own address and is found by its two animals", () => {
    for (const turtle of ["malayan-box-turtle", "cuora-amboinensis"]) {
        assert.equal(publishedComparisonOf(turtle, "common-rose", "battle")?.slug, "common-rose-vs-cuora-amboinensis", turtle);
    }
    assert.equal(publishedComparisonOf("malayan-box-turtle", "malayan-box-turtle", "battle"), null);
    assert.equal(publishedComparisonOf("malayan-box-turtle", "blue-billed-teal", "battle"), null);
});
