// Ported verbatim from the apps' supabase/functions/_shared/ark-bond.test.ts (bond-chat lane; paths only).
import nodeAssert from "node:assert/strict";
import test from "node:test";
const assert = (value: unknown, message?: string) => nodeAssert.ok(value, message);
const assertEquals = (actual: unknown, expected: unknown, message?: string) => nodeAssert.deepStrictEqual(actual, expected, message);
import {
  BOND_FLAGS_OFF,
  BOND_REASONS,
  bondAnyOn,
  bondDiaryForPrompt,
  bondDiaryWhat,
  bondGuardOn,
  bondOtherAnimal,
  bondReasonFact,
  type BondDiaryRow,
  decodeBondFlags,
  loadBondFlags,
  otherHuman,
  parseBondDiary,
  resetBondFlagCache,
  safeLabel,
} from "@/lib/ask-animaldex/ark-bond";

const NOW = new Date("2026-12-13T12:00:00Z");

/// Real-looking ids and usernames that must never reach a prompt (the anonymity test's poison).
export const POISON = {
  userId: "6f1c2a9e-3b7d-4e21-9c55-0a8b7d4e2f13",
  otherUserId: "d2b8e4f0-71aa-4c3e-8f02-5b9e6c1a7d44",
  otherAnimalId: "9a0e7c55-2f1b-4b8d-a3c6-1e4f8d2b6c90",
  username: "@lion_queen_92",
  handle: "wildmike",
  ownerName: "Sarah Whitfield",
};

function row(extra: Record<string, unknown>): Record<string, unknown> {
  return {
    at: "2026-12-13T09:00:00Z",
    ark_day: 412,
    role: "actor",
    kind: "courting",
    outcome: "declined",
    reason: "owner_wish",
    override: false,
    other_kind: "Lion",
    other_sex: "female",
    place: "river_lake",
    source: "recorded",
    ...extra,
  };
}

test("flags: only true is on; the guard follows any Bond switch", () => {
  assertEquals(decodeBondFlags(null), BOND_FLAGS_OFF);
  assertEquals(decodeBondFlags({ bond_diary: "true", bond_push: 1 }), BOND_FLAGS_OFF);
  const diary = decodeBondFlags({ bond_diary: true, other: true });
  assert(diary.bond_diary);
  assertEquals(bondAnyOn(BOND_FLAGS_OFF), false);
  assertEquals(bondGuardOn(BOND_FLAGS_OFF), false);
  assert(bondGuardOn(diary), "guard runs whenever another bond switch is on");
  assert(bondGuardOn(decodeBondFlags({ bond_guard: true })));
});

test("flags: one cached read a minute; an error reads all off", async () => {
  resetBondFlagCache();
  let calls = 0;
  const admin = { rpc: (_fn: string) => { calls++; return Promise.resolve({ data: { bond_diary: true }, error: null }); } };
  assert((await loadBondFlags(admin, 1000)).bond_diary);
  await loadBondFlags(admin, 30_000);
  assertEquals(calls, 1);
  resetBondFlagCache();
  const broken = { rpc: () => Promise.resolve({ data: null, error: { message: "no function" } }) };
  assertEquals(await loadBondFlags(broken, 1000), BOND_FLAGS_OFF);
  resetBondFlagCache();
  const throws = { rpc: () => Promise.reject(new Error("down")) };
  assertEquals(await loadBondFlags(throws, 1000), BOND_FLAGS_OFF);
  resetBondFlagCache();
});

test("safeLabel refuses ids, handles, links and user-ish strings", () => {
  assertEquals(safeLabel("Gray Wolf"), "Gray Wolf");
  assertEquals(safeLabel("Père David's Deer"), "Père David's Deer");
  for (const bad of [POISON.userId, POISON.username, "user_4821", "https://x.com/a", "wolf 12345", "", "x".repeat(80), 42]) {
    assertEquals(safeLabel(bad), null, String(bad));
  }
});

test("parse: whitelisted fields only, newest first, bad rows dropped", () => {
  const rows = parseBondDiary([
    row({ at: "2026-12-13T08:00:00Z", other_animal_id: POISON.otherAnimalId, owner: POISON.username, user_id: POISON.otherUserId }),
    row({ at: "2026-12-13T10:00:00Z", kind: "escaped", reason: "hidden", outcome: null, other_kind: "Lion", other_sex: "male" }),
    { at: "nope", kind: "courting", role: "actor" },
    row({ role: "watcher" }),
    row({ kind: "Courting!" }),
    "junk",
  ]);
  assertEquals(rows.length, 2);
  assertEquals(rows[0].kind, "escaped");
  assertEquals(JSON.stringify(rows).includes(POISON.otherAnimalId), false);
  assertEquals(JSON.stringify(rows).includes(POISON.username), false);
  assertEquals(JSON.stringify(rows).includes(POISON.otherUserId), false);
  // A poisoned label is dropped, not passed on.
  const poisoned = parseBondDiary([row({ other_kind: POISON.username, place: POISON.userId })]);
  assertEquals(poisoned[0].otherKind, null);
  assertEquals(poisoned[0].place, null);
  // {rows: [...]} is read too; an unknown reason or outcome reads as none.
  const wrapped = parseBondDiary({ rows: [row({ reason: "because", outcome: "maybe" })] });
  assertEquals(wrapped[0].reason, null);
  assertEquals(wrapped[0].outcome, null);
});

