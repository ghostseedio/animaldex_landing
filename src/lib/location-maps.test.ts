import assert from "node:assert/strict";
import test from "node:test";
import {locationMapZones} from "@/data/location-map-zones";
import {getLocationMap, getLocationMapSpeciesSlugs, isLocationMapDrawn, locationMapDrawings, type LocationMap} from "@/data/location-maps";
import {locationPages} from "@/data/locations";
import {getPlaceAnimals} from "@/data/place-animals";
import {buildArtworkIndex, resolvePictureFileInIndex} from "@/data/species-artwork-resolution";
import artworkSnapshot from "@/data/species-artwork-snapshot.json";
import {
    distanceToLabel,
    distanceToRing,
    HABITAT_DOT_RADIUS,
    HABITAT_LABEL_HEIGHT,
    HABITAT_NUMBER_SIZE,
    HABITAT_PHONE_DOT_RADIUS,
    HABITAT_VIEW_HEIGHT,
    HABITAT_VIEW_WIDTH,
    habitatAreaRing,
    isInsideRing,
    type HabitatPoint
} from "@/lib/habitat-map-geometry";
import {isPublishedAnimalSlug} from "@/lib/published-seo-slugs";
import {originalAnimalSlug} from "@/lib/same-animal-pages";

/** What lives wild in a zoo's grounds stands in the list of its city. */
const LIST_OF: Record<string, string> = {"london-zoo": "london", "singapore-zoo": "singapore"};
/**
 * On a map though not in the place's list, each looked up on 30 December 2026: names that stand for a whole group (the
 * list holds the species), animals that GBIF records there all the same, and those that live in a zoo of the place.
 */
const LOOKED_UP: Record<string, string> = {
    afghanistan: "house-fly house-mouse",
    australia: "dolphin",
    bali: "ocean-sunfish orchid-mantis",
    borneo: "tree-frog",
    brazil: "capuchin-monkey dolphin leafcutter-ant poison-dart-frog",
    canada: "bumblebee",
    china: "shield-stink-bug tree-frog",
    colombia: "glass-frog poison-dart-frog tree-frog",
    "costa-rica": "house-fly poison-dart-frog spider-monkey tarantula-hawk-wasp",
    dubai: "clownfish cockroach damselfly desert-locust dolphin dromedary-camel honey-bee house-fly seahorse silverfish",
    ecuador: "dolphin emerald-toucanet emerald-tree-boa house-fly poison-dart-frog tree-frog",
    germany: "earwig paper-wasp snail tree-frog",
    iceland: "bumblebee snail",
    india: "tree-frog",
    indonesia: "common-house-spider mosquito tree-frog",
    israel: "common-pill-woodlouse dolphin honey-bee octopus silverfish tree-frog",
    jakarta: "cicada crocodile elephant giraffe house-fly orangutan tiger",
    jamaica: "cicada common-house-gecko dolphin giant-water-bug honey-bee house-fly octopus tree-frog water-scorpion",
    japan: "cicada diving-bell-spider dolphin mosquito paper-wasp",
    kenya: "cockroach house-fly",
    "komodo-national-park": "dolphin house-fly mosquito sea-cucumber water-monitor whale-shark",
    "london-zoo": "bumblebee common-house-spider earwig lycaenid-butterfly plains-zebra snail",
    madagascar: "cicada ploughshare-tortoise",
    mexico: "cicada leafcutter-ant",
    norway: "crane-fly dolphin mosquito paper-wasp",
    pakistan: "asian-common-toad common-house-gecko rock-pigeon",
    peru: "poison-dart-frog",
    russia: "common-house-spider crane-fly mosquito paper-wasp tree-frog",
    singapore: "cicada cockroach dolphin house-fly mosquito otter seahorse",
    "singapore-zoo": "house-fly plains-zebra tree-frog",
    "south-africa": "african-rock-python",
    spain: "common-house-spider dolphin octopus paper-wasp",
    "sri-lanka": "atlas-moth tree-frog",
    tanzania: "house-fly mohol-bushbaby",
    thailand: "mosquito tree-frog",
    "ujung-kulon": "asian-weaver-ant cicada clownfish common-house-gecko dolphin tree-frog",
    "united-kingdom": "lycaenid-butterfly",
    "united-states": "damselfly dolphin jumping-spider mosquito",
    "west-java": "barn-owl cicada clownfish crocodile house-fly tree-frog"
};

const drawn = locationPages.flatMap((page): Array<[typeof page, LocationMap]> => {
    const map = getLocationMap(page.slug);
    return map ? [[page, map]] : [];
});
const animalsOn = (map: LocationMap) => getLocationMapSpeciesSlugs(map).map(originalAnimalSlug);

test("every animal on a drawn map has a page, or its pin would be missing without a word", () => {
    assert.deepEqual(drawn.flatMap(([{slug}, map]) => (
        animalsOn(map).filter((animal) => !isPublishedAnimalSlug(animal)).map((animal) => `${slug}: ${animal}`)
    )), []);
});

test("every animal on a drawn map has a drawing, or it would stand only in the list below", () => {
    const drawings = buildArtworkIndex(artworkSnapshot.files);
    const notDrawnYet = new Set(["sable"]);
    assert.deepEqual(drawn.flatMap(([{slug}, map]) => (
        getLocationMapSpeciesSlugs(map).filter((animal) => !notDrawnYet.has(animal) && !resolvePictureFileInIndex(drawings, animal)).map((animal) => `${slug}: ${animal}`)
    )), []);
});

