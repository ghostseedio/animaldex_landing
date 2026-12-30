#!/usr/bin/env node

/**
 * Rebuild src/data/published-seo-slugs.json from the pages it lists now, the
 * indexed catalog species and the local static species/lesson slugs.
 *
 * Operator-run or CI-run before publishing newly catalogued species.
 * Do NOT add this to Next prebuild: it must not read the database at deploy time.
 *
 * Tradeoff: unknown slugs 404 with zero Supabase. A species added only in the
 * database is not publicly indexable until this file is refreshed.
 *
 * Usage:
 *   yarn refresh:published-seo-slugs
 */

import {readdirSync, readFileSync, writeFileSync} from "node:fs";
import {dirname, join} from "node:path";
import {fileURLToPath} from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const outputPath = join(root, "src/data/published-seo-slugs.json");
const dataRoot = join(root, "src/data");

const SLUG_RE = /\bslug:\s*"([a-z0-9-]+)"/g;

function walkTsFiles(dir, files = []) {
    for (const entry of readdirSync(dir, {withFileTypes: true})) {
        const full = join(dir, entry.name);
        if (entry.isDirectory()) {
            walkTsFiles(full, files);
            continue;
        }
        if (entry.name.endsWith(".ts")) {
            files.push(full);
        }
    }
    return files;
}

function collectLocalSlugs() {
    const animals = new Set();
    const lessons = new Set();

    for (const file of walkTsFiles(dataRoot)) {
        const name = file.slice(dataRoot.length + 1);
        // More about a lesson that is listed, with the article that belongs to it ("lion-symbolism"): no new pages.
        if (name.startsWith("lesson-breakdowns/")) continue;
        const text = readFileSync(file, "utf8");
        const slugs = [...text.matchAll(SLUG_RE)].map((match) => match[1]);
        if (name.startsWith("species") || name.startsWith("legendary")) {
            for (const slug of slugs) animals.add(slug);
        }
        if (name.includes("lesson") || name.includes("behavior") || name.startsWith("species")) {
            for (const slug of slugs) lessons.add(slug);
        }
    }

    animals.add("tiger");
    lessons.add("hippopotamus");
    lessons.add("osprey");
    lessons.delete("what-if-every-animal-is-a-lesson");
    return {animals, lessons};
}

/**
 * The pages that are listed now. A listed page stays, also that of an animal
 * the catalog gives no number (a breed), unless its species was renamed,
 * merged or taken out of the dex. The live sitemap is no such list: it leaves
 * out the second page of an animal that has two, and names pages that are no
 * species (/animals/a-z).
 */
function collectListedSlugs() {
    const {animals, lessons} = JSON.parse(readFileSync(outputPath, "utf8"));
    if (!animals?.length || !lessons?.length) throw new Error(`${outputPath} lists no animals or no lessons: bring back its last good version first`);
    return {animals, lessons};
}

function mergeSorted(left, right) {
    return [...new Set([...left, ...right])].sort((a, b) => a.localeCompare(b));
}

