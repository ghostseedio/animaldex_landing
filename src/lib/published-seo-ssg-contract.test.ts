import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
import {dirname, join} from "node:path";
import test from "node:test";
import {fileURLToPath} from "node:url";

import publishedSeoSlugs from "@/data/published-seo-slugs.json";
import animalSnapshot from "@/data/published-seo-animal-pages.json";
import lessonSnapshot from "@/data/published-seo-lesson-pages.json";
import comparisonSnapshot from "@/data/published-seo-comparison-pages.json";
import closedSeoNamespaceSlugs from "@/data/closed-seo-namespace-slugs.json";
import renamedSpeciesSlugs from "@/data/renamed-species-slugs.json";
import {speciesEntries} from "@/data/species";
import {
    isCollapsedEnglishDetailPath,
    matchCollapsedIdDetailPath
} from "@/lib/english-detail-routes";
import {isPublishedAnimalSlug, isPublishedLessonSlug} from "@/lib/published-seo-slugs";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");

function read(relativePath: string) {
    return readFileSync(join(root, relativePath), "utf8");
}

test("published EN animal and lesson static params cover the slug index", () => {
    const pageData = read("lib/published-seo-page-data.ts");

    assert.ok(publishedSeoSlugs.animals.length >= 2300);
    assert.ok(publishedSeoSlugs.lessons.length >= 2400);
    // Pinned to the last operator refresh (2026-12-30); bump when re-running refresh:published-seo.
    assert.equal(animalSnapshot.entries.length, 1736);
    assert.equal(lessonSnapshot.entries.length, 1748);
    assert.deepEqual(
        animalSnapshot.entries.map((entry) => entry.slug),
        [...animalSnapshot.entries.map((entry) => entry.slug)].sort((a, b) => a.localeCompare(b))
    );
    assert.deepEqual(
        lessonSnapshot.entries.map((entry) => entry.slug),
        [...lessonSnapshot.entries.map((entry) => entry.slug)].sort((a, b) => a.localeCompare(b))
    );
    assert.match(pageData, /getPublishedEnglishAnimalStaticParams/);
    assert.match(pageData, /publishedSeoSlugs\.animals\.(filter\(.*?isHumanSlug.*?\)\.)?map/);
    assert.match(pageData, /getPublishedEnglishLessonStaticParams/);
    assert.match(pageData, /publishedSeoSlugs\.lessons\.(filter\(.*?isHumanSlug.*?\)\.)?map/);
    assert.match(pageData, /getPublishedEnglishComparisonStaticParams/);
    assert.ok((closedSeoNamespaceSlugs.comparisons ?? []).length >= 100);
    assert.ok(
        (closedSeoNamespaceSlugs.comparisons ?? []).includes("tiger-vs-lion"),
        "editorial comparison slugs stay in the closed namespace"
    );
    assert.deepEqual(
        comparisonSnapshot.entries.map((entry) => entry.slug),
        [...comparisonSnapshot.entries.map((entry) => entry.slug)].sort((a, b) => a.localeCompare(b))
    );
    assert.equal(isPublishedAnimalSlug("mata-mata"), true);
    assert.equal(isPublishedAnimalSlug("definitely-not-a-real-animaldex-slug"), false);
    assert.equal(isPublishedLessonSlug("osprey"), true);
    assert.equal(isPublishedLessonSlug("definitely-not-a-real-animaldex-slug"), false);
});

test("every published animal slug has a page behind it", () => {
    // A slug in the index with no hand-coded entry and no snapshot entry passes the
    // middleware, then 404s in the route: giant-honey-bee did from 2026-10-28 to
    // 2026-12-24, because a hidden duplicate held its landing slug.
    const served = new Set([...speciesEntries.map((entry) => entry.slug), ...animalSnapshot.entries.map((entry) => entry.slug)]);
    assert.deepEqual(publishedSeoSlugs.animals.filter((slug) => !served.has(slug)), []);
});

