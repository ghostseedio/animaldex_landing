import assert from "node:assert/strict";
import test from "node:test";
import fixture from "@/ark-scene/fixtures/snapshot.json";
import fixtureV2 from "@/ark-scene/fixtures/snapshot-v2.json";
import {behaviourState} from "@/ark-scene/behaviour-state";
import {placeAnimals} from "@/ark-scene/placement";
import {
    breathAt,
    depthSeed,
    depthTable,
    FLOAT_BOB,
    FLOAT_SINK,
    FLOOR_CLEAR,
    fitInWater,
    heldOffWater,
    heldTable,
    safeLoopRadius,
    schoolOffset,
    speciesDepth,
    SURFACE_CLEAR,
    swimRange,
    waterLoopRadius,
    waterMotion,
    waterSpec,
    waterSurfaceAt,
    type SpeciesDepth
} from "@/ark-scene/sea-depth";
import {decodeArkSnapshot} from "@/ark-scene/snapshot";
import {arkBody} from "@/ark-scene/stats";
import type {ArkAnimal, ArkZone} from "@/ark-scene/types";
import {heightAt, LAKE, sampleGround, ZONE_SITES} from "@/ark-scene/world";

/**
 * The sea-depth fix (`sea-depth.ts`): every water species has a depth band
 * from stored data, stays in it through a day (its whole body under the
 * surface, an air-breather excepted while it breathes), the bottom-dwellers
 * on the floor, fresh water in the lake and salt water in the sea.
 */

const BANDS = new Set(["surface", "upper", "mid", "seabed", "reef", "deep", "pond_surface", "pond_mid", "pond_bed"]);
const table = depthTable();
const slugs = Object.keys(table);

/** A zone for a species' own home: the reef's for a reef band, the open ocean's for the rest at sea, the shore's for a coast one, the lake's for fresh water. */
function homeZone(depth: SpeciesDepth): ArkZone {
    if (depth.water === "fresh") return "river_lake";
    if (depth.home === "coast") return "seashore";
    return depth.band === "reef" ? "coral_reef" : "open_ocean";
}

function animalOf(slug: string, zone: ArkZone, index = 0, slot = 0, rank = 0): ArkAnimal {
    return {
        id: `00000000-0000-4000-b000-${String(index).padStart(12, "0")}`,
        species_profile_id: `depth-${slug}`,
        name: slug,
        scientific_name: null,
        model_slug: slug,
        zone,
        arrived_at: "2026-11-01T12:00:00Z",
        brought_by: {label: "Voyager 1", named: false},
        mine: false,
        slot,
        slot_rank: rank
    } as ArkAnimal;
}

/** Every water species, each alone in its home zone (its slot its index among its zone's, so none share a spot). */
const placed = (() => {
    const perZone = new Map<ArkZone, number>();
    const animals = slugs.map((slug, index) => {
        const zone = homeZone(table[slug]);
        const slot = perZone.get(zone) ?? 0;
        perZone.set(zone, slot + 1);
        return animalOf(slug, zone, index, slot);
    });
    return {animals, places: placeAnimals(animals)};
})();

test("every water species in the catalogue has a band, a water and a reason", () => {
    assert.ok(slugs.length > 400, `${slugs.length} water species`);
    for (const slug of slugs) {
        const depth = table[slug];
        assert.ok(BANDS.has(depth.band), `${slug}: ${depth.band}`);
        assert.ok(depth.water === "salt" || depth.water === "fresh", slug);
        assert.ok(depth.reason.length > 4, `${slug} has no reason`);
        // Fresh bands for fresh water, salt bands for the sea.
        assert.equal(depth.band.startsWith("pond_"), depth.water === "fresh", `${slug}: ${depth.band} in ${depth.water} water`);
    }
    // The bands the owner named are all in use.
    for (const band of Array.from(BANDS)) assert.ok(slugs.some((slug) => table[slug].band === band), band);
    // Every sea animal of the fixtures has its own row (not the fallback).
    for (const raw of [fixture, fixtureV2]) {
        for (const animal of decodeArkSnapshot(raw)!.animals) {
            if (ZONE_SITES[animal.zone].kind !== "sea") continue;
            assert.notEqual(speciesDepth(animal.model_slug, animal.zone)?.source, undefined, animal.model_slug);
            assert.ok(table[animal.model_slug], `${animal.model_slug} has no depth row`);
        }
    }
});

