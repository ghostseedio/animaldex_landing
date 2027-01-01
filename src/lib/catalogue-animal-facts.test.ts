import assert from "node:assert/strict";
import test from "node:test";
import snapshot from "@/data/published-seo-animal-pages.json";
import {CATALOGUE_ANIMAL_FACTS, saysNothing, withCatalogueAnimalFacts} from "@/lib/catalogue-animal-facts";
import {speciesCopy} from "@/lib/machine-copies/species";
import {getSnapshotSpeciesBySlug, listSnapshotComparisons, listSnapshotSpecies} from "@/lib/published-seo-page-data";
import {isSpeciesPageIndexable} from "@/lib/species-indexability";
import {getPublishedSpeciesForContent} from "@/lib/static-species-overlay";
import {speciesEntries, type SpeciesEntry} from "@/data/species";

/** A crab under a name no catalogue of species has: nothing can be said of its range or its life. */
const UNKNOWN_CRAB = "barytelphusa-assamensis";

/** Names of principles say what an animal teaches, so only text that names nothing else is meant here. */
const texts = (entry: SpeciesEntry) => [
    entry.analysis.summary, entry.analysis.habitat, ...entry.analysis.identification, ...entry.premiumDetails.behaviorTraits, ...entry.premiumDetails.whyInteresting,
    ...Object.values(entry.databaseSource?.fieldGuide ?? {}).filter((value): value is string => typeof value === "string")
];

test("no catalogue animal fills its guide with a placeholder or a sentence pattern", () => {
    const empty = listSnapshotSpecies().filter((entry) => texts(entry).some(saysNothing)).map((entry) => entry.slug);
    assert.deepEqual(empty, [UNKNOWN_CRAB], "write their facts into src/data/catalogue-animal-facts.json");
    assert.equal(isSpeciesPageIndexable(getSnapshotSpeciesBySlug(UNKNOWN_CRAB)!), false);
});

test("the hand-written facts reach the page and the text copy, with the animal's range on the map", () => {
    const raw = new Map((snapshot.entries as unknown as SpeciesEntry[]).map((entry) => [entry.slug, entry]));
    for (const [slug, facts] of Object.entries(CATALOGUE_ANIMAL_FACTS)) {
        const entry = getSnapshotSpeciesBySlug(slug);
        assert.ok(entry, `${slug} is in the catalogue snapshot`);
        assert.ok(entry.analysis.nativeRangeKeys?.length || slug === UNKNOWN_CRAB, `${slug} has its map regions`);
        if (facts.summary && saysNothing(raw.get(slug)?.analysis.summary)) assert.equal(entry.analysis.summary, facts.summary, slug);
        if (facts.identification) assert.ok(speciesCopy(slug)?.includes(entry.analysis.identification[0]), `${slug}.md names a field mark`);
        for (const text of [facts.summary, facts.habitat, ...(facts.identification ?? []), ...(facts.whyInteresting ?? [])]) {
            if (text !== undefined) assert.doesNotMatch(text, /—| {2}|https?:|^\s*$/, slug);
        }
    }
});

const rawEntry = (slug: string) => (snapshot.entries as unknown as SpeciesEntry[]).find((entry) => entry.slug === slug)!;

/** What somebody might write in the catalogue one day, marked with a version of its own as every rewrite there is. */
const rewritten = (raw: SpeciesEntry): SpeciesEntry => ({
    ...raw,
    analysis: {...raw.analysis, summary: "A real sentence about this animal, written in the catalogue.", identification: ["Red head.", "Long tail."]},
    premiumDetails: {...raw.premiumDetails, behaviorTraits: ["It sings at dawn."]},
    databaseSource: {...raw.databaseSource!, fieldGuideVersion: "manual_20270401"}
});

test("a text the catalogue has since been given wins over ours", () => {
    for (const slug of ["antarctic-petrel", "african-skimmer"]) {
        const written = rewritten(rawEntry(slug));
        const result = withCatalogueAnimalFacts(written);
        assert.equal(result.analysis.summary, written.analysis.summary, slug);
        assert.deepEqual(result.analysis.identification, written.analysis.identification, slug);
        assert.deepEqual(result.premiumDetails.behaviorTraits, ["It sings at dawn."], slug);
    }
});

