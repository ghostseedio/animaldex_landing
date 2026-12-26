// Web port of AnimalDex supabase/functions/_shared/ark-bond-digest.test.ts (node:test; written by scripts/port-orders-tests-from-app.py: assert calls and import specifiers only).
// FABLE-AWARENESS (2026-12-22): the diary's digest (ark-bond.ts bondDiaryDigest, bondDiaryTold, lifeDiaryWhat) and the self facts'
// new parts (ark-chat-self.ts: the brood, the life so far, the last life, the call's short lines). The rows are the shapes of real
// production rows of 2026-12-22 (a Great Egret, an American Crocodile, a Common Darter), ids and owners left out.
import assert from "node:assert/strict";
import test from "node:test";
import {
  aOrAn,
  BOND_BROOD_RULE,
  BOND_HEART_RULE,
  bondDiaryDigest,
  bondDiaryForPrompt,
  bondDiaryPromptLines,
  bondDiaryTold,
  bondDiaryWeight,
  bondOtherAnimal,
  lifeDiaryWhat,
  parseBondDiary,
} from "@/lib/ask-animaldex/ark-bond";
import { arkHowAmI, arkLifeForPrompt, arkSelfPromptLines, parseArkSelfFacts } from "@/lib/ask-animaldex/ark-chat-self";
import { arkRecentPromptLines, askedFacts, latelyFacts } from "@/lib/ask-animaldex/ark-self-recent";

const NOW = new Date("2026-12-22T02:00:00Z");
const at = (hoursAgo: number) => new Date(NOW.getTime() - hoursAgo * 3_600_000).toISOString();
const ev = (hoursAgo: number, kind: string, role: "actor" | "other", extra: Record<string, unknown> = {}) => ({
  at: at(hoursAgo), ark_day: 1100, role, kind, source: "recorded", ...extra,
});

test("a row is told only from the side the row gives the reader; a raw engine kind is never passed", () => {
  // A peril is the hunted animal's. The hunter's side of it is not a line (it read as the hunter's own danger).
  assert.deepEqual(lifeDiaryWhat("peril", true), "a_hunter_was_after_me");
  assert.deepEqual(lifeDiaryWhat("peril", false), null);
  assert.deepEqual(lifeDiaryWhat("peril_end", true, { peril: { outcome: "passed", helped: false } }), "the_hunter_never_came_for_me");
  assert.deepEqual(lifeDiaryWhat("peril_end", true, { peril: { outcome: "caught", helped: false } }), "the_hunter_caught_me");
  assert.deepEqual(lifeDiaryWhat("peril_end", true), null, "no outcome in the read: nothing is claimed");
  assert.deepEqual(lifeDiaryWhat("peril_end", false, { peril: { outcome: "passed", helped: false } }), null);
  // The prey's copy of a meal row, and the engine's bookkeeping, have no words.
  for (const kind of ["eaten", "witnessed", "blamed", "misjudged", "false_alarm", "extinct_wild", "crisis"]) {
    for (const role of ["actor", "other"] as const) assert.deepEqual(bondDiaryTold({ kind, role, outcome: null }), null, `${kind} ${role}`);
  }
  assert.deepEqual(bondDiaryTold({ kind: "meal", role: "other", outcome: null }), "was_caught");
  assert.deepEqual(bondDiaryTold({ kind: "meal", role: "actor", outcome: null }), "caught_food");
  assert.deepEqual(bondDiaryTold({ kind: "slept", role: "actor", outcome: null }), "slept");
  // A crocodile (the hunter) is no longer told its prey's perils, nor that it was eaten by what it ate.
  const crocodile = parseBondDiary([
    ev(11, "peril_end", "other", { other_kind: "Grey Crowned Crane", other_sex: "f" }),
    ev(13, "peril", "other", { other_kind: "Grey Crowned Crane", other_sex: "f" }),
    ev(14, "eaten", "other", { other_kind: "Axolotl", other_sex: "m" }),
    ev(15, "blamed", "other", { other_kind: "Dark Fishing Spider" }),
  ], NOW);
  assert.deepEqual(bondDiaryForPrompt(crocodile, NOW), []);
});

