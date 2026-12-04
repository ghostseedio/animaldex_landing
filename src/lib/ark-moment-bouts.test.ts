import assert from "node:assert/strict";
import test from "node:test";
import type {ArkAnimal, ArkCameraView, ArkSnapshot} from "@/ark-scene/types";
import {arkBodiesFill, arkFillScale} from "@/ark-scene/replay/fill";
import {planArkBoutReplay} from "@/ark-scene/replay/event-replay";
import {arkMomentHook} from "@/lib/ark-clips/moment-copy";
import {pickArkMoments, scoreArkBouts} from "@/lib/ark-clips/moment-picker";

/**
 * GROWTH v4 (coordinator 70): the wild pairs' play bouts and contests filmed at their time (the scene's schedule, no
 * row of the log), ranked above every hunt; and the cinematic subject held at 30–50% of the picture, measured.
 */

const WOLF = "5bec1e50-0000-4000-8000-0000000000a1";
const id = (n: number) => `0000feed-0000-4000-8000-${n.toString(16).padStart(12, "0")}`;
const animal = (n: number, name: string, slug: string, species: string): ArkAnimal => ({id: id(n), species_profile_id: species, name, scientific_name: null, model_slug: slug, zone: "woodland", arrived_at: "2026-11-01T00:00:00Z", brought_by: {label: "@someone", named: true}, mine: false, origin: "arrived", generation: 0, slot: n, slot_rank: 0, island: "wild", area: null});
const snapshot: ArkSnapshot = {voyage: {slug: "first", name: "Ark", started_at: null}, counts: {animals: 3, species: 2, founders: 1}, zones: [], animals: [animal(1, "Grey Wolf", "grey-wolf", WOLF), animal(2, "Grey Wolf", "grey-wolf", WOLF), animal(3, "Red Deer", "red-deer", "5bec1e50-0000-4000-8000-0000000000a2"), animal(4, "Red Deer", "red-deer", "5bec1e50-0000-4000-8000-0000000000a2")], as_of: "2026-12-04T20:00:00Z", ark_day: 250};
const NOW = Date.parse("2026-12-04T20:00:00Z");
const golden = Date.parse("2026-12-04T17:00:00Z") / 1000;

test("a bout is planned from the two aboard, nothing fed, never ahead of now", () => {
    const replay = planArkBoutReplay({id: id(1), other: id(2), recipe: "play_bout~bow", activity: "playing", t0: golden, t1: golden + 80}, snapshot, {now: NOW});
    assert.equal(replay.kind, "bout");
    assert.deepEqual(replay.cast.map((m) => m.record.id), [id(1), id(2)]);
    assert.deepEqual(replay.feed, {bout: {recipe: "play_bout~bow", activity: "playing", t1: golden + 80}});
    assert.equal(arkMomentHook("play", replay).hook, "Two Grey Wolves. One bows");
    assert.throws(() => planArkBoutReplay({id: id(1), other: id(2), recipe: "play_bout", activity: "playing", t0: NOW / 1000 + 60, t1: NOW / 1000 + 120}, snapshot, {now: NOW}), /ahead of now/);
    assert.throws(() => planArkBoutReplay({id: id(1), other: id(9), recipe: "play_bout", activity: "playing", t0: golden, t1: golden + 60}, snapshot, {now: NOW}), /not both aboard/);
    const clash = planArkBoutReplay({id: id(3), other: id(4), recipe: "antler_clash", activity: "sparring", t0: golden, t1: golden + 90}, snapshot, {now: NOW});
    assert.equal(arkMomentHook("contest", clash).hook, "Two Red Deer lock antlers");
});

test("bouts rank above everything, each pair once, its best-lit bout", () => {
    const night = Date.parse("2026-12-04T02:00:00Z") / 1000;
    const scored = scoreArkBouts([
        {id: id(1), other: id(2), recipe: "play_bout~bow", activity: "playing", t0: night, t1: night + 80},
        {id: id(2), other: id(1), recipe: "play_bout~bow", activity: "playing", t0: golden, t1: golden + 80},
        {id: id(3), other: id(4), recipe: "antler_clash", activity: "sparring", t0: golden + 600, t1: golden + 690}
    ], snapshot, {sinceMs: NOW - 86_400_000, now: NOW});
    assert.equal(scored.length, 2);
    assert.equal(scored[0].type, "play");
    assert.equal(scored[0].light, "golden");
    assert.ok(scored[0].score > 100, scored[0].why.join("; "));
    assert.equal(scored[1].type, "contest");
    assert.equal(pickArkMoments(scored, 6).length, 2);
});

test("the subject's fill is measured through the lens and brought to 30–50%", () => {
    const body = {x: 0, y: 0.5, z: 0, length: 1, height: 1, yaw: 0};
    const view = (distance: number): ArkCameraView => ({target: {x: 0, y: 0.5, z: 0}, distance, polar: Math.PI / 2, azimuth: Math.PI / 2});
    const aspect = 9 / 16;
    const far = arkBodiesFill(view(12), [body], aspect, 38);
    const near = arkBodiesFill(view(6), [body], aspect, 38);
    assert.ok(far < 0.3 && near > far * 1.8, `${far} ${near}`);
    const scale = arkFillScale(view(12), body, [body], aspect, 38);
    const fixed = arkBodiesFill(view(12 * scale), [body], aspect, 38);
    assert.ok(fixed >= 0.3 && fixed <= 0.5, String(fixed));
    // (Too near: back off into the band.)
    const back = arkFillScale(view(1.6), body, [body], aspect, 38);
    assert.ok(back > 1);
    assert.ok(arkBodiesFill(view(1.6 * back), [body], aspect, 38) <= 0.5);
    // (Another 4 m off to the side: never so near that it leaves the picture.)
    const other = {...body, x: 0, z: 4};
    const both = arkFillScale(view(12), body, [body, other], aspect, 38);
    assert.ok(both > scale);
});
