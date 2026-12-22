// Web port of AnimalDex supabase/functions/_shared/ark-bond-orders.test.ts (node:test; written by scripts/port-orders-tests-from-app.py: assert calls and import specifiers only).
// Orders (lane orders-engine): the diary's fact keys for the engine's order outcomes (_shared/ark-bond.ts).
//   deno test -A --no-lock supabase/functions/_shared/ark-bond-orders.test.ts
import assert from "node:assert/strict";
import test from "node:test";
import { bondDiaryForPrompt, bondDiaryWhat, orderRowFact, parseBondDiary } from "@/lib/ask-animaldex/ark-bond";

const at = "2026-12-18T01:00:00Z";
const row = (kind: string, role: "actor" | "other", outcome: string | null, reason: string | null) => ({ at, ark_day: 10.25, role, kind, outcome, reason, intent: true, source: "recorded" });

test("order outcomes retell as fact keys: did, gave up dizzy/tired/bored, my way, could not, warned the herd, false alarm, the hunter gave up", () => {
  const cases: Array<[string, "actor" | "other", string | null, string | null, string]> = [
    ["order_settled", "actor", "done", null, "did_what_you_asked"],
    ["order_done", "actor", "done", null, "did_what_you_asked"],
    ["went_to", "actor", "done", null, "did_what_you_asked"],
    ["order_done", "actor", "partial", "dizzy", "gave_up_dizzy"],
    ["order_done", "actor", "partial", "tired", "gave_up_tired"],
    ["order_done", "actor", "partial", "bored", "gave_up_bored"],
    ["order_settled", "actor", "partial", "lost_nerve", "lost_my_nerve_and_turned_back"],
    ["order_settled", "actor", "own_way", "own_choice", "did_it_my_way"],
    ["order_settled", "actor", "void", null, "could_not_do_what_you_asked_today"],
    ["order_settled", "actor", "done", "true_alarm", "warned_the_herd"],
    ["order_settled", "actor", "done", "false_alarm", "false_alarm"],
    ["hunt_abandoned", "other", null, null, "the_hunter_gave_up"],
    ["hunt_abandoned", "actor", null, null, "i_gave_up_the_herd_was_alert"],
  ];
  const parsed = parseBondDiary(cases.map(([k, r, o, re]) => row(k, r, o, re)));
  assert.deepEqual(parsed.map((p) => bondDiaryWhat(p)), cases.map((c) => c[4]));
  // the prompt rows: the fact key, the outcome, you_asked_for_this; no separate `why` for an order kind
  const p = bondDiaryForPrompt(parseBondDiary([row("order_done", "actor", "partial", "dizzy")]), new Date("2026-12-18T02:00:00Z"));
  assert.deepEqual(p[0].what, "gave_up_dizzy");
  assert.deepEqual(p[0].outcome, "partial");
  assert.deepEqual(p[0].you_asked_for_this, true);
  assert.deepEqual("why" in p[0], false);
});

test("order rows of the state read: refused_harm, said_no, could_not_do_that, settled outcomes; pending = null", () => {
  assert.deepEqual(orderRowFact({ decision: "refuse", reasons: ["judged_dangerous", "eats_me"] }), "refused_harm");
  assert.deepEqual(orderRowFact({ decision: "refuse", reasons: ["not_now"] }), "said_no");
  assert.deepEqual(orderRowFact({ decision: "cannot", reasons: ["body_cant"] }), "could_not_do_that");
  assert.deepEqual(orderRowFact({ decision: "accept", outcome: null }), null);
  assert.deepEqual(orderRowFact({ decision: "partial", outcome: "partial", settle_reason: "dizzy" }), "gave_up_dizzy");
  assert.deepEqual(orderRowFact({ decision: "accept", outcome: "done", settle_reason: "true_alarm", claim_checked: true }), "warned_the_herd");
  assert.deepEqual(orderRowFact({ decision: "accept", outcome: "done", settle_reason: "true_alarm", claim_checked: false }), "false_alarm");
  assert.deepEqual(orderRowFact({ decision: "own_way", outcome: "own_way", settle_reason: "own_choice" }), "did_it_my_way");
});

test("existing kinds are told exactly as before", () => {
  const parsed = parseBondDiary([row("intent_followed", "actor", null, null), row("escaped", "actor", null, "fled"), row("courting", "other", "accepted", "own_choice")]);
  assert.deepEqual(parsed.map((p) => bondDiaryWhat(p)), ["did_what_you_asked", "a_hunter_came_and_i_got_away", "was_courted"]);
});