test("an injury the reader caused is told by the row's own cause, never as the reader's own hurt", () => {
  const rows = parseBondDiary([
    ev(20, "injured", "other", { other_kind: "Great Egret", other_sex: "f", injury: { region: "neck", perm: true, cause: "hunt", from: "escaped", band: "severe" } }),
    ev(21, "injured", "other", { other_kind: "Crested Serpent Eagle", other_sex: "f", injury: { region: "face", perm: false, cause: "fought_back", from: "meal", band: "minor" } }),
    ev(22, "injured", "actor", { other_kind: "Russian Tortoise", other_sex: "f", injury: { region: "face", perm: false, cause: "fight", from: "scuffle", band: "minor" } }),
  ], NOW);
  const [hunter, prey, own] = bondDiaryForPrompt(rows, NOW);
  assert.deepEqual(hunter.what, "i_hurt_the_prey_i_was_hunting_but_it_got_away");
  assert.deepEqual(hunter.its_hurt_part, "neck");
  assert.ok(!("hurt_where" in hunter), "the hurt part is the other animal's");
  assert.ok(!("how" in hunter), "not 'a hunter came at me and I got away'");
  assert.deepEqual(prey.what, "i_fought_back_and_hurt_the_one_hunting_me");
  assert.deepEqual(own.what, "i_got_hurt");
  assert.deepEqual(own.hurt_where, "face");
});

test("a trip's other animal is the hunter it got away from, never company", () => {
  const rows = parseBondDiary([
    ev(13, "journey", "actor", { other_kind: "American Alligator", other_sex: "f", journey: { reason: "fled", way: "air", far: "a_walk_away", on_the_way: "safe", why: "with_friend", friend: "Great Egret" } }),
    ev(11, "journey", "actor", { other_kind: "Great Egret", other_sex: "f", journey: { reason: "settle", way: "air", far: "a_walk_away", on_the_way: "safe", why: "friend", friend: "Great Egret" } }),
  ], NOW);
  const [settle, fled] = bondDiaryForPrompt(rows, NOW);
  assert.deepEqual(settle.with, "a female Great Egret");
  assert.deepEqual(fled.away_from, "a female American Alligator");
  assert.ok(!("with" in fled));
});

test("the same thing again and again is one line; what happened to the animal itself is kept first", () => {
  // The owner's Great Egret, 2026-12-22: six warnings passed on were the six newest rows.
  const gossip = Array.from({ length: 9 }, (_, i) =>
    ev(4 + i * 0.3, "gossiped", "actor", { other_kind: "Australasian Swamphen", other_sex: "m", place: "wetland", social: { source: "rumour", depth: 2, hunter_kind: "Saltwater Crocodile" } }));
  const rows = parseBondDiary([
    ...gossip,
    ev(14, "friend_lost", "actor", { other_kind: "Great Egret", other_sex: "f", social: {} }),
    ev(14.5, "peril_end", "actor", { other_kind: "American Alligator", other_sex: "f", peril: { outcome: "passed" } }),
    ev(16, "peril", "actor", { other_kind: "American Alligator", other_sex: "f" }),
    ev(30, "escaped", "actor", { other_kind: "American Alligator", other_sex: "f" }),
  ], NOW);
  const lately = latelyFacts(rows, NOW);
  assert.deepEqual(lately.map((line) => line.what), [
    "i_told_my_friend_about_a_hunter",
    "a_friend_is_gone",
    "the_hunter_never_came_for_me",
    "a_hunter_was_after_me",
    "a_hunter_came_and_i_got_away",
  ]);
  assert.deepEqual(lately[0].times, 9);
  assert.deepEqual(lately[0].first, "about 6 hours ago");
  assert.deepEqual(lately[1].tell_only_if_asked, true);
  // With room for three lines only, the chatter goes and the animal's own danger and loss stay; newest first.
  const three = bondDiaryDigest(rows, NOW, 3);
  assert.deepEqual(three.entries.map((line) => line.what), ["a_friend_is_gone", "the_hunter_never_came_for_me", "a_hunter_was_after_me"]);
  assert.deepEqual(three.more, 2);
  assert.deepEqual(bondDiaryWeight("a_friend_is_gone"), 1);
  assert.deepEqual(bondDiaryWeight("i_told_my_friend_about_a_hunter"), 3);
  assert.deepEqual(bondDiaryWeight("went_courting"), 2);
});

