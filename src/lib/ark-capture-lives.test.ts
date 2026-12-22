import assert from "node:assert/strict";
import {readdirSync, readFileSync} from "node:fs";
import path from "node:path";
import test from "node:test";
import {
    ARK_LIFE_WORDS_EN,
    arkAgeText,
    arkAgeUnit,
    arkAnimalGoneBody,
    arkChatLocked,
    arkDeathKind,
    arkLifeTag,
    arkLifeWords,
    arkLiteHref,
    arkMessageKind,
    arkRecatchNote,
    arkRecatchReason,
    arkReviveCharge,
    arkReviveCode,
    arkRevivedNote,
    arkStatChips,
    createArkLivesStore,
    decodeArkCaptureLife,
    decodeArkCaptureLives,
    decodeArkStoryMeta,
    isAnimalGoneResponse,
    isMissingArkLivesFunction,
    type ArkCaptureLife
} from "./ark-capture-lives";
import {ARK_CHAT_DEATH_LOCK_FLAG, arkTurnRefused} from "./ark-chat-death-lock";
import {WEB_FEATURE_FLAGS} from "./app-feature-flags";
import {parseAskAnimalMessages} from "./ask-animaldex/animal-messages";
import {createAskMessage, loadAskThreads, saveAskThreads} from "./ask-animaldex/thread";

const CAP = "00000000-0000-4000-8000-000000000001";
const CAP2 = "00000000-0000-4000-8000-000000000002";
const ANIMAL = "00000000-0000-4000-8000-0000000000aa";
const SPECIES = "59f1a1a9-cf08-4418-9baf-b20ddd00ceb3";
const NOW = Date.parse("2026-12-08T12:00:00Z");

/**
 * One `ark_capture_lives_v1` row exactly as production answers it (AnimalDex 20270119100000: 22 columns, in order).
 */
function row(over: Record<string, unknown> = {}): Record<string, unknown> {
    return {
        capture_id: CAP,
        animal_id: ANIMAL,
        status: "alive",
        hearts: 2,
        hearts_max: 3,
        ark_day_age: 14,
        died_at: null,
        death_kind: null,
        killer_species_profile_id: null,
        killer_species_name: null,
        revivable_by_heart: false,
        revive_heart_cost_credits: 5,
        recatch_eligible: false,
        recatch_reason_if_not: "not_gone",
        revived_at: null,
        revived_by: null,
        revived_by_capture_id: null,
        revived_by_captured_at: null,
        recover_cause: null,
        returns_at: null,
        species_profile_id: SPECIES,
        sort_at: "2026-11-20T09:00:00+00:00",
        ...over
    };
}

const GONE = {
    status: "gone",
    hearts: 0,
    ark_day_age: 412,
    died_at: "2026-12-06T12:00:00+00:00",
    death_kind: "eaten",
    killer_species_profile_id: "00000000-0000-4000-8000-0000000000bb",
    killer_species_name: "Lion",
    revivable_by_heart: true,
    recatch_eligible: true,
    recatch_reason_if_not: null
};

function life(over: Record<string, unknown> = {}): ArkCaptureLife {
    const decoded = decodeArkCaptureLife(row(over));
    assert.ok(decoded);
    return decoded;
}

test("decodeArkCaptureLife: production's S1 row, whole or nothing", () => {
    const alive = life();
    assert.equal(alive.status, "alive");
    assert.equal(alive.animalId, ANIMAL);
    assert.equal(alive.hearts, 2);
    assert.equal(alive.heartsMax, 3);
    assert.equal(alive.arkDayAge, 14);
    assert.equal(alive.reviveCostCredits, 5);
    assert.equal(alive.recatchReason, "not_gone");
    assert.equal(alive.speciesProfileId, SPECIES);
    assert.equal(decodeArkCaptureLife(row({status: "zombie"})), null);
    assert.equal(decodeArkCaptureLife(row({capture_id: "nope"})), null);
    assert.equal(decodeArkCaptureLife(null), null);
    assert.equal(life({revive_heart_cost_credits: null}).reviveCostCredits, 5);
    assert.equal(life({revived_by: "magic"}).revivedBy, null);
    const back = life({status: "alive", revived_at: "2026-12-07T08:00:00+00:00", revived_by: "recatch", revived_by_capture_id: CAP2, revived_by_captured_at: "2026-12-07T07:55:00+00:00"});
    assert.equal(back.revivedByCaptureId, CAP2);
    assert.equal(back.revivedByCapturedAt, "2026-12-07T07:55:00+00:00");
    const recovering = life({status: "recovering", hearts: 1, recover_cause: "eaten", returns_at: "2026-12-08T17:00:00+00:00"});
    assert.equal(recovering.recoverCause, "eaten");
    assert.equal(recovering.returnsAt, "2026-12-08T17:00:00+00:00");
    // The web's own routes hand the decoded shape on: the same life again.
    const gone = life(GONE);
    assert.deepEqual(decodeArkCaptureLife(JSON.parse(JSON.stringify(gone))), gone);
    assert.deepEqual(decodeArkCaptureLives(Object.values(JSON.parse(JSON.stringify({[CAP]: gone}))), [CAP])[CAP], gone);
});