test("order replays (R1-settle): an interrupted order is told as partial by its cause; short and the engine's own causes are 'part of it'; the old reasons are unchanged", () => {
  const cause: Array<[string, string]> = [
    ["predator", "stopped_when_a_predator_came"],
    ["other_animal", "stopped_when_another_animal_got_in_the_way"],
    ["steered", "stopped_when_you_took_over_steering"],
    ["superseded", "stopped_for_your_newer_order"],
    ["quota", "ran_out_of_time_for_it_today"],
    ["timeout", "took_too_long_so_i_stopped"],
    ["gone", "had_to_leave_before_finishing"],
    ["weather", "stopped_because_of_the_weather"],
    ["smoke", "smelled_smoke_so_i_stopped_and_got_away_from_the_fire"],
    ["fire", "a_wildfire_came_so_i_stopped_and_fled_the_flames"],
    ["engine", "did_part_of_what_you_asked"],
    ["server", "did_part_of_what_you_asked"],
    ["short", "did_part_of_what_you_asked"],
  ];
  for (const [reason, what] of cause) {
    // the state / owner read: the row's own outcome `interrupted` (or `partial`, with `short`) and settle_reason
    assert.deepEqual(orderRowFact({ decision: "accept", outcome: "interrupted", settle_reason: reason }), what, `row ${reason}`);
    assert.deepEqual(orderRowFact({ decision: "accept", outcome: "partial", settle_reason: reason }), what, `row partial ${reason}`);
    // the diary: the engine's retell is an order_done partial whose reason is the cause
    const p = parseBondDiary([row("order_done", "actor", "partial", reason)]);
    assert.deepEqual(p[0].reason, reason, `parsed ${reason}`);
    assert.deepEqual(bondDiaryWhat(p[0]), what, `diary ${reason}`);
  }
  assert.deepEqual(orderRowFact({ decision: "accept", outcome: "interrupted", settle_reason: null }), "did_part_of_what_you_asked");
  assert.deepEqual(orderRowFact({ decision: "accept", outcome: "interrupted", settle_reason: "something_new" }), "did_part_of_what_you_asked");
  // nothing before changed: the first six reasons and the other outcomes
  assert.deepEqual(orderRowFact({ decision: "partial", outcome: "partial", settle_reason: "dizzy" }), "gave_up_dizzy");
  assert.deepEqual(orderRowFact({ decision: "partial", outcome: "partial", settle_reason: "lost_nerve" }), "lost_my_nerve_and_turned_back");
  assert.deepEqual(orderRowFact({ decision: "accept", outcome: "done", settle_reason: "predator" }), "did_what_you_asked", "a cause on a done row changes nothing");
  assert.deepEqual(orderRowFact({ decision: "accept", outcome: "void", settle_reason: "steered" }), "could_not_do_what_you_asked_today", "a void row keeps its account whatever its reason");
  assert.deepEqual(orderRowFact({ decision: "accept", outcome: "own_way", settle_reason: "gone" }), "did_it_my_way");
  assert.deepEqual(orderRowFact({ decision: "accept", outcome: "pending-ish", settle_reason: "predator" }), null);
  // a claim checked false still tells the false alarm first, interrupted or not
  assert.deepEqual(orderRowFact({ decision: "accept", outcome: "interrupted", settle_reason: "predator", claim_checked: false }), "false_alarm");
  // the prompt row of a cause: the fact key and the outcome, no separate `why`
  const prompt = bondDiaryForPrompt(parseBondDiary([row("order_done", "actor", "partial", "predator")]), new Date("2026-12-18T02:00:00Z"));
  assert.deepEqual(prompt[0].what, "stopped_when_a_predator_came");
  assert.deepEqual(prompt[0].outcome, "partial");
  assert.deepEqual("why" in prompt[0], false);
});

test("order replays (R1-settle): the causes parse only on the Orders event kinds (every other kind reads its reason exactly as before)", () => {
  const parsed = parseBondDiary([row("escaped", "actor", null, "predator"), row("courting", "other", "accepted", "gone"), row("order_settled", "actor", "void", "steered")]);
  assert.deepEqual(parsed.map((p) => p.reason), [null, null, "steered"]);
  assert.deepEqual(parsed.map((p) => bondDiaryWhat(p)), ["a_hunter_came_and_i_got_away", "was_courted", "could_not_do_what_you_asked_today"]);
});

test("fire and orders (SIM-EVENTS): the engine's own interrupted order_settled (smoke | fire) reads back from the diary", () => {
  for (const [reason, what] of [["smoke", "smelled_smoke_so_i_stopped_and_got_away_from_the_fire"], ["fire", "a_wildfire_came_so_i_stopped_and_fled_the_flames"]]) {
    const p = parseBondDiary([row("order_settled", "actor", "interrupted", reason)]);
    assert.deepEqual(p[0].outcome, "interrupted");
    assert.deepEqual(bondDiaryWhat(p[0]), what);
  }
});