test("reasons: every engine reason has a fact from both sides", () => {
  for (const reason of BOND_REASONS) {
    for (const role of ["actor", "other"] as const) {
      for (const kind of ["courting", "escaped", "turned_away", "intent_void"]) {
        const fact = bondReasonFact({ kind, role, outcome: "declined", reason, otherSex: "female", override: false });
        assert(fact && /^[a-z_]+$/.test(fact), `${reason}/${role}/${kind}: ${fact}`);
      }
    }
  }
  assertEquals(bondReasonFact({ kind: "courting", role: "actor", outcome: null, reason: null, otherSex: null, override: false }), null);
});

test("reasons: told from the reader's side (addendum §3 table)", () => {
  const fact = (role: "actor" | "other", reason: BondDiaryRow["reason"], extra: Partial<BondDiaryRow> = {}) =>
    bondReasonFact({ kind: "courting", role, outcome: "declined", reason, otherSex: "female", override: false, ...extra });
  // The seeker: her human asked her to wait. The decliner: like you asked (loyalty, never sacrifice).
  assertEquals(fact("actor", "owner_wish"), "her_human_asked_her_to_wait");
  assertEquals(fact("other", "owner_wish"), "i_said_not_now_like_you_asked");
  assertEquals(fact("actor", "owner_wish", { otherSex: "male" }), "his_human_asked_him_to_wait");
  assertEquals(fact("actor", "owner_wish", { otherSex: null }), "their_human_asked_them_to_wait");
  assertEquals(fact("actor", "rival"), "a_stronger_rival_got_there_first");
  assertEquals(fact("actor", "out_of_season"), "it_was_not_the_season");
  assertEquals(fact("other", "has_mate"), "i_already_have_my_mate");
  assertEquals(fact("actor", "own_choice"), "she_was_not_interested");
  assertEquals(fact("actor", "own_choice", { outcome: "accepted" }), "she_said_yes");
  // Rule W: the animal's own spirit, never defiance.
  assertEquals(fact("other", "own_choice", { override: true }), "followed_my_own_heart_this_time");
  assertEquals(fact("actor", "owner_wish", { override: true }), "she_followed_her_own_heart_this_time");
  // Hide and flee.
  assertEquals(bondReasonFact({ kind: "escaped", role: "actor", outcome: null, reason: "hidden", otherSex: "male", override: false }), "i_stayed_hidden_like_you_asked");
  assertEquals(bondReasonFact({ kind: "escaped", role: "other", outcome: null, reason: "hidden", otherSex: "female", override: false }), "it_was_hidden_and_i_lost_its_scent");
  // Groups.
  assertEquals(bondReasonFact({ kind: "turned_away", role: "other", outcome: null, reason: "owner_wish", otherSex: null, override: false }), "we_kept_together_like_you_asked");
  assertEquals(bondReasonFact({ kind: "turned_away", role: "actor", outcome: null, reason: "full", otherSex: null, override: false }), "there_was_no_room");
});

test("what: the kind turned around for the other side", () => {
  assertEquals(bondDiaryWhat({ kind: "courting", role: "actor", outcome: null }), "went_courting");
  assertEquals(bondDiaryWhat({ kind: "courting", role: "other", outcome: null }), "was_courted");
  assertEquals(bondDiaryWhat({ kind: "escaped", role: "other", outcome: null }), "hunted_but_it_got_away");
  assertEquals(bondDiaryWhat({ kind: "slept", role: "actor", outcome: null }), "slept");
  assertEquals(otherHuman("female"), "her human");
  assertEquals(otherHuman(null), "their human");
  assertEquals(bondOtherAnimal({ otherKind: "Lion", otherSex: "female" }), "a female Lion");
  assertEquals(bondOtherAnimal({ otherKind: "Elk", otherSex: null }), "an Elk");
  assertEquals(bondOtherAnimal({ otherKind: null, otherSex: "male" }), null);
});

