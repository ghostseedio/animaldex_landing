/**
 * A flyer on its forays never stops or crawls in the air (the owner, 2026-12-02: "birds stopping and starting in mid
 * air not even gliding, sometimes moving very slowly"): the scene's motion (`HuntingLayer.pose`) sampled at 60 Hz on a
 * fixed clock, into a hunt and through several legs. Before the fix every hunting flyer's airborne frames were under
 * half its cruise and a heron stood still in the air two thirds of the time.
 */
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {join} from "node:path";
import test from "node:test";
import {HuntingLayer, type HuntPose} from "@/ark-scene/hunting";
import {airFloorOf, canHover, cruiseOf} from "@/ark-scene/hunt-flight";
import {ARK_DAY_MS, decodeAtlas, forayAt, homeOf, sheetOf, stepIndex} from "@/ark-scene/positions/positions";
import type {ArkAnimal} from "@/ark-scene/types";

const atlas = decodeAtlas(JSON.parse(readFileSync(join(process.cwd(), "src/ark-scene/positions/atlas.json"), "utf8")));
const START = Date.parse("2026-11-08T21:45:21.431Z");
const DUE = 80;
const epochAt = (day: number) => (START + day * ARK_DAY_MS) / 1000;

function bird(slug: string): ArkAnimal {
    const zone = atlas.zones[atlas.islands.wild.species[slug][1]] as ArkAnimal["zone"];
    return {id: `00000000-0000-4000-8000-${slug.length.toString(16).padStart(12, "0")}`, species_profile_id: "00000000-0000-4000-8000-0000000000bb", name: slug, scientific_name: null, model_slug: slug, zone, arrived_at: "2026-11-01T00:00:00Z", brought_by: {label: "Voyager 1", named: false}, mine: false, slot: 3, slot_rank: 0, activity: "any"};
}

/** Its poses at 60 Hz from two steps before its hunt is due to `steps` steps into it. */
function sample(slug: string, ground: (x: number, z: number) => number, steps = 6): {animal: ArkAnimal; length: number; frames: Array<{t: number; p: HuntPose}>} {
    const animal = bird(slug);
    const length = sheetOf(atlas, slug)!.len;
    const layer = new HuntingLayer();
    layer.set({hunting: "encounter", startedAtMs: START, arkDay: null, tickedTo: null, predators: new Map([[animal.id, DUE]]), meals: []}, atlas, START);
    // Its schedule has it resting on the ground a little way from its home.
    const home = homeOf(atlas, {zone: animal.zone, slug, speciesId: animal.species_profile_id, slot: 3, rank: 0})!;
    const rest = {x: home.x + 12, z: home.z - 9};
    const sched = (): HuntPose => ({...rest, y: ground(rest.x, rest.z), yaw: 0, moving: false, aloft: false, nx: 0, ny: 1, nz: 0, beat: "rest", doing: "rest"});
    const k0 = stepIndex(DUE) - 2;
    const t0 = epochAt(k0 / 96);
    const t1 = epochAt((k0 + 2 + steps) / 96);
    const frames: Array<{t: number; p: HuntPose}> = [];
    for (let i = 0; t0 + i / 60 < t1; i++) {
        const t = t0 + i / 60;
        frames.push({t, p: layer.pose(animal, t, length, ground, sched) ?? sched()});
    }
    return {animal, length, frames};
}

function airborne(frames: Array<{t: number; p: HuntPose}>): number[] {
    const speeds: number[] = [];
    for (let i = 1; i < frames.length; i++) {
        const a = frames[i - 1].p, b = frames[i].p;
        if (!a.aloft || !b.aloft) continue;
        speeds.push(Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) / (frames[i].t - frames[i - 1].t));
    }
    return speeds;
}

test("on the wing: never under its floor, never stopped, no jumps, through the server's waypoints on every step", () => {
    const land = () => 0.5;
    for (const slug of ["red-kite", "barn-swallow", "common-kestrel"]) {
        const {animal, length, frames} = sample(slug, land);
        const speeds = airborne(frames);
        const floor = airFloorOf(slug, length);
        const cruise = cruiseOf(slug, length);
        assert.ok(speeds.length > 60 * 34 * 4, `${slug} flies its search (${speeds.length} frames aloft)`);
        const under = speeds.filter((v) => v < floor).length;
        assert.equal(under, 0, `${slug}: ${under} of ${speeds.length} airborne frames under its floor ${floor.toFixed(1)} m/s`);
        assert.ok(Math.min(...speeds) > 0.05, `${slug} never stops in the air`);
        assert.ok(Math.max(...speeds) < 2 * cruise, `${slug}: no jumps (fastest ${Math.max(...speeds).toFixed(1)} m/s, cruise ${cruise.toFixed(1)})`);
        // The server's places, exactly, on every hunting step.
        const home = homeOf(atlas, {zone: animal.zone, slug, speciesId: animal.species_profile_id, slot: 3, rank: 0})!;
        const layer = new HuntingLayer();
        layer.set({hunting: "encounter", startedAtMs: START, arkDay: null, tickedTo: null, predators: new Map([[animal.id, DUE]]), meals: []}, atlas, START);
        const sched = (): HuntPose => ({x: 0, y: 0.5, z: 0, yaw: 0, moving: false, aloft: false, nx: 0, ny: 1, nz: 0, beat: "rest", doing: "rest"});
        for (const k of [stepIndex(DUE) + 1, stepIndex(DUE) + 2, stepIndex(DUE) + 3]) {
            const at = layer.pose(animal, epochAt(k / 96), length, land, sched)!;
            const w = forayAt(atlas, home, animal.id, k);
            assert.ok(Math.hypot(at.x - w.x, at.z - w.z) < 1e-3, `${slug} at step ${k} is where the server has it`);
            assert.equal(at.aloft, true);
        }
    }
    assert.equal(canHover("common-kestrel"), true);
    assert.equal(canHover("ruby-throated-hummingbird"), true);
    assert.equal(canHover("common-kingfisher"), true);
    assert.equal(canHover("red-kite"), false);
    assert.equal(canHover("grey-heron"), false);
    assert.equal(airFloorOf("common-kestrel", 0.3), 0);
});

test("a heron searches on foot: it wades on land and in the shallows, and over deep water it flies, never hangs", () => {
    const land = sample("grey-heron", () => 0.5);
    const floor0 = airFloorOf("grey-heron", land.length);
    // (It may fly the way to its first waypoint, at speed, landing there; from then on its search is all on its feet.)
    const searching = land.frames.filter((f) => f.t >= epochAt(stepIndex(DUE) / 96));
    assert.equal(searching.filter((f) => f.p.aloft).length, 0, "on land the heron's search is all on its feet");
    assert.ok(searching.every((f) => f.p.doing === "stalk"));
    assert.equal(airborne(land.frames).filter((v) => v < floor0).length, 0, "its flight in is at speed");
    // Deep water everywhere: it cannot stand, so it flies its search, at speed.
    const deep = sample("grey-heron", () => -5);
    const speeds = airborne(deep.frames);
    const floor = airFloorOf("grey-heron", deep.length);
    assert.ok(speeds.length > 60 * 34 * 4);
    assert.equal(speeds.filter((v) => v < floor).length, 0, `the heron over deep water never under ${floor.toFixed(1)} m/s`);
    // Shallows (a hand's depth): it wades.
    const shallow = sample("grey-heron", () => -0.1);
    assert.equal(shallow.frames.filter((f) => f.t >= epochAt(stepIndex(DUE) / 96) && f.p.aloft).length, 0, "in the shallows it wades");
});
