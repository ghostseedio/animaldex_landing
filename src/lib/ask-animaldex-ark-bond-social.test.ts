// Web port of AnimalDex supabase/functions/_shared/ark-bond-social.test.ts (node:test; written by scripts/port-orders-tests-from-app.py: assert calls and import specifiers only).
// Friendship retelling (lane A2-1 SOCIAL, 2026-12-18): the diary's friendship and gossip rows (ark-bond.ts parseBondSocial,
// socialDiaryWhat, bondDiaryForPrompt, the friendship rule; SQL: voyage_animal_diary_v1 20270209120000, app flag ark_social_diary).
// Pure tests, no network. With the flag off the read sends no `social` object and no friendship kind: every prompt is as before.
import assert from "node:assert/strict";
import test from "node:test";
import {
  BOND_DIARY_RULES,
  BOND_SOCIAL_RULE,
  bondDiaryForPrompt,
  bondDiaryPromptLines,
  bondDiaryWhat,
  parseBondDiary,
  parseBondSocial,
  SOCIAL_DIARY_KINDS,
  socialDiaryWhat,
} from "@/lib/ask-animaldex/ark-bond";

const NOW = new Date("2026-12-18T12:00:00Z");
const row = (extra: Record<string, unknown>) => ({ at: "2026-12-18T09:00:00Z", ark_day: 412, role: "actor", source: "recorded", ...extra });

test("social facts: only the documented words pass; ids, names, handles and numbers are dropped", () => {
  assert.deepEqual(parseBondSocial(null), null);
  assert.deepEqual(parseBondSocial([]), null);
  assert.deepEqual(parseBondSocial({}), {});
  assert.deepEqual(
    parseBondSocial({ outcome: "abandoned", how: "befriend", source: "detect", depth: 2, band: "feared", friends_told: true, alarm: "friend", hunter_kind: "Gray Wolf" }),
    { outcome: "abandoned", how: "befriend", source: "detect", depth: 2, band: "feared", friendsTold: true, alarm: "friend", hunterKind: "Gray Wolf" },
  );
  assert.deepEqual(
    parseBondSocial({ outcome: "eaten", how: "x", source: "user", depth: 3, band: "loud", friends_told: "yes", alarm: "herd", hunter_kind: "@wolfguy", id: "6f1c2a9e-3b7d-4e21-9c55-0a8b7d4e2f13" }),
    {},
  );
  assert.deepEqual(parseBondSocial({ hunter_kind: "6f1c2a9e-3b7d-4e21-9c55-0a8b7d4e2f13" }), {});
  assert.deepEqual(parseBondSocial({ hunter_kind: "user1234" }), {});
});

test("keys from the reader's side: the crow shouted so I ran, I warned the zebras, my friend is gone, they say", () => {
  const k = (kind: string, role: "actor" | "other", social: Record<string, unknown> = {}) =>
    bondDiaryWhat({ kind, role, outcome: null, social: parseBondSocial(social)! });
  assert.deepEqual(k("friend_warned", "actor", { outcome: "escaped" }), "a_friend_warned_me_and_i_got_away");
  assert.deepEqual(k("friend_warned", "actor", { outcome: "abandoned" }), "a_friend_warned_me_and_the_hunter_gave_up");
  assert.deepEqual(k("friend_warned", "other"), "i_warned_my_friend");
  assert.deepEqual(k("alarm_raised", "actor"), "i_raised_the_alarm");
  assert.deepEqual(k("alarm_raised", "other"), "my_prey_raised_the_alarm");
  assert.deepEqual(k("befriended", "actor"), "made_a_friend");
  assert.deepEqual(k("befriended", "other"), "another_animal_took_to_me");
  assert.deepEqual(k("hunter_adapted", "actor"), "i_tried_other_prey");
  assert.deepEqual(k("hunter_adapted", "other"), "the_hunter_left_me_alone");
  assert.deepEqual(k("friend_lost", "actor"), "a_friend_is_gone");
  assert.deepEqual(k("gossiped", "actor"), "i_told_my_friend_about_a_hunter");
  assert.deepEqual(k("gossiped", "other"), "a_friend_told_me_about_a_hunter");
  assert.deepEqual(k("rumoured", "other"), "they_say_i_am_one_to_watch");
  // the alarms' hunt_abandoned (not an order's): never "your warning"
  assert.deepEqual(k("hunt_abandoned", "other", { alarm: "self" }), "my_alarm_call_made_the_hunter_give_up");
  assert.deepEqual(k("hunt_abandoned", "other", { alarm: "friend" }), "my_call_saved_a_friend_the_hunter_gave_up");
  assert.deepEqual(k("hunt_abandoned", "actor", { alarm: "self" }), "i_gave_up_my_prey_was_warned");
  // an order's hunt_abandoned (no social.alarm): the Orders keys, as before
  assert.deepEqual(bondDiaryWhat({ kind: "hunt_abandoned", role: "other", outcome: null }), "the_hunter_gave_up");
  assert.deepEqual(socialDiaryWhat("hunt_abandoned", false, {}), null);
  // without social facts, a friendship kind reads as it does on main (its raw kind): the read never sends one with the flag off
  for (const kind of SOCIAL_DIARY_KINDS) assert.deepEqual(bondDiaryWhat({ kind, role: "actor", outcome: null }), kind);
});