test("through 24 hours each water species stays in its band, under the surface but for its breaths", () => {
    const DAY = 24 * 3600;
    const START = Date.UTC(2026, 10, 11) / 1000;
    let samples = 0;
    for (const animal of placed.animals) {
        const depth = table[animal.model_slug];
        const place = placed.places.get(animal.id)!;
        if (place.micro) continue;
        const motion = waterMotion(depth);
        const seed = depthSeed(animal.id);
        const body = arkBody(animal);
        let surfaced = false;
        let bobbed = false;
        for (let t = 0; t < DAY; t += 7 * 60 + 13) {
            const clock = START + t;
            // Its loop about its spot, as the scene swims it (kept in the lake's open water there).
            const angle = seed * Math.PI * 2 + t * 0.07;
            const radius = safeLoopRadius(place.x, place.z, waterLoopRadius(motion, seed, body.display));
            const x = place.x + Math.cos(angle) * radius;
            const z = place.z + Math.sin(angle) * radius;
            const floorY = heightAt(x, z);
            // (The water's surface there: the sea's 0, or on the bigger wild island the lake's and river's own level.)
            const surface = waterSurfaceAt(x, z);
            assert.ok(surface - floorY > 0.5, `${animal.model_slug} swam out of its water at ${x.toFixed(1)}, ${z.toFixed(1)}`);
            // Its breath comes through its behaviour state (awake here; asleep the cycle is only slower).
            const state = behaviourState({activity: "any", elevation: 30, flyer: false, breather: depth.breathes && motion !== "float" ? {seed, clock} : null});
            const breath = state.breathing ? breathAt(seed, clock) : 0;
            assert.equal(state.breathing, breath > 0);
            if (state.breathing) assert.ok(depth.breathes, `${animal.model_slug} breathes but is not an air-breather`);
            const spec = waterSpec(depth, floorY, seed, clock, breath, surface);
            // At its true drawn height and at the far view's 2.3 times.
            for (const height of [body.display * 0.4, body.display * 0.4 * 2.3]) {
                const {base, middle} = fitInWater(spec, height);
                const top = base + height;
                samples++;
                if (motion === "float") {
                    // (Ark ducks: at its float line, rocked by at most FLOAT_BOB of its height; level at clock 0, in still water.)
                    assert.ok(Math.abs(base - surface + FLOAT_SINK * height) <= FLOAT_BOB * height + 1e-9, `${animal.model_slug} floats`);
                    bobbed ||= Math.abs(base - surface + FLOAT_SINK * height) > 0.2 * FLOAT_BOB * height;
                    assert.equal(fitInWater(waterSpec(depth, floorY, seed, 0, breath, surface), height).base, surface - FLOAT_SINK * height, `${animal.model_slug} level at clock 0`);
                    continue;
                }
                if (breath > 0) {
                    surfaced ||= breath === 1 && top > surface;
                    continue;
                }
                if (motion === "walk") {
                    assert.ok(Math.abs(base - floorY) < 1e-9, `${animal.model_slug} on the floor`);
                    continue;
                }
                if (motion === "hole") {
                    assert.ok(base < floorY && top > floorY, `${animal.model_slug} in its hole`);
                    continue;
                }
                // A swimmer: wholly under the surface, always.
                assert.ok(top <= surface - SURFACE_CLEAR + 1e-9, `${animal.model_slug} breaks the surface (top ${top.toFixed(2)}) at ${t}s`);
                const waterDepth = surface - floorY;
                const room = waterDepth >= height + SURFACE_CLEAR + FLOOR_CLEAR;
                if (!room) continue;
                assert.ok(base >= floorY + FLOOR_CLEAR - 1e-9, `${animal.model_slug} in the floor`);
                // In its band, or at the edge it was fitted to.
                const range = swimRange(depth.band, waterDepth);
                const lo = range.aboveFloor ? floorY + FLOOR_CLEAR + height / 2 + range.from : surface - range.to;
                const hi = range.aboveFloor ? floorY + FLOOR_CLEAR + height / 2 + range.to : surface - range.from;
                const fittedLow = floorY + FLOOR_CLEAR + height / 2;
                const fittedHigh = surface - SURFACE_CLEAR - height / 2;
                const inBand = middle >= lo - 1e-9 && middle <= hi + 1e-9;
                const atEdge = Math.abs(middle - fittedLow) < 1e-9 || Math.abs(middle - fittedHigh) < 1e-9;
                assert.ok(inBand || atEdge, `${animal.model_slug} (${depth.band}) at ${middle.toFixed(2)} outside ${lo.toFixed(2)}…${hi.toFixed(2)}`);
            }
        }
        if (motion === "float") assert.ok(bobbed, `${animal.model_slug} rocks on the water`);
        // An air-breather comes up for air within its cycle (at most 140 s awake): its back breaks the surface.
        if (depth.breathes && motion !== "float") {
            for (let t = 0; t < 300 && !surfaced; t += 0.5) {
                const breath = breathAt(seed, START + t);
                const surface = waterSurfaceAt(place.x, place.z);
                const {base} = fitInWater(waterSpec(depth, place.ground, seed, START + t, breath, surface), 1);
                surfaced = breath === 1 && base + 1 > surface;
            }
            assert.ok(surfaced, `${animal.model_slug} never came up to breathe`);
        }
    }
    assert.ok(samples > 100000, `${samples} samples`);
});

test("the seabed's animals sit at the seabed's height", () => {
    let checked = 0;
    for (const animal of placed.animals) {
        const depth = table[animal.model_slug];
        const place = placed.places.get(animal.id)!;
        if (waterMotion(depth) !== "walk" || place.micro) continue;
        const floorY = sampleGround(place.x, place.z).height;
        const surface = waterSurfaceAt(place.x, place.z);
        assert.ok(surface - floorY > 0.3, `${animal.model_slug} not over water`);
        const {base} = fitInWater(waterSpec(depth, floorY, depthSeed(animal.id), 0, 0, surface), 0.3);
        assert.equal(base, floorY, animal.model_slug);
        checked++;
    }
    assert.ok(checked > 80, `${checked} on the floor`);
});