test("a line the read capped says or_more; the diary's rules for hearts and broods come only with their lines", () => {
  const rows = parseBondDiary([
    ev(7, "hunt_abandoned", "actor", { other_kind: "Common Bluetail", other_sex: "f", capped: true, social: { alarm: "self" } }),
    ev(8, "hunt_abandoned", "actor", { other_kind: "Common Bluetail", other_sex: "f", capped: true, social: { alarm: "self" } }),
    ev(9, "brood_stage", "actor", { brood: { from: "egg", count: 514 } }),
    ev(22, "brood_loss", "actor", { brood: { stage: "young", cause: "unsettled", count: 53 } }),
    ev(28, "brood_loss", "actor", { brood: { stage: "egg", cause: "failed", count: 868 } }),
    ev(29, "brood_loss", "actor", { brood: { stage: "egg", cause: "parent_lost", count: 3 } }),
    ev(30, "brood_loss", "actor", {}),
    ev(31, "laid", "other", { other_kind: "Common Darter", other_sex: "f", brood: { count: 862 } }),
  ], NOW);
  const entries = bondDiaryForPrompt(rows, NOW);
  assert.deepEqual(entries.map((line) => line.what), [
    "i_gave_up_my_prey_was_warned",
    "my_eggs_hatched",
    "my_young_grew_up_and_moved_on",
    "my_eggs_did_not_make_it",
    "my_partner_and_i_had_eggs",
  ]);
  assert.deepEqual(entries[0].times, 2);
  assert.deepEqual(entries[0].or_more, true);
  assert.deepEqual(entries[1].young, 514);
  assert.deepEqual(entries[3].tell_only_if_asked, true);
  assert.ok(!("tell_only_if_asked" in entries[2]), "young that grew up and left are not a loss");
  assert.deepEqual(entries[4].eggs, 862);
  const text = bondDiaryPromptLines(rows, { species: "Common Darter", now: NOW })[0];
  assert.ok(text.includes(BOND_BROOD_RULE));
  assert.ok(!(text.includes(BOND_HEART_RULE)));
  const back = parseBondDiary([
    ev(1, "revived", "actor", { back: { after: "starved" } }),
    ev(24, "starved", "actor"),
    ev(40, "meal", "other", { other_kind: "Great Blue Heron", other_sex: "m" }),
  ], NOW);
  const lines = bondDiaryForPrompt(back, NOW);
  assert.deepEqual(lines.map((line) => line.what), ["i_came_back_to_the_ark", "i_starved_and_lost_a_heart", "was_caught"]);
  assert.deepEqual(lines[0].after, "starved");
  const heart = bondDiaryPromptLines(back, { species: "Crested Serpent Eagle", now: NOW })[0];
  assert.ok(heart.includes(BOND_HEART_RULE));
  assert.ok(!(heart.includes(BOND_BROOD_RULE)));
});

// ---------------------------------------------------------------------------------------------------------------------
// The self facts

function selfRead(extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    enabled: true, aboard: true, animal_id: "58593958-0000-4000-8000-000000000001", species: "Great Egret",
    kind_species_profile_id: "4d02364b-0000-4000-8000-000000000001", status: "alive", aboard_since: "2026-11-11T20:43:20Z",
    from_photo: "2026-08-05", hearts: 1, revives: 0, activity: "any", age: { ark_days: 1048, stage: "adult" },
    place: { island: "wild", zone: "wetland", kept: false },
    state: { hunger: "not_tracked", health: "well", young_recent: 0, eggs_waiting: 0, safety: "calm", hunters_here: [], hunter_kinds_here: 0, caught_here_lately: 0, hunting_has_started: true, thrive: "ordinary" },
    family: { young: 0, living_young: 0 }, kind: { aboard: 6, near_me: 4 },
    history: { entries: [], more: 0, not_recorded: ["moves", "fights"] },
    ...extra,
  };
}

