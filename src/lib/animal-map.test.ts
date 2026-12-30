import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {dirname, join} from "node:path";
import test from "node:test";
import {fileURLToPath} from "node:url";
import {gzipSync} from "node:zlib";
import {GET as getListsFile} from "@/app/data/animal-map-lists.json/route";
import {GET as getMapFile} from "@/app/data/animal-map.json/route";
import {LOCATION_HUB_REGIONS} from "@/data/location-types";
import {getLocationPage, locationPages} from "@/data/locations";
import {ANIMAL_GROUP_LABELS, ANIMAL_GROUPS, countPlaceAnimals, getPlaceAnimals} from "@/data/place-animals";
import captureSnapshot from "@/data/published-location-captures.json";
import publishedSeoSlugs from "@/data/published-seo-slugs.json";
import {
    ANIMAL_MAP_GROUPS, ANIMAL_MAP_KINDS, ANIMAL_MAP_REGIONS, animalMapAddress, animalMapKind, boxAroundMost, fill, foldForSearch, groupPlaceAnimals,
    localPlaceName, mostInOneBox, nearestPin, nearestPlaces, pinRadius, pinsAround, placeLabel, placesWithAnimal, readAnimalMapSelection, searchBest, searchForms,
    type AnimalMapPlace, type MainWord
} from "@/lib/animal-map";
import {buildAnimalMap, buildAnimalMapDirectory, type DirectoryPlace} from "@/lib/animal-map-data";
import {animalsCalled, englishAnimalWord, INDONESIAN_ANIMALS, OTHER_ANIMAL_NAMES, OTHER_PLACE_NAMES} from "@/lib/animal-map-other-names";
import {animalMapPageWords} from "@/lib/animal-map-page-words";
import {worldSpot} from "@/lib/animal-map-room";
import {animalMapWords} from "@/lib/animal-map-words";
import {TITLE_MAX} from "@/lib/brand-title";
import {META_DESCRIPTION_MAX} from "@/lib/seo/page-metadata";
import alsoHere from "../../scripts/place-animals/also-here.json";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const {file, lists: {version, lists, addedByHand}} = buildAnimalMap();
const placeOf = (slug: string) => file.places.find((place) => place.slug === slug) as AnimalMapPlace;

test("every location page is on the map once, at a sane spot and in a part of the world", () => {
    assert.deepEqual(file.places.map((place) => place.slug).sort(), locationPages.map((page) => page.slug).sort());
    for (const place of file.places) {
        assert.ok(getLocationPage(place.slug), `${place.slug} has no page`);
        assert.ok(Math.abs(place.lat) <= 90 && Math.abs(place.lng) <= 180, `${place.slug} is off the map: ${place.lat}, ${place.lng}`);
        assert.ok(Math.abs(place.lat) + Math.abs(place.lng) > 0.5, `${place.slug} lies at 0, 0`);
        assert.ok((LOCATION_HUB_REGIONS as readonly string[]).includes(place.region), `${place.slug} is in no part of the world: ${place.region}`);
        assert.ok(place.name && !/^the /i.test(place.name), place.name);
        assert.ok(!place.country || /^[a-z]{2}$/.test(place.country), `${place.slug}: ${place.country}`);
    }
});

test("each place has its whole list, and every number in it points at a real animal", () => {
    const published = new Set(publishedSeoSlugs.animals);
    const recordedIn = new Map<number, number>();
    for (const place of file.places) {
        const indexes = lists[place.slug] ?? [];
        assert.equal(place.animals, countPlaceAnimals(place.slug), place.slug);
        assert.equal(indexes.length, place.animals, place.slug);
        assert.deepEqual(indexes.map((index) => file.animals[index]?.[0]), (getPlaceAnimals(place.slug)?.animals ?? []).map((animal) => animal.slug), place.slug);
        for (const index of indexes) recordedIn.set(index, (recordedIn.get(index) ?? 0) + 1);
    }
    assert.deepEqual(Object.keys(lists).filter((slug) => !getLocationPage(slug)), [], "a list without a place");
    file.animals.forEach(([slug, name, group, places], index) => {
        assert.ok(published.has(slug), `${slug} has no page`);
        assert.ok(name, slug);
        assert.ok(ANIMAL_GROUPS.includes(group), `${slug}: ${group}`);
        assert.equal(recordedIn.get(index), places, `${slug} is recorded in ${places} places`);
    });
});

