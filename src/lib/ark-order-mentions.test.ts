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
import {AWAY_M, orderScript, readOrderPlan, towardGoal, type OrderPlan} from "@/ark-control/order-plans";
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
