/**
 * Checks one location data file (or every group) before it joins the build:
 * species slugs exist as published pages, rosters are long enough, slugs are
 * unique and not already taken, and every field a page needs is present.
 *
 * The JSON files (the world pages of December 2026 and the rewritten first
 * guides) follow the same rules, and their pages may be `englishOnly`. A page
 * leaves `title` out unless it needs one of its own: the site writes it from
 * `placePhrase` and the live animal count.
 *
 *   npx tsx scripts/validateLocationPages.mts src/data/locations/europe-west.ts
 *   npx tsx scripts/validateLocationPages.mts            (every group file)
 */
import {createRequire} from "node:module";
import {existsSync, readdirSync, readFileSync} from "node:fs";
import path from "node:path";

const require = createRequire(import.meta.url);
require.cache[require.resolve("server-only")] = {id: "server-only", filename: "server-only", loaded: true, exports: {}} as never;

const {speciesEntries} = await import("../src/data/species");
const publishedSlugs = (await import("../src/data/published-seo-slugs.json", {with: {type: "json"}})).default as {animals: string[]};
const {getRankingPage} = await import("../src/data/rankings");
const {getChallenge} = await import("../src/data/challenges");
const {getBlogPost} = await import("../src/data/blog");
const {LOCATION_HUB_REGIONS} = await import("../src/data/location-types");
const {legacyLocationCaptureAreas, WATERS_WITHOUT_CAPTURE_AREA} = await import("../src/data/location-capture-areas");
const {locationCoordinates: firstCoordinates} = await import("../src/data/location-coordinates");
const {countPlaceAnimals} = await import("../src/data/place-animals");
const {LOCATION_TITLE_MAX, locationTitle} = await import("../src/lib/location-titles");

type Page = Record<string, any>;

const staticSlugs = new Set((speciesEntries as Array<{slug: string}>).map((entry) => entry.slug));
const dbSlugs = new Set(publishedSlugs.animals);
const speciesExists = (slug: string) => staticSlugs.has(slug) || dbSlugs.has(slug);

const groupDir = path.resolve("src/data/locations");
const groupFiles = readdirSync(groupDir).filter((file) => /\.(ts|json)$/.test(file)).map((file) => path.join(groupDir, file));
const files = process.argv.slice(2).length ? process.argv.slice(2).map((file) => path.resolve(file)) : groupFiles;

async function readPages(file: string): Promise<Page[] | undefined> {
    if (file.endsWith(".json")) {
        const pages = JSON.parse(readFileSync(file, "utf8"));
        return Array.isArray(pages) ? pages : undefined;
    }
    const mod = await import(file) as Record<string, unknown>;
    return Object.values(mod).find((value) => Array.isArray(value)) as Page[] | undefined;
}

