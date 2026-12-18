// Web port of AnimalDex supabase/functions/_shared/ark-will/befriend.test.ts (node:test; written by scripts/port-orders-tests-from-app.py: assert calls and import specifiers only).
// The Will engine and `befriend` (lane F-BEFRIEND): "go say hello to the crow", "make friends with the otter". The asker's side (does
// it go?): sociality, boldness and curiosity; never a kind that eats its own; a kind it can never meet is refused or cannot; keyed
// by the day (no re-roll by spamming). The vocabulary lists the act only when the chat offers it. The target's own answer is the
// engine's (ark-ecology/ties-befriend.ts).
//   deno test -A --no-lock supabase/functions/_shared/ark-will/befriend.test.ts
import assert from "node:assert/strict";
import test from "node:test";
import { judgeOrder } from "@/ark-scene/will/judge";
import { newTrust } from "@/ark-scene/will/trust";
import { ACTS, canDo, vocabularyOf } from "@/ark-scene/will/vocab";
import { profileOf, speciesRow, speciesSlugs } from "@/ark-scene/will/species";
import type { AnimalProfile, AnimalState, Decision, Order, RecentOrders } from "@/ark-scene/will/types";

const DAY = 4200;
const NONE: RecentOrders = { orders_today: 0, refusals_today: 0 };
const state = (o: Partial<AnimalState> = {}): AnimalState => ({
  energy: 1, hunger: 0, stage: "adult", steered: false, dormant: false, zone: "grassland", hunters_here: false, predators_near: [], group_n: 6, hazards: [], ...o,
});
const prof = (id: string, slug: string): AnimalProfile => {
  const p = profileOf(id, slug, []);
  assert.ok(p, slug);
  return p;
};
const hello = (target: string | null, tone: Order["tone"] = "neutral"): Order => ({
  is_order: true, act: "befriend", tone, ...(target ? { target_kind: target, target: speciesRow(target)! } : {}),
});

/** The decisions of `n` different animals of `me` (their ids vary the temperament and the draw) asked to befriend `target`. */
function sweep(me: string, target: string | null, n = 300, tone: Order["tone"] = "neutral", trust = newTrust()) {
  const zone = speciesRow(me)!.zone;
  const out: Decision[] = [];
  for (let i = 0; i < n; i++) out.push(judgeOrder(hello(target, tone), prof(`${me}-${i}`, me), state({ zone }), trust, NONE, DAY + i));
  return out;
}
const rate = (ds: Decision[], what: Decision["decision"]) => ds.filter((d) => d.decision === what).length / ds.length;

// ---------------------------------------------------------------------------------------------------------- the vocabulary

test("vocabulary: `befriend` is an act, but listed for the parse only when the chat offers it (off: the list is what it was)", () => {
  assert.ok("befriend" in ACTS);
  assert.deepEqual(ACTS.befriend.engine, true);
  for (const slug of ["plains-zebra", "cheetah", "sea-otter", "american-crow", "goldfish", "bornean-orangutan"]) {
    const p = prof("v-1", slug);
    const st = state({ zone: p.species.zone });
    const off = vocabularyOf(p, st);
    assert.ok(!off.some((e) => e.id === "befriend"), `${slug}: not listed by default`);
    assert.deepEqual(vocabularyOf(p, st, 40, { befriend: false }), off, `${slug}: false is the default`);
    const on = vocabularyOf(p, st, 40, { befriend: true });
    assert.ok(on.some((e) => e.id === "befriend"), `${slug}: listed when offered`);
    // the rest of the list is the same, in the same order (one id more, nothing moved but what the cap cut)
    assert.deepEqual(on.filter((e) => e.id !== "befriend").map((e) => e.id), off.slice(0, on.length - 1).map((e) => e.id));
  }
});

