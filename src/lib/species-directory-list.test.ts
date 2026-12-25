/**
 * The animal list a visitor sees first is the list that stays: the /animals page and its API give the same animals in
 * the same order with the same pictures, and the browser asks for nothing while nothing is filtered.
 * The catalog, the photo matching and the API route are the real ones; only the network is stood in for.
 */
import test, {beforeEach} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {clearPublicReads} from "@/lib/public-read-cache";
import {asksForFirstList, buildDirectoryRequestUrl, parseDirectorySearch, withOwnCaptures} from "@/lib/species-directory-request";

process.env.SUPABASE_URL = "https://testref.supabase.co";
process.env.SUPABASE_ANON_KEY = "anon-key";

const stub = (name: string, exports: unknown) => {
    const id = require.resolve(name);
    require.cache[id] = {id, filename: id, loaded: true, exports} as unknown as NodeModule;
};
stub("server-only", {});
stub("next/headers", {cookies: () => ({getAll: () => [], get: () => undefined, set() {}}), headers: () => new Headers()});

/** 130 numbered species, named so that the alphabet gives the opposite order. */
const species = Array.from({length: 130}, (_, index) => {
    const number = index + 1;
    const tail = String(999 - number);
    return {id: `profile-${number}`, number, name: `Testling ${tail}`, key: `testling_${tail}`, slug: `testling-${tail}`};
});
/** In the catalog since the last snapshot refresh: it has no page yet. */
const newcomer = {id: "profile-131", number: 131, name: "Newcomer", key: "newcomer_without_a_page", slug: "newcomer-without-a-page"};
const catalog = [...species, newcomer];
/** The third one was renamed since its page was built. */
const OLD_PAGE = "testling-before-its-new-name";

// The real page lookup, which would know none of these made-up animals, told that they have pages.
const pages = require("@/lib/published-animal-page") as typeof import("@/lib/published-animal-page");
stub("@/lib/published-animal-page", {
    ...pages,
    animalsWithPages: (animals: Parameters<typeof pages.animalsWithPages>[0]) => pages.animalsWithPages(animals, (animal) => (
        animal.slug === species[2].slug ? OLD_PAGE : animal.slug.startsWith("testling-") ? animal.slug : pages.publishedAnimalPageSlug(animal)
    ))
});

let failing: RegExp | null = null;
let withPhotos = true;
let requests: string[] = [];

const rowsFor: Record<string, () => unknown[]> = {
    species_profiles: () => catalog.map((one) => ({
        id: one.id, animaldex_number: one.number, catalog_status: "verified", canonical_game_stats: null,
        size_scale_score: null, generation_status: null, generation_metadata: null
    })),
    species_catalog_v1: () => catalog.map((one) => ({
        species_profile_id: one.id, animaldex_number: one.number, display_name: one.name, animal_name: one.name,
        normalized_identity_key: one.key, scientific_name: `Testus n${one.number}`, identity_kind: "species",
        landing_page_slug: one.slug, catalog_status: "verified", created_at: "2026-01-01", updated_at: "2026-01-01"
    })),
    // Every second species has a public photo.
    discover_feed_v1: () => (withPhotos ? species.filter((one) => one.number % 2 === 0) : []).map((one) => ({
        capture_id: `capture-${one.number}`, species_profile_id: one.id, normalized_identity_key: one.key,
        scientific_name: null, animal_name: one.name, breed_guess: null, image_bucket: "captures",
        image_path: `${one.number}.jpg`, image_mime_type: "image/jpeg", image_media_kind: "photo"
    }))
};

const json = (body: unknown, headers?: Record<string, string>) => new Response(JSON.stringify(body), {headers});
globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = new URL(String(input instanceof Request ? input.url : input));
    assert.equal(url.host, "testref.supabase.co", `an unexpected request: ${url}`);
    requests.push(url.pathname);
    if (failing?.test(url.pathname)) return new Response("{}", {status: 500});
    if (url.pathname.startsWith("/storage/v1/object/list/")) {
        return json(species.map((one) => ({name: `${one.slug}.webp`})));
    }
    const all = rowsFor[url.pathname.split("/").at(-1) ?? ""]?.() ?? [];
    const offset = Number(url.searchParams.get("offset") ?? 0);
    const rows = all.slice(offset, offset + Number(url.searchParams.get("limit") ?? 1000));
    return json(rows, {"content-range": `${offset}-${offset + rows.length}/${all.length}`});
}) as typeof fetch;

