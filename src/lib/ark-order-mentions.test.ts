/**
 * @mention orders, the scene side (lane SERVER-MENTIONS; app CONTRACT-MENTIONS.md): a plan aimed at ONE animal
 * (`target_animal_id`) walks up to it (or runs from it, for a flight) when the room knows where it is (`toward`); without that, the
 * plan is acted exactly as before. The claim row's `target` is read; the replay names the target.
 */

import assert from "node:assert/strict";
import test from "node:test";
import {abilitiesOf} from "@/ark-control/species";
import type {AnimalFacts} from "@/ark-control/rules";
import type {StartPose} from "@/ark-control/protocol";
import {AIMED_MOST_S, AWAY_M, aimedWalk, newOrderRun, orderScript, readOrderPlan, towardGoal, type OrderPlan} from "@/ark-control/order-plans";
import {planOrderReplay, type DecodedOrderReplay} from "@/ark-scene/replay-order/plan";
import {readClaimTarget, readOrderClaims} from "../../ark-control/store-pg";
import {GridTerrain} from "@/lib/ark-control-fixtures";

const TARGET = "0b6c3f1e-2d4a-4e7b-9a1c-5d6e7f8a9b0c";
const terrain = new GridTerrain("wild");
const factsOf = (slug: string): AnimalFacts => ({id: "x", slug, zone: "grassland", area: null, enclosure: null, pen: null});
const START: StartPose = {x: -10, y: 0.5, z: -30, yaw: 0, mode: "ground"};
const HOME = {x: -10, z: -30, r: 20};
const plan = (over: Partial<OrderPlan> & Pick<OrderPlan, "kind" | "act">): OrderPlan => ({asked: 1, count: 1, give_up_at: null, engine: false, ...over});
const ctx = (slug: string, toward?: {x: number; z: number} | null) => ({terrain, a: abilitiesOf(slug), facts: factsOf(slug), from: START, home: HOME, slug, orderId: "77", decision: "accept" as const, yaw: 0, ...(toward !== undefined ? {toward} : {})});

test("readOrderPlan keeps a uuid target_animal_id (lower case), drops anything else", () => {
    assert.equal(readOrderPlan({kind: "goto", act: "befriend", asked: 1, count: 1, target_animal_id: TARGET.toUpperCase()})!.target_animal_id, TARGET);
    assert.equal(readOrderPlan({kind: "goto", act: "befriend", asked: 1, count: 1, target_animal_id: "not-an-id"})!.target_animal_id, undefined);
    assert.equal(readOrderPlan({kind: "goto", act: "befriend", asked: 1, count: 1})!.target_animal_id, undefined);
});

test("no toward (or no target): the script is byte-identical to today's", () => {
    for (const p of [plan({kind: "goto", act: "approach", target: "plains-zebra"}), plan({kind: "goto", act: "flee", place: "cover"}), plan({kind: "alarm", act: "warn_group", engine: true})]) {
        const before = JSON.stringify(orderScript(p, ctx("plains-zebra")));
        assert.equal(JSON.stringify(orderScript({...p, target_animal_id: TARGET}, ctx("plains-zebra"))), before, `${p.act}: aimed, but nowhere known`);
        assert.equal(JSON.stringify(orderScript(p, ctx("plains-zebra", {x: 5, z: -30}))), before, `${p.act}: a toward without a target`);
    }
});