function readEnv(name) {
    for (const file of [".env.local", ".env"]) {
        try {
            const match = readFileSync(join(root, file), "utf8").match(new RegExp(`^${name}=(.*)$`, "m"));
            const value = match?.[1]?.trim().replace(/^["']|["']$/g, "");
            if (value) return value;
        } catch {}
    }
    return process.env[name]?.trim() || "";
}

/**
 * Every indexed catalog species (AnimalDex number set, not hidden), slugged the
 * way the site does. Reading the catalog directly means a species can't miss
 * its page just because the list of published pages predates it.
 * Keyed by species_profile_id, so a renamed species can be followed.
 * `mergedInto`: hidden entries that were merged into another one, to the kept
 * entry's id, so a merged species can be followed too. `hidden`: every hidden
 * entry's id; one that was not merged was taken out of the dex.
 */
async function collectIndexedCatalogSlugs() {
    const url = readEnv("SUPABASE_URL") || readEnv("NEXT_PUBLIC_SUPABASE_URL");
    const key = readEnv("SUPABASE_SERVICE_ROLE_KEY") || readEnv("SUPABASE_ANON_KEY") || readEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY");
    if (!url || !key) {
        console.warn("No Supabase credentials: only the pages that are listed already stay published.");
        return {slugs: new Map(), mergedInto: new Map(), hidden: new Set()};
    }
    const {isNonCanonicalLifeStageCatalogIdentity} = await import("../src/lib/species-life-stage-policy.ts");
    const headers = {apikey: key, Authorization: `Bearer ${key}`};
    async function all(table, select, filter = "animaldex_number=not.is.null&order=animaldex_number.asc") {
        const rows = [];
        for (let offset = 0; ; offset += 1000) {
            const response = await fetch(`${url}/rest/v1/${table}?select=${select}&${filter}&offset=${offset}&limit=1000`, {headers});
            if (!response.ok) throw new Error(`${table} ${response.status}`);
            const page = await response.json();
            rows.push(...page);
            if (page.length < 1000) break;
        }
        return rows;
    }
    const [profiles, catalog, hidden] = await Promise.all([
        all("species_profiles", "id,animaldex_number,catalog_status"),
        all("species_catalog_v1", "species_profile_id,landing_page_slug,normalized_identity_key"),
        all("species_profiles", "id,canonical_species_profile_id", "catalog_status=eq.hidden&order=id.asc")
    ]);
    const numbers = new Map(profiles.filter((row) => row.catalog_status !== "hidden").map((row) => [row.id, row.animaldex_number]));
    const slugs = new Map();
    for (const row of catalog) {
        const number = numbers.get(row.species_profile_id);
        if (number === undefined || isNonCanonicalLifeStageCatalogIdentity(row.normalized_identity_key)) continue;
        const landing = row.landing_page_slug?.trim() || "";
        const stripped = landing.endsWith(`-${number}`) ? landing.slice(0, -`-${number}`.length) : landing;
        const slug = (stripped || (row.normalized_identity_key ?? "").trim().replace(/_/g, "-"))
            .toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "");
        if (slug) slugs.set(row.species_profile_id, slug);
    }
    const merged = hidden.filter((row) => row.canonical_species_profile_id && row.canonical_species_profile_id !== row.id);
    return {slugs, mergedInto: new Map(merged.map((row) => [row.id, row.canonical_species_profile_id])), hidden: new Set(hidden.map((row) => row.id))};
}

/**
 * Published pages whose species has another slug in the catalog now, old → new
 * (ardea-cinerea → grey-heron), or was merged into another species
 * (phyllopteryx-eques → leafy-seadragon). The list still has the old slug, so
 * without this it stays in the index with no page behind it, and
 * refreshRenamedSpeciesSlugs.mts never sees it go, so never redirects it.
 * `removed`: pages of entries taken out of the dex (Venus Flytrap, a plant).
 */
function renamedSinceSnapshot({slugs, mergedInto, hidden}, localAnimals) {
    const snapshot = JSON.parse(readFileSync(join(dataRoot, "published-seo-animal-pages.json"), "utf8"));
    const live = new Set(slugs.values());
    const keptEntry = (id) => {
        const seen = new Set();
        while (mergedInto.has(id) && !seen.has(id)) {
            seen.add(id);
            id = mergedInto.get(id);
        }
        return id;
    };
    const renamed = new Map();
    const merged = new Map();
    const removed = [];
    for (const {slug, speciesProfileId} of snapshot.entries) {
        const current = slugs.get(keptEntry(speciesProfileId));
        if (current === slug || live.has(slug) || localAnimals.has(slug)) continue;
        if (!current) {
            if (hidden.has(speciesProfileId)) removed.push(slug);
            continue;
        }
        renamed.set(slug, current);
        if (mergedInto.has(speciesProfileId)) merged.set(slug, current);
    }
    return {renamed, merged, removed};
}

/**
 * Page names of the animals that wait. A new animal gets its page when somebody has checked it and written its facts
 * (src/data/catalogue-animal-facts.json), unless its page name is wrong: src/data/held-back-animals.json, because an
 * address is hard to change once it is public. Its number says nothing: a free one goes to the next new animal.
 * A listed page stays.
 */
function waitingForAPage(catalogSlugs, listedNow) {
    const animalsOf = (file) => JSON.parse(readFileSync(join(dataRoot, file), "utf8")).animals;
    const facts = animalsOf("catalogue-animal-facts.json");
    const wrongName = animalsOf("held-back-animals.json");
    return new Set([...catalogSlugs].filter((slug) => !listedNow.has(slug) && (!Object.hasOwn(facts, slug) || Object.hasOwn(wrongName, slug))));
}

/**
 * A merged species leaves nothing in the snapshot that says where it went, so
 * its redirect is recorded here, and so is a removed species' slug;
 * refreshRenamedSpeciesSlugs.mts, the last step, keeps both, follows later
 * renames of the kept species and sorts the file.
 */
function recordMergedAndRemoved(merged, removed) {
    if (!merged.size && !removed.length) return;
    const path = join(dataRoot, "renamed-species-slugs.json");
    const file = JSON.parse(readFileSync(path, "utf8"));
    file.redirects = {...file.redirects, ...Object.fromEntries(merged)};
    file.removed = [...new Set([...(file.removed ?? []), ...removed])];
    writeFileSync(path, `${JSON.stringify(file, null, 2)}\n`);
}

const local = collectLocalSlugs();
const listed = collectListedSlugs();
const catalog = await collectIndexedCatalogSlugs();
const {renamed, merged, removed} = renamedSinceSnapshot(catalog, local.animals);
recordMergedAndRemoved(merged, removed);
// A slug that an earlier refresh already moved or removed can be on the list again (two branches merged): follow those too,
// unless the slug is in use again.
const recorded = JSON.parse(readFileSync(join(dataRoot, "renamed-species-slugs.json"), "utf8"));
const inUse = new Set([...catalog.slugs.values(), ...local.animals]);
const gone = new Set(recorded.removed ?? []);
const followRenames = (slugs) => [...slugs]
    .map((slug) => renamed.get(slug) ?? (inUse.has(slug) ? undefined : recorded.redirects?.[slug]) ?? slug)
    .filter((slug) => inUse.has(slug) || !gone.has(slug));
const animals = mergeSorted(local.animals, followRenames(listed.animals));
const waiting = waitingForAPage(catalog.slugs.values(), new Set(animals));
// A lesson page that next.config.js forwards leaves the list.
const forwardedLessons = JSON.parse(readFileSync(join(dataRoot, "moved-guides.json"), "utf8"))["animal-powers"];
const payload = {
    generatedAt: new Date().toISOString().slice(0, 10),
    source: "the pages listed before plus indexed catalog species plus local static species/lesson slugs",
    animals: mergeSorted(animals, [...catalog.slugs.values()].filter((slug) => !waiting.has(slug))),
    lessons: mergeSorted(local.lessons, followRenames(listed.lessons)).filter((slug) => !Object.hasOwn(forwardedLessons, slug))
};

writeFileSync(outputPath, `${JSON.stringify(payload, null, 2)}\n`);
console.log(`wrote ${outputPath}`);
console.log(`animals ${payload.animals.length}`);
console.log(`lessons ${payload.lessons.length}`);
console.log(`renamed or merged since the last snapshot ${renamed.size}${renamed.size ? `: ${[...renamed].map(([from, to]) => `${from} -> ${to}`).join(", ")}` : ""}`);
if (removed.length) console.log(`taken out of the dex: ${removed.join(", ")}`);
if (waiting.size) console.log(`waiting for a page (${waiting.size}), for their facts in src/data/catalogue-animal-facts.json or for a better name in held-back-animals.json: ${[...waiting].join(", ")}`);
console.log("New database-only species stay unpublished until this file is refreshed.");
