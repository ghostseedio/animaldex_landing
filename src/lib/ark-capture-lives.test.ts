import assert from "node:assert/strict";
import {readdirSync, readFileSync} from "node:fs";
import path from "node:path";
import test from "node:test";
import {
    ARK_LIFE_WORDS_EN,
    arkChatLocked,
    arkDeathKind,
    arkLifeTag,
    arkLifeWords,
    arkLiteHref,
    arkMessageKind,
    arkMessageStatLine,
    arkRecatchNote,
    arkReviveCode,
    arkRevivedNote,
    createArkLivesStore,
    decodeArkCaptureLife,
    decodeArkCaptureLives,
    isAnimalGoneResponse,
    isMissingArkLivesFunction,
    type ArkCaptureLife
} from "./ark-capture-lives";
import {arkTurnRefused, forgetArkChatDeathLock, readArkChatDeathLock} from "./ark-chat-death-lock";
import {parseAskAnimalMessages} from "./ask-animaldex/animal-messages";
import {createAskMessage, loadAskThreads, saveAskThreads} from "./ask-animaldex/thread";

const CAP = "00000000-0000-4000-8000-000000000001";
const CAP2 = "00000000-0000-4000-8000-000000000002";
const ANIMAL = "00000000-0000-4000-8000-0000000000aa";
const NOW = Date.parse("2026-12-08T12:00:00Z");

function row(over: Record<string, unknown> = {}): Record<string, unknown> {
    return {
        capture_id: CAP,
        animal_id: ANIMAL,
        status: "alive",
        hearts: 2,
        ark_day_age: 14,
        died_at: null,
        death_kind: null,
        killer_species_name: null,
        revivable_by_heart: false,
        revive_heart_cost_credits: 5,
        recatch_eligible: false,
        recatch_reason_if_not: null,
        revived_at: null,
        revived_by: null,
        ...over
    };
}

function life(over: Record<string, unknown> = {}): ArkCaptureLife {
    const decoded = decodeArkCaptureLife(row(over));
    assert.ok(decoded);
    return decoded;
}

test("decodeArkCaptureLife: S1's row, whole or nothing", () => {
    const alive = life();
    assert.equal(alive.status, "alive");
    assert.equal(alive.animalId, ANIMAL);
    assert.equal(alive.hearts, 2);
    assert.equal(alive.arkDayAge, 14);
    assert.equal(alive.reviveCostCredits, 5);
    assert.equal(decodeArkCaptureLife(row({status: "zombie"})), null);
    assert.equal(decodeArkCaptureLife(row({capture_id: "nope"})), null);
    assert.equal(decodeArkCaptureLife(null), null);
    // A missing price is the heart's price.
    assert.equal(life({revive_heart_cost_credits: null}).reviveCostCredits, 5);
    assert.equal(life({revive_heart_cost_credits: 0}).reviveCostCredits, 0);
    assert.equal(life({revived_by: "magic"}).revivedBy, null);
    // The web's own routes hand the decoded shape on: the same life again.
    const gone = life({status: "gone", died_at: "2026-12-06T12:00:00Z", death_kind: "eaten", killer_species_name: "Lion", revivable_by_heart: true, revived_by: null});
    assert.deepEqual(decodeArkCaptureLife(JSON.parse(JSON.stringify(gone))), gone);
    assert.deepEqual(decodeArkCaptureLives(Object.values(JSON.parse(JSON.stringify({[CAP]: gone}))), [CAP])[CAP], gone);
});

test("decodeArkCaptureLives: only the captures asked about, as rows or {lives}", () => {
    const rows = [row(), row({capture_id: CAP2, status: "gone"}), row({capture_id: "00000000-0000-4000-8000-000000000003"})];
    const got = decodeArkCaptureLives(rows, [CAP, CAP2.toUpperCase()]);
    assert.deepEqual(Object.keys(got).sort(), [CAP, CAP2]);
    assert.equal(decodeArkCaptureLives({lives: rows}, [CAP])[CAP].status, "alive");
    assert.deepEqual(decodeArkCaptureLives("x", [CAP]), {});
});

test("arkDeathKind: the Ark's own names and likely spellings", () => {
    assert.equal(arkDeathKind("eaten"), "eaten");
    assert.equal(arkDeathKind("predation"), "eaten");
    assert.equal(arkDeathKind("died_old"), "died_old");
    assert.equal(arkDeathKind("old_age"), "died_old");
    assert.equal(arkDeathKind("starvation"), "starved");
    assert.equal(arkDeathKind("lightning"), "other");
    assert.equal(arkDeathKind(null), null);
});