test("the data files carry counts of players' photos and nothing else about anybody", async () => {
    const mapText = await getMapFile().text();
    const listsText = await getListsFile().text();
    const mapFile = JSON.parse(mapText) as Record<string, unknown> & {places: Array<Record<string, unknown>>};
    const listsFile = JSON.parse(listsText) as Record<string, unknown>;
    assert.deepEqual(Object.keys(mapFile).sort(), ["about", "animalPages", "animals", "lists", "page", "placePages", "places", "recordsRead", "source", "version"]);
    assert.deepEqual(Object.keys(listsFile).sort(), ["about", "addedByHand", "animalsFile", "lists", "version"]);

    const allowed = ["slug", "name", "type", "region", "country", "lat", "lng", "picture", "animal", "more", "animals", "photographed", "englishOnly"];
    for (const place of mapFile.places) {
        assert.deepEqual(Object.keys(place).filter((key) => !allowed.includes(key)), [], String(place.slug));
        assert.equal(place.picture, getLocationPage(String(place.slug))?.featuredImage?.src, "a guide's own picture, never a player's photo");
        // The further animals of a very big place: chosen by hand, where their kind lives (animal-map-animals.json).
        for (const spot of place.more as object[] ?? []) assert.deepEqual(Object.keys(spot), ["animal", "lat", "lng"], String(place.slug));
    }
    const photographed = Object.values(captureSnapshot.locations) as Array<{featured?: Array<{captureId: string}>}>;
    const captures = photographed.flatMap((entry) => entry.featured ?? []);
    assert.ok(captures.length > 0, "the snapshot has captures to look for");
    for (const text of [mapText, listsText]) {
        assert.ok(!captures.some(({captureId}) => text.includes(captureId)), "a capture's id is in the data");
        // Profiles live at /u/<handle>, captures at /p/<id>; no name of ours has an @ in it.
        assert.ok(!/\/u\/|\/p\/|@/.test(text), "a link to a player or a capture is in the data");
    }
});

test("the two files belong together and stay light", async () => {
    const [mapText, listsText] = await Promise.all([getMapFile().text(), getListsFile().text()]);
    assert.equal(JSON.parse(mapText).version, version);
    assert.equal(JSON.parse(listsText).version, version);
    assert.equal(file.version, version);
    // The first loads with the map, the second when somebody opens a place or an animal.
    assert.ok(gzipSync(mapText).length < 120_000, `${gzipSync(mapText).length} bytes`);
    assert.ok(gzipSync(listsText).length < 250_000, `${gzipSync(listsText).length} bytes`);
});

test("the directory under the map names every place once, inside its country, with animals that are on its list", () => {
    for (const locale of ["en", "id"]) {
        const regions = buildAnimalMapDirectory(locale);
        const seen: string[] = [];
        const visit = (place: DirectoryPlace, depth: number) => {
            seen.push(place.slug);
            assert.ok(depth < 2, `${place.slug} is nested too deep`);
            assert.equal(place.animals, countPlaceAnimals(place.slug), place.slug);
            const recorded = new Set((getPlaceAnimals(place.slug)?.animals ?? []).map((animal) => animal.name));
            assert.equal(place.typical.length, Math.min(6, recorded.size), place.slug);
            assert.equal(new Set(place.typical).size, place.typical.length, `${place.slug} names an animal twice`);
            for (const name of place.typical) assert.ok(recorded.has(name), `${name} is not recorded in ${place.slug}`);
            place.inside.forEach((inside) => visit(inside, depth + 1));
        };
        for (const region of regions) {
            const before = seen.length;
            [...region.places, ...region.acrossBorders].forEach((place) => visit(place, 0));
            assert.equal(seen.length - before, region.count, region.region);
        }
        assert.deepEqual([...seen].sort(), locationPages.map((page) => page.slug).sort());
        const indonesia = regions.flatMap((region) => region.places).find((place) => place.slug === "indonesia");
        assert.ok(indonesia?.inside.some((place) => place.slug === "bali"), "Bali stands under Indonesia");
    }
});

