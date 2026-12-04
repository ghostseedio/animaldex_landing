import "@/lib/ark-world-v3-first";
import assert from "node:assert/strict";
import test from "node:test";
import {arkWorld, heightAt, WORLD_RADIUS} from "@/ark-scene/world";
import {ARK_ISLANDS, townWorldOrigin} from "@/ark-scene/islands";
import {townHeight} from "@/ark-scene/islands/town/ground";
import {TOWN_V3} from "@/ark-scene/islands/town/layout";
import {HARBOUR_ARMS} from "@/ark-scene/islands/town/plan";
import {wildWorldV2} from "@/ark-scene/islands/wild/world-v2";
import {BOAT_ROUTES, BOAT_SIZE, boatFix, boatRoutes} from "@/ark-scene/ocean-traffic";
import {loopPoint, OCEAN_LOOPS, OCEAN_VIEW_MARGIN, oceanFix, oceanLoops} from "@/ark-scene/open-ocean";
import {SEA_FLIGHT_REACH} from "@/ark-scene/sea-flight";

/**
 * The owner, 12-04: "the boats are going through the wild island by the meadow". The boats' routes were laid round the
 * v2 wild island. On the v3 world (live: the bigger wild island, and the v3 town moved out to (898, −372)) every one ran
 * over land: the south speedboat spent 45 % of its lap on the wild island, and the ferry crossed the meadow. Here every
 * route of the world in use is checked against BOTH islands' ground, with a margin for the hull.
 */

const origin = townWorldOrigin();
const half = ARK_ISLANDS.town.half;
const inTown = (x: number, z: number) => Math.abs(x - origin.x) <= half && Math.abs(z - origin.z) <= half;
const ground = (x: number, z: number) => (inTown(x, z) ? townHeight(x - origin.x, z - origin.z) : heightAt(x, z));
/** Land or its shore (ground above half a metre under the sea) within `r` m: 16 bearings, every 2 m out. */
const shoreWithin = (x: number, z: number, r: number) => {
    for (let d = 0; d <= r; d += 2) for (let k = 0; k < 16; k++) if (ground(x + Math.cos((k * Math.PI) / 8) * d, z + Math.sin((k * Math.PI) / 8) * d) > -0.5) return true;
    return false;
};

test("boats v3: the v3 world and town are the ones in use, and the boats are the v3 set", () => {
    assert.equal(arkWorld(), "v3");
    assert.ok(TOWN_V3);
    assert.deepEqual(origin, {x: 898, z: -372});
    assert.notEqual(boatRoutes(), BOAT_ROUTES);
    // The same boats of each kind as the v2 set (the renderer's instances, the helms' seats).
    const kinds = (routes: typeof BOAT_ROUTES) => routes.map((r) => r.kind).sort().join();
    assert.equal(kinds(boatRoutes()), kinds(BOAT_ROUTES));
});

test("boats v3: no route crosses land or shore of either island (a hull's margin clear), all day, the same for every viewer", () => {
    const t0 = Date.UTC(2026, 11, 5, 9) / 1000;
    const crossings: string[] = [];
    // The v2 routes on the v3 world, for the record: they crossed land (the bug).
    let before = 0;
    for (const route of BOAT_ROUTES) for (let k = 0; k < 600; k++) if (ground(boatFix(route, t0 + k * 2).x, boatFix(route, t0 + k * 2).z) > -0.5) before++;
    assert.ok(before > 500, `the v2 routes ran over v3 land (${before} samples)`);
    for (const route of boatRoutes()) {
        const margin = BOAT_SIZE[route.kind].length / 2 + 8;
        const ends = "line" in route ? [route.line[0], route.line[route.line.length - 1]] : [];
        // Two laps or two return trips at 0.5 s: every half second of the boat's way.
        for (let k = 0; k < 2400; k++) {
            const fix = boatFix(route, t0 + k * 0.5);
            assert.deepEqual(boatFix(route, t0 + k * 0.5), fix);
            const landing = ends.some((e) => Math.hypot(fix.x - e.x, fix.z - e.z) < 40);
            const floor = ground(fix.x, fix.z);
            if (floor > -2.5 || (!landing && shoreWithin(fix.x, fix.z, margin))) crossings.push(`${route.id} at ${fix.x.toFixed(0)},${fix.z.toFixed(0)} (floor ${floor.toFixed(1)})`);
        }
    }
    assert.deepEqual(crossings.slice(0, 8), [], `${crossings.length} samples on or by land`);
});