test("decodeArkCaptureLives: only the captures asked about, as rows or {lives}", () => {
    const rows = [row(), row({capture_id: CAP2, ...GONE}), row({capture_id: "00000000-0000-4000-8000-000000000003"})];
    const got = decodeArkCaptureLives(rows, [CAP, CAP2.toUpperCase()]);
    assert.deepEqual(Object.keys(got).sort(), [CAP, CAP2]);
    assert.equal(decodeArkCaptureLives({lives: rows}, [CAP])[CAP].status, "alive");
    assert.deepEqual(decodeArkCaptureLives("x", [CAP]), {});
});

test("the server's death kinds and re-catch reasons", () => {
    for (const kind of ["eaten", "starved", "died_old", "deforested", "swatted"]) assert.equal(arkDeathKind(kind), kind);
    assert.equal(arkDeathKind("lightning"), "other");
    assert.equal(arkDeathKind(null), null);
    for (const reason of ["not_gone", "not_revivable", "hearts_off", "no_location"]) assert.equal(arkRecatchReason(reason), reason);
    assert.equal(arkRecatchReason("gps"), null);
    assert.equal(arkRecatchReason(null), null);
});

test("the age rule (round 2): days under 60, months under 730, else years; never the raw Ark day", () => {
    assert.deepEqual(arkAgeUnit(1), {unit: "day", n: 1});
    assert.deepEqual(arkAgeUnit(59), {unit: "day", n: 59});
    assert.deepEqual(arkAgeUnit(60), {unit: "month", n: 2});
    assert.deepEqual(arkAgeUnit(729), {unit: "month", n: 24});
    assert.deepEqual(arkAgeUnit(730), {unit: "year", n: 2});
    assert.deepEqual(arkAgeUnit(6123), {unit: "year", n: 16});
    assert.equal(arkAgeText(1, "en", "long"), "1 day");
    assert.equal(arkAgeText(14, "en", "long"), "14 days");
    assert.equal(arkAgeText(412, "en", "long"), "13 months");
    assert.equal(arkAgeText(800, "en", "long"), "2 years");
    assert.equal(arkAgeText(800, "en", "short"), "2 yrs");
    // Each language's own plurals (Intl).
    assert.equal(arkAgeText(800, "ru", "long"), "2 года");
    assert.equal(arkAgeText(1900, "ru", "long"), "5 лет");
    assert.equal(arkAgeText(800, "xx-bogus-tag-!", "long"), "2 years");
});