test("aimed with toward: approach / befriend / follow walk up to it and stop short; a flight runs directly away", () => {
    const at = {x: -10, z: -45};
    for (const act of ["approach", "befriend", "follow"]) {
        const steps = orderScript(plan({kind: "goto", act, target_animal_id: TARGET}), ctx("plains-zebra", at))!;
        assert.equal(steps[0].do, "walk", act);
        const to = (steps[0] as {to: {x: number; z: number}}).to;
        const d = Math.hypot(to.x - at.x, to.z - at.z);
        assert.ok(d >= 1 && d < 6, `${act}: stops near it (${d.toFixed(2)} m)`);
    }
    const flee = towardGoal(plan({kind: "goto", act: "flee", target_animal_id: TARGET}), ctx("plains-zebra", at))!;
    assert.ok(Math.hypot(flee.x - at.x, flee.z - at.z) > Math.hypot(START.x - at.x, START.z - at.z) + AWAY_M / 2, "away from it");
    // warn @it: it runs over, then the alarm call
    const warn = orderScript(plan({kind: "alarm", act: "warn_group", engine: true, target_animal_id: TARGET}), ctx("plains-zebra", at))!;
    assert.equal(warn[0].do, "walk");
    assert.ok(warn.some((s) => s.beat === "alarm_call"));
});

test("the claim's target is read (uuid, ints, words), a bad one is dropped; old rows have none", () => {
    const row = {order_id: 12, user_id: "00000000-0000-4000-8000-000000000001", animal_id: "00000000-0000-4000-8000-000000000002", island: "wild", nonce: "00000000-0000-4000-8000-000000000003", slot: 1, slot_rank: 0, species_profile_id: null, decision: "accept", layer: "engine", plan: {kind: "goto", act: "befriend", asked: 1, count: 1, target_animal_id: TARGET}};
    const withTarget = readOrderClaims([{...row, target: {animal_id: TARGET, species_profile_id: null, slot: 3, slot_rank: 2, zone: "grassland", slug: "plains-zebra"}}]);
    assert.deepEqual(withTarget[0].target, {animalId: TARGET, speciesProfileId: null, slot: 3, slotRank: 2, zone: "grassland", slug: "plains-zebra"});
    assert.equal("target" in readOrderClaims([row])[0], false);
    assert.equal(readClaimTarget({animal_id: "x"}), null);
});

// MARK: Order reach (lane ORDER-DISTANCE): a measured walk (`travel_m`) gets the time to arrive; NPC targets are found; the replay names where.

test("readOrderPlan keeps travel_m only with a target (rounded, bounded)", () => {
    assert.equal(readOrderPlan({kind: "goto", act: "befriend", asked: 1, count: 1, target_animal_id: TARGET, travel_m: 140.6})!.travel_m, 141);
    assert.equal(readOrderPlan({kind: "goto", act: "befriend", asked: 1, count: 1, travel_m: 140})!.travel_m, undefined);
    assert.equal(readOrderPlan({kind: "goto", act: "befriend", asked: 1, count: 1, target_animal_id: TARGET, travel_m: -3})!.travel_m, undefined);
    assert.equal(readOrderPlan({kind: "goto", act: "befriend", asked: 1, count: 1, target_animal_id: TARGET, travel_m: 1e6})!.travel_m, undefined);
});

test("a measured walk far off gets the time to arrive (running if walking would not make it); a short one or no measure: as before", () => {
    const base = plan({kind: "goto", act: "befriend", target_animal_id: TARGET});
    const duck = abilitiesOf("mallard");
    const toOf = (step: unknown) => (step as {to: {x: number; z: number}}).to;
    // 60 m for a mallard on foot (about half a metre a second): past today's 120 s cap, the walk gets its time
    const mid = {x: -10, z: 30};
    assert.equal((orderScript(base, ctx("mallard", mid))![0] as {most: number}).most, 120, "no travel_m: today's cap");
    const walked = orderScript({...base, travel_m: 58}, ctx("mallard", mid))![0] as {most: number; gait: string};
    const d = Math.hypot(toOf(walked).x - START.x, toOf(walked).z - START.z);
    assert.equal(walked.gait, "walk");
    assert.equal(walked.most, Math.ceil((d / duck.walk) * 1.2 + 4));
    assert.ok(walked.most > 120 && walked.most <= AIMED_MOST_S, `most ${walked.most}`);
    // too far to walk in AIMED_MOST_S: a kind that runs runs; one that cannot walks as long as the session allows
    const far = {x: -40, z: 40};
    const slow = orderScript({...base, travel_m: 74}, ctx("mallard", far))![0] as {most: number; gait: string};
    assert.deepEqual([slow.gait, slow.most], ["walk", AIMED_MOST_S]);
    const g = {...ctx("red-fox", far), a: {...abilitiesOf("red-fox"), walk: 0.3}};
    assert.deepEqual(aimedWalk({...base, travel_m: 74}, g, far, 120, "walk"), {most: 120, gait: "run"});
    // a short walk its cap covers: identical with or without the measure
    const near = {x: -10, z: -45};
    assert.equal(JSON.stringify(orderScript({...base, travel_m: 12}, ctx("mallard", near))), JSON.stringify(orderScript(base, ctx("mallard", near))));
    // aimedWalk itself: nothing without the measure
    assert.deepEqual(aimedWalk(base, ctx("mallard", far), far, 120, "walk"), {most: 120, gait: "walk"});
});