test("our facts, which have sources, go before the texts the catalogue got without any", () => {
    const raw = rawEntry("african-skimmer");
    const ours = CATALOGUE_ANIMAL_FACTS["african-skimmer"];
    assert.equal(raw.databaseSource?.fieldGuideVersion, "fill_20261229");
    assert.ok(!saysNothing(raw.analysis.summary));
    const {analysis, premiumDetails, databaseSource} = withCatalogueAnimalFacts(raw);
    assert.equal(analysis.summary, ours.summary);
    assert.deepEqual(analysis.identification, ours.identification);
    assert.equal(analysis.habitat, `Native range keys: sub_saharan_africa. ${ours.habitat}`);
    assert.deepEqual(premiumDetails.lookalikes, ours.lookalikes);
    assert.equal(databaseSource?.fieldGuide.dietSummary, ours.fieldGuide?.dietSummary);
    assert.equal(databaseSource?.fieldGuide.lifespanEstimate, null, "nothing is said where no source says anything");
});

test("our facts also go before the plain lines that replaced the sentence patterns of July", () => {
    const raw = rawEntry("african-pygmy-kingfisher");
    const ours = CATALOGUE_ANIMAL_FACTS["african-pygmy-kingfisher"];
    assert.ok(!saysNothing(raw.analysis.summary) && raw.analysis.summary !== ours.summary);
    const {analysis} = withCatalogueAnimalFacts(raw);
    assert.equal(analysis.summary, ours.summary);
    assert.deepEqual(analysis.identification, ours.identification);
});

test("what to do after a bite or a sting reaches the page, also where the app has a short guide of its own", () => {
    for (const [slug, advice] of [["southern-flannel-moth", "never touch it"], ["giant-caribbean-anemone", "nobody should touch it"], ["timber-rattlesnake", "call the emergency number"]]) {
        assert.equal(rawEntry(slug).databaseSource?.fieldGuideVersion, "page_lesson_20261231");
        assert.ok(texts(getSnapshotSpeciesBySlug(slug)!).some((text) => text.includes(advice)), slug);
        assert.ok(speciesCopy(slug)?.includes(advice), `${slug}.md`);
    }
});

test("a scientific name the catalogue misspells is right on the page, in its search words and in the text copy", () => {
    const corrected = Object.entries(CATALOGUE_ANIMAL_FACTS).filter(([, facts]) => facts.scientificName);
    assert.ok(corrected.length >= 2);
    for (const [slug, {scientificName}] of corrected) {
        const entry = getSnapshotSpeciesBySlug(slug)!;
        const misspelt = rawEntry(slug).analysis.scientificName;
        assert.notEqual(misspelt, scientificName, `${slug} is spelt right in the catalogue now: take the name out of our facts`);
        assert.equal(entry.analysis.scientificName, scientificName);
        assert.ok(!entry.searchIntents.includes(misspelt));
        assert.ok(speciesCopy(slug)?.includes(scientificName!));
        assert.ok(!speciesCopy(slug)?.includes(misspelt));
    }
});

test("no published text talks to its editors, or calls the animals by letters", () => {
    const snake = getPublishedSpeciesForContent("korean-rat-snake");
    assert.ok(snake?.premiumDetails.behaviorTraits.some((fact) => fact.startsWith("Its long body is close to the dragons of Korean art")));
    for (const {slug} of [...speciesEntries, ...listSnapshotSpecies()]) {
        const {analysis, premiumDetails} = getPublishedSpeciesForContent(slug)!;
        assert.doesNotMatch(JSON.stringify([analysis, premiumDetails]), /species anchor|anchor species for/i, slug);
    }
    const pairs = listSnapshotComparisons();
    assert.ok(pairs.length > 800);
    for (const pair of pairs) assert.doesNotMatch(JSON.stringify(pair), /\bAnimal [AB]\b/, pair.slug);
});