const load = async () => ({
    ...await import("@/data/species-directory-list"),
    ...await import("@/data/species-images"),
    ...await import("@/data/database-species-pages"),
    GET: (await import("@/app/api/animals/directory/route")).GET
});

type ApiAnswer = {
    entries: Array<{slug: string; name: string; artworkUrl?: string; pageSlug?: string; databaseSource?: {animalDexNumber: number}}>;
    speciesImages: Record<string, string>;
    publicCaptureSpecies: Record<string, boolean>;
    currentPage: number;
    totalPages: number;
    total: number;
};
const askApi = async (query: string) => {
    const {GET} = await load();
    const response = await GET(new Request(`https://animaldex.app/api/animals/directory?${query}`));
    assert.equal(response.status, 200);
    return await response.json() as ApiAnswer;
};

beforeEach(async () => {
    const {invalidateDatabaseSpeciesCache, invalidateDirectoryCaptureIndex, invalidateSpeciesDirectoryImageState} = await load();
    clearPublicReads();
    invalidateDatabaseSpeciesCache();
    invalidateDirectoryCaptureIndex();
    invalidateSpeciesDirectoryImageState();
    failing = null;
    withPhotos = true;
    requests = [];
});

test("the page's list is the API's first page: same order, same count, same pictures", async () => {
    const {getFirstSpeciesDirectoryList} = await load();
    const page = await getFirstSpeciesDirectoryList();
    const api = await askApi("page=1");
    assert.ok(page);

    assert.equal(page.entries.length, 50);
    assert.deepEqual(page.entries.map((entry) => entry.slug), api.entries.map((entry) => entry.slug));
    assert.deepEqual(page.entries.map((entry) => entry.name), api.entries.map((entry) => entry.name));
    assert.deepEqual([page.total, page.totalPages, page.currentPage], [api.total, api.totalPages, api.currentPage]);
    assert.deepEqual(page.speciesImages, api.speciesImages);
    assert.deepEqual(page.publicCaptureSpecies, api.publicCaptureSpecies);
    for (const [index, entry] of page.entries.entries()) {
        // A tile with a photo never uses the outline; every other one has the API's.
        assert.equal(entry.artworkUrl, page.publicCaptureSpecies[entry.slug] ? undefined : api.entries[index].artworkUrl);
    }
});

test("the order is by number, not by name, and the count is every animal with a page", async () => {
    const {getFirstSpeciesDirectoryList, getUnifiedSpeciesEntries} = await load();
    const {getSpeciesDirectoryPage, speciesEntries} = await import("@/data/species");
    const page = await getFirstSpeciesDirectoryList();
    assert.ok(page);

    assert.deepEqual(page.entries.map((entry) => entry.databaseSource?.animalDexNumber), species.slice(0, 50).map((one) => one.number));
    assert.equal(page.entries[0].slug, species[0].slug);
    // The whole catalog but the newcomer.
    assert.equal(page.total, getSpeciesDirectoryPage({entries: await getUnifiedSpeciesEntries()}).total - 1);
    assert.ok(page.total > getSpeciesDirectoryPage({entries: speciesEntries}).total, "more than the site's own small catalog");

    // The second page goes on where the first stopped.
    const second = await askApi("page=2");
    assert.equal(second.entries[0].databaseSource?.animalDexNumber, 51);
});

test("an animal without a page yet stays out, and a renamed one opens its page", async () => {
    const {getFirstSpeciesDirectoryList, getUnifiedSpeciesEntries} = await load();
    assert.ok((await getUnifiedSpeciesEntries()).some((entry) => entry.slug === newcomer.slug), "it is in the live catalog");
    assert.equal((await askApi("q=newcomer")).total, 0);

    const page = await getFirstSpeciesDirectoryList();
    const api = await askApi("page=1");
    for (const list of [page?.entries ?? [], api.entries]) {
        assert.deepEqual(list.filter((entry) => entry.pageSlug).map((entry) => [entry.slug, entry.pageSlug]), [[species[2].slug, OLD_PAGE]]);
    }
});

test("one shared answer: the list is read once, however often the page is built", async () => {
    const {getFirstSpeciesDirectoryList} = await load();
    const [first, second] = await Promise.all([getFirstSpeciesDirectoryList(), getFirstSpeciesDirectoryList()]);
    const read = requests.length;
    assert.ok(read > 0);
    assert.deepEqual(await getFirstSpeciesDirectoryList(), first);
    assert.deepEqual(second, first);
    assert.equal(requests.length, read);
});