test("arkLifeTag: the full line and the short form, for each status", () => {
    const w = ARK_LIFE_WORDS_EN;
    assert.deepEqual(arkLifeTag(life(), w, "en", NOW), {tone: "alive", text: "Alive in the Ark · 14 days old", short: "Alive · 14 days", hearts: 2});
    assert.deepEqual(arkLifeTag(life({ark_day_age: 6123}), w, "en", NOW), {tone: "alive", text: "Alive in the Ark · 16 years old", short: "Alive · 16 yrs", hearts: 2});
    assert.ok(!/6,?123|day 6/.test(arkLifeTag(life({ark_day_age: 6123}), w, "en", NOW).text), "never the raw day");
    assert.equal(arkLifeTag(life({ark_day_age: null}), w, "en", NOW).text, "Alive in the Ark");
    const recovering = arkLifeTag(life({status: "recovering", returns_at: "2026-12-08T17:00:00+00:00"}), w, "en", NOW);
    assert.equal(recovering.text, "Recovering · back in 5 hours");
    assert.equal(recovering.short, "Recovering");
    assert.equal(arkLifeTag(life({status: "recovering"}), w, "en", NOW).text, "Recovering");
    assert.deepEqual(arkLifeTag(life({status: "not_aboard", recatch_reason_if_not: "not_gone"}), w, "en", NOW), {tone: "off", text: "Not on the Ark", short: "Not aboard", hearts: null});
    assert.deepEqual(arkLifeTag(life(GONE), w, "en", NOW), {tone: "gone", text: "Gone · eaten by a Lion, 2 days ago", short: "Gone", hearts: null});
    assert.equal(arkLifeTag(life({...GONE, died_at: "2026-12-08T09:00:00Z", killer_species_name: "Eagle"}), w, "en", NOW).text, "Gone · eaten by an Eagle, 3 hours ago");
    assert.equal(arkLifeTag(life({...GONE, died_at: "2026-12-07T12:00:00Z", death_kind: "died_old", killer_species_name: null}), w, "en", NOW).text, "Gone · old age, yesterday");
    assert.equal(arkLifeTag(life({...GONE, died_at: "2026-12-07T12:00:00Z", death_kind: "swatted", killer_species_name: "Human"}), w, "en", NOW).text, "Gone · swatted, yesterday");
    assert.equal(arkLifeTag(life({...GONE, died_at: "2026-12-07T12:00:00Z", death_kind: "mystery"}), w, "en", NOW).text, "Gone · yesterday");
    // The reader's language for the day and the time.
    assert.match(arkLifeTag(life(GONE), arkLifeWords({goneEatenBy: "Pergi · dimakan {killer}, {ago}"}), "id", NOW).text, /^Pergi · dimakan Lion, (2 hari|kemarin dulu)/);
});

test("arkRevivedNote: the re-catch photo's own date, or a heart; never on a dead one", () => {
    const w = ARK_LIFE_WORDS_EN;
    assert.equal(arkRevivedNote(life({revived_by: "heart", revived_at: "2026-12-07T00:00:00Z"}), w, "en"), "Revived with a heart");
    assert.equal(
        arkRevivedNote(life({revived_by: "recatch", revived_at: "2026-12-10T10:00:00Z", revived_by_capture_id: CAP2, revived_by_captured_at: "2026-12-09T10:00:00Z"}), w, "en-GB"),
        "Revived by your 9 Dec photo"
    );
    assert.equal(arkRevivedNote(life({revived_by: "recatch", revived_at: "2026-12-09T10:00:00Z"}), w, "en-GB"), "Revived by your 9 Dec photo");
    assert.equal(arkRevivedNote(life({...GONE, revived_by: "heart"}), w, "en"), null);
    assert.equal(arkRevivedNote(life(), w, "en"), null);
});

test("arkChatLocked and the 409: S1's gone, or the server's own refusal, its body exactly", () => {
    assert.equal(arkChatLocked(life(GONE), false), true);
    assert.equal(arkChatLocked(life(), false), false);
    assert.equal(arkChatLocked(null, true), true);
    assert.equal(arkChatLocked(undefined, false), false);
    assert.deepEqual(arkAnimalGoneBody(CAP), {code: "animal_gone", error: "animal_gone", capture_id: CAP});
    assert.equal(isAnimalGoneResponse(409, arkAnimalGoneBody(CAP)), true);
    assert.equal(isAnimalGoneResponse(409, {error: "animal_gone"}), true);
    assert.equal(isAnimalGoneResponse(409, {code: "conflict"}), false);
    assert.equal(isAnimalGoneResponse(429, {code: "animal_gone"}), false);
});

test("arkRecatchNote: the words for each of S1's reasons, and whether to offer Catch another", () => {
    const w = ARK_LIFE_WORDS_EN;
    const rule = "Catch a Gray Wolf on another day, at least 50 m away, and Luna comes back.";
    assert.deepEqual(arkRecatchNote(life(GONE), w, "Luna", "Gray Wolf"), {note: rule, offer: true});
    assert.deepEqual(arkRecatchNote(life({...GONE, recatch_eligible: false, recatch_reason_if_not: "no_location"}), w, "Luna", "Gray Wolf"), {note: "Catching another can't revive Luna: its photo has no location.", offer: false});
    assert.deepEqual(arkRecatchNote(life({...GONE, recatch_eligible: false, recatch_reason_if_not: "not_revivable"}), w, "Luna", "Gray Wolf"), {note: "Luna can't come back from this card.", offer: false});
    assert.deepEqual(arkRecatchNote(life({...GONE, recatch_eligible: false, recatch_reason_if_not: "hearts_off"}), w, "Luna", "Gray Wolf"), {note: "Bringing animals back is paused right now.", offer: false});
    // Only the 409 said it is gone (no S1 row): the rule.
    assert.deepEqual(arkRecatchNote(null, w, "Luna", "Gray Wolf"), {note: rule, offer: true});
});