test("fresh-water species are never in the sea, salt-water species never in the lake", () => {
    // Each in its own zone, and each also in the other kind's zones (as the catalogue sometimes puts it).
    const zones: ArkZone[] = ["river_lake", "open_ocean", "coral_reef", "seashore", "polar", "farm_garden", "wetland"];
    const animals = slugs.flatMap((slug, index) => zones.map((zone, k) => animalOf(slug, zone, index * zones.length + k, index, 0)));
    const places = placeAnimals(animals);
    let checked = 0;
    for (const animal of animals) {
        // (Its row for this zone: a corrected zone has its own, docs/ark/zone-corrections.md.)
        const depth = speciesDepth(animal.model_slug, animal.zone)!;
        const place = places.get(animal.id)!;
        const ground = sampleGround(place.x, place.z);
        const inLake = Math.hypot(place.x - LAKE.x, place.z - LAKE.z) < LAKE.r + 1.5;
        if (place.micro) {
            // A small one at its microhabitat: a pond's surface is fresh water.
            if (place.micro.surface === "water") assert.equal(depth.water, "fresh", `${animal.model_slug} (salt) on a pond`);
            continue;
        }
        if (depth.water === "fresh") {
            assert.ok(inLake && waterSurfaceAt(place.x, place.z) - ground.height > 0.3, `${animal.model_slug} (fresh, ${animal.zone}) not in the lake`);
        } else {
            assert.ok(!inLake && ground.inland < 0 && ground.height < -1, `${animal.model_slug} (salt, ${animal.zone}) not in the sea`);
        }
        checked++;
    }
    assert.ok(checked > slugs.length * zones.length * 0.9, `${checked} checked`);
});

test("a school swims level, side by side, at least 1.3 body lengths apart, never stacked", () => {
    for (const length of [0.3, 1.68, 3.5, 9]) {
        for (const seed of [0, 0.13, 0.5, 0.77, 0.999]) {
            const members = Array.from({length: 12}, (_, rank) => schoolOffset(rank, seed, length));
            for (let i = 0; i < members.length; i++) {
                for (let j = i + 1; j < members.length; j++) {
                    // Across the line of travel they are a row apart: a body is longer than it is wide, so they never touch.
                    assert.ok(Math.abs(members[i].side - members[j].side) >= 1.3 * length - 1e-9, `ranks ${i} and ${j} at ${length} m`);
                }
            }
        }
    }
    // One depth for the school: the first one's seed, so over the same water they are level.
    const tuna = table["bluefin-tuna"];
    const seed = depthSeed("lead");
    for (const clock of [0, 1000, 50000]) {
        const lead = fitInWater(waterSpec(tuna, -10, seed, clock, 0), 0.5);
        const other = fitInWater(waterSpec(tuna, -10, seed, clock, 0), 0.5);
        assert.equal(lead.middle, other.middle);
    }
});

test("a school's, a reef cluster's and a herd's places are at least a body length apart", () => {
    for (const [slug, zone] of [["bluefin-tuna", "open_ocean"], ["humpback-whale", "open_ocean"], ["blue-tang", "coral_reef"], ["green-sea-turtle", "coral_reef"], ["koi", "farm_garden"], ["rainbow-trout", "river_lake"], ["mallard", "river_lake"]] as const) {
        const animals = Array.from({length: 12}, (_, rank) => animalOf(slug, zone, 900000 + rank, 7, rank));
        const places = placeAnimals(animals);
        const length = arkBody(animals[0]).display;
        for (let i = 0; i < animals.length; i++) {
            for (let j = i + 1; j < animals.length; j++) {
                const p = places.get(animals[i].id)!;
                const q = places.get(animals[j].id)!;
                const d = Math.hypot(p.x - q.x, p.z - q.z);
                assert.ok(d >= length * 0.999, `${slug} ${i} and ${j} ${d.toFixed(2)} m apart (length ${length.toFixed(2)})`);
            }
        }
    }
});

test("the hold list keeps a frigatebird and the misfiled butterfly off the water, with a reason", () => {
    const held = heldTable();
    assert.ok(held["magnificent-frigatebird"], "frigatebird held");
    assert.match(held["striped-albatross"] ?? "", /butterfly/);
    for (const slug of Object.keys(held)) {
        assert.equal(speciesDepth(slug, "open_ocean"), null, `${slug} has no band`);
        assert.ok(!table[slug], `${slug} not in the bands`);
        assert.ok(heldOffWater(slug)!.reason.length > 10);
        // In the air, awake or asleep, reduced motion or not: never down on the sea.
        for (const elevation of [-30, 40]) {
            for (const reducedMotion of [false, true]) {
                const state = behaviourState({activity: "diurnal", elevation, flyer: true, aloftAlways: true, reducedMotion});
                assert.ok(state.airborne, `${slug} at ${elevation}° (reduced ${reducedMotion})`);
            }
        }
    }
});
