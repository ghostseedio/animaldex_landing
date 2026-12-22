import assert from "node:assert/strict";
import test from "node:test";
import {
    AWARE_TOWARD_M,
    guideProbe,
    inViewForHost,
    movingOf,
    towardOf,
    trackStep,
    visibleAnimals,
    visibleFromHost,
    type AwareScene,
    type AwareTrack
} from "@/lib/ark-aware-view";

const OWN = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const id = (n: number) => `70000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

type Place = {x: number; z: number; screen?: {x: number; y: number; front: boolean}; shown?: boolean; activity?: string; under?: number; length?: number; yaw?: number; town?: boolean};

/** A scene of animals at world places with a fixed 1000 x 500 view. */
function scene(places: Record<string, Place>): AwareScene {
    const near = Object.keys(places).filter((key) => key !== OWN).map((key) => ({id: key, drawn: true, town: places[key].town ?? false, distance: Math.hypot(places[key].x, places[key].z)}));
    let pending: Place | null = null;
    return {
        practiceNearby: (limit) => near.slice(0, limit),
        practiceRoster: () => [],
        practiceState: (key) => (places[key] ? {id: key, drawn: true, town: places[key].town ?? false, distance: 0} : null),
        locate: (key) => {
            const p = places[key];
            if (!p) return null;
            pending = p;
            return {x: p.x, y: 0, z: p.z, height: 1, length: p.length ?? 1, yaw: p.yaw ?? 0, shown: p.shown, under: p.under ?? 0};
        },
        screenOf: (x, _y, z, out) => {
            const p = Object.values(places).find((q) => q.x === x && q.z === z) ?? pending;
            out.x = p?.screen?.x ?? 0;
            out.y = p?.screen?.y ?? 0;
            out.front = p?.screen?.front ?? false;
            return out;
        },
        relationView: () => ({width: 1000, height: 500}),
        animalStatus: (key) => ({activity: places[key]?.activity ?? null})
    };
}

test("in view: only animals on screen, in front, nearest first, never the person's own", () => {
    const places: Record<string, Place> = {
        [OWN]: {x: 0, z: 0},
        [id(1)]: {x: 40, z: 0, screen: {x: 200, y: 250, front: true}, activity: "drinking"},
        [id(2)]: {x: 10, z: 0, screen: {x: 800, y: 100, front: true}},
        [id(3)]: {x: 5, z: 0, screen: {x: 500, y: 250, front: false}},
        [id(4)]: {x: 6, z: 0, screen: {x: 1500, y: 250, front: true}},
        [id(5)]: {x: 7, z: 0, screen: {x: 500, y: 250, front: true}, shown: false}
    };
    const animals = visibleAnimals(scene(places), {ownId: OWN});
    assert.deepEqual(animals.map((a) => a.id), [id(2), id(1)], "behind the camera, off screen and hidden ones are left out; nearest first");
    assert.deepEqual(animals[1], {id: id(1), x: 0.2, y: 0.5, dist_m: 40, doing: "drinking"});
    assert.equal(animals.some((a) => a.id === OWN), false);
});

test("in view: at most 12; another island's animals are left out; nothing when the scene cannot say", () => {
    const places: Record<string, Place> = {[OWN]: {x: 0, z: 0}};
    for (let n = 1; n <= 20; n += 1) places[id(n)] = {x: n, z: 0, screen: {x: 100 + n, y: 100, front: true}};
    places[id(99)] = {x: 1, z: 0, screen: {x: 300, y: 100, front: true}, town: true};
    const animals = visibleAnimals(scene(places), {ownId: OWN});
    assert.equal(animals.length, 12);
    assert.equal(animals.some((a) => a.id === id(99)), false, "the person's animal is on the wild island: the town's are not in what it sees");
    assert.deepEqual(animals.map((a) => a.dist_m), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((n) => n));
    assert.deepEqual(visibleAnimals(null), []);
    assert.deepEqual(visibleAnimals({}), []);
    assert.deepEqual(visibleAnimals({locate: () => null, screenOf: () => ({x: 0, y: 0, front: true})}, {viewSize: {width: 0, height: 0}}), []);
});

test("the host's message: the apps' ark:in-view, both ways", () => {
    const places: Record<string, Place> = {[OWN]: {x: 0, z: 0}, [id(1)]: {x: 30, z: 0, screen: {x: 250, y: 125, front: true}, activity: "grazing"}};
    const answer = inViewForHost(scene(places), {ownId: OWN});
    assert.deepEqual(answer, {type: "ark:in-view", animals: [{id: id(1), x: 0.25, y: 0.25, distance: 30, activity: "grazing"}]});
    // The apps' request carries it as the chat's `visible_animals`.
    assert.deepEqual(visibleFromHost(answer), [{id: id(1), x: 0.25, y: 0.25, dist_m: 30, doing: "grazing"}]);
    assert.deepEqual(visibleFromHost({animals: [{id: "bad", x: 1, y: 1, distance: 3}, {id: id(2), x: 4, y: -1, distance: 7.6}]}), [{id: id(2), x: 1, y: 0, dist_m: 8}]);
    assert.deepEqual(visibleFromHost(null), []);
});

test("how it moves: still under 0.3 m/s, run past about 1.2 body lengths a second", () => {
    const walk: AwareTrack = [{t: 0, x: 0, z: 0}, {t: 4000, x: 0, z: 4}];
    assert.equal(movingOf(walk, 1), "walk");
    const run: AwareTrack = [{t: 0, x: 0, z: 0}, {t: 3000, x: 0, z: 12}];
    assert.equal(movingOf(run, 1), "run");
    assert.equal(movingOf(run, 6), "walk", "an elephant at 4 m/s walks");
    const still: AwareTrack = [{t: 0, x: 0, z: 0}, {t: 3000, x: 0.2, z: 0.2}];
    assert.equal(movingOf(still, 1), "still");
    assert.equal(movingOf([{t: 0, x: 0, z: 0}], 1), null);
    assert.equal(movingOf([{t: 0, x: 0, z: 0}, {t: 500, x: 9, z: 0}], 1), null, "under a second of track says nothing");
    // The track forgets the old.
    assert.equal(trackStep([{t: 0, x: 0, z: 0}, {t: 3500, x: 1, z: 1}], {t: 6000, x: 2, z: 2}).length, 2);
});

test("toward: the nearest animal within 60 m and 30 degrees of where it faces", () => {
    const ahead = {id: id(1), x: 0, z: 50};
    const aside = {id: id(2), x: 30, z: 5};
    const behind = {id: id(3), x: 0, z: -10};
    const far = {id: id(4), x: 0, z: AWARE_TOWARD_M + 20};
    assert.equal(towardOf({x: 0, z: 0, yaw: 0}, [ahead, aside, behind, far]), id(1));
    assert.equal(towardOf({x: 0, z: 0, yaw: Math.PI}, [ahead, behind]), id(3), "facing -z: the one behind is the one ahead");
    assert.equal(towardOf({x: 0, z: 0, yaw: 0}, [aside, behind, far]), null);
});

test("the guide probe: moving, toward and deep water, only what the scene reads", () => {
    const places: Record<string, Place> = {
        [OWN]: {x: 0, z: 0, yaw: 0, length: 1, under: 1.2},
        [id(1)]: {x: 0, z: 40, screen: {x: 500, y: 250, front: true}}
    };
    const track: AwareTrack = [{t: 0, x: 0, z: -9}, {t: 3000, x: 0, z: 0}];
    assert.deepEqual(guideProbe(scene(places), OWN, track), {moving: "run", terrain: "deep_water", toward: {animal_id: id(1)}});
    assert.deepEqual(guideProbe(scene({[OWN]: {x: 0, z: 0}}), OWN, []), {});
    assert.deepEqual(guideProbe(null, OWN, track), {});
    assert.deepEqual(guideProbe({}, OWN, track), {});
});
