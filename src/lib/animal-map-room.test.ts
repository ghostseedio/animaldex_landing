/** Which animals have room on the world animal map, and which one somebody means (animal-map-room.ts). */
import assert from "node:assert/strict";
import test from "node:test";
import {buildAnimalMap} from "@/lib/animal-map-data";
import {animalUnder, mapAnimalSize, placesWithRoom, roomAtZooms, worldSpot, type WorldSpot} from "@/lib/animal-map-room";

const spot = (slug: string, x: number, y = 0.5, animal = slug): WorldSpot => ({slug, x, y, animal});

test("a spot on the globe is a spot on the map", () => {
    const near = (value: number, wanted: number) => assert.ok(Math.abs(value - wanted) < 0.001, `${value}, not ${wanted}`);
    const middle = worldSpot({slug: "middle", lat: 0, lng: 0}, "lion");
    near(middle.x, 0.5);
    near(middle.y, 0.5);
    const corner = worldSpot({slug: "corner", lat: 85.051, lng: -180}, "polar-bear");
    near(corner.x, 0);
    near(corner.y, 0);
    assert.equal(corner.animal, "polar-bear");
    assert.ok(worldSpot({slug: "south", lat: -40, lng: 0}, "kiwi").y > 0.5);
});

test("animals are smaller on a map of the whole world, and never tiny or huge", () => {
    const sizes = [512, 914, 1828, 3656, 7312, 14624, 100_000].map(mapAnimalSize);
    assert.deepEqual([...sizes].sort((a, b) => a - b), sizes);
    assert.ok(sizes[0] >= 38 && sizes[sizes.length - 1] <= 58, String(sizes));
});

test("the first in the list gets the room, and what does not fit waits", () => {
    const spots = [spot("kenya", 0.5), spot("uganda", 0.51), spot("peru", 0.2), spot("chad", 0.5, 0.44)];
    assert.deepEqual(Array.from(placesWithRoom(spots, 1000, 40)), ["kenya", "peru", "chad"]);
    assert.deepEqual(Array.from(placesWithRoom([...spots].reverse(), 1000, 40)), ["chad", "peru", "uganda"]);
    assert.deepEqual(Array.from(placesWithRoom([], 1000, 40)), []);
});

test("the same animal does not stand twice in one spot of the map, but who looks for one sees all of its places", () => {
    const bears = [spot("finland", 0.5, 0.3, "brown-bear"), spot("russia", 0.6, 0.3, "brown-bear"), spot("sweden", 0.55, 0.3, "moose")];
    assert.deepEqual(Array.from(placesWithRoom(bears, 1000, 40)), ["finland", "sweden"]);
    assert.deepEqual(Array.from(placesWithRoom(bears, 2100, 40)), ["finland", "russia", "sweden"]);
    assert.deepEqual(Array.from(placesWithRoom(bears.slice(0, 2), 1000, 40)), ["finland", "russia"]);
});

test("closer in, more animals stand on the map, and none of them vanishes", () => {
    const {file} = buildAnimalMap();
    const spots = file.places.flatMap((place) => place.animal ? worldSpot(place, place.animal) : []);
    const worldAt = (zoom: number) => 228.5 * 2 ** zoom;
    const at = roomAtZooms(spots, 2, worldAt);
    let before: ReadonlySet<string> = new Set();
    for (let zoom = 2; zoom <= 12; zoom++) {
        const now = at(zoom);
        assert.deepEqual(Array.from(before).filter((slug) => !now.has(slug)), [], `zoom ${zoom}`);
        assert.ok(now.size > before.size || now.size === spots.length, `zoom ${zoom}: ${now.size}`);
        before = now;
    }
    // A view of the whole world: enough to look at, and not so many that they hide it (or that all their pictures are slow).
    assert.ok(at(2).size >= 50 && at(2).size <= 90, `${at(2).size} in the first view`);
    for (const slug of ["kenya", "india", "china", "australia", "brazil", "united-states", "antarctica"]) assert.ok(at(2).has(slug), slug);
    assert.ok(before.size > spots.length * 0.98, `${before.size} of ${spots.length} on the closest map`);
    // Asked in any order, the answer is the same; and a map that starts closer in starts with what has room there.
    assert.deepEqual(Array.from(roomAtZooms(spots, 2, worldAt)(5)), Array.from(at(5)));
    assert.equal(at(1.6).size, at(2).size);
});

test("a click means the animal under it, and of two the one in front", () => {
    const boxes = [{x: 100, y: 100, width: 40, height: 40}, {x: 110, y: 120, width: 40, height: 40}];
    assert.equal(animalUnder(boxes, 85, 70), 0);
    assert.equal(animalUnder(boxes, 105, 90), 1, "its feet are further down, so it stands in front");
    assert.equal(animalUnder([...boxes].reverse(), 105, 90), 0);
    assert.equal(animalUnder(boxes, 100, 125), -1);
    assert.equal(animalUnder([], 1, 1), -1);
});
