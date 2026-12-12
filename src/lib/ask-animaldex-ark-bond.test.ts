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
    row({ at: "2026-12-13T11:00:00Z", kind: "slept", role: "actor", outcome: null, reason: null, other_kind: null, source: "derived", place: "rainforest" }),
    row({ at: "2026-12-13T07:00:00Z", kind: "courting", role: "actor", outcome: "accepted", reason: null, intent: true }),
  ]);
  const entries = bondDiaryForPrompt(rows, NOW);
  assertEquals(entries[0], { when: "about 1 hour ago", what: "slept", where: "the rainforest", from: "the_ark_clock" });
  assertEquals(entries[1].why, "her_human_asked_her_to_wait");
  assertEquals(entries[1].the_other_side, "her human");
  assertEquals(entries[1].with, "a female Lion");
  assertEquals(entries[2].you_asked_for_this, true);
  const text = JSON.stringify(entries);
  for (const bad of Object.values(POISON)) assertEquals(text.includes(bad), false, bad);
  assertEquals(bondDiaryForPrompt(rows, NOW, 1).length, 1);
});