test("diary for the prompt: facts only, no ids, the other side's owner only as her human", () => {
  const rows = parseBondDiary([
    row({ at: "2026-12-13T09:00:00Z", other_animal_id: POISON.otherAnimalId, other_owner: POISON.ownerName }),
    { kind: "place", place: "rainforest", island: "wild", activity: "nocturnal", source: "derived" },
    row({ at: "2026-12-13T07:00:00Z", kind: "courting", role: "actor", outcome: "accepted", reason: null, intent: true }),
  ], NOW);
  const entries = bondDiaryForPrompt(rows, NOW);
  assertEquals(entries[0], { when: "within the last hour", what: "where_i_live_now", where: "the rainforest", island: "the wild island", from: "the_ark_clock" });
  assertEquals(rows[0].activity, "nocturnal");
  // Without `now` the time-less place row cannot be placed, so it is dropped.
  assertEquals(parseBondDiary([{ kind: "place", place: "rainforest", source: "derived" }]).length, 0);
  assertEquals(entries[1].why, "her_human_asked_her_to_wait");
  assertEquals(entries[1].the_other_side, "her human");
  assertEquals(entries[1].with, "a female Lion");
  assertEquals(entries[2].you_asked_for_this, true);
  const text = JSON.stringify(entries);
  for (const bad of Object.values(POISON)) assertEquals(text.includes(bad), false, bad);
  assertEquals(bondDiaryForPrompt(rows, NOW, 1).length, 1);
});

// ---------------------------------------------------------------------------------------------------------------------
// Step 2: needs v2, loneliness, the diary line

import {
  BOND_DIARY_RULES,
  BOND_FEELINGS_RULE,
  bondDiaryPromptLines,
  bondNeedsForPrompt,
  loadBondDiary,
  parseBondSelfExtras,
} from "@/lib/ask-animaldex/ark-bond";

test("needs v2: parsed from needs2, state.needs2 or needs; absent reads as none", () => {
  assertEquals(parseBondSelfExtras({ enabled: true }), null);
  assertEquals(parseBondSelfExtras({ needs2: { social: "alone_of_kind", energy: "tired" } })?.needs2, { social: "alone_of_kind", energy: "tired" });
  assertEquals(parseBondSelfExtras({ state: { needs2: { energy: "spent" } } })?.needs2, { social: null, energy: "spent" });
  assertEquals(parseBondSelfExtras({ needs: { social: "lonely" } }), null, "unknown values are dropped");
  assertEquals(parseBondSelfExtras({ bond_traits: { predator: true, sociality: "group" } })?.traits, {
    predator: true,
    breedsInPairs: null,
    sociality: "group",
    nests: null,
  });
});

test("loneliness: only with a real way out on the Ark, and the way out always goes with it", () => {
  assertEquals(bondNeedsForPrompt(null, { aboard: 3, nearMe: 0 }), {});
  assertEquals(bondNeedsForPrompt({ social: "alone_of_kind", energy: "fresh" }, { aboard: 3, nearMe: 0 }), {
    energy: "fresh",
    social: "alone_of_kind",
    lonely_for_my_kind_ok: true,
    way_out: "others_of_my_kind_live_elsewhere_on_the_ark",
  });
  // The only one of its kind aboard: no way out the engine can deliver, so no loneliness.
  assertEquals(bondNeedsForPrompt({ social: "alone_of_kind", energy: null }, { aboard: 1, nearMe: 0 }), {
    social: "alone_of_kind",
    lonely_for_my_kind_ok: false,
  });
  assertEquals(bondNeedsForPrompt({ social: "with_kin", energy: "tired" }, { aboard: 3, nearMe: 2 }), { energy: "tired", social: "with_kin" });
  // The rule: Ark company only, never about the player.
  assert(BOND_FEELINGS_RULE.includes("only about company on the Ark"));
  assert(BOND_FEELINGS_RULE.includes("never that they left you"));
  assert(BOND_FEELINGS_RULE.includes("way_out"));
});

test("diary line: the rules 1-7, her/his/their human only, thin lists say so", () => {
  assertEquals(BOND_DIARY_RULES.length, 7);
  const [line] = bondDiaryPromptLines(parseBondDiary([row({})]), { species: "Lion", now: NOW });
  assert(line.startsWith("ark_my_diary — "));
  assert(line.includes('"her human"'));
  assert(line.includes("don't remember much else"));
  assert(line.includes("found a partner"));
  const [empty] = bondDiaryPromptLines([], { species: "Lion", now: NOW });
  assert(empty.includes('"entries":[]'));
  // (FABLE-AWARENESS: fifteen different lines; the same line fifteen times is one line, see ask-animaldex-ark-bond-digest.test.ts.)
  const many = parseBondDiary(Array.from({ length: 15 }, (_, i) => row({ at: `2026-12-13T0${i % 10}:${10 + i}:00Z`, other_kind: `Lion ${String.fromCharCode(65 + i)}` })));
  assert(bondDiaryPromptLines(many, { species: "Lion", now: NOW })[0].includes('"more_not_shown":3'));
});