test("arkLifeTag: the four tags of D3", () => {
    const w = ARK_LIFE_WORDS_EN;
    assert.deepEqual(arkLifeTag(life(), w, "en", NOW), {tone: "alive", text: "Alive in the Ark · day 14", hearts: 2});
    assert.equal(arkLifeTag(life({ark_day_age: null}), w, "en", NOW).text, "Alive in the Ark");
    assert.equal(arkLifeTag(life({status: "recovering"}), w, "en", NOW).text, "Recovering");
    assert.equal(arkLifeTag(life({status: "not_aboard"}), w, "en", NOW).text, "Not on the Ark");
    const gone = life({status: "gone", died_at: "2026-12-06T12:00:00Z", death_kind: "eaten", killer_species_name: "Lion"});
    assert.deepEqual(arkLifeTag(gone, w, "en", NOW), {tone: "gone", text: "Gone · eaten by a Lion, 2 days ago", hearts: null});
    assert.equal(arkLifeTag(life({status: "gone", died_at: "2026-12-08T09:00:00Z", death_kind: "eaten", killer_species_name: "Eagle"}), w, "en", NOW).text, "Gone · eaten by an Eagle, 3 hours ago");
    assert.equal(arkLifeTag(life({status: "gone", died_at: "2026-12-07T12:00:00Z", death_kind: "died_old"}), w, "en", NOW).text, "Gone · old age, yesterday");
    assert.equal(arkLifeTag(life({status: "gone", died_at: "2026-12-07T12:00:00Z", death_kind: "mystery"}), w, "en", NOW).text, "Gone · yesterday");
    // The reader's language for the day and the time.
    assert.match(arkLifeTag(gone, arkLifeWords({goneEatenBy: "Pergi · dimakan {killer}, {ago}"}), "id", NOW).text, /^Pergi · dimakan Lion, (2 hari|kemarin dulu)/);
});

test("arkRevivedNote: how it came back, never on a dead one", () => {
    const w = ARK_LIFE_WORDS_EN;
    assert.equal(arkRevivedNote(life({revived_by: "heart", revived_at: "2026-12-07T00:00:00Z"}), w, "en"), "Revived with a heart");
    assert.equal(arkRevivedNote(life({revived_by: "recatch", revived_at: "2026-12-09T10:00:00Z"}), w, "en-GB"), "Revived by your 9 Dec photo");
    assert.equal(arkRevivedNote(life({status: "gone", revived_by: "heart"}), w, "en"), null);
    assert.equal(arkRevivedNote(life(), w, "en"), null);
});

test("arkChatLocked: S1's gone, or the server's own 409", () => {
    assert.equal(arkChatLocked(life({status: "gone"}), false), true);
    assert.equal(arkChatLocked(life(), false), false);
    assert.equal(arkChatLocked(null, true), true);
    assert.equal(arkChatLocked(undefined, false), false);
    assert.equal(isAnimalGoneResponse(409, {code: "animal_gone"}), true);
    assert.equal(isAnimalGoneResponse(409, {error: "animal_gone"}), true);
    assert.equal(isAnimalGoneResponse(409, {code: "conflict"}), false);
    assert.equal(isAnimalGoneResponse(429, {code: "animal_gone"}), false);
});

test("arkRecatchNote: the rule, or why it cannot work without a location", () => {
    const w = ARK_LIFE_WORDS_EN;
    assert.equal(arkRecatchNote(life({status: "gone", recatch_reason_if_not: "no_location"}), w, "Luna", "Gray Wolf"), "Catching another can't revive Luna: its photo has no location.");
    assert.equal(arkRecatchNote(life({status: "gone", recatch_eligible: true}), w, "Luna", "Gray Wolf"), "Catch a Gray Wolf on another day, at least 50 m away, and Luna comes back.");
    assert.equal(arkRecatchNote(null, w, "Luna", "Gray Wolf"), "Catch a Gray Wolf on another day, at least 50 m away, and Luna comes back.");
});

test("S2's errors and a missing function", () => {
    assert.equal(arkReviveCode("insufficient_credits"), "insufficient_credits");
    assert.equal(arkReviveCode("ERROR: not_revivable (P0001)"), "not_revivable");
    assert.equal(arkReviveCode("not_yours"), "not_yours");
    assert.equal(arkReviveCode("not_gone"), "not_gone");
    assert.equal(arkReviveCode("boom"), "failed");
    assert.equal(isMissingArkLivesFunction({code: "PGRST202"}), true);
    assert.equal(isMissingArkLivesFunction({message: "Could not find the function public.ark_capture_lives_v1"}), true);
    assert.equal(isMissingArkLivesFunction({code: "P0001", message: "not_gone"}), false);
});

