/**
 * Some animals have two pages, one of them the original (`same-animal-pages.ts`). A list, a match-up or a map may still
 * have such an animal under its other name: it keeps that name and its picture there, and its links lead to the original.
 * The pages are drawn whole, from the snapshots as in the build: the server's parts, and the browser's as they arrive.
 */
import assert from "node:assert/strict";
import test from "node:test";
import React, {createElement, isValidElement, type FunctionComponent, type ReactElement, type ReactNode} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {AppRouterContext} from "next/dist/shared/lib/app-router-context.shared-runtime";
import {PathnameContext, SearchParamsContext} from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import {animalTrials, behaviourSignatures} from "@/data/animal-behaviours";
import closedSlugs from "@/data/closed-seo-namespace-slugs.json";
import {animalFrequenciesPagination, animalTrialsPagination, type HubPagination} from "@/data/hub-pagination";
import {getLocationMap} from "@/data/location-maps";
import {generatedLocationMaps} from "@/data/location-maps.generated";
import movedGuides from "@/data/moved-guides.json";
import {pokemonAnimalEntries} from "@/data/pokemon-animal-counterparts";
import {rankingPages} from "@/data/rankings";
import {parseComparisonSlug} from "@/lib/comparison-slug";
import {PAGE_HYBRIDS_WORDS_EN} from "@/lib/page-hybrids-words";
import {originalAddress, originalAnimalSlug, SAME_ANIMAL_PAGES} from "@/lib/same-animal-pages";

process.env.ADEX_SEO_SSG_NO_REMOTE = "1";
(globalThis as {React?: typeof React}).React = React;
globalThis.fetch = () => Promise.reject(new Error("no network in this test"));

const stub = (name: string, exports: unknown) => {
    const id = require.resolve(name);
    require.cache[id] = {id, filename: id, loaded: true, exports} as unknown as NodeModule;
};
stub("server-only", {});
stub("next/headers", {cookies: () => ({getAll: () => [], get: () => undefined, set() {}}), headers: () => new Headers()});
stub("next/cache", {unstable_cache: (read: unknown) => read, revalidateTag() {}, revalidatePath() {}, unstable_noStore() {}});
// (The real one asks for the picture hosts of the build's settings.)
stub("next/image", {__esModule: true, default: ({src, alt}: {src: string; alt: string}) => createElement("img", {src, alt})});
require.extensions[".css"] = () => {};
// React has a warning for every part that is taken apart below.
console.error = () => {};

const router = {back() {}, forward() {}, refresh() {}, push() {}, replace() {}, prefetch() {}};
const draw = (node: ReactNode) => renderToStaticMarkup(createElement(AppRouterContext.Provider, {value: router},
    createElement(PathnameContext.Provider, {value: "/"}, createElement(SearchParamsContext.Provider, {value: new URLSearchParams()}, node))));

/** The HTML of what a page returns. React 18 cannot draw an async part, so whatever holds one is taken apart. */
async function htmlOf(given: ReactNode | Promise<ReactNode>): Promise<string> {
    const node = await given;
    if (Array.isArray(node)) return (await Promise.all(node.map(htmlOf))).join("");
    try {
        return draw(node);
    } catch (error) {
        if (!isValidElement(node)) throw error;
        const {type, props} = node as ReactElement<{children?: ReactNode}>;
        if (typeof type === "function") {
            try {
                return await htmlOf((type as FunctionComponent)(props));
            } catch {
                // It has hooks, so it is one of the browser's parts: a link around a picture, for one.
            }
        }
        return draw(createElement(type, props, null)) + await htmlOf(props.children);
    }
}

type Page = {default(at: {params: Record<string, string>; searchParams: Record<string, string>}): Promise<ReactNode>};
async function pageOf(module: unknown, params: Record<string, string> = {}, searchParams: Record<string, string> = {}): Promise<string> {
    return htmlOf((module as Page).default({params: {locale: "en", ...params}, searchParams}));
}

/** The addresses in a page, as links and in the data for search engines, that lead to a second page. */
function detours(html: string): string[] {
    const links = Array.from(html.matchAll(/ href="([^"]+)"/g), (match) => match[1]);
    assert.ok(links.length > 0, "nothing was drawn");
    const data = Array.from(html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)).flatMap(([, json]) => Array.from(json.matchAll(/"(https?:[^"]+)"/g), (match) => match[1]));
    return Array.from(new Set([...links, ...data])).filter((address) => originalAddress(address) !== address);
}

