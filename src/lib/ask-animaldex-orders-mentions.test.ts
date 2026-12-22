// Ported by hand from the apps' supabase/functions/_shared/ark-orders/mentions.test.ts (web-match prompt-copy lane, 2026-12-19): the
// binding of a @mention to an order, the judge and the voice for an aimed one, and the out-of-reach / context lines. The app file's hints
// and its mention-suggestions endpoint tests are not here (the endpoint is the edge's; the hints are the web's own twin and tests).
// `Deno.test` -> node:test, std asserts -> node:assert; nothing else changed.
import nodeAssert from "node:assert/strict";
import test from "node:test";
// (a declared function so `assert(x.kind === "aimed")` narrows, as the std assert does)
function assert(value: unknown, message?: string): asserts value {
  nodeAssert.ok(value, message);
}
const assertEquals = (actual: unknown, expected: unknown, message?: string) => nodeAssert.deepStrictEqual(actual, expected, message);
import {
  bindMention,
  mentionContextLines,
  mentionOutOfReachLines,
  type MentionRead,
  mentionsFromRequest,
  parseMentionRead,
  tokenInText,
  tokenKey,
} from "@/lib/ask-animaldex/ark-orders/mentions";
import { arkOrderPromptLines, buildOrder, voiceDecisionOf } from "@/lib/ask-animaldex/ark-orders/turn";
import { vocabularyOf } from "@/lib/ask-animaldex/ark-orders/acts";
import { judgeOrder } from "@/ark-scene/will/judge";
import { newTrust } from "@/ark-scene/will/trust";
import type { RawOrder } from "@/lib/ask-animaldex/ark-orders/parse";

const ME = "11111111-1111-4111-8111-111111111111";
const CAP_LION = "22222222-2222-4222-8222-222222222222";
const CAP_DUCK = "33333333-3333-4333-8333-333333333333";
const ANIMAL_LION = "44444444-4444-4444-8444-444444444444";
const ANIMAL_ME = "55555555-5555-4555-8555-555555555555";
const OTHER_USER = "66666666-6666-4666-8666-666666666666";

test("mentionsFromRequest: only tokens in the text and card ids; the client's animal / species / owner never read; ≤ 3, no duplicates", () => {
  const msg = "hey chase @KingTheLion and say hi to @Duck_4f2a";
  const got = mentionsFromRequest([
    { token: "@KingTheLion", capture_id: CAP_LION, ark_animal_id: "evil", species_profile_id: "x", owner: "own" },
    { token: "@Duck_4f2a", capture_id: CAP_DUCK.toUpperCase() },
    { token: "@Missing", capture_id: "77777777-7777-4777-8777-777777777777" },
    { token: "@KingTheLion", capture_id: "88888888-8888-4888-8888-888888888888" },
    { token: "not a token", capture_id: CAP_LION },
    { token: "@Bad", capture_id: "nope" },
  ], msg);
  assertEquals(got, [{ token: "@KingTheLion", captureId: CAP_LION }, { token: "@Duck_4f2a", captureId: CAP_DUCK }]);
  assertEquals(mentionsFromRequest("junk", msg), []);
  assert(tokenInText("@Duck", "chase @duck!"));
  assert(!tokenInText("@Duck", "chase @Ducky"));
  assertEquals(tokenKey("@Duck_4f2a"), "duck4f2a");
});

const read = (over: Record<string, unknown> = {}): MentionRead =>
  parseMentionRead({
    ok: true,
    actor: { animal_id: ANIMAL_ME, island: "wild", zone: "grassland", slug: "plains-zebra" },
    targets: [{ capture_id: CAP_LION, state: "here", own: false, name: "King the Lion", kind_name: "African Lion", slug: "african-lion", animal_id: ANIMAL_LION, zone: "grassland", same_zone: true, ...over }],
  }, [{ token: "@KingTheLion", captureId: CAP_LION }])!;

const raw = (o: Partial<RawOrder>): RawOrder => ({ act: "flee", tone: "neutral", from: "read", ...o });

test("parseMentionRead: the database's answer joined to the tokens; a `here` without an animal id is unknown", () => {
  const r = read();
  assertEquals(r.targets[0].animalId, ANIMAL_LION);
  assertEquals(r.actor.slug, "plains-zebra");
  assertEquals(read({ animal_id: null }).targets[0].state, "unknown");
  assertEquals(parseMentionRead({ ok: false, reason: "off" }, []), null);
});