test("the replay roster: an NPC target stands where the room found it; a live one is drawn first from its own track", () => {
    const t0 = 1_700_000_000_000;
    const pose = (t: number, x: number, z: number) => ({t, x, y: 0, z, yaw: 0, pitch: 0, roll: 0, speed: 1, mode: "ground" as const, clip: "walk" as const});
    const file = {
        f: "ark-order-replay", v: 1, order: "77", island: "wild", animal: "subject-1", slug: "plains-zebra", layer: "scene", plan: {kind: "goto", act: "befriend", asked: 1, count: 1, give_up_at: null},
        t0, t1: t0 + 10_000, q: {xz: 100, y: 100, yaw: 1000, tilt: 100, speed: 100}, track: null, cut: null, beats: [], cast: [], env: null,
        end: {reason: "player", ran_to_end: true, by: null, did: 1, planned: 1},
        target: {animal: TARGET, slug: "mallard", x: 40, z: 10},
        poses: [pose(0, 0, 0), pose(5000, 35, 8)], castPoses: []
    } as unknown as DecodedOrderReplay;
    const p = planOrderReplay(file);
    assert.equal(p.drawn.length, 2);
    assert.deepEqual([p.drawn[1].id, p.drawn[1].slug, p.drawn[1].poses[0].x, p.drawn[1].poses[0].z], [TARGET, "mallard", 40, 10]);
    // no place in the file (an older file): nobody made up
    const old = planOrderReplay({...file, target: {animal: TARGET, slug: "mallard"}} as unknown as DecodedOrderReplay);
    assert.equal(old.drawn.length, 1);
    // live: from its own cast track, first among the cast
    const live = planOrderReplay({
        ...file,
        cast: [{animal: "other-1", slug: "red-fox", steered: false, track: null}, {animal: TARGET, slug: "mallard", steered: true, track: null}],
        castPoses: [[pose(0, 1, 1)], [pose(0, 30, 30)]]
    } as unknown as DecodedOrderReplay);
    assert.deepEqual(live.drawn.map((d) => d.id), ["subject-1", TARGET, "other-1"]);
    assert.equal(live.drawn[1].poses[0].x, 30);
});

test("newOrderRun keeps the target place only for an aimed plan", () => {
    const aimed = newOrderRun("77", plan({kind: "goto", act: "befriend", target_animal_id: TARGET}), [], {x: 0, z: 0, yaw: 0}, {x: 4, z: 5});
    assert.deepEqual(aimed.toward, {x: 4, z: 5});
    const plain = newOrderRun("78", plan({kind: "goto", act: "befriend"}), [], {x: 0, z: 0, yaw: 0}, {x: 4, z: 5});
    assert.equal("toward" in plain, false);
    assert.equal("toward" in newOrderRun("79", plan({kind: "goto", act: "befriend", target_animal_id: TARGET}), [], {x: 0, z: 0, yaw: 0}), false);
});