test("both languages have every word, with the same gaps to fill", () => {
    const gaps = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort();
    const compare = (en: unknown, id: unknown, path: string) => {
        assert.equal(typeof id, typeof en, path);
        if (typeof en === "string") {
            assert.ok(en.trim() && String(id).trim(), `${path} is empty`);
            assert.deepEqual(gaps(String(id)), gaps(en), path);
            return;
        }
        const [left, right] = [en as Record<string, unknown>, id as Record<string, unknown>];
        assert.deepEqual(Object.keys(right).sort(), Object.keys(left).sort(), path);
        for (const key of Object.keys(left)) compare(left[key], right[key], `${path}.${key}`);
    };
    compare(animalMapWords("en"), animalMapWords("id"), "map");
    compare(animalMapPageWords("en"), animalMapPageWords("id"), "page");

    for (const locale of ["en", "id"] as const) {
        const words = animalMapWords(locale);
        for (const region of ANIMAL_MAP_REGIONS) assert.ok(words.regions[region] && animalMapPageWords(locale).regions[region], `${locale}: ${region}`);
        for (const type of Array.from(new Set(file.places.map((place) => place.type)))) assert.ok(words.types[type], `${locale}: ${type}`);
        for (const kind of ANIMAL_MAP_KINDS) assert.ok(words.kinds[kind], `${locale}: ${kind}`);
        // The place guides use the same names for the groups.
        assert.deepEqual(words.groups, Object.fromEntries(ANIMAL_GROUPS.map((group) => [group, ANIMAL_GROUP_LABELS[group][locale]])));
    }
    assert.deepEqual([...ANIMAL_MAP_GROUPS], [...ANIMAL_GROUPS]);
});

test("title and description fit a search result, with today's numbers in them", () => {
    for (const locale of ["en", "id"]) {
        const words = animalMapPageWords(locale);
        // Four figures: the longest number of places there will be for a while.
        const values = {listed: new Intl.NumberFormat(locale).format(1000)};
        assert.ok(fill(words.metaTitle, values).length <= TITLE_MAX, fill(words.metaTitle, values));
        assert.ok(fill(words.metaDescription, values).length <= META_DESCRIPTION_MAX, fill(words.metaDescription, values));
        assert.doesNotMatch(fill(words.metaTitle, values) + fill(words.metaDescription, values), /[{}]/, `${locale}: a gap is not filled`);
    }
});

test("animals added by hand are marked in the data, and no word on the map calls a whole list recorded", () => {
    const byHand = alsoHere as Record<string, string[]>;
    assert.ok(Object.keys(addedByHand).length > 100);
    for (const [slug, indexes] of Object.entries(addedByHand)) {
        assert.ok(indexes.every((index) => lists[slug].includes(index)), `${slug}: marked, but not on the list`);
        assert.deepEqual(indexes.map((index) => file.animals[index][0]).sort(), byHand[slug].filter((animal) => getPlaceAnimals(slug)?.animals.some((entry) => entry.slug === animal)).sort(), slug);
    }
    // They live there, but nobody's open record shows it.
    for (const locale of ["en", "id"]) assert.doesNotMatch(JSON.stringify(animalMapWords(locale)), /\b(?:recorded|sighted|tercatat)\b/i, locale);
    // And there are no pins on it: a place is an animal or a dot.
    for (const locale of ["en", "id"]) assert.doesNotMatch(JSON.stringify([animalMapWords(locale), animalMapPageWords(locale)]), /\bpins?\b/i, locale);
});

test("only places with a list are promised one, and every photo on the map has its credit in the guide", () => {
    for (const locale of ["en", "id"]) {
        const {metaTitle, metaDescription, datasetName, datasetDescription} = animalMapPageWords(locale);
        for (const text of [metaTitle, metaDescription, datasetName, datasetDescription]) {
            assert.match(text, /\{listed\}/, locale);
            assert.doesNotMatch(text, /\{places\}/, locale);
        }
    }
    for (const {slug} of file.places.filter((place) => place.picture)) {
        assert.match(getLocationPage(slug)?.featuredImage?.caption ?? "", /\bPhoto(?:s|graph)?: |\bPhoto by |\bCC0\b|\bCC BY|public domain/i, `${slug}: no photo credit`);
    }
});