test("renamed species slugs redirect from an unserved URL to a served page", () => {
    // /animals is closed SSG, so a slug a refresh renamed would 404 without
    // these (89 indexed URLs on 2026-10-28, e.g. lutra-lutra → european-otter; 17 more on 2026-12-24, and the
    // three double entries merged that day).
    const redirects = Object.entries(renamedSpeciesSlugs.redirects);
    const config = readFileSync(join(root, "..", "next.config.js"), "utf8");

    assert.ok(redirects.length >= 108);
    assert.equal(renamedSpeciesSlugs.redirects["lutra-lutra"], "european-otter");
    assert.equal(renamedSpeciesSlugs.redirects["ardea-cinerea"], "grey-heron");
    assert.equal(renamedSpeciesSlugs.redirects["phyllopteryx-eques"], "leafy-seadragon");
    for (const [from, to] of redirects) {
        assert.equal(isPublishedAnimalSlug(from), false, `${from} is published again; drop its redirect`);
        assert.equal(isPublishedAnimalSlug(to), true, `${from} redirects to ${to}, which is not published`);
    }
    assert.match(config, /require\("\.\/src\/data\/renamed-species-slugs\.json"\)/);
    assert.match(config, /Object\.entries\(renamedSpeciesSlugs\.redirects/);
    // The Venus Flytrap, a plant, left the dex on 2026-12-25: its pages lead to the directory.
    assert.deepEqual(renamedSpeciesSlugs.removed, ["dionaea-muscipula", "venus-flytrap"]);
    assert.ok(renamedSpeciesSlugs.removed.every((slug) => !isPublishedAnimalSlug(slug) && !isPublishedLessonSlug(slug)));
    assert.match(config, /renamedSpeciesSlugs\.removed/);
    assert.match(read("../package.json"), /"refresh:published-seo": "[^"]*refreshRenamedSpeciesSlugs\.mts"/);
});

test("a renamed species is found under its old name: its guide, its lesson and its chat", async () => {
    const load = createRequire(import.meta.url);
    const config = load("../../next.config.js") as {redirects: () => Promise<Array<{source: string; destination: string; permanent: boolean}>>};
    const rules = new Map((await config.redirects()).map((rule) => [rule.source, rule]));
    const serverOnly = load.resolve("server-only");
    load.cache[serverOnly] = {id: serverOnly, filename: serverOnly, loaded: true, exports: {}} as unknown as NodeJS.Module;
    const {getResolvedSpeciesBySlug} = await import("@/data/database-species-pages");

    for (const [from, to] of Object.entries(renamedSpeciesSlugs.redirects)) {
        assert.equal(isPublishedLessonSlug(from), false, `${from} has a lesson page of its own`);
        for (const prefix of ["", "/id"]) {
            const lesson = rules.get(`${prefix}/animal-powers/${from}`);
            assert.equal(rules.get(`${prefix}/animals/${from}`)?.destination, `/animals/${to}`);
            assert.equal(rules.get(`${prefix}/talk/${from}`)?.destination, `${prefix}/talk/${to}`);
            assert.deepEqual(lesson && [lesson.destination, lesson.permanent], isPublishedLessonSlug(to) ? [`/animal-powers/${to}`, true] : undefined, from);
        }
        // A chat that is open, or the Ark's, still asks for the animal by the old name.
        assert.equal((await getResolvedSpeciesBySlug(from))?.slug, (await getResolvedSpeciesBySlug(to))?.slug, from);
    }
    assert.equal((await getResolvedSpeciesBySlug("lutra-lutra"))?.slug, "european-otter");
    assert.equal(rules.get("/animal-powers/domestic-donkey-legacy-corrupt")?.destination, "/animal-powers/donkey");
    assert.equal(await getResolvedSpeciesBySlug("not-an-animal"), null);
});

test("stable SEO detail pages are static English SSG with dynamicParams=false", () => {
    const animals = read("app/[locale]/(composited)/animals/[slug]/page.tsx");
    const lessons = read("app/[locale]/(composited)/(answers)/animal-powers/[slug]/page.tsx");
    const pokemon = read("app/[locale]/(composited)/pokemon-animals/[slug]/page.tsx");
    const hybrids = read("app/[locale]/(composited)/animal-hybrids/[slug]/page.tsx");
    const tierList = read("app/[locale]/(composited)/tier-list/[slug]/page.tsx");
    const legendary = read("app/[locale]/(composited)/legendary-earth-beasts/[slug]/page.tsx");
    const locations = read("app/[locale]/(composited)/locations/[slug]/page.tsx");
    const comparisons = read("app/[locale]/(composited)/comparisons/[slug]/page.tsx");
    const powers = read("app/[locale]/(composited)/qualities/[slug]/page.tsx");

    for (const source of [animals, lessons, pokemon, hybrids, tierList, legendary, locations, comparisons, powers]) {
        assert.match(source, /export const dynamicParams = false/);
        assert.match(source, /export const revalidate = false/);
        assert.match(source, /export function generateStaticParams/);
    }

    assert.match(animals, /getPublishedEnglishAnimalStaticParams/);
    assert.match(lessons, /getPublishedEnglishLessonStaticParams/);
    assert.match(pokemon, /pokemonAnimalEntries/);
    assert.match(hybrids, /animalHybridEntries/);
    assert.match(tierList, /rankingPages\.flatMap/);
    assert.match(legendary, /legendaryEarthBeastEntries\.flatMap/);
    assert.match(locations, /locationPages\.flatMap/);
    assert.match(comparisons, /getPublishedEnglishComparisonStaticParams/);
    assert.match(powers, /getLocalPrincipleSlugs/);
});

test("unknown published-SEO slugs cannot invoke Supabase from the resolve path", () => {
    const catalog = read("data/database-species-pages.ts");
    const behavior = read("data/species-behavior-lessons.ts");
    const resolveSlice = catalog.slice(
        catalog.indexOf("async function resolveSpeciesBySlugOnce"),
        catalog.indexOf("export async function getResolvedSpeciesBySlug")
    );
    const lessonSlice = behavior.slice(
        behavior.indexOf("async function resolveBehaviorLessonBySlugOnce"),
        behavior.indexOf("export async function getBehaviorLessonBySlug")
    );

    assert.match(resolveSlice, /getSnapshotSpeciesBySlug/);
    assert.doesNotMatch(resolveSlice, /getDatabaseSpeciesBySlug/);
    assert.doesNotMatch(resolveSlice, /fetchSingleSpeciesFromCatalog/);
    assert.doesNotMatch(resolveSlice, /fetchCanonicalIdentityAlias/);
    assert.match(lessonSlice, /getSnapshotLessonBySlug/);
    assert.doesNotMatch(lessonSlice, /fetchCatalogLessonBySlug/);
    assert.match(catalog, /assertNoRemoteDuringSeoSsg/);
    assert.match(behavior, /assertNoRemoteDuringSeoSsg/);
    assert.doesNotMatch(catalog, /cache:\s*["']no-store["']/);
    assert.doesNotMatch(behavior, /cache:\s*["']no-store["']/);
});

test("collapsed /id detail families redirect to English and are not advertised", () => {
    const nextConfig = readFileSync(join(root, "..", "next.config.js"), "utf8");
    const middleware = read("middleware.ts");
    const metadata = read("lib/content-metadata.ts");
    const site = read("lib/site.ts");
    const toggle = read("app/[locale]/(composited)/_components/locale-toggle.tsx");
    const link = read("app/[locale]/_components/link.tsx");
    const sitemap = read("lib/build-sitemap.ts");

    assert.match(nextConfig, /source: "\/id\/animals\/:slug"/);
    assert.match(nextConfig, /destination: "\/animals\/:slug"/);
    assert.match(nextConfig, /source: "\/id\/animal-powers\/:slug"/);
    assert.match(nextConfig, /source: "\/id\/pokemon-animals\/:slug"/);
    assert.match(nextConfig, /source: "\/id\/animal-hybrids\/:slug"/);
    assert.match(nextConfig, /source: "\/id\/comparisons\/:slug"/);
    assert.match(nextConfig, /destination: "\/comparisons\/:slug"/);
    assert.match(nextConfig, /source: "\/id\/tier-list\/:slug"/);
    assert.match(nextConfig, /destination: "\/tier-list\/:slug"/);
    assert.doesNotMatch(nextConfig, /source: "\/id\/qualities\/:slug"/);
    assert.match(middleware, /matchCollapsedIdDetailPath/);
    assert.match(middleware, /NextResponse.redirect\(destination, 308\)/);
    assert.match(middleware, /resolveClosedSeoNamespacePath/);
    assert.match(middleware, /closedSeoNamespaceNotFoundResponse/);
    assert.match(middleware, /applyEnglishOnlyDetailLinkHeader/);
    assert.match(read("i18n.ts"), /alternateLinks: false/);
    assert.match(metadata, /isCollapsedEnglishDetailPath/);
    assert.match(metadata, /hreflangLocales/);
    assert.match(site, /isCollapsedEnglishDetailPath/);
    assert.match(toggle, /collapsedEnglishDetail/);
    assert.match(link, /isCollapsedEnglishDetailPath/);
    assert.match(sitemap, /308 to English/);
    assert.match(sitemap, /getQualityHubIndex/);
    assert.match(sitemap, /published-seo-comparison-pages/);
    assert.doesNotMatch(sitemap, /listMergedChallengeSitemapEntries/);
    assert.equal(isCollapsedEnglishDetailPath("/animals/tiger"), true);
    assert.equal(isCollapsedEnglishDetailPath("/animals"), false);
    assert.equal(isCollapsedEnglishDetailPath("/id/animals/tiger"), false);
    assert.deepEqual(matchCollapsedIdDetailPath("/id/animals/tiger"), {
        family: "animals",
        englishPath: "/animals/tiger"
    });
    assert.deepEqual(matchCollapsedIdDetailPath("/id/comparisons/aardwolf-vs-nurse-shark"), {
        family: "comparisons",
        englishPath: "/comparisons/aardwolf-vs-nurse-shark"
    });
    assert.equal(matchCollapsedIdDetailPath("/id/qualities/resilience"), null);
    assert.equal(isCollapsedEnglishDetailPath("/qualities/resilience"), false);
    assert.equal(isCollapsedEnglishDetailPath("/comparisons/aardwolf-vs-nurse-shark"), true);
    assert.equal(matchCollapsedIdDetailPath("/id/animals"), null);
    assert.deepEqual(matchCollapsedIdDetailPath("/id/tier-list/strongest-animals"), {
        family: "tier-list",
        englishPath: "/tier-list/strongest-animals"
    });
    assert.equal(isCollapsedEnglishDetailPath("/tier-list/strongest-animals"), true);
    // The hub keeps /id: its labels are localized.
    assert.equal(matchCollapsedIdDetailPath("/id/tier-list"), null);
    assert.equal(isCollapsedEnglishDetailPath("/tier-list"), false);
});

test("talk landing pages are SSG from the snapshot list, never the catalogue (CC 5)", () => {
    const page = read("app/[locale]/talk/[slug]/page.tsx");
    const data = read("data/talk-landing-pages.ts");
    const snapshot = JSON.parse(read("data/talk-landing-species.json")) as {entries: Array<{slug: string}>};

    // The route stays on-demand for every other chat, but its static params are the closed list.
    assert.match(page, /export const revalidate = 86400/);
    assert.match(page, /export function generateStaticParams\(\) \{\n    \/\/[^\n]*\n    return getTalkLandingStaticParams\(\);/);
    assert.match(page, /if \(isTalkLandingSlug\(params\.slug\)\)/);
    // The list is a snapshot in src/data; each page's facts come from the species snapshots.
    assert.match(data, /from "@\/data\/talk-landing-species\.json"/);
    assert.match(data, /getPublishedSpeciesForContent/);
    assert.doesNotMatch(data, /supabase|fetch\(|talk-animals|database-species-pages/);
    assert.ok(snapshot.entries.length >= 60);
    for (const entry of snapshot.entries) {
        assert.ok(isPublishedAnimalSlug(entry.slug) || Boolean(renamedSpeciesSlugs.redirects[entry.slug as keyof typeof renamedSpeciesSlugs.redirects]), `${entry.slug} is not a published species slug`);
    }
});

test("operator SEO snapshot refresh is not part of prebuild", () => {
    const packageJson = readFileSync(join(root, "..", "package.json"), "utf8");
    const refresh = readFileSync(join(root, "..", "scripts/refreshPublishedSeoSnapshots.mts"), "utf8");

    assert.match(packageJson, /"refresh:published-seo"/);
    assert.doesNotMatch(packageJson, /prebuild.*refresh:published-seo/);
    assert.match(refresh, /Do NOT add this to Next prebuild/);
    assert.match(refresh, /never fetches Supabase/);
});
