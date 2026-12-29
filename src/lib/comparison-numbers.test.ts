import assert from "node:assert/strict";
import {createRequire} from "node:module";
import test from "node:test";
import animalPages from "@/data/published-seo-animal-pages.json";
import comparisonPages from "@/data/published-seo-comparison-pages.json";
import overlay from "@/data/published-seo-static-species-overlay.json";
import {challengeEntries} from "@/data/challenges";
import {getSpeciesBySlug} from "@/data/species";
import {STAT_LESSONS} from "@/lib/stat-lessons";

// species-stats.ts can also ask the database, so it is marked server-only; nothing here does.
const load = createRequire(import.meta.url);
const serverOnly = load.resolve("server-only");
load.cache[serverOnly] = {id: serverOnly, filename: serverOnly, loaded: true, exports: {}, children: [], paths: []} as unknown as NodeJS.Module;
const {resolveLocalSpeciesStats} = load("../data/species-stats") as typeof import("@/data/species-stats");
const {buildComparisonSpeciesFallback} = load("../data/species-comparisons") as typeof import("@/data/species-comparisons");

type Numbers = Record<string, number>;
const own = new Map<string, Numbers>();
for (const entry of (animalPages as unknown as {entries: Array<{slug: string; databaseSource?: {canonicalGameStats?: Numbers | null}}>}).entries) {
    if (entry.databaseSource?.canonicalGameStats) own.set(entry.slug, entry.databaseSource.canonicalGameStats);
}
for (const [slug, entry] of Object.entries((overlay as unknown as {entries: Record<string, {canonicalGameStats?: Numbers | null}>}).entries)) {
    if (entry.canonicalGameStats) own.set(slug, entry.canonicalGameStats);
}
/** What a comparison page starts from: the hand-written entry as it is, or a stand-in for an animal only the catalogue has. */
const asOnAComparison = (slug: string) => resolveLocalSpeciesStats(getSpeciesBySlug(slug) ?? buildComparisonSpeciesFallback(slug));

test("a comparison page shows the numbers of the animal's own page, not an estimate", () => {
    const pairs = [...challengeEntries, ...(comparisonPages as unknown as {entries: Array<{animalASlug: string; animalBSlug: string}>}).entries];
    const slugs = new Set(pairs.flatMap((pair) => [pair.animalASlug, pair.animalBSlug]).filter((slug) => own.has(slug)));
    assert.ok(slugs.size > 500, `only ${slugs.size} compared animals have numbers of their own`);
    const wrong = Array.from(slugs).filter((slug) => {
        const shown = asOnAComparison(slug);
        return shown.statsSource !== "species_profile" || Object.entries(own.get(slug)!).some(([key, value]) => shown.stats?.[key as "size"] !== value);
    });
    assert.deepEqual(wrong, []);
});

test("an animal's second page shows the numbers of the original", () => {
    assert.ok(!own.has("cat") && own.has("domestic-cat"));
    assert.deepEqual(asOnAComparison("cat").stats, asOnAComparison("domestic-cat").stats);
});

test("the example animals of the five stats carry their own page's number", () => {
    for (const {key, high, low} of STAT_LESSONS) {
        for (const example of [high, low]) assert.equal(example.value, asOnAComparison(example.slug).stats?.[key], `${example.name}, ${key}`);
    }
});