test("capability: anything that can move can be asked; a sessile kind cannot, a dormant one will not", () => {
  const z = prof("c-1", "plains-zebra");
  assert.deepEqual(canDo("befriend", z, state()), null);
  assert.deepEqual(canDo("befriend", z, state({ dormant: true })), "asleep_season");
  assert.deepEqual(canDo("befriend", z, state({ steered: true })), "steered");
  const sponge = speciesSlugs().map((s) => speciesRow(s)!).find((r) => r.loco.sessile)!;
  assert.deepEqual(canDo("befriend", prof("c-2", sponge.slug), state({ zone: sponge.zone })), "body_cant");
  // a baby may say hello (it plays)
  assert.deepEqual(canDo("befriend", z, state({ stage: "baby" })), null);
});

// ------------------------------------------------------------------------------------------------------------- who goes

test("a herd animal goes to say hello to another social kind nearby, most of the time; the plan is a walk to the kind, settled by the engine", () => {
  for (const [me, target] of [["plains-zebra", "blue-wildebeest"], ["plains-zebra", "impala"], ["gray-wolf", "gray-wolf"], ["meerkat", "meerkat"]]) {
    const ds = sweep(me, target);
    assert.ok(rate(ds, "accept") >= 0.8, `${me} -> ${target}: accepts ${rate(ds, "accept")}`);
  }
  const d = judgeOrder(hello("blue-wildebeest", "kind"), prof("z-1", "plains-zebra"), state(), newTrust(), NONE, DAY);
  assert.deepEqual(d.decision, "accept");
  assert.deepEqual([d.plan.kind, d.plan.act, d.plan.engine, d.plan.target], ["goto", "befriend", true, "blue-wildebeest"]);
  assert.deepEqual(d.plan.count, 1);
  // harmless and followed: the trust goes up a little, as for any harmless order
  assert.deepEqual(d.trust.delta, 0.02);
});

test("a solitary hunter rarely goes: about 1 in 5 (cheetah, leopard, red fox); a loner that does not hunt about 1 in 3", () => {
  for (const [me, target] of [["cheetah", "blue-wildebeest"], ["cheetah", "impala"], ["leopard", "red-fox"], ["red-fox", "red-fox"]]) {
    const ds = sweep(me, target);
    const a = rate(ds, "accept");
    assert.ok(a > 0 && a <= 0.3, `${me} -> ${target}: accepts ${a}`);
    // the rest is its own way or a plain not interested, never a danger refusal
    assert.ok(ds.every((d) => d.decision !== "refuse" || d.reasons[0] === "not_interested"));
  }
  const bear = rate(sweep("brown-bear", "red-fox"), "accept");
  assert.ok(bear > 0.2 && bear < 0.6, `a brown bear (solitary, not a hunter): ${bear}`);
  // ... and the order of it: herd > loner > lone hunter
  assert.ok(rate(sweep("plains-zebra", "impala"), "accept") > bear && bear > rate(sweep("cheetah", "impala"), "accept"));
});

test("never what eats its kind: whoever asks, however bold, however much it trusts the user: refuse judged_dangerous + eats_me", () => {
  for (const [me, pred] of [["plains-zebra", "african-lion"], ["impala", "cheetah"]]) {
    for (const trust of [0.1, 0.6, 1]) {
      for (const d of sweep(me, pred, 120, "kind", { ...newTrust(), trust })) {
        assert.deepEqual(d.decision, "refuse");
        assert.deepEqual(d.reasons.slice(0, 2), ["judged_dangerous", "eats_me"]);
        assert.deepEqual(d.plan.count, 0);
        assert.deepEqual(d.plan.engine, false);
      }
    }
  }
  // a kind does not eat itself (a meerkat asked to say hello to a meerkat is no danger)
  assert.ok(sweep("meerkat", "meerkat").every((d) => !d.reasons.includes("eats_me")));
});

test("a kind it can never meet: cannot (no contact) or refused (another region), honestly", () => {
  const goldfish = sweep("goldfish", "african-lion");
  assert.ok(goldfish.every((d) => d.decision === "cannot" && d.reasons[0] === "no_contact"));
  const crow = sweep("american-crow", "gray-wolf");
  assert.ok(crow.every((d) => d.decision === "refuse" && d.reasons[0] === "too_far"));
});