test("a catalog that cannot be read is not passed off as the list, and is not kept", async () => {
    const {getFirstSpeciesDirectoryList} = await load();
    failing = /species_catalog_v1/;
    assert.equal(await getFirstSpeciesDirectoryList(), null);

    process.env.ADEX_SEO_SSG_NO_REMOTE = "1";
    requests = [];
    assert.equal(await getFirstSpeciesDirectoryList(), null);
    assert.equal(requests.length, 0, "nothing is read while the site is being built");
    delete process.env.ADEX_SEO_SSG_NO_REMOTE;
});

test("photos that cannot be read never replace a good list", async () => {
    const {getFirstSpeciesDirectoryList, invalidateDirectoryCaptureIndex, invalidateSpeciesDirectoryImageState} = await load();
    const good = await getFirstSpeciesDirectoryList();
    assert.ok(good && Object.values(good.publicCaptureSpecies).some(Boolean));

    withPhotos = false;
    invalidateDirectoryCaptureIndex();
    invalidateSpeciesDirectoryImageState();
    const realNow = Date.now;
    try {
        Date.now = () => realNow() + 61 * 60 * 1000;
        assert.deepEqual(await getFirstSpeciesDirectoryList(), good);
        await new Promise((resolve) => setTimeout(resolve, 200));
        assert.deepEqual(await getFirstSpeciesDirectoryList(), good);
    } finally {
        Date.now = realNow;
    }
});

test("the page carries only what the tiles use", async () => {
    const {getFirstSpeciesDirectoryList} = await load();
    const page = await getFirstSpeciesDirectoryList();
    const allowed = new Set(["slug", "name", "analysis", "databaseSource", "artworkUrl", "pageSlug"]);
    for (const entry of page?.entries ?? []) {
        assert.deepEqual(Object.keys(entry).filter((key) => !allowed.has(key)), []);
        assert.deepEqual(Object.keys(entry.analysis), ["scientificName"]);
        assert.deepEqual(Object.keys(entry.databaseSource ?? {}), ["animalDexNumber"]);
    }
});

test("nothing filtered is the page's own list; any filter, order, size or later page is asked for", () => {
    for (const search of ["", "?utm_source=x", "?page=1", "?q=", "?sort=number&order=asc", "?tier=all", "?tier=nonsense"]) {
        assert.equal(asksForFirstList(parseDirectorySearch(search)), true, search);
    }
    for (const search of ["?q=owl", "?letter=A", "?sort=name", "?order=desc", "?status=rare", "?region=africa", "?page=2", "?perPage=100"]) {
        const filters = parseDirectorySearch(search);
        assert.equal(asksForFirstList(filters), false, search);
        assert.notEqual(buildDirectoryRequestUrl(filters, filters.page), "/api/animals/directory?page=1");
    }
});

test("a signed-in visitor's catches open locks and change nothing else", () => {
    const shown = {
        capturedSpecies: {owl: false, fox: false},
        speciesImages: {owl: "/public-owl", fox: "/public-fox"}
    };
    const own = withOwnCaptures(shown, {
        capturedSpecies: {fox: true, wolf: true, owl: false},
        speciesImages: {fox: "/my-fox", wolf: "/my-wolf", owl: "/newer-owl"}
    });
    assert.deepEqual(own, {
        capturedSpecies: {owl: false, fox: true},
        speciesImages: {owl: "/public-owl", fox: "/my-fox"}
    });
    assert.deepEqual(Object.keys(own.capturedSpecies), ["owl", "fox"]);
    assert.equal(shown.capturedSpecies.fox, false, "the page's own list is left as it was");
});

test("the page does not ask for the list ahead, and the next page waits for the page buttons", () => {
    const folder = "src/app/[locale]/(composited)/animals";
    const page = readFileSync(`${folder}/page.tsx`, "utf8");
    const directory = readFileSync(`${folder}/species-directory.tsx`, "utf8");
    assert.doesNotMatch(page, /rel="preload"/);
    assert.match(page, /holdsFirstList=\{storedList !== null\}/);
    assert.match(directory, /if \(first\.holdsFirstList && asksForFirstList\(filters\)\) \{/);
    assert.match(directory, /if \(!pagerReached \|\| page >= pageCount/);
});