test("S2: free with a spare heart, else 5 Credits; its errors; a missing function", () => {
    assert.equal(arkReviveCharge(life(GONE)), 5);
    assert.equal(arkReviveCharge(life({...GONE, hearts: 1})), 0);
    assert.equal(arkReviveCharge(null), 5);
    assert.equal(arkReviveCode("insufficient_credits"), "insufficient_credits");
    assert.equal(arkReviveCode("not_revivable"), "not_revivable");
    assert.equal(arkReviveCode("not_yours"), "not_yours");
    assert.equal(arkReviveCode("not_gone"), "not_gone");
    assert.equal(arkReviveCode("boom"), "failed");
    assert.equal(isMissingArkLivesFunction({code: "PGRST202"}), true);
    assert.equal(isMissingArkLivesFunction({message: "Could not find the function public.ark_capture_lives_v1"}), true);
    assert.equal(isMissingArkLivesFunction({code: "P0001", message: "not_gone"}), false);
});

test("story and farewell messages: the kind, the meta (ark_story_meta_v1), one chip per stat, Ark Lite on the animal", () => {
    const M1 = "00000000-0000-4000-8000-0000000000e1";
    const M2 = "00000000-0000-4000-8000-0000000000e2";
    assert.equal(arkMessageKind("ark_story"), "ark_story");
    assert.equal(arkMessageKind("ark_farewell"), "ark_farewell");
    assert.equal(arkMessageKind("ark_peril"), "ark_peril");
    assert.equal(arkMessageKind("story"), null);
    const meta = decodeArkStoryMeta([
        {message_id: M1, kind: "ark_story", animal_id: ANIMAL, capture_id: CAP, worth: "hunt", stat_gains: [{stat: "dominance", points: 1}, {stat: "speed", points: 2}, {stat: "luck", points: 1}, {stat: "size", points: 0}]},
        {message_id: M2, kind: "ark_farewell", animal_id: ANIMAL, capture_id: CAP, worth: "farewell", stat_gains: []},
        {message_id: "nope", kind: "ark_story", stat_gains: []}
    ]);
    assert.deepEqual(Object.keys(meta).sort(), [M1, M2]);
    assert.deepEqual(meta[M1].statGains, [{stat: "dominance", points: 1}, {stat: "speed", points: 2}]);
    assert.deepEqual(arkStatChips(meta[M1].statGains, ARK_LIFE_WORDS_EN), ["+1 Dominance on your card", "+2 Speed on your card"]);
    assert.deepEqual(arkStatChips(meta[M2].statGains, ARK_LIFE_WORDS_EN), []);
    // The web route hands the decoded shape on: the same again.
    assert.deepEqual(decodeArkStoryMeta({meta: JSON.parse(JSON.stringify(Object.values(meta)))}), meta);
    assert.equal(arkLiteHref(ANIMAL), `/ark?view=lite&focus=${ANIMAL}`);
    assert.equal(arkLiteHref(null, "/id"), "/id/ark?view=lite");
    // animal_messages_for's own shape (id, species_profile_id, capture_id, body, kind, created_at, read_at).
    const parsed = parseAskAnimalMessages([
        {id: M1, species_profile_id: SPECIES, capture_id: CAP, body: "I chased off a jackal today.", kind: "ark_story", created_at: "2026-12-08T10:00:00Z", read_at: null},
        {id: M2, species_profile_id: SPECIES, capture_id: CAP, body: "My life was good.", kind: "ark_farewell", created_at: "2026-12-08T11:00:00Z", read_at: null},
        {id: "m3", species_profile_id: SPECIES, capture_id: CAP, body: "Thinking of you.", kind: "thought", created_at: "2026-12-08T11:30:00Z", read_at: null}
    ]);
    assert.deepEqual(parsed.map((m) => m.arkKind ?? null), ["ark_story", "ark_farewell", null]);
    // Kept with the thread through a reload.
    const message = createAskMessage("assistant", "I chased off a jackal today.", {animalMessageId: M1, arkMessage: {kind: "ark_story"}});
    const kept = new Map<string, string>();
    const storage = {getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k)};
    saveAskThreads(storage, {t: [createAskMessage("user", "hi"), message]});
    const back = loadAskThreads(storage).t?.find((m) => m.animalMessageId === M1);
    assert.deepEqual(back?.arkMessage, {kind: "ark_story"});
    assert.equal(createAskMessage("assistant", "x", {arkMessage: {kind: "nope" as "ark_story"}}).arkMessage, undefined);
});