test("its live brood is part of how it is; a kind that leaves its eggs to themselves is not busy with them", () => {
  const sitting = parseArkSelfFacts(selfRead({ nest: { stage: "young", count: 2, started_with: 3, care: "nest", hold: "sit", since_days: 42.8, next_in_days: 19.2 }, season_here: "winter" }))!;
  const how = arkHowAmI(sitting, NOW)!;
  assert.deepEqual(how.needs.family, "raising_young");
  assert.deepEqual(how.mood, "busy");
  assert.deepEqual(how.because[0], "young_i_look_after:2");
  assert.deepEqual(how.needs.hunger, "no_hunger_on_record", "never 'not_tracked': a model read it as unknown and guessed");
  const [line] = arkSelfPromptLines(sitting, { mode: "self", greeting: false, asked: false, now: NOW });
  assert.ok(line.includes('"my_brood":{"young":2,"that_did_not_make_it":1,"care":"i_sit_on_the_nest","on_their_own":"in about 18 hours"}'), line);
  assert.ok(line.includes('"season_here":"winter"'));
  const dragonfly = parseArkSelfFacts(selfRead({ hearts: 0, nest: { stage: "egg", count: 954, started_with: 954, care: "none", next_in_days: 13.2 } }))!;
  const dHow = arkHowAmI(dragonfly, NOW)!;
  assert.deepEqual(dHow.needs.family, "has_eggs");
  assert.deepEqual(dHow.mood, "settled");
  const [dLine] = arkSelfPromptLines(dragonfly, { mode: "self", greeting: false, asked: false, now: NOW });
  assert.ok(dLine.includes('"hearts":0,"last_life":"alive_and_on_my_last_life'), dLine);
  assert.ok(dLine.includes('"my_brood":{"eggs":954,"care":"they_look_after_themselves","hatch":"in about 12 hours"}'), dLine);
  // An older read (no nest key): exactly the family need as before.
  assert.deepEqual(arkHowAmI(parseArkSelfFacts(selfRead())!, NOW)!.needs.family, "not_now");
});

test("a hunt that is due is told only while it is awake; resting away says what after", () => {
  const out = parseArkSelfFacts(selfRead({ hunt_due: true }))!;
  assert.ok(arkSelfPromptLines(out, { mode: "self", greeting: false, asked: false, now: NOW })[0].includes('"doing_now":"out_hunting"'));
  const asleep = parseArkSelfFacts(selfRead({ hunt_due: true, activity: "diurnal" }))!;
  assert.ok(!(arkSelfPromptLines(asleep, { mode: "self", greeting: false, asked: false, now: NOW })[0].includes("doing_now")), "02:00 on the island: a day animal sleeps");
  const resting = parseArkSelfFacts(selfRead({ status: "recovering", recover_cause: "eaten", hearts: 0, returns_at: at(-4) }))!;
  const [line] = arkSelfPromptLines(resting, { mode: "self", greeting: false, asked: false, now: NOW });
  assert.ok(line.includes('"status":"resting_away_from_the_ark","resting_after":"was_caught","back":"in about 4 hours"'), line);
  // The record may hold no cause for a death by its clock: nothing is said of it.
  const old = parseArkSelfFacts(selfRead({ status: "recovering", recover_cause: "died_old", returns_at: at(-4) }))!;
  assert.ok(!(arkSelfPromptLines(old, { mode: "self", greeting: false, asked: false, now: NOW })[0].includes("resting_after")));
  // Unless its last end was its wounds (half hearts); one before that, or one of something else since, is not why it rests now.
  const died = (id: string, days: number, extra: Record<string, unknown>) => ({ event_id: id, at: at(days * 24), what: "died_unknown", ...extra });
  const after = (life: unknown[]) => arkSelfPromptLines(parseArkSelfFacts(selfRead({ status: "recovering", recover_cause: "died_old", returns_at: at(-4), life }))!, { mode: "self", greeting: false, asked: false, now: NOW })[0];
  assert.ok(after([died("9", 1, { wounds: true }), died("5", 6, {})]).includes('"resting_after":"my_wounds"'));
  assert.ok(!after([died("9", 1, {}), died("5", 6, { wounds: true })]).includes("resting_after"));
});

