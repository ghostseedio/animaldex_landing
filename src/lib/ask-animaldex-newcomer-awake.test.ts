import assert from "node:assert/strict";
import test from "node:test";
import {arkTalkBlockOf} from "@/lib/ask-animaldex/ark-talk-block";
import {bondAwakeAt} from "@/lib/ask-animaldex/ark-bond-sleep";
import {arkHowAmI, parseArkSelfFacts} from "@/lib/ask-animaldex/ark-chat-self";
import {ARK_NEWCOMER_AWAKE_MS, newcomerAwake} from "@/lib/ask-animaldex/ark-newcomer";

// An animal just brought aboard is awake for its first two hours (owner, 26 December 2026), in the website's own chat as in the apps'
// (supabase/functions/_shared/ark-newcomer.test.ts): the same cases, the same answers.

const MIN = 60_000;
/** A night animal that comes aboard at noon on the island's clock. */
const CAME = Date.UTC(2026, 11, 26, 12);
const ID = "33333333-3333-4333-8333-333333333333";
const KIND = "44444444-4444-4444-8444-444444444444";
const read = (over: Record<string, unknown> = {}) => ({
    ok: true, status: "alive", animal_id: ID, kind_species_profile_id: KIND, species_profile_id: KIND, activity: "nocturnal",
    words: {asleep: "Asleep"}, awake_until_ms: CAME + ARK_NEWCOMER_AWAKE_MS, ...over
});

test("a night animal that comes at noon talks for two hours, then sleeps and says when it wakes", () => {
    for (const m of [0, 1, 60, 119]) assert.equal(arkTalkBlockOf(read(), CAME + m * MIN), null, `${m} min`);
    for (const [row, ms] of [[read(), CAME + 120 * MIN], [read({awake_until_ms: undefined}), CAME], [read({awake_until_ms: "soon"}), CAME], [read(), CAME - 1]] as const) {
        const block = arkTalkBlockOf(row, ms);
        assert.equal(block?.reason, "asleep");
        assert.ok((block?.wakesInMinutes ?? 0) > 60);
    }
});

test("one whose kind sleeps the season is up too; a hurt one rests as before", () => {
    assert.equal(arkTalkBlockOf(read({season: "dormant"}), CAME), null);
    assert.equal(arkTalkBlockOf(read({season: "dormant"}), CAME + 120 * MIN)?.reason, "dormant");
    assert.equal(arkTalkBlockOf(read({status: "recovering"}), CAME)?.reason, "resting");
});

test("its orders and what it is told about itself say the same", () => {
    const since = new Date(CAME).toISOString();
    const awake = bondAwakeAt({activity: "nocturnal", animalId: ID, kindSpeciesProfileId: KIND, aboardSince: since})!;
    assert.deepEqual([0, 119, 120].map((m) => awake(CAME + m * MIN)), [true, true, false]);
    assert.equal(bondAwakeAt({activity: "nocturnal", animalId: ID, kindSpeciesProfileId: KIND})!(CAME), false);
    for (const none of [null, undefined, "", "not a time"]) assert.equal(newcomerAwake(none, CAME), false);
    const self = (season?: string) => parseArkSelfFacts({
        enabled: true, aboard: true, animal_id: ID, species: "Common Pipistrelle", kind_species_profile_id: KIND, status: "alive", aboard_since: since, ark_day: 48,
        age: {ark_days: 1, stage: "adult"}, activity: "nocturnal", place: {island: "wild", zone: "forest", kept: false},
        state: {hunger: "fed", health: "well", young_recent: 0, eggs_waiting: 0, safety: "safe_for_now", hunters_here: [], hunter_kinds_here: 0, caught_here_lately: 0, thrive: "ordinary", ...(season ? {season} : {})},
        family: {young: 0, living_young: 0}, kind: {aboard: 1, near_me: 0}, history: {entries: [], more: 0, not_recorded: []}
    })!;
    const now = new Date(CAME + 30 * MIN), later = new Date(CAME + 150 * MIN);
    assert.equal(arkHowAmI(self(), now)!.needs.rest, "awake");
    assert.equal(arkHowAmI(self(), later)!.mood, "sleepy");
    assert.notEqual(arkHowAmI(self("dormant"), now)!.mood, "sleeping_the_season");
    assert.equal(arkHowAmI(self("dormant"), later)!.mood, "sleeping_the_season");
});
