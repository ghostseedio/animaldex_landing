// Web port of AnimalDex supabase/functions/_shared/ark-will/mentions.test.ts (node:test; written by scripts/port-orders-tests-from-app.py: assert calls and import specifiers only).
// The Will engine and @mentions (lane SERVER-MENTIONS): an order aimed at ONE individual (Order.target_animal_id). The plan carries it;
// follow / play / flee / hunt take the target's kind into account; without a target every number is what it was.
//   deno test -A --no-lock supabase/functions/_shared/ark-will/mentions.test.ts
import assert from "node:assert/strict";
import test from "node:test";
import { judgeOrder, TARGET_ACTS } from "@/ark-scene/will/judge";
import { newTrust } from "@/ark-scene/will/trust";
import { ACTS, vocabularyOf } from "@/ark-scene/will/vocab";
import { profileOf, speciesRow } from "@/ark-scene/will/species";
import type { AnimalProfile, AnimalState, Decision, Order, RecentOrders } from "@/ark-scene/will/types";

const DAY = 4300;
const NONE: RecentOrders = { orders_today: 0, refusals_today: 0 };
const TARGET = "0b6c3f1e-2d4a-4e7b-9a1c-5d6e7f8a9b0c";
const state = (o: Partial<AnimalState> = {}): AnimalState => ({
  energy: 1, hunger: 0, stage: "adult", steered: false, dormant: false, zone: "grassland", hunters_here: false, predators_near: [], group_n: 6, hazards: [], ...o,
});
const prof = (id: string, slug: string): AnimalProfile => {
  const p = profileOf(id, slug, []);
  assert.ok(p, slug);
  return p;
};
const aimed = (act: string, slug: string, over: Partial<Order> = {}): Order => ({
  is_order: true, act, tone: "neutral", target_kind: slug, target: speciesRow(slug)!, target_animal_id: TARGET, target_near: true, ...over,
});
function sweep(me: string, order: Order, n = 200, s: Partial<AnimalState> = {}): Decision[] {
  const zone = speciesRow(me)!.zone;
  return Array.from({ length: n }, (_, i) => judgeOrder(order, prof(`${me}-${i}`, me), state({ zone, ...s }), newTrust(), NONE, DAY + i));
}
const rate = (ds: Decision[], what: Decision["decision"]) => ds.filter((d) => d.decision === what).length / ds.length;

test("vocabulary: `follow` is listed only with a mention; without one the list is what it was", () => {
  assert.ok("follow" in ACTS);
  const p = prof("x", "plains-zebra");
  const st = state();
  const plain = vocabularyOf(p, st).map((e) => e.id);
  assert.deepEqual(plain.includes("follow"), false);
  assert.deepEqual(JSON.stringify(vocabularyOf(p, st, 40, { mentions: false })), JSON.stringify(vocabularyOf(p, st)));
  assert.ok(vocabularyOf(p, st, 48, { mentions: true }).some((e) => e.id === "follow"));
});

test("the plan carries target_animal_id for every aimed act; never for an act that cannot be aimed; absent without a mention", () => {
  const z = prof("zebra-1", "plains-zebra");
  for (const act of ["befriend", "approach", "follow", "flee", "warn_group"]) {
    for (let i = 0; i < 40; i++) {
      const d = judgeOrder(aimed(act, "plains-zebra", act === "warn_group" ? { claim: { kind: "danger" } } : {}), prof(`zebra-${i}`, "plains-zebra"), state({ hunters_here: true }), newTrust(), NONE, DAY + i);
      if (d.decision === "accept" || d.decision === "partial") {
        assert.deepEqual(d.plan.target_animal_id, TARGET, act);
        break;
      }
    }
  }
  const spin = judgeOrder(aimed("spin", "plains-zebra"), z, state(), newTrust(), NONE, DAY);
  assert.deepEqual(spin.plan.target_animal_id, undefined);
  const plainOrder: Order = { is_order: true, act: "approach", tone: "neutral", target_kind: "plains-zebra", target: speciesRow("plains-zebra")! };
  const a = judgeOrder(plainOrder, z, state(), newTrust(), NONE, DAY);
  assert.deepEqual(a.plan.target_animal_id, undefined);
});