const otherNames = [...Object.keys(SAME_ANIMAL_PAGES), ...Object.keys(movedGuides.animals)];
const hasOtherName = (slug: string) => originalAnimalSlug(slug) !== slug;
const pagesWith = (entries: readonly {slug: string}[], hub: HubPagination, wanted = hasOtherName) =>
    Array.from(new Set(entries.flatMap(({slug}, index) => wanted(slug) ? [String(Math.floor(index / hub.perPage) + 1)] : [])));

/** Each kind of page that names such animals, and those of its pages that do. */
const kinds: Record<string, {load: () => unknown; at: Record<string, string>[]}> = {
    "a ranking": {load: () => require("@/app/[locale]/(composited)/tier-list/[slug]/page"), at: rankingPages.map(({slug}) => ({slug}))},
    "all rankings": {load: () => require("@/app/[locale]/(composited)/tier-list/page"), at: [{}]},
    "a lesson": {load: () => require("@/app/[locale]/(composited)/(answers)/animal-powers/[slug]/page"), at: otherNames.map((slug) => ({slug}))},
    "an animal": {load: () => require("@/app/[locale]/(composited)/animals/[slug]/page"), at: Object.keys(SAME_ANIMAL_PAGES).map((slug) => ({slug}))},
    "all animals": {load: () => require("@/app/[locale]/(composited)/animals/page"), at: [{}]},
    "a comparison": {
        load: () => require("@/app/[locale]/(composited)/comparisons/[slug]/page"),
        at: closedSlugs.comparisons.filter((slug) => [parseComparisonSlug(slug)].some((pair) => pair && [pair.animalASlug, pair.animalBSlug].some(hasOtherName))).map((slug) => ({slug}))
    },
    "a Pokémon": {load: () => require("@/app/[locale]/(composited)/pokemon-animals/[slug]/page"), at: pokemonAnimalEntries.filter((entry) => hasOtherName(entry.speciesSlug)).map(({slug}) => ({slug}))},
    "all Pokémon": {load: () => require("@/app/[locale]/(composited)/pokemon-animals/page"), at: [{}]},
    "a place": {
        load: () => require("@/app/[locale]/(composited)/locations/[slug]/page"),
        at: Object.keys(generatedLocationMaps).filter((slug) => generatedLocationMaps[slug].zones.some((zone) => zone.pins.some((pin) => hasOtherName(pin.speciesSlug)))).map((slug) => ({slug}))
    },
    "all qualities": {load: () => require("@/app/[locale]/(composited)/qualities/page"), at: [{}]},
    "animal frequencies": {load: () => require("@/app/[locale]/(composited)/(no-loading-screen)/animal-frequencies/page/[page]/page"), at: pagesWith(behaviourSignatures, animalFrequenciesPagination).map((page) => ({page}))},
    "Animal Trials": {load: () => require("@/app/[locale]/(composited)/(no-loading-screen)/animal-trials/page/[page]/page"), at: pagesWith(animalTrials, animalTrialsPagination).filter((page) => page !== "1").map((page) => ({page}))},
    "the first Animal Trials": {load: () => require("@/app/[locale]/(composited)/animal-trials/page"), at: [{}]},
    "a chat's own page": {load: () => require("@/app/[locale]/talk/[slug]/page"), at: [{slug: "grizzly-bear"}]}
};

for (const [kind, {load, at}] of Object.entries(kinds)) {
    test(`${kind} links every animal to its original page`, async () => {
        assert.ok(at.length > 0, "no page of this kind names such an animal any more: take the kind out");
        const page = load();
        const found: Record<string, string[]> = {};
        for (const params of at) {
            const detour = detours(await pageOf(page, params));
            if (detour.length > 0) found[Object.values(params).join() || kind] = detour;
        }
        assert.deepEqual(found, {});
    });
}

test("under its other name an animal keeps that name and its picture", async () => {
    const [trials] = pagesWith(animalTrials, animalTrialsPagination, (slug) => slug === "gal-pagos-tortoise");
    const rows: [string, Record<string, string>, RegExp][] = [
        ["a ranking", {slug: "best-hunters"}, /<a href="\/animals\/brown-bear"><img src="\/img\/species\/grizzly-bear\.webp"[^>]*>Grizzly Bear<\/a>/],
        ["a place", {slug: "afghanistan"}, /<a href="\/animals\/siberian-musk-deer"><img src="[^"]*\/alpine-musk-deer\.webp"[^>]*>Siberian Musk Deer ?</],
        ["Animal Trials", {page: trials}, /<summary class="who"><img src="[^"]*\/gal-pagos-tortoise[^>]*>(?:(?!<summary)[\s\S])*?<span>Galápagos Tortoise (?:(?!<summary)[\s\S])*<a href="\/animals\/galapagos-tortoise"[^>]*>Galápagos Tortoise /]
    ];
    for (const [kind, params, row] of rows) assert.ok(row.test(await pageOf(kinds[kind].load(), params)), kind);
});

