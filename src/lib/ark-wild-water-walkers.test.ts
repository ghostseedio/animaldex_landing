import "@/lib/ark-world-v3-first";
import assert from "node:assert/strict";
import test from "node:test";
import fixture from "@/ark-scene/fixtures/snapshot.json";
import {behaviourProfile} from "@/ark-scene/behaviour-profile";
import {aquatic, poseOnTrip, scheduleWorld, SLOT_SECONDS, tripAt, type ScheduleAnimal, type Trip} from "@/ark-scene/behaviour-schedule";
import {waterSurfaceOf} from "@/ark-scene/behaviour-water";
import {placeAnimals} from "@/ark-scene/placement";
import {decodeArkSnapshot} from "@/ark-scene/snapshot";
import {displayLength} from "@/ark-scene/sizes";
import {sceneSampler} from "@/ark-scene/world-sampler";
import {abilitiesOf} from "@/ark-control/species";
import {paddleClip} from "@/ark-scene/locomotion/paddle-clip";

/**
 * SURFACES (owner, 2026-12-05: "a wild white-tailed deer (a stag) glides across a small pool: it stands upright on the
 * water surface in its idle or stand pose and slides across"). On the bigger island the walk grid with colliders asked
 * only the sea's line, so walkers' paths ran across the ponds and the lake as ground; a non-swimmer's steps took it out on
 * the water; and an animal with no water band out of its depth floated at its float line on its walk or idle clip.
 */

const sampler = sceneSampler();
const world = scheduleWorld(sampler);
const depthAt = (x: number, z: number) => waterSurfaceOf(sampler, x, z) - sampler.heightAt(x, z);

test("a bandless swimmer out of its depth paddles, swims or walks its legs, never an idle sliding", () => {
    const has = (...names: string[]) => (name: string) => names.includes(name);
    assert.deepEqual(paddleClip("idle", has("idle", "walk", "paddle"), true), {name: "paddle", mode: "distance"});
    assert.deepEqual(paddleClip("walk", has("idle", "walk", "swim"), true), {name: "swim", mode: "distance"});
    assert.deepEqual(paddleClip("graze", has("idle", "walk", "paddle"), false), {name: "paddle", mode: "time"}, "still: the float idle");
    assert.deepEqual(paddleClip("idle", has("idle", "walk"), true), {name: "walk", mode: "distance"}, "no stroke: its legs walk under the water");
    assert.equal(paddleClip("enter_water", has("enter_water", "paddle"), true), null, "the slide in keeps its own clip");
});

test("v3: a walk path never crosses the lake, the rivers or a pond as ground", () => {
    // (Pairs of dry points across the island's fresh waters: the path goes round or stops short, never over.)
    let paths = 0;
    let wet = 0;
    const dry: Array<{x: number; z: number}> = [];
    for (let i = 0; dry.length < 60 && i < 20000; i++) {
        const x = Math.sin(i * 12.9898) * 260;
        const z = Math.cos(i * 78.233) * 260;
        if (sampler.heightAt(x, z) > 0.5 && depthAt(x, z) <= 0 && world.nav.walkable(x, z) && world.nav.fits(x, z, 0.35)) dry.push({x, z});
    }
    for (let k = 0; k + 1 < dry.length; k += 2) {
        const path = world.nav.path(dry[k], dry[k + 1], "walk", 0.5, 4000, undefined, 0.35);
        if (path.length < 2) continue;
        paths++;
        for (let i = 1; i < path.length; i++) {
            const a = path[i - 1];
            const b = path[i];
            const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.5);
            for (let s = 1; s < n; s++) if (depthAt(a.x + ((b.x - a.x) * s) / n, a.z + ((b.z - a.z) * s) / n) > 0.25) wet++;
        }
    }
    assert.ok(paths > 10, `${paths} paths`);
    assert.equal(wet, 0, "points of walk paths over water deeper than 25 cm");
});

test("v3: a wild walker that neither swims nor paddles is never out of its depth; a paddler's deep water is swum", () => {
    const snap = decodeArkSnapshot(fixture)!;
    const places = placeAnimals(snap.animals);
    const hoursAt = (epoch: number) => (((epoch / 3600) % 24) + 24) % 24;
    const seen: Record<string, number> = {};
    let deep = 0;
    const where: string[] = [];
    for (const a of snap.animals.filter((q) => !q.area && ["golden-eagle", "alpine-ibex", "african-fish-eagle"].includes(q.model_slug))) {
        const profile = behaviourProfile(a.model_slug);
        if (aquatic(profile)) continue;
        const own = abilitiesOf(a.model_slug);
        const p = places.get(a.id)!;
        const animal: ScheduleAnimal = {id: a.id, zone: a.zone, home: {x: p.x, y: p.ground, z: p.z}, length: displayLength(a), sea: false};
        let previous: Trip | null = null;
        for (let t = 1_800_000_000; t < 1_800_000_000 + 12 * 3600; t += SLOT_SECONDS) {
            const trip: Trip = tripAt(world, profile, animal, t, hoursAt, a.activity, previous);
            previous = trip;
            for (let s = trip.start; s < trip.end; s += 6) {
                const pose = poseOnTrip(world, trip, s);
                // (A flight's take-off run and landing on the surface are the flight's own, `airStage`: not a walk.)
                if (pose.aloft || pose.beat === "fly" || pose.beat === "glide") continue;
                const d = depthAt(pose.x, pose.z);
                seen[a.model_slug] = (seen[a.model_slug] ?? 0) + (d > 0.02 ? 1 : 0);
                if (d > own.wadeDepth + 0.02 && !own.canSwim && !own.paddles) {
                    deep++;
                    if (where.length < 5) where.push(`${a.model_slug} ${pose.beat} ${d.toFixed(2)} m`);
                }
            }
        }
    }
    assert.ok(Object.keys(seen).length >= 2, "the eagles and the ibex are in the fixture");
    assert.equal(deep, 0, where.join("; "));
});