test("createArkLivesStore: one batch for the cards asked within a moment, kept while fresh, put and forget", async () => {
    let now = NOW;
    const calls: string[][] = [];
    const timers: Array<() => void> = [];
    const store = createArkLivesStore({
        now: () => now,
        setTimer: (run) => timers.push(run),
        fetchBatch: async (ids) => {
            calls.push(ids);
            return decodeArkCaptureLives(ids.filter((id) => id === CAP).map(() => row()), ids);
        }
    });
    let told = 0;
    store.subscribe(() => told++);
    store.request(CAP);
    store.request(CAP2);
    store.request(CAP);
    store.request("not-an-id");
    assert.equal(store.get(CAP), undefined);
    await store.flush();
    assert.deepEqual(calls, [[CAP, CAP2]]);
    assert.equal(store.get(CAP)?.status, "alive");
    assert.equal(store.get(CAP2), null);
    assert.ok(told > 0);
    store.request(CAP);
    await store.flush();
    assert.equal(calls.length, 1, "fresh: not asked again");
    store.put(life({status: "gone"}));
    assert.equal(store.get(CAP)?.status, "gone");
    store.forget(CAP);
    store.request(CAP);
    await store.flush();
    assert.equal(calls.length, 2);
    now += 10 * 60_000;
    store.request(CAP2);
    await store.flush();
    assert.equal(calls.length, 3, "stale: asked again");
});

test("createArkLivesStore: a failed read draws no tag and backs off", async () => {
    let calls = 0;
    const store = createArkLivesStore({now: () => NOW, setTimer: () => undefined, fetchBatch: async () => { calls++; return null; }});
    store.request(CAP);
    await store.flush();
    assert.equal(store.get(CAP), null);
    store.request(CAP);
    await store.flush();
    assert.equal(calls, 1);
});

/**
 * Production's own answer (AnimalDex prod, 2026-12-08, read-only: `ark_capture_lives_v1` called as a dev tester inside
 * a READ ONLY transaction rolled back; ids replaced, everything else as answered, timestamps in Postgres's text form).
 */