test("diary read: the CONTRACT's arguments; null on error so the caller keeps ark_my_history", async () => {
  let seen: Record<string, unknown> = {};
  const ok = { rpc: (fn: string, args: Record<string, unknown>) => { seen = { fn, ...args }; return Promise.resolve({ data: [row({})], error: null }); } };
  const rows = await loadBondDiary(ok, { userId: POISON.userId, captureId: "c0ffee00-0000-4000-8000-000000000001", now: NOW });
  assertEquals(rows?.length, 1);
  assertEquals(seen.fn, "voyage_animal_diary_v1");
  assertEquals(seen.p_since, "2026-12-12T12:00:00.000Z");
  const failed = { rpc: () => Promise.resolve({ data: null, error: { message: "function does not exist" } }) };
  assertEquals(await loadBondDiary(failed, { userId: "u", captureId: "c", now: NOW }), null);
});

test("self facts: bond_needs_v2 tries v2 first, falls back to v1; off reads v1 only", async () => {
  const { loadArkSelfFacts } = await import("@/lib/ask-animaldex/ark-chat-self");
  const calls: string[] = [];
  const admin = (v2ok: boolean) => ({
    rpc: (fn: string) => {
      calls.push(fn);
      if (fn === "voyage_chat_self_facts_v2" && !v2ok) return Promise.resolve({ data: null, error: { message: "missing" } });
      return Promise.resolve({ data: { enabled: true, aboard: false }, error: null });
    },
  });
  await loadArkSelfFacts(admin(true), { userId: "u", captureId: "c" });
  assertEquals(calls, ["voyage_chat_self_facts_v1"]);
  calls.length = 0;
  await loadArkSelfFacts(admin(false), { userId: "u", captureId: "c", v2: true });
  assertEquals(calls, ["voyage_chat_self_facts_v2", "voyage_chat_self_facts_v1"]);
  calls.length = 0;
  await loadArkSelfFacts(admin(true), { userId: "u", captureId: "c", v2: true });
  assertEquals(calls, ["voyage_chat_self_facts_v2"]);
});

test("sleep lines: derived bouts from the awake rule, newest first, ongoing marked", async () => {
  const { bondSleepRows, bondDiaryWithSleep } = await import("@/lib/ask-animaldex/ark-bond");
  // Asleep 00:00-06:00 and 14:00-14:30 (too short) UTC, and again from 11:00 to now (12:00).
  const awake = (ms: number) => {
    const h = new Date(ms).getUTCHours() + new Date(ms).getUTCMinutes() / 60;
    return !(h < 6 || (h >= 14 && h < 14.5) || h >= 11 && h < 12.01);
  };
  const rows = bondSleepRows(awake, NOW);
  assertEquals(rows.map((r) => [r.at, r.until]), [
    ["2026-12-13T11:00:00.000Z", null],
    ["2026-12-13T00:00:00.000Z", "2026-12-13T06:00:00.000Z"],
  ]);
  const entries = bondDiaryForPrompt(rows, NOW);
  assertEquals(entries[0], { when: "about 1 hour ago", what: "slept", still_asleep: true, from: "the_ark_clock" });
  assertEquals(entries[1], { when: "about 12 hours ago", what: "slept", woke: "about 6 hours ago", from: "the_ark_clock" });
  const merged = bondDiaryWithSleep(parseBondDiary([row({ at: "2026-12-13T08:00:00Z" })]), rows);
  assertEquals(merged.map((r) => r.kind), ["slept", "courting", "slept"]);
});

test("sleep: the positions' rule; unknown activity is never guessed", async () => {
  const { bondAwakeAt } = await import("@/lib/ask-animaldex/ark-bond-sleep");
  assertEquals(bondAwakeAt({ activity: null, animalId: "a", kindSpeciesProfileId: null }), null);
  const diurnal = bondAwakeAt({ activity: "diurnal", animalId: "a", kindSpeciesProfileId: null })!;
  assertEquals(diurnal(Date.parse("2026-12-13T12:00:00Z")), true);
  assertEquals(diurnal(Date.parse("2026-12-13T00:00:00Z")), false);
  const nocturnal = bondAwakeAt({ activity: "nocturnal", animalId: "a", kindSpeciesProfileId: null })!;
  assertEquals(nocturnal(Date.parse("2026-12-13T00:00:00Z")), true);
});
