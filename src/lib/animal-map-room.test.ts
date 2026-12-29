/** Which animals have room on the world animal map, and which one somebody means (animal-map-room.ts). */
import assert from "node:assert/strict";
import test from "node:test";
import {buildAnimalMap} from "@/lib/animal-map-data";
import {animalAt, animalBeside, mapAnimalSize, meantAt, pictureAt, placesWithRoom, roomAtZooms, worldSpot, type AnimalBox, type WorldSpot} from "@/lib/animal-map-room";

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

/** An animal of 40 by 40 pixels that stands at (x, y). Its body fills the upper half of its picture; below are two legs, and nothing between them. */
const animal = (place: string, x: number, y: number, chosen = false): AnimalBox & {place: string} =>
    ({place, x, y, width: 40, height: 40, chosen, drawnAt: (across, down) => down < 0.5 || across < 0.25 || across > 0.75});
const dot = (place: string, x: number, y: number, radius = 3) => ({place, x, y, radius});

test("of two animals the one in front is meant: the one further down, but the chosen one before all others", () => {
    const boxes = [animal("behind", 100, 100), animal("in front", 110, 120)];
    assert.equal(animalAt(boxes, 85, 70), 0);
    assert.equal(animalAt(boxes, 105, 90), 1);
    assert.equal(animalAt([...boxes].reverse(), 105, 90), 0);
    assert.equal(animalAt([animal("chosen", 100, 100, true), boxes[1]], 100, 90), 1, "between the legs of one there is the other");
    assert.equal(animalAt([animal("chosen", 100, 100, true), boxes[1]], 116, 95), 0, "its leg stands before the other's body");
    assert.equal(animalAt(boxes, 100, 125), -1);
    assert.equal(animalAt([], 1, 1), -1);
});

test("an animal is where its picture shows it, not everywhere in its picture", () => {
    const giraffe = [animal("kenya", 100, 100)];
    assert.deepEqual([animalAt(giraffe, 100, 70), pictureAt(giraffe, 100, 70)], [0, 0], "its body");
    assert.deepEqual([animalAt(giraffe, 88, 95), pictureAt(giraffe, 88, 95)], [0, 0], "a leg");
    assert.deepEqual([animalAt(giraffe, 100, 95), pictureAt(giraffe, 100, 95)], [-1, 0], "between its legs");
    assert.deepEqual([animalAt(giraffe, 100, 101), pictureAt(giraffe, 100, 101)], [-1, -1], "below its feet");
    assert.deepEqual(animalBeside(giraffe, 92, 95, 4), {animal: 0, away: 3});
    assert.deepEqual(animalBeside(giraffe, 77, 95, 4), {animal: 0, away: 3}, "also from outside its picture");
    assert.equal(animalBeside(giraffe, 100, 95, 4), null);
    assert.equal(animalBeside(giraffe, 92, 95, 0), null, "a mouse needs no help");
});

test("a dot in plain sight is its own place, also beside the legs of an animal", () => {
    const mouse = (x: number, y: number) => ({x, y, finger: false, canComeCloser: false});
    const animals = [animal("italy", 100, 100)];
    const dots = [dot("italy", 100, 97), dot("germany", 104, 88), dot("hidden", 100, 70), dot("far", 200, 200)];
    assert.equal(meantAt(mouse(104, 88), animals, dots).place, "germany");
    assert.equal(meantAt(mouse(100, 70), animals, dots).place, "italy", "nobody sees the dot behind the animal");
    assert.equal(meantAt(mouse(96, 86), animals, dots).place, "italy", "no dot at that spot, so it is the animal around it");
    assert.equal(meantAt(mouse(207, 200), animals, dots).place, "far", "in the open a near miss counts");
    assert.equal(meantAt(mouse(210, 200), animals, dots).place, null);
    assert.equal(meantAt(mouse(100, 100), [animal("benin", 100, 100, true), animal("togo", 101, 130)], []).place, "togo");
    assert.equal(meantAt(mouse(100, 70), [animal("benin", 100, 100, true), animal("togo", 101, 105)], []).place, "benin", "the chosen animal answers for itself");
});

test("a finger needs more room than a mouse, and a heap of dots comes closer first", () => {
    const finger = (x: number, y: number, canComeCloser = true) => ({x, y, finger: true, canComeCloser});
    const heap = [dot("a", 50, 50), dot("b", 54, 52), dot("c", 47, 55), dot("d", 52, 45)];
    assert.deepEqual(meantAt(finger(50, 50), [], heap), {place: null, closer: true});
    assert.deepEqual(meantAt(finger(50, 50, false), [], heap), {place: "a", closer: false});
    assert.deepEqual(meantAt(finger(50, 62), [], heap.slice(0, 3)), {place: "c", closer: false});
    assert.equal(meantAt({...finger(50, 64), finger: false}, [], heap.slice(0, 3)).place, null);
    // Beside an animal it is what is nearest: a dot in plain sight, or else the animal that the finger only just missed.
    const chile = [animal("argentina", 100, 100)];
    assert.equal(meantAt(finger(77, 70), chile, [dot("chile", 77, 70), dot("argentina", 100, 97)]).place, "chile");
    assert.equal(meantAt(finger(77, 70), chile, [dot("chile", 65, 70)]).place, "argentina");
    assert.equal(meantAt(finger(77, 70), chile, [dot("chile", 72, 70)]).place, "chile");
    assert.deepEqual(meantAt(finger(77, 70), chile, heap.map((one) => ({...one, x: one.x + 25, y: one.y + 20}))), {place: null, closer: true});
    // On an animal it is the animal, however many dots lie behind it.
    assert.deepEqual(meantAt(finger(50, 50), [animal("lion", 50, 75)], heap), {place: "lion", closer: false});
});