test("the search forgives accents, apostrophes and hyphens, and puts the closest name first", () => {
    assert.equal(foldForSearch("Kirk’s Dik-dik"), "kirks dik dik");
    assert.equal(foldForSearch("  São Paulo "), "sao paulo");
    const item = (name: string, weight = 1) => ({name, folded: foldForSearch(name), weight});
    const items = [item("Sea Lion", 90), item("Lionfish", 50), item("Lion Beetle", 70), item("Mountain Lion", 10), item("Lion", 5), item("Dandelion Beetle", 99)];
    const order = (query: string, mainWord?: MainWord) => searchBest(items, query, 5, mainWord).map((entry) => entry.name);
    // What the animal is stands last in its name: a lion beetle is a beetle.
    assert.deepEqual(order("lion"), ["Lion", "Sea Lion", "Mountain Lion", "Lion Beetle", "Lionfish"]);
    assert.deepEqual(order("lio"), ["Lionfish", "Lion", "Sea Lion", "Mountain Lion", "Lion Beetle"]);
    // A place is named by its first word.
    assert.deepEqual(order("lion", "first").slice(0, 2), ["Lion", "Lion Beetle"]);
    assert.deepEqual(searchBest(items, "  ", 4), []);
    const animals = file.animals.map((animal) => ({folded: foldForSearch(animal[1]), weight: animal[3], slug: animal[0]}));
    assert.equal(searchBest(animals, "tiger", 3)[0].slug, "tiger");
    assert.match(searchBest(animals, "elephant", 1)[0].slug, /elephant$/);
});

test("a plural, a short name or a well-known other name finds the animal, and a word that only looks like one does not", () => {
    assert.deepEqual(searchForms("Birds of paradise"), ["birds of paradise", "bird of paradise"]);
    assert.deepEqual(searchForms("  "), []);
    const named = (typed: string, locale = "en") => (animalsCalled(file.animals, typed, locale)?.indexes ?? []).map((index) => file.animals[index][1]);
    for (const [typed, name] of [
        ["lions", "Lion"], ["Tigers", "Tiger"], ["snow leopards", "Snow Leopard"], ["ostriches", "Ostrich"], ["walruses", "Walrus"], ["killer whales", "Orca"], ["puma", "Cougar"],
        ["mountain lions", "Cougar"], ["grizzly bears", "Brown Bear"], ["caribou", "Reindeer"], ["hammerhead sharks", "Scalloped Hammerhead"], ["grey wolves", "Gray Wolf"], ["chimps", "Chimpanzee"]
    ]) assert.deepEqual(named(typed), [name], typed);
    // Every animal of a common name, not one of them: whoever types "elephant" wants India too.
    for (const [typed, ...some] of [
        ["elephants", "African Bush Elephant", "Asian Elephant"], ["wolves", "Gray Wolf", "Maned Wolf"], ["geese", "Canada Goose", "Greylag Goose"], ["mice", "House Mouse"], ["butterflies", "Monarch Butterfly"],
        ["foxes", "Red Fox", "Gray Fox"], ["rhinos", "White Rhinoceros", "Indian Rhinoceros"], ["octopuses", "Common Octopus", "Giant Pacific Octopus"], ["sharks", "Whale Shark", "Great White Shark"], ["flamingoes", "Greater Flamingo"]
    ]) for (const name of some) assert.ok(named(typed).includes(name), `${typed}: ${named(typed).join(", ")}`);
    assert.deepEqual(named("hiu", "id").sort(), named("sharks").sort());
    // One best guess while a word is being typed.
    assert.deepEqual([named("chee"), named("eleph")], [["Cheetah"], ["African Bush Elephant"]]);
    for (const typed of ["cows", "larks", "apes", "no such animal", ""]) assert.deepEqual(named(typed), [], typed);
});

test("other names and Indonesian words lead to something on the map", () => {
    for (const slug of Object.keys(OTHER_PLACE_NAMES)) assert.ok(placeOf(slug), slug);
    for (const slug of Object.keys(OTHER_ANIMAL_NAMES)) assert.ok(file.animals.some((animal) => animal[0] === slug), slug);
    const names = file.animals.map((animal) => ` ${foldForSearch(animal[1])} `);
    for (const [word, english] of Object.entries(INDONESIAN_ANIMALS)) {
        assert.equal(word, foldForSearch(word), `${word} is not spelled the way it is looked up`);
        assert.ok(names.some((name) => name.includes(` ${foldForSearch(english)} `)), `no animal is called ${english}`);
    }
    assert.equal(englishAnimalWord("Harimau", "id"), "tiger");
    assert.equal(englishAnimalWord("kupu-kupu", "id"), "butterfly");
    assert.equal(englishAnimalWord("kuda nil", "id"), "hippopotamus");
    assert.equal(englishAnimalWord("harimau", "en"), null);
    assert.equal(englishAnimalWord("ha", "id"), null);
});

