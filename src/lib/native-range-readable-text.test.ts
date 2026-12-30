import assert from "node:assert/strict";
import test from "node:test";
import {nativeRangeFacts} from "@/app/[locale]/(composited)/animals/[slug]/native-range-map-card";
import en from "@/data/locales/en.json";
import id from "@/data/locales/id.json";
import {resolveNativeRangePresentation, withReadableRangeText} from "@/data/native-range";
import {rangeRegionsOf} from "@/lib/animal-range-regions";
import {CATALOGUE_ANIMAL_FACTS} from "@/lib/catalogue-animal-facts";
import {getSnapshotSpeciesBySlug, listSnapshotAnimalSlugs} from "@/lib/published-seo-page-data";
import {getPublishedSpeciesForContent} from "@/lib/static-species-overlay";
import type {SpeciesEntry} from "@/data/species";
import animalSnapshot from "@/data/published-seo-animal-pages.json";
import publishedSlugs from "@/data/published-seo-slugs.json";

function mapShape(entry: SpeciesEntry) {
    const presentation = resolveNativeRangePresentation(entry);
    if (presentation.kind !== "mapped") return presentation.kind;
    const {habitatText: _prose, ...shape} = presentation.descriptor;
    return shape;
}

/** Small places without a shape of their own on the map, and the large region that is drawn around each. */
const LIES_IN: Record<string, string> = {
    scotland: "europe", tasmania: "australia_oceania", bali: "southeast_asia", borneo: "southeast_asia", java: "southeast_asia",
    west_java: "southeast_asia", east_java: "southeast_asia", sumatra: "southeast_asia", northern_thailand: "southeast_asia", southern_thailand: "southeast_asia"
};
const drawn = (keys: readonly string[]) => keys.filter((key) => !keys.includes(LIES_IN[key])).sort();

const KEYED = "Native range keys: north_america, sub_saharan_africa. Still or slow-moving fresh water: ponds and swamps.";

test("the catalog's range-keys line moves off the reader-facing text", () => {
    const analysis = withReadableRangeText({
        summary: "",
        scientificName: "",
        category: "",
        identification: [],
        habitat: KEYED,
        nativeRange: KEYED,
        rarityScore: 0,
        rarityReason: ""
    });

    assert.equal(analysis.habitat, "Still or slow-moving fresh water: ponds and swamps.");
    assert.equal(analysis.nativeRange, "North America, Sub-Saharan Africa");
    assert.deepEqual(analysis.nativeRangeKeys, ["north_america", "sub_saharan_africa"]);
});

test("a habitat that was only keys becomes region names", () => {
    const analysis = withReadableRangeText({
        summary: "", scientificName: "", category: "", identification: [],
        habitat: "Native range keys: europe.", nativeRange: "Native range keys: europe.",
        rarityScore: 0, rarityReason: ""
    });

    assert.equal(analysis.habitat, "Europe");
    assert.equal(analysis.nativeRange, "Europe");
});

test("no published animal page shows raw range keys, and every map keeps the catalogue's regions, save those set by hand", () => {
    const raw = new Map((animalSnapshot.entries as unknown as SpeciesEntry[]).map((entry) => [entry.slug, entry]));
    let keyed = 0;
    const byHand: string[] = [];
    for (const slug of listSnapshotAnimalSlugs()) {
        const entry = getSnapshotSpeciesBySlug(slug) as SpeciesEntry;
        assert.doesNotMatch(entry.analysis.habitat, /native range keys/i, slug);
        assert.doesNotMatch(entry.analysis.nativeRange, /native range keys/i, slug);
        if (entry.analysis.nativeRangeKeys?.length) {
            keyed += 1;
            // Same regions and tier as reading the keys out of the raw text; only the prose changes.
            const written = CATALOGUE_ANIMAL_FACTS[slug]?.regions;
            if (written) assert.deepEqual([...entry.analysis.nativeRangeKeys].sort(), [...written].sort(), slug);
            else assert.deepEqual(mapShape(entry), mapShape(raw.get(slug)!), slug);

            const shape = mapShape(entry);
            if (typeof shape === "string") continue; // A pet: words, no map.
            const fixed = rangeRegionsOf(slug);
            if (fixed) byHand.push(slug);
            assert.deepEqual([...shape.regions].sort(), drawn(fixed ?? entry.analysis.nativeRangeKeys), slug);
        }
    }
    assert.ok(keyed > 1000, `expected the catalog-keyed pages, saw ${keyed}`);
    // Only here did the catalogue's own regions leave out something, or have one too many (the bamboo rat). Every other map
    // set by hand was a guess from the words. The snouted tree frog is not counted: its record names South America since
    // 30 December 2026, as the map by hand does, and the copy here learns that at its next refresh.
    assert.deepEqual(byHand.filter((slug) => slug !== "x-marked-snouted-tree-frog").sort(), [
        "common-house-spider", "happy-face-spider", "kikiki-huna-fairyfly", "liposcelis-bostrychophila",
        "mossy-leaf-tailed-stick-insect", "northern-white-cheeked-gibbon", "red-bird-of-paradise", "sumatran-bamboo-rat",
        "yellow-banded-millipede"
    ]);
});

test("a wild animal is not domesticated because of the letters in its name", () => {
    // "cat" stands in Lemur catta, Suricata, Cathartes, Cacatua and truncatus; the card called about 75 wild animals "Domesticated worldwide".
    for (const slug of ["meerkat", "ring-tailed-lemur", "turkey-vulture", "common-bottlenose-dolphin", "umbrella-cockatoo", "bobcat", "prairie-dog", "electric-catfish", "siamese-crocodile", "greater-bulldog-bat"]) {
        const presentation = resolveNativeRangePresentation(getPublishedSpeciesForContent(slug)!);
        assert.notEqual(presentation.kind, "textOnly", slug);
    }
    const kept = publishedSlugs.animals.filter((slug) => resolveNativeRangePresentation(getPublishedSpeciesForContent(slug)!).kind === "textOnly");
    assert.ok(kept.includes("domestic-dog") && kept.includes("maine-coon-cat"), kept.join(", "));
    for (const slug of kept) assert.match(getPublishedSpeciesForContent(slug)!.analysis.scientificName, /^(?:Felis catus|Canis lupus familiaris)/, slug);
});

test("the range card speaks to readers, names each region once, and domesticates no pest", () => {
    const facts = (slug: string) => nativeRangeFacts(getPublishedSpeciesForContent(slug)!)!;
    assert.deepEqual(facts("house-fly"), {kind: "Broad land range", place: "Worldwide around people and livestock", regions: [], world: null, habitat: facts("house-fly").habitat});
    assert.deepEqual(facts("fruit-fly").regions.map((region) => region.name), ["Sub-Saharan Africa", "Worldwide with people"]);
    assert.equal(facts("domestic-cattle").place, "Domesticated worldwide");
    for (const slug of publishedSlugs.animals) {
        const card = nativeRangeFacts(getPublishedSpeciesForContent(slug)!);
        // Either a map with its regions beside it, or their names in words: never the names twice.
        if (card) assert.equal(card.regions.length > 0, card.world !== null, slug);
    }
    for (const words of [en, id]) assert.doesNotMatch(JSON.stringify(words), /web build|overlay regional/);
});