test("the search shows both of an animal's names while it loads, and either opens the original page", async () => {
    const html = await pageOf(require("@/app/[locale]/(composited)/animals/search/page"), {}, {q: "bearded dragon"});
    assert.deepEqual(detours(html), []);
    assert.match(html, /href="\/animals\/central-bearded-dragon"/);
});

test("two animals fused on request link their original pages", async () => {
    const {default: AnimalFusionView} = require("@/app/[locale]/(composited)/animal-hybrids/[slug]/animal-fusion-view") as typeof import("@/app/[locale]/(composited)/animal-hybrids/[slug]/animal-fusion-view");
    const {getFusableSpecies, publishedAnimalFusions} = require("@/data/animal-fusions") as typeof import("@/data/animal-fusions");
    const [receiver, donor] = [getFusableSpecies("grizzly-bear")!, getFusableSpecies("zebra-mongoose")!];
    const entry = {...publishedAnimalFusions[0], slug: "grizzly-bear-learns-from-zebra-mongoose", receiverSlug: receiver.slug, donorSlug: donor.slug};
    const html = await htmlOf(createElement(AnimalFusionView, {fusion: {entry, receiver, donor}, locale: "en", words: PAGE_HYBRIDS_WORDS_EN}));
    assert.deepEqual(detours(html), []);
    assert.equal(html.split('href="/animals/brown-bear"').length, 3, "the picture and the guide");
});

test("a chat counts for the original page of its animal", async () => {
    const {talkCanonicalPath} = require("@/data/talk-animals") as typeof import("@/data/talk-animals");
    assert.equal(await talkCanonicalPath("pig"), "/animals/domestic-pig");
    assert.equal(await talkCanonicalPath("red-fox"), "/animals/red-fox");
});

test("a zone of a place's map shows an animal once, and loses no other", () => {
    for (const [place, generated] of Object.entries(generatedLocationMaps)) {
        getLocationMap(place)!.zones.forEach((zone, index) => {
            const [shown, all] = [zone, generated.zones[index]].map(({pins}) => pins.map((pin) => originalAnimalSlug(pin.speciesSlug)));
            assert.deepEqual(shown, Array.from(new Set(all)), `${place}: ${zone.id}`);
        });
    }
});

test("a shared profile opens the original page from a photo and from its three animals", async () => {
    const id = "00000000-0000-4000-8000-000000000001";
    const rows: Record<string, unknown[]> = {
        profiles: [{id, username: "someone", display_name: "Someone"}],
        discover_feed_v1: [{capture_id: id, profile_username: "someone", animal_name: "House Cat", normalized_identity_key: "cat", score: 5, capture_created_at: "2026-12-01T00:00:00Z", image_media_kind: "photo"}],
        public_identity_profiles_v1: [{
            origin_display_name: "Pig", origin_normalized_identity_key: "pig", apex_display_name: "House Cat", apex_normalized_identity_key: "cat",
            active_display_name: "Red Fox", active_normalized_identity_key: "red_fox", show_active_publicly: false
        }]
    };
    const before = globalThis.fetch;
    delete process.env.ADEX_SEO_SSG_NO_REMOTE;
    Object.assign(process.env, {SUPABASE_URL: "https://testref.supabase.co", SUPABASE_ANON_KEY: "anon-key"});
    globalThis.fetch = async (input) => new Response(JSON.stringify(rows[new URL(String(input)).pathname.split("/").pop()!] ?? []), {headers: {"Content-Type": "application/json"}});
    try {
        const {getPublicProfileCard} = require("@/data/public-profiles") as typeof import("@/data/public-profiles");
        const profile = await getPublicProfileCard("someone");
        const [cat] = profile!.recentCaptures;
        assert.deepEqual([cat.href, cat.speciesSlug, cat.animalName], ["/animals/domestic-cat", "cat", "House Cat"], "the picture and the count go by its own slug");
        const {origin, apex, active} = profile!.wildIdentity!;
        assert.deepEqual([origin, apex, active].map(({name, speciesSlug}) => [name, speciesSlug]), [["Pig", "domestic-pig"], ["House Cat", "domestic-cat"], ["Private", null]]);
    } finally {
        globalThis.fetch = before;
        process.env.ADEX_SEO_SSG_NO_REMOTE = "1";
    }
});