test("a drawn map shows only animals that live in its place", () => {
    assert.deepEqual(drawn.flatMap(([{slug, animalsToSpot}, map]) => {
        const known = new Set([
            ...(getPlaceAnimals(LIST_OF[slug] ?? slug)?.animals ?? []).map((animal) => animal.slug),
            ...animalsToSpot.map((animal) => animal.speciesSlug),
            ...(LOOKED_UP[slug] ?? "").split(" ")
        ]);
        return animalsOn(map).filter((animal) => !known.has(animal)).map((animal) => `${slug}: ${animal}`);
    }), [], "not in the place's list: take it off the map, or look it up and name it in LOOKED_UP");
});

test("a drawn map shows every animal of its guide", () => {
    assert.deepEqual(drawn.flatMap(([{slug, animalsToSpot}, map]) => {
        const shown = new Set(animalsOn(map));
        return animalsToSpot.filter(({speciesSlug}) => !shown.has(originalAnimalSlug(speciesSlug))).map(({speciesSlug}) => `${slug}: ${speciesSlug}`);
    }), [], "put it into its zone in src/data/location-map-zones.ts, then run `npm run maps:locations`");
});

test("every zone of a drawn map has an animal, and no animal stands on a map twice", () => {
    const written = Object.entries(locationMapZones);
    assert.deepEqual(written.flatMap(([slug, {zones}]) => zones.filter(({animals}) => !animals.length).map(({id}) => `${slug}: ${id}`)), []);
    assert.deepEqual(written.flatMap(([slug, {zones}]) => {
        const animals = zones.flatMap((zone) => zone.animals.map(originalAnimalSlug));
        return animals.filter((animal, index) => animals.indexOf(animal) !== index).map((animal) => `${slug}: ${animal}`);
    }), []);
});

test("the drawings are those of the zones, names and animals written down", () => {
    assert.deepEqual(Object.keys(locationMapDrawings), Object.keys(locationMapZones));
    assert.deepEqual(Object.keys(locationMapZones).filter((slug) => !isLocationMapDrawn(slug)), [], "run `npm run maps:locations`");
    assert.deepEqual(Object.keys(locationMapZones).filter((slug) => !locationPages.some((page) => page.slug === slug)), [], "a map without a guide");
});

test("nothing hides an animal on a drawn map, nor a name, a number or the end of a line, on a computer and on a phone", () => {
    const between = (a: HabitatPoint, b: HabitatPoint) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    // Places are whole numbers in the file: each may be half a unit off.
    const least = (distance: number, wanted: number) => distance >= wanted - 1.5;

    for (const [{slug}, {width, pins, zones}] of drawn) {
        const [pin, phonePin] = pins.map((size) => size / 2);
        const number = HABITAT_NUMBER_SIZE / 2 * (width / HABITAT_VIEW_WIDTH);
        const rings = zones.map(({area}) => habitatAreaRing(area));
        const placed = zones.flatMap(({animals}, zone) => animals.map(({speciesSlug, at}) => ({name: `${slug}: ${speciesSlug}`, at: at!, zone})));

        placed.forEach(({name, at, zone}, index) => {
            assert.ok(isInsideRing(at, rings[zone]) && least(distanceToRing(at, rings[zone]), Math.max(pin, phonePin)), `${name} stands over the edge of its zone`);
            assert.ok(rings.every((ring, other) => other === zone || !isInsideRing(at, ring)), `${name} stands in two zones`);
            assert.ok(least(Math.min(at[0], at[1], width - at[0], HABITAT_VIEW_HEIGHT - at[1]), Math.max(pin, phonePin)), `${name} stands over the side of the picture`);
            for (const other of placed.slice(index + 1)) assert.ok(least(between(at, other.at), 2 * Math.max(pin, phonePin)), `${name} and ${other.name} cover each other`);
            for (const other of zones) {
                assert.ok(least(distanceToLabel(at, other.label), pin), `the name "${other.name}" covers ${name}`);
                assert.ok(least(between(at, other.number), number + phonePin), `on a phone the number of "${other.name}" covers ${name}`);
                if (other.line) assert.ok(least(between(at, other.line[1]), Math.max(pin + HABITAT_DOT_RADIUS, phonePin + HABITAT_PHONE_DOT_RADIUS)), `${name} covers the end of the line from "${other.name}"`);
            }
        });

        zones.forEach(({name, label: [x, y, chip], number: at}, index) => {
            assert.ok(x - chip / 2 >= 0 && x + chip / 2 <= width && y >= HABITAT_LABEL_HEIGHT / 2 && y <= HABITAT_VIEW_HEIGHT - HABITAT_LABEL_HEIGHT / 2, `${slug}: the name "${name}" stands over the side`);
            for (const other of zones.slice(index + 1)) {
                const apart = Math.abs(other.label[0] - x) >= (other.label[2] + chip) / 2 || Math.abs(other.label[1] - y) >= HABITAT_LABEL_HEIGHT;
                assert.ok(apart, `${slug}: the names "${name}" and "${other.name}" cover each other`);
                assert.ok(least(between(other.number, at), 2 * number), `${slug}: on a phone the numbers of "${name}" and "${other.name}" cover each other`);
            }
            for (const {name: from, line} of zones) {
                if (!line) continue;
                assert.ok(least(distanceToLabel(line[1], [x, y, chip]), HABITAT_DOT_RADIUS), `${slug}: the name "${name}" covers the end of the line from "${from}"`);
                assert.ok(least(between(line[1], at), number + HABITAT_PHONE_DOT_RADIUS), `${slug}: on a phone the number of "${name}" covers the end of the line from "${from}"`);
            }
        });
    }
});