test("an animal lights the places on whose list it stands, the most typical first", () => {
    const tiger = file.animals.findIndex((animal) => animal[0] === "tiger");
    const places = placesWithAnimal(lists, tiger);
    assert.equal(places.length, file.animals[tiger][3]);
    assert.ok(places.includes("india"));
    assert.ok(places.every((slug) => lists[slug].includes(tiger)));
    assert.deepEqual(placesWithAnimal({far: [1, 2, 3, 4], near: [4, 1], none: [2]}, 4), ["near", "far"]);
});

test("a place's animals come by group, and the filter box keeps the names that match", () => {
    const groups = groupPlaceAnimals(lists.bali, file.animals);
    assert.equal(groups.reduce((sum, entry) => sum + entry.animals.length, 0), placeOf("bali").animals);
    assert.deepEqual(groups.map((entry) => entry.group), ANIMAL_GROUPS.filter((group) => groups.some((entry) => entry.group === group)));
    const kingfishers = groupPlaceAnimals(lists.bali, file.animals, "KINGfisher").flatMap((entry) => entry.animals);
    assert.ok(kingfishers.length > 0 && kingfishers.every((animal) => /kingfisher/i.test(animal[1])));
    assert.deepEqual(groupPlaceAnimals(lists.bali, file.animals, "no such animal"), []);
});

test("an address opens a place or an animal, and keeps what else it carries", () => {
    assert.deepEqual(readAnimalMapSelection("?animal=lion"), {animal: "lion", location: null});
    assert.deepEqual(readAnimalMapSelection("?location=Bali&utm_source=x"), {animal: null, location: "bali"});
    assert.deepEqual(readAnimalMapSelection("?animal=<script>&location=../etc"), {animal: null, location: null});
    assert.equal(animalMapAddress("/animal-map", "?utm_source=x&animal=lion", {animal: null, location: "bali"}), "/animal-map?utm_source=x&location=bali");
    assert.equal(animalMapAddress("/id/animal-map", "?location=bali", {animal: null, location: null}), "/id/animal-map");
});

test("pins grow with the number of animals, and a click takes the nearest one within reach", () => {
    assert.ok(pinRadius(400, 800, 2) > pinRadius(100, 800, 2));
    assert.ok(pinRadius(100, 800, 6) > pinRadius(100, 800, 2));
    assert.ok(pinRadius(0, 800, 2) > 0);
    const points = [{x: 10, y: 10, radius: 9}, {x: 16, y: 10, radius: 3}];
    assert.equal(nearestPin(points, 15, 10, 0), 1);
    assert.equal(nearestPin(points, 2, 10, 0), 0);
    assert.equal(nearestPin(points, 40, 10, 5), -1);
    assert.equal(nearestPin(points, 32, 10, 16), 1);
    // A finger covers both of them here, and none of them there.
    assert.equal(pinsAround(points, 13, 10, 14), 2);
    assert.equal(pinsAround(points, 40, 10, 14), 0);
});

test("a part of the world is shown without its few far-off places", () => {
    const europe = file.places.filter((place) => place.region === "europe").map((place): [number, number] => [place.lat, place.lng]);
    const [[south, west], [north, east]] = boxAroundMost(europe);
    const inside = europe.filter(([lat, lng]) => lat >= south && lat <= north && lng >= west && lng <= east);
    assert.ok(inside.length > europe.length * 0.9, `${inside.length} of ${europe.length}`);
    assert.ok(north < 74 && east < 60, "Svalbard and the middle of Russia stay outside");
    // A handful of places is shown whole.
    assert.deepEqual(boxAroundMost([[1, 9], [5, 2], [3, 4]]), [[1, 2], [5, 9]]);
    assert.deepEqual(boxAroundMost([]), []);
});