test("the prompt: kinds and keys only; a friend gone only when asked; the friendship rule only when a friendship line is there", () => {
  const rows = parseBondDiary([
    row({ kind: "friend_warned", other_kind: "Pied Crow", social: { outcome: "escaped", source: "detect", hunter_kind: "Lion" } }),
    row({ kind: "gossiped", role: "other", other_kind: "Meerkat", place: "grassland", social: { depth: 1, source: "first_hand", hunter_kind: "Gray Wolf" } }),
    row({ kind: "friend_lost", other_kind: "Meerkat", social: {} }),
    row({ kind: "alarm_raised", other_kind: "Lion", social: { source: "escape", friends_told: true } }),
    row({ kind: "rumoured", role: "other", other_kind: "Plains Zebra", place: "grassland", social: { band: "feared" } }),
  ], NOW);
  const entries = bondDiaryForPrompt(rows, NOW);
  assert.deepEqual(entries.map((e) => e.what), [
    "a_friend_warned_me_and_i_got_away", "a_friend_told_me_about_a_hunter", "a_friend_is_gone", "i_raised_the_alarm", "they_say_i_am_one_to_watch",
  ]);
  assert.deepEqual(entries[0].with, "a Pied Crow");
  assert.deepEqual(entries[0].about_hunter, "a Lion");
  assert.deepEqual(entries[1].they_knew_it, "saw_it_themselves");
  assert.deepEqual(entries[1].about_hunter, "a Gray Wolf");
  assert.deepEqual(entries[2].tell_only_if_asked, true);
  assert.deepEqual(entries[2].with, "a Meerkat");
  assert.deepEqual(entries[3].my_friends_heard_too, true);
  assert.deepEqual(entries[4].talk, "many_are_saying_it");
  for (const e of entries) assert.deepEqual(e.you_asked_for_this, undefined, "never the human's doing");
  const text = bondDiaryPromptLines(rows, { species: "Plains Zebra", now: NOW })[0];
  assert.ok(text.includes(`${BOND_DIARY_RULES.length + 1}. ${BOND_SOCIAL_RULE}`), "the friendship rule, numbered after 1-7");
  assert.ok(!/[0-9a-f]{8}-[0-9a-f]{4}-/i.test(text), "no ids");
  assert.deepEqual(text.split(/welcome back/i).length - 1, BOND_SOCIAL_RULE.split(/welcome back/i).length - 1, "\"welcome back\" only inside the rule that forbids it");

  // no friendship line: the rules are exactly 1-7 (byte-identical to before)
  const plain = parseBondDiary([row({ kind: "escaped", other_kind: "Lion" })], NOW);
  const plainText = bondDiaryPromptLines(plain, { species: "Plains Zebra", now: NOW })[0];
  assert.ok(!plainText.includes(BOND_SOCIAL_RULE));
  assert.ok(plainText.endsWith(BOND_DIARY_RULES.join("\n")));
});

test("flag off: a read without `social` parses exactly as before (no new key on any row)", () => {
  const data = [row({ kind: "escaped", other_kind: "Lion", outcome: "escaped" }), row({ kind: "hunt_abandoned", role: "other", other_kind: "Lion", reason: "herd_alert", intent: true })];
  const rows = parseBondDiary(data, NOW);
  for (const r of rows) assert.deepEqual("social" in r, false);
  assert.deepEqual(bondDiaryForPrompt(rows, NOW).map((e) => e.what), ["a_hunter_came_and_i_got_away", "the_hunter_gave_up"]);
  // the herd_alert row (an order's warning) keeps its loyalty flag: the SQL fix only clears it for self/friend alarms
  assert.deepEqual(bondDiaryForPrompt(rows, NOW)[1].you_asked_for_this, undefined, "role other: the flag is only shown for actor rows");
});

test("befriend outcomes (20270209150000): a hello accepted or declined is retold gently, kinds only, never the raw word", () => {
  const rows = parseBondDiary([
    row({ kind: "befriended", other_kind: "Meerkat", intent: true, social: { how: "befriend" } }),
    row({ kind: "rebuffed", other_kind: "Plains Zebra", other_sex: "f", intent: true, social: { how: "befriend", declined: "owner_wish" } }),
    row({ kind: "rebuffed", other_kind: "Lion", social: { how: "befriend", declined: "eats_me" } }),
    row({ kind: "rebuffed", role: "other", other_kind: "Pied Crow", social: { how: "befriend", declined: "owner_wish" } }),
    row({ kind: "rebuffed", role: "other", other_kind: "Pied Crow", social: { how: "befriend", declined: "own_choice" } }),
  ], NOW);
  const e = bondDiaryForPrompt(rows, NOW);
  assert.deepEqual(e.map((x) => x.what), [
    "we_said_hello_and_now_we_know_each_other", "they_did_not_want_to_be_friends", "they_did_not_want_to_be_friends",
    "i_kept_my_distance_when_one_came_to_say_hello", "i_kept_my_distance_when_one_came_to_say_hello",
  ]);
  assert.deepEqual(e[0].you_asked_for_this, true, "a hello its human asked for: loyalty");
  assert.deepEqual([e[1].why_not, e[1].the_other_side, e[1].with], ["her_human_wished_it_to_keep_apart", "her human", "a female Plains Zebra"]);
  assert.deepEqual(e[2].why_not, "it_hunts_animals_like_me");
  assert.deepEqual(e[3].why_not, "like_you_asked", "the decliner kept apart because its own human asked");
  assert.deepEqual(e[4].why_not, "my_own_choice");
  for (const x of e) assert.ok(x.what !== "rebuffed" && x.what !== "befriended");
  const text = bondDiaryPromptLines(rows, { species: "Meerkat", now: NOW })[0];
  assert.ok(text.includes(BOND_SOCIAL_RULE) && BOND_SOCIAL_RULE.includes("never anyone's fault"));
  assert.ok(!/rebuffed|reject/i.test(JSON.stringify(e)));
  // a declined reason outside the list is dropped; no social object (flags off: the read sends none) -> the row as on main
  assert.deepEqual(parseBondSocial({ declined: "hates_you" }), {});
});