test("its life so far: one line a death, one coming aboard, repeats as one line, never the meals", () => {
  const entry = (id: number, daysAgo: number, what: string, extra: Record<string, unknown> = {}) => ({ event_id: String(id), at: at(daysAgo * 24), what, ...extra });
  const heron = parseArkSelfFacts(selfRead({
    species: "Javan Pond Heron", revives: 3,
    life: [
      entry(9, 0.6, "was_caught"),
      entry(8, 0.6, "was_caught", { by: "Great Blue Heron" }),
      entry(7, 0.75, "came_back_young", { hearts_left: 1 }),
      entry(6, 1.7, "was_caught", { by: "Great Blue Heron" }),
      entry(5, 1.7, "was_caught"),
      entry(4, 4, "came_aboard"),
      entry(3, 18, "came_back_young", { hearts_left: 2 }),
      entry(2, 19, "was_caught"),
      entry(1, 40, "came_aboard"),
    ],
  }))!;
  const life = arkLifeForPrompt(heron, NOW);
  assert.deepEqual(life.map((line) => [line.what, line.by ?? null]), [
    ["was_caught", "Great Blue Heron"],
    ["came_back_young", null],
    ["was_caught", "Great Blue Heron"],
    ["came_back_young", null],
    ["was_caught", null],
    ["came_aboard", null],
  ]);
  assert.deepEqual(life[5].when, "about 40 days ago");
  // Without the read's `life` (an older read): the record's newest entries, the meals left out.
  const hunter = parseArkSelfFacts(selfRead({
    history: { entries: [entry(5, 0.1, "caught", { prey: "Fish" }), entry(4, 0.2, "caught"), entry(3, 0.3, "went_hungry"), entry(2, 3, "paired", { with: "Great Egret", same_kind: true }), entry(1, 40, "came_aboard", { from: "capture" })], more: 102, not_recorded: [] },
  }))!;
  assert.deepEqual(arkLifeForPrompt(hunter, NOW).map((line) => line.what), ["paired", "came_aboard"]);
  // Ten pairings are one line.
  const darter = parseArkSelfFacts(selfRead({ life: Array.from({ length: 10 }, (_, i) => entry(20 - i, i + 0.1, "paired", { with: "Common Darter", same_kind: true })) }))!;
  const [paired] = arkLifeForPrompt(darter, NOW);
  assert.deepEqual(paired.times, 10);
  assert.deepEqual(paired.with, "another Great Egret");
});

test("an asked turn gets the diary AND its life; a call gets the short lines", () => {
  const facts = parseArkSelfFacts(selfRead({ revives: 1, life: [{ event_id: "2", at: at(48), what: "came_back_young", hearts_left: 1 }, { event_id: "1", at: at(40 * 24), what: "came_aboard" }] }))!;
  const asked = arkSelfPromptLines(facts, { mode: "self", greeting: false, asked: true, now: NOW, bond: { needs2: false, diaryLines: ["ark_my_diary — x"] } });
  assert.deepEqual(asked.length, 3);
  assert.ok(asked[1].startsWith("ark_my_diary"));
  assert.ok(asked[2].startsWith("ark_my_life — "), asked[2]);
  assert.ok(asked[2].includes("you have come back to the Ark 1 time in all"));
  assert.ok(asked[2].includes('"what":"came_aboard","from_their_photo_of":"2026-08-05"'));
  // Not asked: no life line (it is for questions about its past).
  assert.deepEqual(arkSelfPromptLines(facts, { mode: "self", greeting: false, asked: false, now: NOW, bond: { needs2: false, diaryLines: ["ark_my_diary — x"] } }).length, 1);
  const plain = arkSelfPromptLines(facts, { mode: "self", greeting: false, asked: false, now: NOW })[0];
  const call = arkSelfPromptLines(facts, { mode: "self", greeting: false, asked: true, now: NOW, call: true, bond: { needs2: false, diaryLines: ["ark_my_diary — x"] } });
  assert.deepEqual(call.length, 1, "a call: the identity and the state only");
  assert.ok(call[0].startsWith("ark_self — you are the very Great Egret"));
  assert.ok(call[0].includes('"how_am_i"'));
  assert.ok(call[0].length < plain.length - 500, "the call's rules are the short ones");
  // What happened lately, cut short for a call.
  const diary = parseBondDiary(Array.from({ length: 8 }, (_, i) => ev(2 + i, "escaped", "actor", { other_kind: `Hunter ${String.fromCharCode(65 + i)}` })), NOW);
  const recent = { diary, injuries: null, notes: [{ at: at(3), body: "one" }, { at: at(5), body: "two" }] };
  const full = arkRecentPromptLines(recent, NOW)[0];
  const short = arkRecentPromptLines(recent, NOW, { call: true })[0];
  assert.deepEqual((full.match(/a_hunter_came_and_i_got_away/g) ?? []).length, 6);
  assert.deepEqual((short.match(/a_hunter_came_and_i_got_away/g) ?? []).length, 4);
  assert.ok(full.includes('"said":"two"') && !short.includes('"said":"two"'));
  assert.ok(short.length < full.length);
});

