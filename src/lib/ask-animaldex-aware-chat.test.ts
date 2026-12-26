// Web port of AnimalDex supabase/functions/_shared/ark-aware/chat.test.ts (node:test; written by scripts/port-orders-tests-from-app.py: assert calls and import specifiers only).
// ARK-AWARE in the chat turn: pointing at what is on screen, and negotiation. Stubs only.
//   bash ~/AnimalDex-work/heavy.sh deno test -A --no-lock supabase/functions/_shared/ark-aware/chat.test.ts
import assert from "node:assert/strict";
import test from "node:test";
import { awareChatAfter, awareChatAim, awareChatPrepare, saidAfter, saidContextLines, saidLinesOf } from "@/lib/ask-animaldex/ark-aware/chat";
import type { Decision } from "@/ark-scene/will/types";
import type { RawOrder } from "@/lib/ask-animaldex/ark-orders/parse";

const ME = "11111111-1111-4111-8111-111111111111";
const CAP = "22222222-2222-4222-8222-222222222222";
const MINE = "44444444-4444-4444-8444-444444444444";
const DEER = "70000000-0000-4000-8000-000000000001";
const DEER2 = "70000000-0000-4000-8000-000000000002";
const HARE = "70000000-0000-4000-8000-000000000003";
const NOW = Date.parse("2026-12-20T03:00:00Z");

function admin(opts: { on?: boolean; deal?: unknown } = {}) {
  const writes: unknown[] = [];
  const rpcs: string[] = [];
  return {
    writes,
    rpcs,
    rpc: (fn: string, args: Record<string, unknown>) => {
      rpcs.push(fn);
      if (fn === "ark_aware_on") return Promise.resolve({ data: opts.on ?? true, error: null });
      if (fn === "voyage_visible_targets_v1") {
        const ids = args.p_ids as string[];
        const row = (id: string) => ({
          id, state: "here", own: false, name: id === HARE ? "Brown hare" : "Red deer", kind_name: id === HARE ? "Brown hare" : "Red deer",
          slug: id === HARE ? "european-hare" : "red-deer", zone: "grassland", same_zone: true, slot: 1, slot_rank: 0,
        });
        return Promise.resolve({ data: { ok: true, actor: { animal_id: MINE, island: "wild", zone: "grassland", slug: "red-fox", slot: 2 }, targets: ids.map(row) }, error: null });
      }
      if (fn === "ark_aware_write_v1") {
        writes.push(args.p_patch);
        return Promise.resolve({ data: true, error: null });
      }
      return Promise.resolve({ data: null, error: null });
    },
    from: () => {
      const self: Record<string, unknown> = {};
      for (const m of ["select", "eq"]) self[m] = () => self;
      self.maybeSingle = () => Promise.resolve({ data: { deal: opts.deal ?? null } });
      return self;
    },
  };
}

const visible = [{ id: DEER, x: 0.2, dist_m: 40, doing: "drinking" }, { id: DEER2, x: 0.8, dist_m: 90 }, { id: HARE, x: 0.5, dist_m: 20 }];
const raw: RawOrder = { act: "hunt", verb: "chase", target: "deer", tone: "neutral", from: "read" };

test("prepare: nothing when Orders are closed or ark_aware is off; the read's lines name what is on screen", async () => {
  const off = awareChatPrepare(admin({ on: false }) as never, { userId: ME, captureId: CAP, query: { visible_animals: visible }, ordersGate: Promise.resolve(true), nowMs: NOW })!;
  assert.deepEqual(await off.lines, []);
  const on = awareChatPrepare(admin() as never, { userId: ME, captureId: CAP, query: { visible_animals: visible }, ordersGate: Promise.resolve(true), nowMs: NOW })!;
  const lines = await on.lines;
  assert.ok(lines[0].startsWith("SEEN"), lines[0]);
  assert.ok(lines[0].includes("s1 Red deer (left, a little way off, drinking"), lines[0]);
});

test("aim: the read names one -> the order is aimed at that individual; several -> which one? with tap choices", async () => {
  const prep = awareChatPrepare(admin() as never, { userId: ME, captureId: CAP, query: { visible_animals: visible }, ordersGate: Promise.resolve(true), nowMs: NOW })!;
  const one = await awareChatAim({ prep, raw, mentionAimed: false, readOrder: { seen: "s1" }, readCoax: null, actorSlug: "red-fox", atlas: null, level: null, texts: {} });
  assert.deepEqual(one.raw?.target_animal?.id, DEER);
  assert.deepEqual(one.raw?.act, "hunt");
  const several = await awareChatAim({ prep, raw, mentionAimed: false, readOrder: { seen: ["s1", "s3"] }, readCoax: null, actorSlug: "red-fox", atlas: null, level: null, texts: {} });
  assert.deepEqual(several.raw, null);
  assert.ok(several.lines[0].startsWith("ark_seen_which"));
  assert.deepEqual(several.done?.seen_choices?.map((c) => [c.label, c.tapped_animal_id]), [["The red deer on the left", DEER], ["The red deer on the right", DEER2]]);
});