test("story and farewell messages: the kind, the stat chip, Ark Lite on the animal", () => {
    assert.equal(arkMessageKind("ark_story"), "ark_story");
    assert.equal(arkMessageKind("ark_farewell"), "ark_farewell");
    assert.equal(arkMessageKind("story"), null);
    assert.equal(arkMessageStatLine({stat_line: "+2 Speed on your card"}), "+2 Speed on your card");
    assert.equal(arkMessageStatLine({meta: {stat_line: "+1 Size"}}), "+1 Size");
    assert.equal(arkMessageStatLine({}), null);
    assert.equal(arkLiteHref(ANIMAL), `/ark?view=lite&focus=${ANIMAL}`);
    assert.equal(arkLiteHref(null, "/id"), "/id/ark?view=lite");
    const parsed = parseAskAnimalMessages([
        {id: "m1", body: "I chased off a jackal today.", kind: "ark_story", stat_line: "+2 Speed on your card", created_at: "2026-12-08T10:00:00Z", read_at: null},
        {id: "m2", body: "My life was good.", kind: "ark_farewell", created_at: "2026-12-08T11:00:00Z", read_at: null},
        {id: "m3", body: "Thinking of you.", kind: "thought", created_at: "2026-12-08T11:30:00Z", read_at: null}
    ]);
    assert.deepEqual(parsed.map((m) => [m.arkKind ?? null, m.statLine ?? null]), [["ark_story", "+2 Speed on your card"], ["ark_farewell", null], [null, null]]);
    // Kept with the thread through a reload.
    const message = createAskMessage("assistant", "I chased off a jackal today.", {animalMessageId: "m1", arkMessage: {kind: "ark_story", stat: "+2 Speed on your card"}});
    const kept = new Map<string, string>();
    const storage = {getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k)};
    saveAskThreads(storage, {t: [createAskMessage("user", "hi"), message]});
    const back = loadAskThreads(storage).t?.find((m) => m.animalMessageId === "m1");
    assert.deepEqual(back?.arkMessage, {kind: "ark_story", stat: "+2 Speed on your card"});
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

test("the web chat's S4 lock: only a turn on the reader's own gone animal, only with the switch on", async () => {
    const reader = (status: string | null, fail = false) => ({
        rpc: async () => (fail ? {data: null, error: {message: "boom"}} : {data: status ? [row({status})] : [], error: null})
    });
    const on = async () => true;
    const off = async () => false;
    assert.equal(await arkTurnRefused({isGreeting: false, captureId: CAP, reader: reader("gone"), lockOn: on}), true);
    assert.equal(await arkTurnRefused({isGreeting: true, captureId: CAP, reader: reader("gone"), lockOn: on}), false);
    assert.equal(await arkTurnRefused({isGreeting: false, captureId: CAP, reader: reader("gone"), lockOn: off}), false);
    assert.equal(await arkTurnRefused({isGreeting: false, captureId: CAP, reader: reader("alive"), lockOn: on}), false);
    // Someone else's card: S1 answers nothing.
    assert.equal(await arkTurnRefused({isGreeting: false, captureId: CAP, reader: reader(null), lockOn: on}), false);
    assert.equal(await arkTurnRefused({isGreeting: false, captureId: CAP, reader: reader("gone", true), lockOn: on}), false);
    assert.equal(await arkTurnRefused({isGreeting: false, captureId: null, reader: reader("gone"), lockOn: on}), false);
});

test("readArkChatDeathLock: the public key, true only, kept a minute", async () => {
    forgetArkChatDeathLock();
    let reads = 0;
    const service = (value: unknown) => ({
        from: () => ({select: () => ({eq: () => ({maybeSingle: async () => { reads++; return {data: value === undefined ? null : {value}, error: null}; }})})})
    });
    assert.equal(await readArkChatDeathLock(service(true), NOW, {}), true);
    assert.equal(await readArkChatDeathLock(service(false), NOW + 1000, {}), true, "kept");
    assert.equal(reads, 1);
    forgetArkChatDeathLock();
    assert.equal(await readArkChatDeathLock(service("true"), NOW, {}), false);
    forgetArkChatDeathLock();
    assert.equal(await readArkChatDeathLock(service(undefined), NOW, {}), false);
    forgetArkChatDeathLock();
    assert.equal(await readArkChatDeathLock(null, NOW, {ARK_CHAT_DEATH_LOCK: "1"}), true);
    forgetArkChatDeathLock();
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