// Slugs the hand-written file already owns.
const legacySource = readFileSync(path.resolve("src/data/locations.ts"), "utf8");
const legacySlugs = new Set(Array.from(legacySource.matchAll(/^\s{8}slug: "([^"]+)",/gm)).map((match) => match[1]));
// Every guide there is: related and parent slugs may point at any of them, also when only one file is checked.
const everySlug = new Set(legacySlugs);
for (const file of [...groupFiles, ...files]) for (const page of await readPages(file) ?? []) everySlug.add(page.slug);

const allSlugs = new Map<string, string>();
const problems: string[] = [];
let pageCount = 0;

for (const file of files) {
    const fromJson = file.endsWith(".json");
    const pages = await readPages(file);
    if (!pages) {
        problems.push(`${path.basename(file)}: ${fromJson ? "is no array" : "exports no array"}`);
        continue;
    }
    for (const page of pages) {
        pageCount++;
        const where = `${path.basename(file)} › ${page.slug ?? "(no slug)"}`;
        const need = ["slug", "name", "placePhrase", "regionType", "description", "searchIntents", "quickAnswer", "introduction", "whyItMatters", "animalsToSpot", "bestFor", "spottingTips", "faq", "hubRegion"];
        if (!fromJson) need.push("countryCode");
        for (const key of need) {
            if (page[key] == null || (Array.isArray(page[key]) && page[key].length === 0)) problems.push(`${where}: missing ${key}`);
        }
        if (page.slug && !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(page.slug)) problems.push(`${where}: slug must be lowercase-hyphenated`);
        if (page.slug && legacySlugs.has(page.slug)) problems.push(`${where}: slug already exists in src/data/locations.ts`);
        if (page.slug && allSlugs.has(page.slug)) problems.push(`${where}: duplicate slug (also in ${allSlugs.get(page.slug)})`);
        if (page.slug) allSlugs.set(page.slug, path.basename(file));
        const animals: Array<{speciesSlug: string; whyItFits?: string}> = page.animalsToSpot ?? [];
        if (animals.length < 10) problems.push(`${where}: only ${animals.length} animals (need 10+)`);
        const seen = new Set<string>();
        for (const animal of animals) {
            if (seen.has(animal.speciesSlug)) problems.push(`${where}: duplicate animal ${animal.speciesSlug}`);
            seen.add(animal.speciesSlug);
            if (!speciesExists(animal.speciesSlug)) problems.push(`${where}: unknown species slug ${animal.speciesSlug}`);
            if (!animal.whyItFits || animal.whyItFits.length < 40) problems.push(`${where}: ${animal.speciesSlug} whyItFits too short`);
        }
        if ((page.faq ?? []).length < 3) problems.push(`${where}: need 3+ FAQ entries`);
        if ((page.searchIntents ?? []).length < 5) problems.push(`${where}: need 5+ searchIntents`);
        if (page.hubRegion && !LOCATION_HUB_REGIONS.includes(page.hubRegion)) problems.push(`${where}: unknown hubRegion ${page.hubRegion}`);

        if (page.placePhrase && !/^(in|on|at|along) \S/.test(page.placePhrase)) problems.push(`${where}: placePhrase must start with in, on, at or along`);
        if (page.placePhrase && !page.title) {
            const title = locationTitle(page.placePhrase, countPlaceAnimals(page.slug));
            if (title.length > LOCATION_TITLE_MAX) problems.push(`${where}: title of ${title.length} characters, shorten placePhrase: ${title}`);
        }

        // The first guides have their map centre and capture area in two files of their own.
        const isFirstGuide = page.slug in firstCoordinates;
        const area = page.captureArea ?? legacyLocationCaptureAreas[page.slug] ?? {};
        const isWater = WATERS_WITHOUT_CAPTURE_AREA.has(page.slug);
        // A mountain range between countries has no single code, nor have the poles and the oceans.
        const hasOneCountry = !isFirstGuide && page.hubRegion !== "polar-and-oceans"
            && (page.regionType === "country" || (area.bboxCountryCodes ?? area.countryCodes ?? []).length === 1);
        if (page.countryCode ? !/^[A-Z]{2}$/.test(page.countryCode) : hasOneCountry) problems.push(`${where}: countryCode must be ISO alpha-2`);
        if (!isWater && !area.countryCodes && !area.bbox) problems.push(`${where}: captureArea needs countryCodes or bbox`);
        if (isWater && page.captureArea) problems.push(`${where}: a sea has no captureArea, a box around it is mostly the land beside it`);
        if (area.bbox && !(area.bbox.north > area.bbox.south && area.bbox.east > area.bbox.west)) problems.push(`${where}: bbox north/east must exceed south/west`);
        const c = page.coordinate ?? firstCoordinates[page.slug];
        if (!c || (Math.abs(c.lat) > 90 || Math.abs(c.lng) > 180 || !(c.zoom >= 2 && c.zoom <= 14))) problems.push(`${where}: bad coordinate`);

        for (const slug of page.rankingSlugs ?? []) if (!getRankingPage(slug)) problems.push(`${where}: unknown rankingSlug ${slug}`);
        for (const slug of page.challengeSlugs ?? []) if (!getChallenge(slug)) problems.push(`${where}: unknown challengeSlug ${slug}`);
        for (const slug of page.blogSlugs ?? []) if (!getBlogPost(slug)) problems.push(`${where}: unknown blogSlug ${slug}`);
        for (const slug of [...(page.relatedLocationSlugs ?? []), ...(page.parentSlug ? [page.parentSlug] : [])]) {
            if (slug === page.slug) problems.push(`${where}: names itself as related or parent`);
            else if (!everySlug.has(slug)) problems.push(`${where}: related/parent slug ${slug} is not a location page`);
        }
        // The first guides keep the picture files they came with; every later one gets its photo from the store.
        if (page.featuredImage && !(fromJson && existsSync(path.join("public", page.featuredImage.src)))) {
            problems.push(`${where}: leave featuredImage out; hero images are attached from location-hero-images.json`);
        }
    }
}

// The middleware sends /id/locations/<slug> to the English page by this list, so it must name exactly the English-only guides.
if (files.length === groupFiles.length) {
    const listed = new Set<string>(JSON.parse(readFileSync(path.resolve("src/data/english-only-location-slugs.json"), "utf8")));
    const englishOnly = new Set<string>();
    for (const file of files) for (const page of await readPages(file) ?? []) if (page.englishOnly) englishOnly.add(page.slug);
    for (const slug of englishOnly) if (!listed.has(slug)) problems.push(`${slug}: englishOnly, but not in english-only-location-slugs.json`);
    for (const slug of listed) if (!englishOnly.has(slug)) problems.push(`${slug}: in english-only-location-slugs.json, but not an englishOnly page`);
}

console.log(`${pageCount} pages in ${files.length} file(s)`);
if (problems.length) {
    console.log(problems.join("\n"));
    process.exit(1);
}
console.log("ok");
