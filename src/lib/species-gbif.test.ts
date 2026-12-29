import {strict as assert} from "node:assert";
import {test} from "node:test";
import publishedSlugs from "@/data/published-seo-slugs.json";
import speciesGbif from "@/data/species-gbif.json";
import {speciesGbifKey, speciesGbifUrl} from "@/lib/seo/species-gbif";
import {isOneSpeciesPage, sureGbifKey, type GbifMatch, type GbifPage} from "@/lib/seo/species-gbif-match";
import {isBreedSpeciesEntry} from "@/lib/species-breed";
import {getPublishedSpeciesForContent} from "@/lib/static-species-overlay";

const lion: GbifPage = {scientificName: "Panthera leo", kind: "species"};
const exact: GbifMatch = {key: 5219404, rank: "SPECIES", type: "EXACT", status: "ACCEPTED", name: "Panthera leo"};

test("an exact, accepted match at species or subspecies rank counts", () => {
    assert.equal(sureGbifKey(lion, exact), 5219404);
    assert.equal(sureGbifKey({scientificName: "Panthera leo persica"}, {...exact, key: 7193927, rank: "SUBSPECIES"}), 7193927);
});

test("no match, a match on the genus only and a doubtful name do not count", () => {
    assert.equal(sureGbifKey(lion, null), null);
    assert.equal(sureGbifKey(lion, {...exact, key: null}), null);
    assert.equal(sureGbifKey(lion, {...exact, rank: "GENUS", type: "HIGHERRANK"}), null);
    assert.equal(sureGbifKey(lion, {...exact, status: "DOUBTFUL"}), null);
});

test("another spelling of the same name counts, a neighbour does not", () => {
    const page = {scientificName: "Pomatostomus rhuficeps"};
    assert.equal(sureGbifKey(page, {key: 1, rank: "SPECIES", type: "FUZZY", status: "ACCEPTED", name: "Pomatostomus ruficeps"}), 1);
    assert.equal(sureGbifKey({scientificName: "Carpodacus rosaceus"}, {key: 2, rank: "SPECIES", type: "FUZZY", status: "ACCEPTED", name: "Carpodacus roseus"}), null);
    assert.equal(sureGbifKey({scientificName: "Panthera leo"}, {key: 3, rank: "SPECIES", type: "FUZZY", status: "ACCEPTED", name: "Pantherina leo"}), null);
});

test("a synonym counts when the accepted name is the same animal in another genus", () => {
    const old: GbifMatch = {key: 4, rank: "SPECIES", type: "EXACT", status: "SYNONYM", name: "Felis concolor", acceptedName: "Puma concolor"};
    assert.equal(sureGbifKey({scientificName: "Felis concolor"}, old), 4);
    assert.equal(sureGbifKey({scientificName: "Felis concolor"}, {...old, acceptedName: "Puma yagouaroundi"}), null);
    assert.equal(sureGbifKey({scientificName: "Felis concolor"}, {...old, acceptedName: null}), null);
});

test("a breed, a whole group and a rock formation are not one species", () => {
    assert.equal(sureGbifKey({...lion, breed: true}, exact), null);
    for (const kind of ["legendary_species", "breed", "genus", "family", "group"]) {
        assert.equal(isOneSpeciesPage({scientificName: "Panthera leo", kind}), false, kind);
    }
    assert.equal(isOneSpeciesPage(lion), true);
});

test("the file holds one GBIF key for published animals only, never for a breed or a rock", () => {
    const published = new Set<string>(publishedSlugs.animals);
    const entries = Object.entries(speciesGbif as Record<string, number>);
    assert.ok(entries.length > 2400, `only ${entries.length} animals have a key`);
    assert.deepEqual(entries.map(([slug]) => slug), entries.map(([slug]) => slug).sort(), "sorted, so a refresh reads well in a diff");
    for (const [slug, key] of entries) {
        assert.ok(published.has(slug), `${slug} is not a published animal`);
        assert.ok(Number.isInteger(key) && key > 0, `${slug}: ${key}`);
        const entry = getPublishedSpeciesForContent(slug);
        assert.ok(entry, slug);
        assert.ok(isOneSpeciesPage({
            scientificName: entry.analysis.scientificName,
            kind: entry.databaseSource?.identityKind,
            breed: isBreedSpeciesEntry(entry)
        }), `${slug} is not one species`);
    }
});

test("an animal without a sure match has no link", () => {
    assert.equal(speciesGbifUrl("lion"), "https://www.gbif.org/species/5219404");
    assert.equal(speciesGbifKey("alula-sand-elephant"), null);
    assert.equal(speciesGbifUrl("no-such-animal"), null);
});