test("no kind named: nobody in particular, judged by its own nature", () => {
  const ds = sweep("plains-zebra", null);
  assert.ok(rate(ds, "accept") >= 0.8);
  assert.ok(ds.every((d) => d.plan.target === undefined));
  assert.ok(rate(sweep("cheetah", null), "accept") <= 0.3);
});

test("a name the Ark cannot resolve: a readable one is asked of the engine as a slug (blue jay -> blue-jay); one it cannot read is `cannot`, never 'anyone'", () => {
  const tries = Array.from({ length: 30 }, (_, i) =>
    judgeOrder({ is_order: true, act: "befriend", tone: "kind", target_kind: "blue jay" }, prof(`u-${i}`, "plains-zebra"), state(), newTrust(), NONE, DAY + i));
  const ok = tries.find((d) => d.decision === "accept")!;
  assert.ok(ok, "a herd animal goes");
  assert.deepEqual(ok.plan.target, "blue-jay", "the plan names the kind the engine will look for");
  assert.ok(tries.filter((d) => d.plan.act === "befriend").every((d) => d.plan.target === "blue-jay"));
  for (const name of ["вороной", "カラス", "烏鴉", "!!!", "   "]) {
    const d = judgeOrder({ is_order: true, act: "befriend", tone: "kind", target_kind: name }, prof("u-2", "plains-zebra"), state(), newTrust(), NONE, DAY);
    if (!name.trim()) continue;
    assert.deepEqual([d.decision, d.reasons[0]], ["cannot", "no_contact"], name);
  }
  // fight and approach keep their old plan (the raw name), unchanged by this lane
  const f = judgeOrder({ is_order: true, act: "approach", tone: "neutral", target_kind: "blue jay" }, prof("u-3", "plains-zebra"), state(), newTrust(), NONE, DAY);
  assert.deepEqual(f.plan.target, "blue jay");
});

test("a kind tone is a little warmer, a harmful one colder; trust matters; spam does not re-roll (the same day, the same answer)", () => {
  const kind = rate(sweep("bornean-orangutan", "gorilla", 300, "kind"), "accept");
  const neutral = rate(sweep("bornean-orangutan", "gorilla", 300, "neutral"), "accept");
  const harmful = rate(sweep("bornean-orangutan", "gorilla", 300, "harmful"), "accept");
  assert.ok(kind > neutral && neutral > harmful, `${kind} > ${neutral} > ${harmful}`);
  const low = rate(sweep("plains-zebra", "impala", 300, "neutral", { ...newTrust(), trust: 0.1 }), "accept");
  assert.ok(low < rate(sweep("plains-zebra", "impala"), "accept"), "an animal that does not trust the user goes less often");
  // keyed by the day: asked 5 times the same day, one answer; another day, another draw
  const o = prof("same-1", "plains-zebra");
  const one = judgeOrder(hello("impala"), o, state(), newTrust(), NONE, DAY);
  for (let i = 0; i < 5; i++) assert.deepEqual(judgeOrder(hello("impala"), o, state(), newTrust(), { orders_today: i, refusals_today: 0 }, DAY).decision, one.decision);
  const days = new Set(Array.from({ length: 80 }, (_, i) => judgeOrder(hello("impala"), prof("same-2", "cheetah"), state(), newTrust(), NONE, DAY + i).decision));
  assert.ok(days.size > 1, "a lone hunter's answer changes with the day");
});