test("bindMention: aimed by token, by the only mention, come -> follow, attack prey -> hunt; out of reach makes no order", () => {
  const r = read();
  const flee = bindMention(raw({ act: "flee", target: "@KingTheLion" }), r, "plains-zebra");
  assert(flee.kind === "aimed");
  assertEquals([flee.raw.act, flee.raw.target, flee.raw.target_animal?.id, flee.raw.target_animal?.near], ["flee", "african-lion", ANIMAL_LION, true]);
  const only = bindMention(raw({ act: "come" }), r, "plains-zebra");
  assert(only.kind === "aimed" && only.raw.act === "follow");
  // the pre-parser's words: "kingthelion"
  assert(bindMention(raw({ act: "approach", target: "kingthelion", from: "words" }), r, "plains-zebra").kind === "aimed");
  // a lion told to attack a zebra it eats: a hunt
  const zr = parseMentionRead({ ok: true, actor: { animal_id: ANIMAL_ME, slug: "african-lion" }, targets: [{ capture_id: CAP_DUCK, state: "here", own: false, name: null, kind_name: "Plains Zebra", slug: "plains-zebra", animal_id: ANIMAL_LION, same_zone: true }] }, [{ token: "@Zeb", captureId: CAP_DUCK }])!;
  const atk = bindMention(raw({ act: "fight", target: "@Zeb", tone: "harmful" }), zr, "african-lion");
  assert(atk.kind === "aimed" && atk.raw.act === "hunt");
  // a warning that names the mention as the danger: a claim about its kind, not aimed at it
  const warn = bindMention(raw({ act: "warn_group", claim: { kind: "danger", predator: "@kingthelion" } }), r, "plains-zebra");
  assert(warn.kind === "aimed" && warn.raw.claim?.predator === "african-lion" && !warn.raw.target_animal);
  for (const state of ["not_aboard", "gone", "resting", "other_island", "kept", "self", "unknown"]) {
    const b = bindMention(raw({ act: "approach", target: "@KingTheLion" }), read({ state, animal_id: null }), "plains-zebra");
    assertEquals(b.kind, "out_of_reach", state);
  }
  assertEquals(bindMention(raw({ act: "spin" }), r, "plains-zebra").kind, "none", "an act that is not aimed");
  assertEquals(bindMention(null, r, "plains-zebra").kind, "none");
});

test("buildOrder + judge + voice: the order carries the individual; the prompt names it by its public name, never an id", () => {
  const b = bindMention(raw({ act: "follow", target: "@KingTheLion" }), read({ slug: "plains-zebra", kind_name: "Plains Zebra", name: "Stripes" }), "plains-zebra");
  assert(b.kind === "aimed");
  const order = buildOrder(b.raw, "grassland");
  assertEquals([order.target_animal_id, order.target_near, order.target?.slug], [ANIMAL_LION, true, "plains-zebra"]);
  const v = vocabularyOf("plains-zebra", { mentions: true })!;
  assert(v.ids.includes("follow"));
  const d = judgeOrder(order, { ...v.profile, animalId: ANIMAL_ME }, { energy: 1, hunger: 0, stage: "adult", steered: false, dormant: false, zone: "grassland", hunters_here: false, predators_near: [], group_n: 4, hazards: [] }, newTrust(), { orders_today: 0, refusals_today: 0 }, 100);
  const lines = arkOrderPromptLines({ raw: b.raw, order, voice: voiceDecisionOf(d, { ok: true, replay: false, layer: "scene", engineOn: true, arkDay: 100 }), band: "normal", trust: { falseAlarms: 0, trueAlarms: 0 } });
  const text = lines.join("\n");
  assert(text.includes("Stripes"));
  for (const id of [ANIMAL_LION, CAP_LION, ME, OTHER_USER]) assert(!text.includes(id), "no id in the prompt");
  // no mention: the voice rule is not added (the lines are what they were)
  const plain = arkOrderPromptLines({ raw: raw({ act: "rest" }), order: buildOrder(raw({ act: "rest" }), "grassland"), voice: voiceDecisionOf(d, { ok: true, replay: false, layer: "scene", engineOn: true, arkDay: 100 }), band: "normal", trust: { falseAlarms: 0, trueAlarms: 0 } }).join("\n");
  assert(!plain.includes("that_animal"));
});

test("out-of-reach and context lines: honest, data only, no ids", () => {
  const out = mentionOutOfReachLines(read({ state: "other_island", animal_id: null }).targets[0], "befriend").join("\n");
  assert(out.includes("it_lives_on_the_other_island") && out.includes("King the Lion"));
  const ctx = mentionContextLines(read()).join("\n");
  assert(ctx.includes("@KingTheLion") && ctx.includes("African Lion"));
  for (const id of [ANIMAL_LION, CAP_LION]) assert(!out.includes(id) && !ctx.includes(id));
});