const PROD_S1 = [
    {"capture_id": "00000000-0000-4000-8000-000000000001", "animal_id": "00000000-0000-4000-9000-000000000002", "status": "alive", "hearts": 3, "hearts_max": 3, "ark_day_age": 2853, "died_at": null, "death_kind": null, "killer_species_profile_id": null, "killer_species_name": null, "revivable_by_heart": false, "revive_heart_cost_credits": 5, "recatch_eligible": false, "recatch_reason_if_not": "not_gone", "revived_at": null, "revived_by": null, "revived_by_capture_id": null, "revived_by_captured_at": null, "recover_cause": null, "returns_at": null, "species_profile_id": "00000000-0000-4000-a000-000000000003", "sort_at": "2026-09-02 13:17:06.11551+00"},
    {"capture_id": "00000000-0000-4000-8000-000000000004", "animal_id": null, "status": "not_aboard", "hearts": 3, "hearts_max": 3, "ark_day_age": null, "died_at": null, "death_kind": null, "killer_species_profile_id": null, "killer_species_name": null, "revivable_by_heart": false, "revive_heart_cost_credits": 5, "recatch_eligible": false, "recatch_reason_if_not": "not_gone", "revived_at": null, "revived_by": null, "revived_by_capture_id": null, "revived_by_captured_at": null, "recover_cause": null, "returns_at": null, "species_profile_id": "00000000-0000-4000-a000-000000000005", "sort_at": "2026-07-28 21:25:23.625897+00"},
    {"capture_id": "00000000-0000-4000-8000-000000000006", "animal_id": "00000000-0000-4000-9000-000000000007", "status": "gone", "hearts": 0, "hearts_max": 3, "ark_day_age": 3210, "died_at": "2026-11-28 18:25:00.501503+00", "death_kind": "died_old", "killer_species_profile_id": null, "killer_species_name": null, "revivable_by_heart": true, "revive_heart_cost_credits": 5, "recatch_eligible": true, "recatch_reason_if_not": null, "revived_at": null, "revived_by": null, "revived_by_capture_id": null, "revived_by_captured_at": null, "recover_cause": null, "returns_at": null, "species_profile_id": "00000000-0000-4000-a000-000000000008", "sort_at": "2026-07-28 15:53:32.385679+00"},
    {"capture_id": "00000000-0000-4000-8000-000000000009", "animal_id": "00000000-0000-4000-9000-000000000010", "status": "gone", "hearts": 0, "hearts_max": 3, "ark_day_age": 3111, "died_at": "2026-11-24 23:06:00.368648+00", "death_kind": "died_old", "killer_species_profile_id": null, "killer_species_name": null, "revivable_by_heart": true, "revive_heart_cost_credits": 5, "recatch_eligible": true, "recatch_reason_if_not": null, "revived_at": null, "revived_by": null, "revived_by_capture_id": null, "revived_by_captured_at": null, "recover_cause": null, "returns_at": null, "species_profile_id": "00000000-0000-4000-a000-000000000011", "sort_at": "2026-07-28 15:52:00.445048+00"},
    {"capture_id": "00000000-0000-4000-8000-000000000012", "animal_id": "00000000-0000-4000-9000-000000000013", "status": "alive", "hearts": 3, "hearts_max": 3, "ark_day_age": 4002, "died_at": null, "death_kind": null, "killer_species_profile_id": null, "killer_species_name": null, "revivable_by_heart": false, "revive_heart_cost_credits": 5, "recatch_eligible": false, "recatch_reason_if_not": "not_gone", "revived_at": null, "revived_by": null, "revived_by_capture_id": null, "revived_by_captured_at": null, "recover_cause": null, "returns_at": null, "species_profile_id": "00000000-0000-4000-a000-000000000014", "sort_at": "2026-07-08 04:38:21.028091+00"},
    {"capture_id": "00000000-0000-4000-8000-000000000015", "animal_id": "00000000-0000-4000-9000-000000000016", "status": "not_aboard", "hearts": 1, "hearts_max": 3, "ark_day_age": null, "died_at": null, "death_kind": null, "killer_species_profile_id": null, "killer_species_name": null, "revivable_by_heart": false, "revive_heart_cost_credits": 5, "recatch_eligible": false, "recatch_reason_if_not": "not_gone", "revived_at": null, "revived_by": null, "revived_by_capture_id": null, "revived_by_captured_at": null, "recover_cause": null, "returns_at": null, "species_profile_id": "00000000-0000-4000-a000-000000000017", "sort_at": "2026-04-24 05:58:36.754627+00"},
    {"capture_id": "00000000-0000-4000-8000-000000000018", "animal_id": "00000000-0000-4000-9000-000000000019", "status": "gone", "hearts": 0, "hearts_max": 3, "ark_day_age": 6018, "died_at": "2026-11-23 21:13:00.41149+00", "death_kind": "died_old", "killer_species_profile_id": null, "killer_species_name": null, "revivable_by_heart": true, "revive_heart_cost_credits": 5, "recatch_eligible": true, "recatch_reason_if_not": null, "revived_at": null, "revived_by": null, "revived_by_capture_id": null, "revived_by_captured_at": null, "recover_cause": null, "returns_at": null, "species_profile_id": "00000000-0000-4000-a000-000000000020", "sort_at": "2026-04-07 01:51:59.796666+00"}
];

