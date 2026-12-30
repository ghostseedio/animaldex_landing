/** The animal that stands for each place on the world animal map (src/data/animal-map-animals.ts), and its small picture. */
import assert from "node:assert/strict";
import test from "node:test";
import sharp from "sharp";
import mapAnimals from "@/data/animal-map-animals.json";
import {getMapAnimal, getMoreMapAnimals, inMapOrder} from "@/data/animal-map-animals";
import {getLocationPage, locationPages} from "@/data/locations";
import {getPlaceAnimals} from "@/data/place-animals";
import publishedSeoSlugs from "@/data/published-seo-slugs.json";
import {buildArtworkIndex, isOnlyRespelled, resolvePictureFileInIndex} from "@/data/species-artwork-resolution";
import artworkSnapshot from "@/data/species-artwork-snapshot.json";
import {buildAnimalMap} from "@/lib/animal-map-data";
import {MAP_ANIMAL_BOX, mapAnimalPicture} from "@/lib/animal-map-paths";
import {drawMapAnimal} from "@/lib/map-animal-picture";
import {originalAnimalSlug} from "@/lib/same-animal-pages";
import {parseSpeciesImageFile} from "@/lib/species-image-path";

const chosen: Record<string, string> = mapAnimals.animals;
const more = Object.entries(mapAnimals.more).flatMap(([place, animals]) => animals.map((entry) => ({place, ...entry})));
const {file} = buildAnimalMap();

test("every place has an animal, and it lives there", () => {
    assert.deepEqual(Object.keys(chosen).filter((slug) => !getLocationPage(slug)), [], "an animal without a place");
    assert.deepEqual(file.places.filter((place) => !place.animal).map((place) => place.slug), [], "a place without an animal");
    const wrong = Object.entries(chosen).filter(([slug, animal]) => {
        const list = getPlaceAnimals(slug)?.animals.map((entry) => entry.slug);
        const guide = getLocationPage(slug)?.animalsToSpot.map((spot) => spot.speciesSlug) ?? [];
        return !(list ?? guide).includes(animal);
    });
    assert.deepEqual(wrong, [], "not on the place's list: choose another one of it in animal-map-animals.json");
    for (const place of file.places) if (chosen[place.slug]) assert.equal(place.animal, chosen[place.slug], place.slug);
});

test("a very big place has further animals, each where it lives", () => {
    const wrong = more.filter(({place, animal}) => !getPlaceAnimals(place)?.animals.some((entry) => entry.slug === animal));
    assert.deepEqual(wrong, [], "not on the place's list: choose another one of it in animal-map-animals.json");
    const names = more.map(({place, animal}) => `${place}: ${animal}`);
    assert.equal(new Set(names).size, names.length, "twice in one place");
    assert.deepEqual(more.filter(({place, animal}) => file.places.find(({slug}) => slug === place)?.animal === animal), [], "the place's own animal already");
    for (const {place, animal, lat, lng, near} of more) {
        const entry = file.places.find(({slug}) => slug === place);
        assert.ok(entry && near, `${place}: ${animal}`);
        assert.ok(Math.abs(lat) < 85 && Math.abs(lng) <= 180, `${place}: ${animal} is not on the map`);
        assert.deepEqual(entry.more?.find((spot) => spot.animal === animal), {animal, lat, lng}, "the map gets the animal and its spot, no more");
    }
    assert.deepEqual(getMoreMapAnimals("bali"), []);
    assert.equal(file.places.find(({slug}) => slug === "bali")?.more, undefined);
});

test("each of them has its own page and a drawing", () => {
    const published = new Set(publishedSeoSlugs.animals);
    const drawings = buildArtworkIndex(artworkSnapshot.files);
    for (const animal of Array.from(new Set([...Object.values(chosen), ...more.map((entry) => entry.animal)]))) {
        assert.ok(published.has(animal), `${animal} has no page`);
        assert.equal(originalAnimalSlug(animal), animal, "the second page of an animal");
        assert.ok(resolvePictureFileInIndex(drawings, animal), `${animal} has no drawing`);
        assert.equal(parseSpeciesImageFile(mapAnimalPicture(animal).split("/").pop() ?? ""), animal, "an address its route can read");
    }
});

test("every animal of the map finds its drawing by its name, not by the mere letters of it", () => {
    const drawings = buildArtworkIndex(artworkSnapshot.files);
    const respelled = file.animals.map(([slug]) => slug).filter((slug) => isOnlyRespelled(slug, resolvePictureFileInIndex(drawings, slug) ?? `${slug}.webp`));
    assert.deepEqual(respelled, [], "their pictures would be missing on the map (img/species/map/[file]/route.ts)");
    assert.ok(isOnlyRespelled("lion1", "lion.webp") && isOnlyRespelled("l-i-o-n", "lion.webp"));
});

test("a place nobody has chosen for shows the first animal of its guide that lives there", () => {
    const bali = getLocationPage("bali");
    assert.ok(bali);
    const list = new Set(getPlaceAnimals("bali")?.animals.map((animal) => animal.slug));
    const first = bali.animalsToSpot.find((spot) => list.has(spot.speciesSlug))?.speciesSlug;
    assert.ok(first);
    assert.equal(getMapAnimal({slug: "a-new-place", animalsToSpot: bali.animalsToSpot}), bali.animalsToSpot[0].speciesSlug);
    assert.equal(getMapAnimal({slug: "bali", animalsToSpot: bali.animalsToSpot}), chosen.bali);
    assert.equal(getMapAnimal({slug: "a-new-place", animalsToSpot: []}), null);
});