test("boats v3: the ferry still runs from off the wild island's landing to off the town's harbour mouth", () => {
    const ferry = boatRoutes().find((r) => r.id === "ferry");
    assert.ok(ferry && "line" in ferry);
    const landing = wildWorldV2().VISITOR_LANDING;
    const first = ferry.line[0];
    const last = ferry.line[ferry.line.length - 1];
    assert.ok(Math.hypot(first.x - landing.end.x, first.z - landing.end.z) < 45, `the ferry's wild end ${first.x},${first.z} is off the landing`);
    const mouth = {x: origin.x + (HARBOUR_ARMS[0][1].x + HARBOUR_ARMS[1][1].x) / 2, z: origin.z + (HARBOUR_ARMS[0][1].z + HARBOUR_ARMS[1][1].z) / 2};
    assert.ok(Math.hypot(last.x - mouth.x, last.z - mouth.z) < 45, `the ferry's town end ${last.x},${last.z} is off the harbour mouth ${mouth.x.toFixed(0)},${mouth.z.toFixed(0)}`);
});

test("open ocean v3: every animal loop is over 25 m of water, 30 m from land, inside the camera's reach; the v2 ones were not", () => {
    assert.notEqual(oceanLoops(), OCEAN_LOOPS);
    assert.deepEqual(oceanLoops().map((l) => l.id), OCEAN_LOOPS.map((l) => l.id), "same loops, same order: a species keeps its loop");
    // The camera's reach (`index.ts` keepInCapsule on the wild world): the islands' own reach plus the larger sea margin.
    const margin = Math.max(OCEAN_VIEW_MARGIN, SEA_FLIGHT_REACH);
    const inView = (x: number, z: number) => {
        const l2 = origin.x * origin.x + origin.z * origin.z;
        const t = Math.min(Math.max((x * origin.x + z * origin.z) / l2, 0), 1);
        return Math.hypot(x - origin.x * t, z - origin.z * t) <= WORLD_RADIUS + (half * 0.92 - WORLD_RADIUS) * t + margin;
    };
    const landWithin = (x: number, z: number, r: number) => {
        for (let d = 5; d <= r; d += 5) for (let k = 0; k < 16; k++) if (ground(x + Math.cos((k * Math.PI) / 8) * d, z + Math.sin((k * Math.PI) / 8) * d) > -0.5) return true;
        return false;
    };
    const bad = (loops: typeof OCEAN_LOOPS) => {
        const out: string[] = [];
        for (const loop of loops) for (let k = 0; k < 120; k++) {
            const a = (k / 120) * Math.PI * 2;
            for (const phase of [Math.PI / 2 - 3 * a, -Math.PI / 2 - 3 * a]) {
                const p = loopPoint(loop, a, phase);
                if (ground(p.x, p.z) > -25 || landWithin(p.x, p.z, 30) || !inView(p.x, p.z)) out.push(`${loop.id} at ${p.x.toFixed(0)},${p.z.toFixed(0)}`);
            }
        }
        return out;
    };
    assert.ok(bad(OCEAN_LOOPS).length > 100, "the v2 loops ran over the v3 wild island");
    assert.deepEqual(bad(oceanLoops()).slice(0, 8), []);
    // An animal out there follows its v3 loop: never on land, the same for every viewer.
    const t0 = Date.UTC(2026, 11, 5, 9) / 1000;
    for (const slug of ["sperm-whale", "giant-oceanic-manta-ray", "bull-shark", "humpback-whale"]) {
        for (let k = 0; k < 400; k++) {
            const animal = {id: `a-${slug}`, model_slug: slug};
            const fix = oceanFix(animal, 6, t0 + k * 3);
            assert.deepEqual(oceanFix(animal, 6, t0 + k * 3), fix);
            assert.ok(ground(fix.x, fix.z) <= -6, `${slug} at ${fix.x.toFixed(0)},${fix.z.toFixed(0)}: floor ${ground(fix.x, fix.z).toFixed(1)}`);
        }
    }
});
