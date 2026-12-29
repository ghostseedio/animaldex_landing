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

test("a text the catalogue has since been given wins over ours", () => {
    const [slug] = Object.entries(CATALOGUE_ANIMAL_FACTS).find(([, facts]) => facts.summary && facts.identification) ?? [];
    const raw = (snapshot.entries as unknown as SpeciesEntry[]).find((entry) => entry.slug === slug);
    assert.ok(raw);
    const written = {...raw, analysis: {...raw.analysis, summary: "A real sentence about this animal, written in the catalogue.", identification: ["Red head.", "Long tail."]}};
    const result = withCatalogueAnimalFacts({...written, premiumDetails: {...raw.premiumDetails, behaviorTraits: ["It sings at dawn."]}});
    assert.equal(result.analysis.summary, written.analysis.summary);
    assert.deepEqual(result.analysis.identification, written.analysis.identification);
    assert.deepEqual(result.premiumDetails.behaviorTraits, ["It sings at dawn."]);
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
    const dikDiks = pairs.find(({slug}) => slug === "dik-dik-1637-vs-kirks-dik-dik");
    assert.match(dikDiks?.quickVerdict ?? "", /The edge goes to the bigger, faster, more dominant dik-dik .* The smaller dik-dik is slightly more perceptive, which helps/);
});