test("the best known places come first in the file, then the countries", () => {
    const {bestKnown} = mapAnimals;
    assert.deepEqual(bestKnown.filter((slug) => !getLocationPage(slug)), []);
    assert.equal(new Set(bestKnown).size, bestKnown.length);
    assert.deepEqual(file.places.slice(0, bestKnown.length).map((place) => place.slug), bestKnown);
    const rest = file.places.slice(bestKnown.length).map((place) => place.type === "country");
    assert.ok(rest.lastIndexOf(true) < rest.indexOf(false), "a country after the first of the other places");
    assert.equal(file.places.length, locationPages.length);
    const place = (slug: string, type: string, animals: number) => ({slug, type, animals});
    assert.deepEqual(inMapOrder([place("a", "city", 9), place("b", "country", 1), place("kenya", "country", 0), place("c", "city", 12)]).map(({slug}) => slug), ["kenya", "b", "c", "a"]);
});

/** A drawing as they are: 250 pixels wide, clear around the animal. The boxes are filled with one colour. */
async function drawing(...boxes: {left: number; top: number; width: number; height: number}[]): Promise<Buffer> {
    const layers = boxes.map(({left, top, width, height}) => ({
        input: {create: {width, height, channels: 4 as const, background: {r: 90, g: 60, b: 30, alpha: 1}}}, left, top
    }));
    return sharp({create: {width: 250, height: 250, channels: 4, background: {r: 0, g: 0, b: 0, alpha: 0}}}).composite(layers).webp({lossless: true}).toBuffer();
}

test("the small picture is cut to the animal, so that its feet are at the bottom edge", async () => {
    const picture = await drawMapAnimal(await drawing({left: 60, top: 40, width: 100, height: 100}));
    assert.ok(picture);
    const {width, height, format, hasAlpha} = await sharp(picture).metadata();
    assert.deepEqual([width, height, format, hasAlpha], [MAP_ANIMAL_BOX, MAP_ANIMAL_BOX, "webp", true]);
    const {data, info} = await sharp(picture).raw().toBuffer({resolveWithObject: true});
    const alpha = (x: number, y: number) => data[(y * info.width + x) * info.channels + 3];
    assert.ok(alpha(56, 56) > 240 && alpha(56, 108) > 240, "the animal reaches down to its edge");
    assert.ok(alpha(56, 111) > 20 && alpha(56, 111) < 220, "a soft pale edge around it");
    assert.ok(alpha(0, 0) < 60);
    assert.ok(picture.byteLength < 8000, `${picture.byteLength} bytes`);
});

test("a long flat animal is drawn bigger, a speck beside it does not count, and an empty drawing is no picture", async () => {
    const size = async (picture: Buffer | null) => {
        assert.ok(picture);
        const {width = 0, height = 0} = await sharp(picture).metadata();
        return {width, height};
    };
    const whale = {left: 20, top: 100, width: 200, height: 40};
    const alone = await size(await drawMapAnimal(await drawing(whale)));
    assert.ok(alone.width > MAP_ANIMAL_BOX && alone.width < MAP_ANIMAL_BOX * 1.4, `${alone.width} wide`);
    assert.deepEqual(await size(await drawMapAnimal(await drawing(whale, {left: 5, top: 5, width: 8, height: 8}))), alone);
    // A second piece of some size belongs to it: the tail of a fish behind a wave.
    assert.notDeepEqual(await size(await drawMapAnimal(await drawing(whale, {left: 5, top: 5, width: 40, height: 40}))), alone);
    assert.equal(await drawMapAnimal(await drawing()), null);
});

test("the picture's address: found names only, kept for a month, and a storage that does not answer is asked again", async () => {
    const serverOnly = require.resolve("server-only");
    require.cache[serverOnly] = {id: serverOnly, filename: serverOnly, loaded: true, exports: {}} as unknown as NodeModule;
    const {GET} = require("@/app/img/species/map/[file]/route") as typeof import("@/app/img/species/map/[file]/route");
    const ask = (name: string) => GET(new Request(`https://animaldex.app/img/species/map/${name}`), {params: {file: name}});
    const real = globalThis.fetch;
    const asked: string[] = [];
    let answer: () => Promise<Response> = async () => { throw new Error("no answer"); };
    globalThis.fetch = (async (input: RequestInfo | URL) => { asked.push(String(input)); return answer(); }) as typeof fetch;
    try {
        for (const name of ["no-such-animal.webp", "lion.png", "..%2Flion.webp", "lion", "%E0%A4%A.webp", "lion1.webp", "l-i-o-n.webp"]) {
            const response = await ask(name);
            assert.equal(response.status, 404, name);
        }
        assert.deepEqual(asked, [], "a made-up name costs no request");

        const failed = await ask("lion.webp");
        assert.equal(failed.status, 503);
        assert.equal(failed.headers.get("cache-control"), "no-store");

        const picture = await drawing({left: 60, top: 40, width: 100, height: 100});
        answer = async () => new Response(new Uint8Array(picture), {status: 200, headers: {"Content-Type": "image/webp"}});
        const drawn = await ask("lion.webp");
        assert.equal(drawn.status, 200);
        assert.equal(drawn.headers.get("content-type"), "image/webp");
        assert.match(drawn.headers.get("cdn-cache-control") ?? "", /s-maxage=2592000/);
        assert.equal(drawn.headers.get("x-robots-tag"), "noindex");
        assert.ok((await drawn.arrayBuffer()).byteLength > 100);

        const before = asked.length;
        assert.equal((await ask("lion.webp")).status, 200);
        assert.equal(asked.length, before, "the finished picture is kept");
        // The tiger is drawn as one of its kinds.
        assert.equal((await ask("tiger.webp")).status, 200);
        assert.match(asked[asked.length - 1], /bengal-tiger\.webp/);
    } finally {
        globalThis.fetch = real;
    }
});
