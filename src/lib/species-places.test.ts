import {strict as assert} from "node:assert";
import {readFileSync} from "node:fs";
import {join} from "node:path";
import {test} from "node:test";
import alsoHere from "../../scripts/place-animals/also-here.json";
import {locationPages} from "@/data/locations";
import {getPlaceAnimals, getPlacesForSpecies, placesWithAnimals} from "@/data/place-animals";
import {nameFromSlug, packPlaces, pickSpeciesPlaces, SPECIES_PLACES_SHOWN, unpackPlaces, type SpeciesPlacePage} from "@/lib/species-places";
import {fillPlacesWords, speciesPlacesWords} from "@/lib/species-places-words";

const pages: Record<string, SpeciesPlacePage> = {
    "kenya": {name: "Kenya", hubRegion: "africa"},
    "sahara-desert": {name: "the Sahara Desert", hubRegion: "africa"},
    "india": {name: "India", hubRegion: "asia"},
    "dar-es-salaam": {name: "Dar es Salaam", hubRegion: "africa"},
    "atlantis": {name: "Atlantis"}
};
const pageOf = (slug: string) => pages[slug];

test("places stand under their continent, the most typical continent and place first", () => {
    const places = pickSpeciesPlaces(["india", "kenya", "no-page-yet", "sahara-desert", "atlantis"], pageOf);
    assert.deepEqual(places, {
        groups: [
            {region: "asia", places: [{slug: "india", name: "India"}]},
            {region: "africa", places: [{slug: "kenya", name: "Kenya"}, {slug: "sahara-desert", name: "Sahara Desert"}]},
            {region: "other", places: [{slug: "atlantis", name: "Atlantis"}]}
        ],
        first: ["India", "Kenya", "the Sahara Desert", "Atlantis"],
        shown: 4,
        total: 4,
        byHand: 0
    });
});

test("no section when none of the places has a page", () => {
    assert.equal(pickSpeciesPlaces([], pageOf), null);
    assert.equal(pickSpeciesPlaces(["no-page-yet"], pageOf), null);
});

test("a long list is cut, a slightly long one is not", () => {
    const many = (count: number) => pickSpeciesPlaces(Array.from({length: count}, (_, index) => `place-${index}`), (slug) => ({name: nameFromSlug(slug), hubRegion: "asia"}));
    assert.deepEqual([many(40)?.shown, many(40)?.total], [40, 40]);
    assert.deepEqual([many(200)?.shown, many(200)?.total], [SPECIES_PLACES_SHOWN, 200]);
});

test("a place added by hand is never called recorded", () => {
    const places = pickSpeciesPlaces(["india", "kenya"], pageOf, (slug) => slug === "india");
    assert.equal(places?.byHand, 1);
    assert.deepEqual(places?.first, ["Kenya"], "the sentence that says 'recorded' names recorded places only");

    // The hand-made list is the one the refresh script reads, and its animals do stand on the places' lists.
    const listed = Object.entries(alsoHere as Record<string, string[]>).flatMap(([place, animals]) => {
        const here = new Set(getPlaceAnimals(place)?.animals.map((animal) => animal.slug));
        return animals.map((slug) => here.has(slug));
    });
    assert.ok(listed.length > 100 && listed.filter(Boolean).length > listed.length * 0.8, "scripts/place-animals/also-here.json no longer fits the data");
});

test("the packed line says the same places back, for every animal and real place", () => {
    const byPage = new Map(locationPages.map((page) => [page.slug, page]));
    const animals = new Set(placesWithAnimals.flatMap((place) => getPlaceAnimals(place)?.animals.map((animal) => animal.slug) ?? []));
    assert.ok(animals.size > 2000);
    let longest = 0;
    animals.forEach((slug) => {
        const places = pickSpeciesPlaces(getPlacesForSpecies(slug), (place) => byPage.get(place));
        if (!places) return;
        const packed = packPlaces(places.groups);
        assert.deepEqual(unpackPlaces(packed), places.groups, slug);
        longest = Math.max(longest, packed.length);
    });
    // The list stands on 2,700 pages, once as links and once as this line: about 6 KB together at most.
    assert.ok(longest > 0 && longest < 1200, `the longest line has ${longest} characters`);
    assert.deepEqual(unpackPlaces(""), []);
});

test("a slug says most names by itself", () => {
    assert.equal(nameFromSlug("gulf-of-mexico"), "Gulf of Mexico");
    assert.equal(packPlaces([{region: "africa", places: [{slug: "kenya", name: "Kenya"}, {slug: "dar-es-salaam", name: "Dar es Salaam"}]}]), "africa|kenya|dar-es-salaam~Dar es Salaam");
});

test("both languages have the same words with the same blanks", () => {
    const blanks = (text: string) => Array.from(text.matchAll(/\{(\w+)\}/g)).map((match) => match[1]).sort();
    const compare = (en: Record<string, unknown>, id: Record<string, unknown>, path: string) => {
        assert.deepEqual(Object.keys(en), Object.keys(id), path);
        for (const [key, value] of Object.entries(en)) {
            const other = id[key];
            if (typeof value === "string" && typeof other === "string") {
                assert.deepEqual(blanks(value), blanks(other), `${path}.${key}`);
                assert.ok(other.trim(), `${path}.${key}`);
            } else compare(value as Record<string, unknown>, other as Record<string, unknown>, `${path}.${key}`);
        }
    };
    compare(speciesPlacesWords("en"), speciesPlacesWords("id"), "words");
    assert.equal(fillPlacesWords("{animal}: {total} of {missing}", {animal: "lion", total: 3}), "lion: 3 of {missing}");
    // Every continent a location page can stand in has a name.
    for (const region of Array.from(new Set(locationPages.map((page) => page.hubRegion ?? "other")))) {
        assert.ok(speciesPlacesWords("en").regions[region], region);
    }
});

test("the big files stay on the server", () => {
    const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");
    assert.doesNotMatch(read("src/lib/species-places.ts"), /from "@\/data\//);
    assert.doesNotMatch(read("src/app/[locale]/(composited)/animals/[slug]/species-places.tsx"), /species-places-server|@\/data\//);
});