test("aim: a tap decides, whatever the read said", async () => {
  const prep = awareChatPrepare(admin() as never, { userId: ME, captureId: CAP, query: { visible_animals: visible, tapped_animal_id: DEER2 }, ordersGate: Promise.resolve(true), nowMs: NOW })!;
  const r = await awareChatAim({ prep, raw, mentionAimed: false, readOrder: { seen: "s1" }, readCoax: null, actorSlug: "red-fox", atlas: null, level: null, texts: {} });
  assert.deepEqual(r.raw?.target_animal?.id, DEER2);
});

test("aim: an open deal and a coax re-judge the declined order", async () => {
  const deal = { raw: { act: "swim", verb: "swim", tone: "neutral", from: "read" }, act: "swim", reasons: ["not_now"], at: new Date(NOW - 60_000).toISOString() };
  const prep = awareChatPrepare(admin({ deal }) as never, { userId: ME, captureId: CAP, query: {}, ordersGate: Promise.resolve(true), nowMs: NOW })!;
  assert.ok((await prep.lines)[0].startsWith("NEGOTIATING"));
  const r = await awareChatAim({ prep, raw: null, mentionAimed: false, readOrder: null, readCoax: { kind: "encouragement" }, actorSlug: "red-fox", atlas: null, level: null, texts: {} });
  assert.deepEqual(r.raw?.act, "swim");
  assert.deepEqual(r.coax?.kind, "encouragement");
});

test("after: a refusal it could be talked round from offers another animal on screen it WOULD do it to, and keeps the deal open", async () => {
  const a = admin();
  const prep = awareChatPrepare(a as never, { userId: ME, captureId: CAP, query: { visible_animals: visible }, ordersGate: Promise.resolve(true), nowMs: NOW })!;
  const aimed: RawOrder = { ...raw, target_animal: { id: DEER, near: true, slug: "red-deer", name: "Red deer", kindName: "Red deer", own: false } };
  const refuse = { decision: "refuse", reasons: ["not_its_prey"], plan: { kind: "none", act: "hunt", asked: 1, count: 0, give_up_at: null, engine: false } } as unknown as Decision;
  const yes = { decision: "accept", reasons: [], plan: { kind: "goto", act: "hunt", asked: 1, count: 1, give_up_at: null, engine: true } } as unknown as Decision;
  const after = await awareChatAfter({
    admin: a as never, userId: ME, captureId: CAP, animalId: MINE, prep, aim: { raw: aimed, lines: [], done: null, coax: null, target: null, note: null },
    raw: aimed, decision: refuse, judgeAlso: (r) => (r.target_animal?.id === HARE ? yes : refuse), trust: 0.6, huntersHere: false, texts: {}, nowMs: NOW,
  });
  assert.deepEqual(after.done?.chips[0].tapped_animal_id, HARE);
  assert.ok(after.lines[0].startsWith("ark_counter_offer"));
  // not_its_prey is a hard no for that animal: the negotiation about it is closed.
  assert.deepEqual((a.writes.at(-1) as { deal: unknown }).deal, null);
});

test("after: scared and declined -> 'I'll guide you round it'; a soft refusal keeps the deal open for a coax", async () => {
  const a = admin();
  const prep = awareChatPrepare(a as never, { userId: ME, captureId: CAP, query: {}, ordersGate: Promise.resolve(true), nowMs: NOW })!;
  const swim: RawOrder = { act: "swim", verb: "swim", tone: "neutral", from: "read" };
  const refuse = { decision: "refuse", reasons: ["not_now", "danger_near"], plan: {} } as unknown as Decision;
  const after = await awareChatAfter({
    admin: a as never, userId: ME, captureId: CAP, animalId: MINE, prep, aim: { raw: swim, lines: [], done: null, coax: null, target: null, note: null },
    raw: swim, decision: refuse, judgeAlso: () => refuse, trust: 0.6, huntersHere: true, texts: {}, nowMs: NOW,
  });
  assert.deepEqual(after.done?.chips[0].send, "I'll guide you round it");
  assert.deepEqual((a.writes.at(-1) as { deal: { act: string } }).deal.act, "swim");
});