test("production's S1 answer (dev tester, read-only): every row decodes, ages in words, the right tags", () => {
    const ids = PROD_S1.map((r) => r.capture_id);
    const lives = decodeArkCaptureLives(PROD_S1, ids);
    assert.equal(Object.keys(lives).length, PROD_S1.length);
    const now = Date.parse("2026-12-08T12:00:00Z");
    const tags = ids.map((id) => arkLifeTag(lives[id], ARK_LIFE_WORDS_EN, "en", now));
    for (const tag of tags) assert.ok(!/day \d|\d{4}/.test(tag.text) || /^Gone/.test(tag.text), `no raw Ark day: ${tag.text}`);
    assert.deepEqual(tags.map((t) => t.short), PROD_S1.map((r) => (r.status === "alive" ? `Alive · ${arkAgeText(r.ark_day_age ?? 1, "en", "short")}` : r.status === "gone" ? "Gone" : "Not aboard")));
    const alive = PROD_S1.find((r) => r.status === "alive")!;
    assert.match(arkLifeTag(lives[alive.capture_id], ARK_LIFE_WORDS_EN, "en", now).text, /^Alive in the Ark · \d+ years old$/);
    const gone = PROD_S1.find((r) => r.status === "gone")!;
    assert.match(arkLifeTag(lives[gone.capture_id], ARK_LIFE_WORDS_EN, "en", now).text, /^Gone · old age, \d+ days? ago|^Gone · old age, (yesterday|last week)/);
    // Gone of old age, revivable, a re-catch can bring it back: Revive (5 Credits: no spare heart) and Catch another.
    assert.equal(lives[gone.capture_id].revivableByHeart, true);
    assert.equal(arkReviveCharge(lives[gone.capture_id]), 5);
    assert.equal(arkRecatchNote(lives[gone.capture_id], ARK_LIFE_WORDS_EN, "Luna", "Gray Wolf").offer, true);
    // Not aboard (rehomed, or never aboard) says not_gone, and is never a dead chat.
    const off = PROD_S1.find((r) => r.status === "not_aboard")!;
    assert.equal(lives[off.capture_id].recatchReason, "not_gone");
    assert.equal(arkChatLocked(lives[off.capture_id], false), false);
});

test("the web chat's S4 lock: the server's own check (ark_chat_capture_gone_v1) behind app_feature_flags", async () => {
    const asked: unknown[] = [];
    const service = (answer: unknown, fail = false) => ({
        rpc: async (fn: string, args: unknown) => {
            asked.push([fn, args]);
            return fail ? {data: null, error: {message: "boom"}} : {data: answer, error: null};
        }
    });
    const on = async () => true;
    const off = async () => false;
    const turn = {isGreeting: false, isEmergency: false, captureId: CAP.toUpperCase()};
    assert.equal(await arkTurnRefused({...turn, service: service(true), lockOn: on}), true);
    assert.deepEqual(asked.at(-1), ["ark_chat_capture_gone_v1", {p_capture_id: CAP}]);
    assert.equal(await arkTurnRefused({...turn, isGreeting: true, service: service(true), lockOn: on}), false);
    assert.equal(await arkTurnRefused({...turn, isEmergency: true, service: service(true), lockOn: on}), false, "the helplines still answer");
    assert.equal(await arkTurnRefused({...turn, service: service(true), lockOn: off}), false);
    assert.equal(await arkTurnRefused({...turn, service: service(false), lockOn: on}), false);
    assert.equal(await arkTurnRefused({...turn, service: service(true, true), lockOn: on}), false, "unsure: the turn goes on");
    assert.equal(await arkTurnRefused({...turn, service: service(true), lockOn: async () => { throw new Error("x"); }}), false);
    assert.equal(await arkTurnRefused({...turn, captureId: null, service: service(true), lockOn: on}), false);
    assert.equal(await arkTurnRefused({...turn, service: null, lockOn: on}), false);
    assert.equal(ARK_CHAT_DEATH_LOCK_FLAG, "ark_chat_death_lock");
    assert.ok((WEB_FEATURE_FLAGS as readonly string[]).includes(ARK_CHAT_DEATH_LOCK_FLAG), "read as the web reads every app switch");
});

test("every language has the 3.4 lives words, English the same as ARK_LIFE_WORDS_EN, placeholders kept", () => {
    const root = path.join(process.cwd(), "src/data/locales");
    const english = JSON.parse(readFileSync(path.join(root, "en.json"), "utf8")).companions.ark.lives;
    assert.deepEqual(english, ARK_LIFE_WORDS_EN);
    const files = ["id.json", ...readdirSync(path.join(root, "ark")).filter((f) => f.endsWith(".json")).map((f) => `ark/${f}`)];
    assert.ok(files.length >= 44);
    for (const file of files) {
        const lives = JSON.parse(readFileSync(path.join(root, file), "utf8")).companions?.ark?.lives;
        assert.ok(lives, `${file} companions.ark.lives`);
        for (const [key, value] of Object.entries(ARK_LIFE_WORDS_EN)) {
            const given = lives[key];
            assert.ok(typeof given === "string" && given.trim(), `${file} ${key}`);
            for (const hole of value.match(/\{\w+\}/g) ?? []) assert.ok(given.includes(hole), `${file} ${key} keeps ${hole}`);
        }
    }
});