test("a big dangerous kind (not an eater of its kind) is no friend to make: never an accepted walk up to it (the smart refuse, a dull bold one turns back)", () => {
  const bruiser = { ...speciesRow("rhinoceros")!, slug: "test-bruiser", danger: 0.85, massKg: 3000, aggression: 0.9 };
  const zebra = speciesRow("plains-zebra")!;
  assert.ok(!zebra.slug.startsWith("test"));
  const ds: Decision[] = [];
  for (let i = 0; i < 300; i++) {
    ds.push(judgeOrder({ is_order: true, act: "befriend", tone: "kind", target_kind: bruiser.slug, target: bruiser }, prof(`bb-${i}`, "plains-zebra"), state(), newTrust(), NONE, DAY + i));
  }
  assert.ok(ds.every((d) => d.decision !== "accept"), "never a plain accept");
  assert.ok(ds.every((d) => d.decision !== "partial" || d.reasons[0] === "lost_nerve"), "a partial is a turn back at the first danger beat");
  assert.ok(ds.some((d) => d.reasons.includes("outmatched")));
  // the smart see it: a Bornean orangutan (I 94) asked to greet a bruiser of its own forest refuses outright, whoever asks
  const ape = { ...bruiser, slug: "test-forest-bruiser", zone: "rainforest" as const };
  for (let i = 0; i < 100; i++) {
    const d = judgeOrder({ is_order: true, act: "befriend", tone: "kind", target_kind: ape.slug, target: ape }, prof(`ape-${i}`, "bornean-orangutan"),
      state({ zone: "rainforest" }), { ...newTrust(), trust: 1 }, NONE, DAY + i);
    assert.deepEqual([d.decision, d.reasons[0]], ["refuse", "judged_dangerous"]);
  }
  // a short-tempered kind of a size it can meet is a little wary, no more: it still goes most of the time (herd animal, aggression 0.9)
  const grumpy = { ...speciesRow("impala")!, slug: "test-grump", aggression: 0.9 };
  const g = Array.from({ length: 300 }, (_, i) => judgeOrder({ is_order: true, act: "befriend", tone: "kind", target_kind: grumpy.slug, target: grumpy }, prof(`gg-${i}`, "plains-zebra"), state(), newTrust(), NONE, DAY + i));
  const calm = sweep("plains-zebra", "impala", 300, "kind");
  assert.ok(rate(g, "accept") < rate(calm, "accept") && rate(g, "accept") > 0.5, `${rate(g, "accept")} vs ${rate(calm, "accept")}`);
});

test("property over every kind: asked to befriend its own kind, nothing throws, every answer is allowed, a refusal always says why", () => {
  const allowed = new Set(["accept", "partial", "own_way", "refuse", "cannot"]);
  let n = 0;
  for (const slug of speciesSlugs()) {
    const r = speciesRow(slug)!;
    for (let i = 0; i < 2; i++) {
      const d = judgeOrder(hello(slug), prof(`p-${i}`, slug), state({ zone: r.zone }), newTrust(), NONE, DAY + i);
      assert.ok(allowed.has(d.decision), `${slug}: ${d.decision}`);
      if (d.decision === "refuse" || d.decision === "cannot") assert.ok(d.reasons.length > 0, `${slug}: a reason`);
      if (d.decision === "accept") {
        assert.deepEqual(d.plan.act, "befriend");
        assert.deepEqual(d.plan.engine, true);
      }
      assert.notDeepEqual(d.order_hash, "");
      n++;
    }
  }
  assert.ok(n > 4000);
});

test("a social kind says yes more often than a lone one, over every kind (data, not a list): mean accept by sociality", () => {
  const sum = { group: [0, 0], pair: [0, 0], solitary: [0, 0], hunter: [0, 0] };
  for (const slug of speciesSlugs()) {
    const r = speciesRow(slug)!;
    if (r.loco.sessile) continue;
    const bucket = r.social === "solitary" && r.predator ? "hunter" : r.social;
    for (let i = 0; i < 3; i++) {
      const d = judgeOrder(hello(slug), prof(`m-${i}`, slug), state({ zone: r.zone }), newTrust(), NONE, DAY + i);
      sum[bucket][0] += d.decision === "accept" ? 1 : 0;
      sum[bucket][1]++;
    }
  }
  const m = (k: keyof typeof sum) => sum[k][0] / Math.max(1, sum[k][1]);
  assert.ok(m("group") > m("pair") && m("pair") > m("solitary") && m("solitary") > m("hunter"), JSON.stringify({ g: m("group"), p: m("pair"), s: m("solitary"), h: m("hunter") }));
  assert.ok(m("group") > 0.8 && m("hunter") < 0.3, JSON.stringify({ g: m("group"), h: m("hunter") }));
});