test("a or an by the first sound", () => {
  assert.deepEqual(["Eurasian Coot", "European Perch", "Unicornfish", "Ural Owl", "One-spot Damsel"].map(aOrAn), ["a", "a", "a", "a", "a"]);
  assert.deepEqual(["American Alligator", "Emerald Tree Boa", "Ibis", "Osprey", "Urchin", "Elk"].map(aOrAn), ["an", "an", "an", "an", "an", "an"]);
  assert.deepEqual(bondOtherAnimal({ otherKind: "Eurasian Coot", otherSex: null }), "a Eurasian Coot");
});

test("what they asked it to do lately and what came of it is part of what it stays true to", () => {
  const order = (hoursAgo: number, act: string, decision: string, outcome: string | null, extra: Record<string, unknown> = {}) => ({
    act, decision, reasons: [], outcome, settleReason: null, claimChecked: null, createdAt: at(hoursAgo), ...extra,
  });
  const orders = [
    order(1, "go.cover", "accept", null),
    order(5, "flee", "accept", "done"),
    order(9, "fight", "refuse", null, { reasons: ["judged_dangerous"] }),
    order(20, "spin", "accept", "partial", { settleReason: "dizzy" }),
    order(60, "stay", "accept", "done"),
    order(2, "DROP TABLE", "accept", "done"),
  ];
  assert.deepEqual(askedFacts(orders, NOW, 10), [
    { when: "about 1 hour ago", you_asked: "go cover", what_came_of_it: "said_yes_and_it_is_not_finished_yet" },
    { when: "about 5 hours ago", you_asked: "flee", what_came_of_it: "did_what_you_asked" },
    { when: "about 9 hours ago", you_asked: "fight", what_came_of_it: "refused_harm" },
    { when: "about 20 hours ago", you_asked: "spin", what_came_of_it: "gave_up_dizzy" },
  ]);
  assert.deepEqual(askedFacts(orders, NOW).length, 3);
  const [line] = arkRecentPromptLines({ diary: [], injuries: null, notes: [], orders }, NOW);
  assert.ok(line.includes('"they_asked_me":[{"when":"about 1 hour ago","you_asked":"go cover"'), line);
  assert.deepEqual(arkRecentPromptLines({ diary: [], injuries: null, notes: [], orders: [] }, NOW), []);
});

test("a meal of eggs is told as eggs; only the read's own word counts, and only on a meal", () => {
  const row = { at: "2026-12-24T01:00:00Z", role: "actor", kind: "meal", source: "recorded" };
  const what = (over: Record<string, unknown>) => parseBondDiary([{ ...row, ...over }]).map((r) => [r.ate, bondDiaryTold(r)]);
  assert.deepEqual(what({ ate: "eggs" }), [["eggs", "found_eggs_and_ate"]]);
  assert.deepEqual(what({}), [[undefined, "caught_food"]]);
  assert.deepEqual(what({ ate: "someone" }), [[undefined, "caught_food"]]);
  assert.deepEqual(what({ kind: "escaped", ate: "eggs" })[0][0], undefined);
  assert.deepEqual(bondDiaryWeight("found_eggs_and_ate"), bondDiaryWeight("caught_food"));
});

test("half hearts: the diary says its wounds took the heart, and that it came back from them; any other end keeps its words", () => {
  // (voyage_animal_diary_v1 hands on the row's `reason`, and since AnimalDex migration 20270298999600 what a comeback was from.)
  const rows = parseBondDiary([
    ev(2, "revived", "actor", { back: { after: "my_wounds" } }),
    ev(20, "death_old", "actor", { reason: "wounds" }),
    ev(22, "death_old", "actor"),
    ev(23, "starved", "actor", { reason: "wounds" }),
  ], NOW);
  const told = bondDiaryForPrompt(rows, NOW);
  assert.deepEqual(told.map((row) => [row.what, row.after]).sort(), [
    ["i_came_back_to_the_ark", "my_wounds"], ["i_grew_too_weak_and_lost_a_heart", undefined],
    ["i_grew_too_weak_from_my_wounds_and_lost_a_heart", undefined], ["i_starved_and_lost_a_heart", undefined],
  ]);
  // The rule for its own past ends (only when they ask, gently) goes with it.
  const wounds = parseBondDiary([ev(20, "death_old", "actor", { reason: "wounds" })], NOW);
  assert.ok(bondDiaryPromptLines(wounds, { species: "Red Fox", now: NOW })[0].includes(BOND_HEART_RULE));
});