test("after: a hunter near is no reason to be guided round it when it is too young, only when it could be talked round", async () => {
  const a = admin();
  const prep = awareChatPrepare(a as never, { userId: ME, captureId: CAP, query: {}, ordersGate: Promise.resolve(true), nowMs: NOW })!;
  const after = async (act: string, decision: string, reasons: string[]) => {
    const r: RawOrder = { act, verb: act, tone: "neutral", from: "read" };
    const d = { decision, reasons, plan: {} } as unknown as Decision;
    return await awareChatAfter({
      admin: a as never, userId: ME, captureId: CAP, animalId: MINE, prep, aim: { raw: r, lines: [], done: null, coax: null, target: null, note: null },
      raw: r, decision: d, judgeAlso: () => d, trust: 0.6, huntersHere: true, texts: {}, nowMs: NOW,
    });
  };
  const young = await after("court", "cannot", ["too_young"]);
  assert.deepEqual([young.done, young.lines], [null, []]);
  assert.deepEqual((await after("swim", "refuse", ["not_now"])).done?.chips[0].id, "guide_round");
  assert.deepEqual((await after("swim", "refuse", ["judged_dangerous"])).done?.chips[0].id, "guide_round");
});

test("AWARE-FIX: what it said on its own lately is context for the next turn (30 min, newest 3)", () => {
  const at = (s: number) => new Date(NOW - s * 1000).toISOString();
  const kept = saidAfter([{ text: "old", topic: "need.hungry", at: at(3600) }, { text: "a", topic: "need.tired", at: at(300) }],
    { text: "Wait… there's a burmese python close by.", topic: "danger.hunter", at: at(40), window: null }, NOW);
  assert.deepEqual(kept.map((l: { text: string }) => l.text), ["a", "Wait… there's a burmese python close by."]);
  const lines = saidContextLines(saidLinesOf(kept, NOW), NOW);
  assert.deepEqual(lines.length, 1);
  assert.ok(lines[0].includes("burmese python") && lines[0].includes("ark_aware_said"));
  assert.deepEqual(saidContextLines([], NOW), []);
});

test("\"I'll guide you round it\": answers the open order it was offered for, and is never an order of its own (26 December)", async () => {
  const guide = { act: "other", verb: "guide you round it", place: "water", tone: "kind", from: "read" } as RawOrder;
  const aimWith = (deal: unknown, message: string, raw: RawOrder | null, texts: Record<string, string> = {}) => {
    const prep = awareChatPrepare(admin({ deal }) as never, { userId: ME, captureId: CAP, query: {}, ordersGate: Promise.resolve(true), nowMs: NOW })!;
    return awareChatAim({ prep, raw, mentionAimed: false, readOrder: null, readCoax: null, actorSlug: "red-fox", atlas: null, level: null, texts, message });
  };
  const swim = { act: "swim", verb: "swim", tone: "neutral", from: "read" };
  const deal = { raw: swim, act: "swim", reasons: ["danger_near"], at: new Date(NOW - 60_000).toISOString() };
  // The order it was offered for is judged again, guided.
  const again = await aimWith(deal, "I'll guide you round it", guide);
  assert.deepEqual([again.raw?.act, again.coax?.guide], ["swim", true]);
  // Nothing open: only talk, in their language too. (The same act and button came back for ever.)
  assert.deepEqual((await aimWith(null, "I’ll guide you round it.", guide)).raw, null);
  assert.deepEqual((await aimWith(null, "Ich führe dich drumherum", guide, { "aware.chip.guide_round": "Ich führe dich drumherum" })).raw, null);
  // Any other sentence is what it was.
  assert.deepEqual((await aimWith(null, "Swim round it", guide)).raw, guide);
});

test("whenever it offers to be guided round a danger, the order stays open for the answer", async () => {
  const a = admin();
  const prep = awareChatPrepare(a as never, { userId: ME, captureId: CAP, query: {}, ordersGate: Promise.resolve(true), nowMs: NOW })!;
  const raw = { act: "swim", verb: "swim", tone: "neutral", from: "read" } as RawOrder;
  const run = async (reasons: string[]) => {
    const decision = { decision: "refuse", reasons, plan: { kind: "none", act: "swim", asked: 1, count: 0, give_up_at: null, engine: false } } as unknown as Decision;
    const out = await awareChatAfter({
      admin: a as never, userId: ME, captureId: CAP, animalId: MINE, prep, aim: { raw, lines: [], done: null, coax: null, target: null, note: null },
      raw, decision, judgeAlso: () => decision, trust: 0.6, huntersHere: true, texts: {}, nowMs: NOW,
    });
    return [out.done?.chips[0]?.id ?? null, (a.writes.at(-1) as { deal: { act: string } | null }).deal?.act ?? null];
  };
  assert.deepEqual(await run(["danger_near"]), ["guide_round", "swim"]);
  assert.deepEqual(await run(["senses_danger"]), ["guide_round", "swim"]);
  // An act it does not have: no such offer, nothing left open.
  assert.deepEqual(await run(["no_such_act"]), [null, null]);
});
