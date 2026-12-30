import assert from "node:assert/strict";
import test from "node:test";
import rangesFile from "@/data/exact-animal-ranges.json";
import {getNativeRangeRegionTier, nativeRangeRegionsNamed, resolveNativeRangePresentation} from "@/data/native-range";
import publishedSlugs from "@/data/published-seo-slugs.json";
import {withExactRange} from "@/lib/exact-animal-ranges";
import {speciesDescription} from "@/lib/species-name-lead";
import {getPublishedSpeciesForContent} from "@/lib/static-species-overlay";

const ranges = Object.entries(rangesFile.ranges as Record<string, string[]>);
/** Words of its own, or one of the map's few small regions ("Borneo"). */
const isExact = (range: string) => nativeRangeRegionsNamed(range)?.every((region) => getNativeRangeRegionTier(region) === "specific_land") ?? true;

test("an animal of one country or island says so, not only its part of the world", () => {
    const published = new Set(publishedSlugs.animals);
    const slugs = ranges.flatMap(([, list]) => list);
    assert.equal(new Set(slugs).size, slugs.length, "an animal stands under one range");
    for (const [range, list] of ranges) {
        assert.ok(isExact(range), `${range} is more exact than the map's large regions`);
        for (const slug of list) {
            assert.ok(published.has(slug), `${slug} is a published animal`);
            const {nativeRange} = getPublishedSpeciesForContent(slug)!.analysis;
            // A record that has since been given its own words keeps them.
            if (nativeRange !== range) assert.ok(isExact(nativeRange), `${slug} still says "${nativeRange}"`);
        }
    }
    assert.match(speciesDescription(getPublishedSpeciesForContent("toque-macaque")!, null), /Sri Lanka/);
});

test("the map card keeps its region", () => {
    for (const slug of ranges.flatMap(([, list]) => list)) {
        assert.equal(resolveNativeRangePresentation(getPublishedSpeciesForContent(slug)!).kind, "mapped", slug);
    }
});

test("a record that holds its habitat a second time gets its range", () => {
    // Its map showed Africa, guessed from the word "savanna".
    const frog = getPublishedSpeciesForContent("x-marked-snouted-tree-frog")!;
    assert.match(frog.analysis.nativeRange, /^Brazil, Colombia/);
    assert.match(frog.analysis.habitat, /savanna/);
    assert.match(speciesDescription(frog, null), /Range: Brazil, Colombia, Venezuela, and the Guianas\./);
});

test("a range written in words is left alone", () => {
    const entry = getPublishedSpeciesForContent("honduran-white-bat")!;
    const written = {...entry, analysis: {...entry.analysis, nativeRange: "Caribbean lowlands from Honduras to Panama"}};
    assert.equal(withExactRange(written), written);
});
