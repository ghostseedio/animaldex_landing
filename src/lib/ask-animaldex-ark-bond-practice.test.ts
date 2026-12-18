// Web port of AnimalDex supabase/functions/_shared/ark-bond-practice.test.ts (node:test; written by scripts/port-orders-tests-from-app.py: assert calls and import specifiers only).
// B-TRIAL (2026-12-18): the diary's one practice line (ark-bond.ts parseBondPractice / bondDiaryForPrompt / rule 8 /
// loadBondDiary; SQL: voyage_animal_practice_v1, 20270207200000_step_skill_sources). Pure tests, no network.
//
// The honesty rule: the line is told only when the animal's practice is at least a quarter of what the engine's cap allows,
// and "a quarter of the cap" is the engine's own fraction (skill-growth.ts stepBoost = cap x gap x (1 - exp(-e / eRef))), so the
// SQL thresholds are pinned here against the real stepBoost, not against a copy of its formula.
import assert from "node:assert/strict";
import test from "node:test";
import {
  BOND_DIARY_RULES,
  BOND_PRACTICE_RULE,
  bondDiaryForPrompt,
  bondDiaryPromptLines,
  bondDiaryWhat,
  type BondDiaryRow,
  loadBondDiary,
  parseBondDiary,
  parseBondPractice,
} from "@/lib/ask-animaldex/ark-bond";

const NOW = new Date("2026-12-18T12:00:00Z");
const CARD = "c0ffee00-0000-4000-8000-000000000001";
const USER = "6f1c2a9e-3b7d-4e21-9c55-0a8b7d4e2f13";

/// What voyage_animal_practice_v1 answers (probe step_trials.test.sql pins this exact shape).
const practiceRow = (extra: Record<string, unknown> = {}) => ({
  kind: "practice",
  role: "actor",
  source: "derived",
  better_at: ["slipping_away_from_predators", "finding_food"],
  how_much: "a_little",
  ...extra,
});
const eventRow = (extra: Record<string, unknown> = {}) => ({
  at: "2026-12-18T09:00:00Z",
  ark_day: 412,
  role: "actor",
  kind: "joined_group",
  outcome: null,
  reason: null,
  override: false,
  other_kind: "Lion",
  source: "recorded",
  ...extra,
});

test("parse: one derived practice row, only the documented keys, no number or id copied", () => {
  const rows = parseBondPractice(
    [practiceRow({ xp: 4.2, share: 0.5, user_id: USER, capture_id: CARD, steps: ["a secret step"], better_at: ["finding_food", "going_after_prey", "invented_key", 7] })],
    NOW,
  );
  assert.deepEqual(rows.length, 1);
  assert.deepEqual(rows[0].kind, "practice");
  assert.deepEqual(rows[0].role, "actor");
  assert.deepEqual(rows[0].source, "derived");
  assert.deepEqual(rows[0].at, NOW.toISOString());
  // The engine's own order of keys, unknown keys dropped.
  assert.deepEqual(rows[0].practice, { betterAt: ["finding_food", "going_after_prey"], howMuch: "a_little" });
  const text = JSON.stringify(bondDiaryForPrompt(rows, NOW));
  for (const bad of ["4.2", "0.5", USER, CARD, "secret", "invented_key", "xp"]) assert.deepEqual(text.includes(bad), false, bad);
});

test("parse: nothing it does not know is a row (empty, wrong kind, no known better_at, not derived, not an array)", () => {
  assert.deepEqual(parseBondPractice([], NOW), []);
  assert.deepEqual(parseBondPractice(null, NOW), []);
  assert.deepEqual(parseBondPractice({ kind: "practice" }, NOW), []);
  assert.deepEqual(parseBondPractice([practiceRow({ kind: "slept" })], NOW), []);
  assert.deepEqual(parseBondPractice([practiceRow({ source: "recorded" })], NOW), []);
  assert.deepEqual(parseBondPractice([practiceRow({ better_at: ["invented_key"] })], NOW), []);
  assert.deepEqual(parseBondPractice([practiceRow({ better_at: "finding_food" })], NOW), []);
  assert.deepEqual(parseBondPractice([42, null, "x"], NOW), []);
  // At most one line, whatever the read sends.
  assert.deepEqual(parseBondPractice([practiceRow(), practiceRow({ how_much: "clearly" })], NOW).length, 1);
  // A size it does not know is the small one: never louder than the read said.
  assert.deepEqual(parseBondPractice([practiceRow({ how_much: "enormously" })], NOW)[0].practice?.howMuch, "a_little");
  assert.deepEqual(parseBondPractice([practiceRow({ how_much: "clearly" })], NOW)[0].practice?.howMuch, "clearly");
});

test("prompt entry: a fact key, what it helps, a size word; no 'when', no number, no 'from'", () => {
  const [row] = parseBondPractice([practiceRow({ better_at: ["slipping_away_from_predators", "finding_food", "going_after_prey"], how_much: "clearly" })], NOW);
  assert.deepEqual(bondDiaryWhat(row), "my_practice_is_paying_off");
  assert.deepEqual(bondDiaryForPrompt([row], NOW), [{
    what: "my_practice_is_paying_off",
    better_at: ["slipping_away_from_predators", "finding_food", "going_after_prey"],
    how_much: "clearly",
  }]);
  // A practice row with no practice data (cannot come from the parser) is just its kind: nothing invented.
  const bare = { ...row, practice: undefined } as BondDiaryRow;
  assert.deepEqual(bondDiaryForPrompt([bare], NOW)[0].what, "my_practice_is_paying_off");
  assert.deepEqual("better_at" in bondDiaryForPrompt([bare], NOW)[0], false);
});