test("a part of the world that goes across the date line is shown on one side of it: the map ends there", () => {
    const oceania = file.places.filter((place) => place.region === "oceania").map((place): [number, number] => [place.lat, place.lng]);
    const [[south, west], [north, east]] = boxAroundMost(oceania);
    assert.ok(west > 90 && east <= 180, `from ${west} to ${east}`);
    const inside = oceania.filter(([lat, lng]) => lat >= south && lat <= north && lng >= west && lng <= east);
    assert.ok(inside.length > oceania.length * 0.8, `${inside.length} of ${oceania.length}`);
    // Half of them on each side: then it takes the whole world to show them.
    assert.deepEqual(boxAroundMost([[0, -170], [2, -100], [4, 100], [6, 170]]), [[0, -170], [6, 170]]);
});

test("a phone that cannot show all places of an animal at once shows as many as fit, not the empty middle between them", () => {
    const spots = [{x: 0, y: 0}, {x: 10, y: 5}, {x: 90, y: 5}, {x: 95, y: 9}, {x: 100, y: 0}];
    assert.equal(mostInOneBox(spots, 100, 10).length, spots.length, "all of them fit");
    assert.deepEqual(mostInOneBox(spots, 40, 10).map(({x}) => x).sort((a, b) => a - b), [90, 95, 100]);
    assert.deepEqual(mostInOneBox(spots, 40, 5).map(({x}) => x).sort((a, b) => a - b), [0, 10], "of two the first");
    assert.deepEqual(mostInOneBox([], 10, 10), []);

    // A phone's map is 356 by 382 pixels, and the smallest world on it is 512 wide. These animals live on both sides of the Pacific.
    for (const slug of ["swamp-harrier", "mandarinfish", "sea-otter", "yellow-tang"]) {
        const places = placesWithAnimal(lists, file.animals.findIndex((animal) => animal[0] === slug)).map(placeOf);
        assert.ok(places.length > 3, `${slug}: ${places.length} places`);
        const inOneView = mostInOneBox(places.map((place) => worldSpot({...place, id: place.slug, animal: slug, more: false})), 340 / 512, 326 / 512);
        assert.ok(inOneView.length >= places.length / 2, `${slug}: ${inOneView.length} of ${places.length}`);
    }
});

test("the nearest places are really near, also across the date line", () => {
    const near = nearestPlaces(file.places, placeOf("bali"), 5).map((place) => place.country);
    assert.deepEqual(near, near.map(() => "id"));
    const spot = (slug: string, lat: number, lng: number) => ({slug, lat, lng}) as AnimalMapPlace;
    assert.equal(nearestPlaces([spot("west", 0, -179), spot("east", 0, 170)], spot("here", 0, 179), 1)[0].slug, "west");
});

test("a name on the map is short, and a country's is in the reader's language", () => {
    assert.equal(placeLabel("the Sahara Desert"), "Sahara Desert");
    assert.equal(localPlaceName({name: "Germany", type: "country", country: "de"}, "id"), "Jerman");
    assert.equal(localPlaceName({name: "Germany", type: "country", country: "de"}, "en"), "Germany");
    assert.equal(localPlaceName({name: "Scotland", type: "country", country: "gb"}, "id"), "Scotland");
    assert.equal(animalMapKind("zoo"), "park");
    assert.equal(animalMapKind("island"), "island");
});

test("the server page stays static, and the map loads its data in the browser only", () => {
    const folder = "src/app/[locale]/(composited)/animal-map";
    const read = (path: string) => readFileSync(join(repoRoot, folder, path), "utf8");
    assert.doesNotMatch(read("page.tsx"), /searchParams|"use client"/);
    // The lists of 640 places belong in the data files, not in the script of the page.
    for (const name of ["animal-world-map-loader.tsx", "animal-world-map.tsx", "animal-map-pins.tsx", "animal-map-panel.tsx", "animal-map-search.tsx", "animal-map-animals.ts", "animal-map-store.ts"]) {
        assert.doesNotMatch(read(`_components/${name}`), /from "@\/(?:data\/(?!location-types)|lib\/animal-map-data)/, name);
    }
    assert.doesNotMatch(read("_components/animal-world-map-loader.tsx"), /^import .*animal-world-map"/m);
});