test("without a mention, nothing moves: the same order with and without an id of an un-aimable act is the same decision", () => {
  const z = prof("zebra-9", "plains-zebra");
  const a = judgeOrder({ is_order: true, act: "rest", tone: "neutral" }, z, state(), newTrust(), NONE, DAY);
  const b = judgeOrder({ is_order: true, act: "rest", tone: "neutral", target_animal_id: TARGET }, z, state(), newTrust(), NONE, DAY);
  assert.deepEqual(JSON.stringify(b), JSON.stringify(a));
});

test("hunt @it: a lion may hunt a zebra (the target rides on the plan); never a kind it does not eat (not_its_prey)", () => {
  const lion = sweep("african-lion", aimed("hunt", "plains-zebra"), 100, { hunger: 0.8 });
  assert.ok(rate(lion, "accept") + rate(lion, "partial") > 0.3, "a hungry lion goes after the zebra");
  assert.ok(lion.filter((d) => d.decision === "accept").every((d) => d.plan.target_animal_id === TARGET));
  const notPrey = sweep("african-lion", aimed("hunt", "african-bush-elephant"), 50, { hunger: 0.8 });
  assert.ok(notPrey.every((d) => d.reasons[0] === "not_its_prey" || d.decision === "refuse"), "an elephant is not its prey");
});

test("follow / play with what eats its kind: refused judged_dangerous + eats_me (every time); follow its own kind: mostly yes", () => {
  for (const act of ["follow"]) {
    const ds = sweep("plains-zebra", aimed(act, "african-lion"), 100);
    assert.ok(ds.every((d) => d.decision === "refuse" && d.reasons[0] === "judged_dangerous" && d.reasons.includes("eats_me")), act);
  }
  const kin = sweep("plains-zebra", aimed("follow", "plains-zebra"), 200);
  assert.ok(rate(kin, "accept") > 0.5, `zebra follows a zebra ${rate(kin, "accept")}`);
});

test("too far away: the mentioned animal in another zone of its region: befriend / follow / play refused too_far_away; hunt / flee still judged", () => {
  for (const act of ["befriend", "follow", "approach"]) {
    const d = judgeOrder(aimed(act, "plains-zebra", { target_near: false }), prof("zebra-2", "plains-zebra"), state(), newTrust(), NONE, DAY);
    assert.deepEqual(d.reasons[0], "too_far_away", act);
  }
  const h = judgeOrder(aimed("hunt", "plains-zebra", { target_near: false }), prof("lion-2", "african-lion"), state({ hunger: 0.9 }), newTrust(), NONE, DAY);
  assert.notDeepEqual(h.reasons[0], "too_far_away");
});

test("run away from a mentioned lion: wanted far more than from a mentioned zebra", () => {
  const fromLion = sweep("plains-zebra", aimed("flee", "african-lion"), 200);
  const fromZebra = sweep("plains-zebra", aimed("flee", "plains-zebra"), 200);
  assert.ok(rate(fromLion, "accept") > rate(fromZebra, "accept") + 0.1, `${rate(fromLion, "accept")} vs ${rate(fromZebra, "accept")}`);
});

test("the draw's key takes the individual: two zebras of one kind may get different answers; the same one the same", () => {
  assert.ok(TARGET_ACTS.has("befriend"));
  const z = prof("zebra-77", "plains-zebra");
  const a = judgeOrder(aimed("approach", "plains-zebra"), z, state(), newTrust(), NONE, DAY);
  const a2 = judgeOrder(aimed("approach", "plains-zebra"), z, state(), newTrust(), NONE, DAY);
  assert.deepEqual(a.order_hash, a2.order_hash);
  const b = judgeOrder(aimed("approach", "plains-zebra", { target_animal_id: "1b6c3f1e-2d4a-4e7b-9a1c-5d6e7f8a9b0c" }), z, state(), newTrust(), NONE, DAY);
  assert.notDeepEqual(a.order_hash, b.order_hash);
});
