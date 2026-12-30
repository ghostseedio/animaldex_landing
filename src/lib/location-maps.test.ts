import assert from "node:assert/strict";
import test from "node:test";
import {getLocationMap, getLocationMapSpeciesSlugs, type LocationMap} from "@/data/location-maps";
import {locationPages} from "@/data/locations";
import {getPlaceAnimals} from "@/data/place-animals";
import {isPublishedAnimalSlug} from "@/lib/published-seo-slugs";
import {originalAnimalSlug} from "@/lib/same-animal-pages";

/** What lives wild in a zoo's grounds stands in the list of its city. */
const LIST_OF: Record<string, string> = {"london-zoo": "london", "singapore-zoo": "singapore"};
/**
 * On a map though not in the place's list, each looked up on 30 December 2026: names that stand for a whole group (the
 * list holds the species), animals that GBIF records there all the same, and those that live in a zoo of the place.
 */
const LOOKED_UP: Record<string, string> = {
    afghanistan: "house-fly house-mouse wolf",
    "african-safari": "elephant hippopotamus",
    australia: "dolphin wombat",
    bali: "ocean-sunfish orchid-mantis",
    borneo: "orangutan tree-frog",
    brazil: "capuchin-monkey dolphin leafcutter-ant poison-dart-frog",
    canada: "bumblebee wolf",
    china: "shield-stink-bug tree-frog",
    colombia: "glass-frog poison-dart-frog tree-frog",
    "costa-rica": "house-fly poison-dart-frog spider-monkey tarantula-hawk-wasp",
    dubai: "clownfish cockroach damselfly desert-locust dolphin dromedary-camel honey-bee house-fly seahorse silverfish",
    ecuador: "dolphin emerald-toucanet emerald-tree-boa house-fly poison-dart-frog tree-frog",
    germany: "earwig paper-wasp snail tree-frog wolf",
    iceland: "bumblebee snail",
    india: "elephant tree-frog",
    indonesia: "common-house-spider mosquito orangutan tree-frog",
    israel: "common-pill-woodlouse dolphin honey-bee octopus silverfish tree-frog",
    jakarta: "cicada crocodile elephant giraffe house-fly orangutan tiger",
    jamaica: "cicada common-house-gecko crocodile dolphin giant-water-bug honey-bee house-fly octopus tree-frog water-scorpion",
    japan: "cicada diving-bell-spider dolphin mosquito paper-wasp",
    kenya: "cockroach elephant hippopotamus house-fly",
    "komodo-national-park": "dolphin house-fly mosquito sea-cucumber water-monitor whale-shark",
    "london-zoo": "bumblebee common-house-spider earwig gorilla lycaenid-butterfly otter plains-zebra snail",
    madagascar: "cicada ploughshare-tortoise",
    mexico: "cicada leafcutter-ant",
    norway: "crane-fly dolphin mosquito paper-wasp",
    pakistan: "asian-common-toad common-house-gecko rock-pigeon wolf",
    peru: "poison-dart-frog",
    russia: "common-house-spider crane-fly mosquito paper-wasp tree-frog wolf",
    singapore: "cicada cockroach dolphin house-fly mosquito otter seahorse",
    "singapore-zoo": "elephant house-fly orangutan otter plains-zebra tree-frog",
    "south-africa": "african-rock-python elephant",
    spain: "common-house-spider dolphin octopus paper-wasp",
    "sri-lanka": "atlas-moth elephant tree-frog",
    tanzania: "elephant hippopotamus house-fly mohol-bushbaby",
    thailand: "elephant mosquito tree-frog",
    "ujung-kulon": "asian-weaver-ant cicada clownfish common-house-gecko crocodile dolphin tree-frog",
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

test("every part of a drawn map has an animal, and no animal stands on a map twice", () => {
    assert.deepEqual(drawn.flatMap(([{slug}, map]) => map.zones.filter(({pins}) => !pins.length).map(({id}) => `${slug}: ${id}`)), []);
    assert.deepEqual(drawn.flatMap(([{slug}, map]) => {
        const animals = map.zones.flatMap(({pins}) => pins.map(({speciesSlug}) => originalAnimalSlug(speciesSlug)));
        return animals.filter((animal, index) => animals.indexOf(animal) !== index).map((animal) => `${slug}: ${animal}`);
    }), []);
});