test("rule 8 comes only with the practice line: every other turn's rules and line are exactly as before", () => {
  const events = parseBondDiary([eventRow()], NOW);
  const [plain] = bondDiaryPromptLines(events, { species: "Lion", now: NOW });
  assert.ok(plain.endsWith(BOND_DIARY_RULES.join("\n")), "the rules end the line, as before");
  assert.deepEqual(plain.includes("8. A line"), false);
  assert.deepEqual(plain.includes("my_practice_is_paying_off"), false);
  assert.deepEqual(BOND_DIARY_RULES.length, 7, "the seven rules are untouched");

  const [withPractice] = bondDiaryPromptLines([...parseBondPractice([practiceRow()], NOW), ...events], { species: "Lion", now: NOW });
  assert.ok(withPractice.endsWith(`${BOND_DIARY_RULES.join("\n")}\n${BOND_PRACTICE_RULE}`));
  assert.ok(withPractice.includes('"what":"my_practice_is_paying_off"'));
  // The rule keeps it small, honest and pressure-free.
  for (const must of ["never a number", "never a lot", "never ask for another step or trial", "never mention a streak", "never what the steps or trials were"]) {
    assert.ok(BOND_PRACTICE_RULE.includes(must), must);
  }
  assert.deepEqual(/\bPower\b/.test(BOND_PRACTICE_RULE), false, "app words: Lesson, never Power");
  // Cut by the prompt budget (limit 1, an event first): the line is not shown, so the rule is not either.
  const [cut] = bondDiaryPromptLines([...events, ...parseBondPractice([practiceRow()], new Date(NOW.getTime() - 3_600_000))], { species: "Lion", now: NOW, limit: 1 });
  assert.deepEqual(cut.includes("8. A line"), false);
});

// ---------------------------------------------------------------------------------------------------------------------
// loadBondDiary: the practice read can only ADD its one row.

type Call = { fn: string; args: Record<string, unknown> };
function admin(answers: Record<string, { data?: unknown; error?: { message: string } | null; throws?: boolean }>, calls: Call[] = []) {
  return {
    calls,
    rpc: (fn: string, args: Record<string, unknown>) => {
      calls.push({ fn, args });
      const a = answers[fn];
      if (!a) return Promise.resolve({ data: null, error: { message: "function does not exist" } });
      if (a.throws) return Promise.reject(new Error("network"));
      return Promise.resolve({ data: a.data ?? null, error: a.error ?? null });
    },
  };
}
const READ = { userId: USER, captureId: CARD, now: NOW };

test("loadBondDiary: the practice row is added to the diary rows; both reads get the card's arguments", async () => {
  const a = admin({ voyage_animal_diary_v1: { data: [eventRow()] }, voyage_animal_practice_v1: { data: [practiceRow()] } });
  const rows = await loadBondDiary(a, READ);
  assert.deepEqual(rows?.map((r) => r.kind).sort(), ["joined_group", "practice"]);
  assert.deepEqual(rows?.find((r) => r.kind === "practice")?.practice?.betterAt, ["slipping_away_from_predators", "finding_food"]);
  assert.deepEqual(a.calls.map((c) => c.fn).sort(), ["voyage_animal_diary_v1", "voyage_animal_practice_v1"]);
  assert.deepEqual(a.calls.find((c) => c.fn === "voyage_animal_practice_v1")?.args, { p_user: USER, p_capture: CARD });
  // Newest first: the practice row is "now", the event is hours old.
  assert.deepEqual(rows?.[0].kind, "practice");
});

test("loadBondDiary: switch off ([]), a missing migration (error) or a thrown read leave the diary exactly as the diary read gave it", async () => {
  const baseline = await loadBondDiary(admin({ voyage_animal_diary_v1: { data: [eventRow()] } }), READ);
  assert.deepEqual(baseline?.length, 1);
  const off = await loadBondDiary(admin({ voyage_animal_diary_v1: { data: [eventRow()] }, voyage_animal_practice_v1: { data: [] } }), READ);
  assert.deepEqual(off, baseline);
  const missing = await loadBondDiary(admin({ voyage_animal_diary_v1: { data: [eventRow()] }, voyage_animal_practice_v1: { error: { message: "function does not exist" } } }), READ);
  assert.deepEqual(missing, baseline);
  const thrown = await loadBondDiary(admin({ voyage_animal_diary_v1: { data: [eventRow()] }, voyage_animal_practice_v1: { throws: true } }), READ);
  assert.deepEqual(thrown, baseline);
  const garbage = await loadBondDiary(admin({ voyage_animal_diary_v1: { data: [eventRow()] }, voyage_animal_practice_v1: { data: [{ kind: "courting" }, 7, "x"] } }), READ);
  assert.deepEqual(garbage, baseline);
  // The prompt is byte-identical in every one of those cases.
  const line = (rows: BondDiaryRow[] | null) => bondDiaryPromptLines(rows ?? [], { species: "Lion", now: NOW })[0];
  assert.deepEqual(line(off), line(baseline));
  assert.deepEqual(line(thrown), line(baseline));
});

test("loadBondDiary: a failed diary read is still null (the caller keeps ark_my_history), practice or not", async () => {
  const failed = await loadBondDiary(admin({ voyage_animal_diary_v1: { error: { message: "boom" } }, voyage_animal_practice_v1: { data: [practiceRow()] } }), READ);
  assert.deepEqual(failed, null);
  const thrown = await loadBondDiary(admin({ voyage_animal_diary_v1: { throws: true }, voyage_animal_practice_v1: { data: [practiceRow()] } }), READ);
  assert.deepEqual(thrown, null);
});

