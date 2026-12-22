import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";

// VOICE-CONTROL, web (owner 2026-12-22, the FABLE-VOICE-CONTROL audit): the sleep gate the apps' chat has, and a call that says why a
// turn failed and keeps what a talked-over reply brought.
import {arkAsleepBody, arkSleepGateOn, arkTalkBlockOf, readArkTalkBlock} from "@/lib/ask-animaldex/ark-talk-block";
import {callTurnFailureOf, failedTurnSince} from "@/lib/ask-animaldex/call-turn-failure";
import type {AskMessage} from "@/lib/ask-animaldex/thread";

const ANIMAL = "d0000000-0000-4000-8000-0000000000d1";
const KIND = "b0000000-0000-4000-8000-0000000000b1";
const row = (more: Record<string, unknown> = {}) => ({
    ok: true, status: "alive", animal_id: ANIMAL, kind_species_profile_id: KIND, species_profile_id: KIND, activity: "diurnal",
    started_at_ms: Date.UTC(2026, 10, 1), words: {asleep: "Tidur", dormant: "Tidur semusim", resting: "Beristirahat"}, ...more
});
// The island's clock is UTC: 02:00 is night for a day animal, 12:00 is day.
const NIGHT = Date.UTC(2026, 11, 22, 2, 0, 0);
const NOON = Date.UTC(2026, 11, 22, 12, 0, 0);

test("the sleep gate: a day animal at night is asleep and says when it wakes; at noon it talks", () => {
    const block = arkTalkBlockOf(row(), NIGHT, null as never);
    assert.equal(block?.reason, "asleep");
    assert.equal(block?.word, "Tidur");
    assert.equal(typeof block?.wakesInMinutes, "number");
    assert.equal((block?.wakesInMinutes ?? 0) > 0 && (block?.wakesInMinutes ?? 0) % 5 === 0, true);
    assert.equal(Date.parse(block?.wakesAt ?? ""), NIGHT + (block?.wakesInMinutes ?? 0) * 60_000);
    assert.equal(arkTalkBlockOf(row(), NOON, null as never), null);
    // A night animal is the other way round.
    assert.equal(arkTalkBlockOf(row({activity: "nocturnal"}), NOON, null as never)?.reason, "asleep");
    assert.equal(arkTalkBlockOf(row({activity: "nocturnal"}), NIGHT, null as never), null);
});

test("the sleep gate: recovering is resting, a dormant season is dormant; neither has a clock", () => {
    assert.deepEqual(arkTalkBlockOf(row({status: "recovering"}), NOON), {reason: "resting", wakesAt: null, wakesInMinutes: null, word: "Beristirahat"});
    assert.deepEqual(arkTalkBlockOf(row({season: "dormant"}), NOON), {reason: "dormant", wakesAt: null, wakesInMinutes: null, word: "Tidur semusim"});
});

test("the sleep gate fails open: not theirs, not aboard, no stored activity, an unreadable answer, a failed read, the switch off", async () => {
    for (const raw of [null, {ok: false, code: "not_yours"}, {ok: false, code: "not_aboard"}, row({activity: null}), row({activity: "sometimes"}), row({animal_id: ""}), "x", []]) {
        assert.equal(arkTalkBlockOf(raw, NIGHT), null);
    }
    assert.equal(await readArkTalkBlock({rpc: () => Promise.resolve({data: null, error: {message: "down"}})}, {userId: "u", captureId: "c"}), null);
    assert.equal(await readArkTalkBlock({rpc: () => Promise.reject(new Error("down"))}, {userId: "u", captureId: "c"}), null);
    const asked: Array<Record<string, unknown>> = [];
    const block = await readArkTalkBlock({rpc: (fn, args) => { asked.push({fn, ...args}); return Promise.resolve({data: row(), error: null}); }}, {userId: "u", captureId: "c", locale: "id", nowMs: NIGHT});
    assert.deepEqual(asked, [{fn: "voyage_animal_now_v1", p_user: "u", p_capture: "c", p_locale: "id"}]);
    assert.deepEqual(arkAsleepBody(block!), {error: "animal_asleep", reason: "asleep", wakes_at: block!.wakesAt, wakes_in_minutes: block!.wakesInMinutes, word: "Tidur"});
    assert.equal(arkSleepGateOn("off"), false);
    assert.equal(arkSleepGateOn(" OFF "), false);
    assert.equal(arkSleepGateOn(undefined), true);
});

test("the route asks the gate beside the first reads, gives the message back, and answers 409 before any model", () => {
    const route = readFileSync("src/app/api/ask/stream/route.ts", "utf8");
    assert.equal(route.includes("service && viewer.userId && subject.captureId && arkSleepGateOn() &&"), true);
    const gate = route.indexOf("const sleepBlock = await sleepBlockPending.catch(() => null);");
    assert.equal(gate > 0, true);
    assert.equal(route.slice(gate, gate + 260).includes("await refund();") && route.slice(gate, gate + 260).includes("return askJson(arkAsleepBody(sleepBlock), 409);"), true);
    // After the under-13 refusal and the day's limit, before the turn's own work.
    assert.equal(gate > route.indexOf('if (ageBand === "under_13") {') && gate > route.indexOf('error: "limit_reached"'), true);
    assert.equal(gate < route.indexOf("const ownsCapture = Boolean(card"), true);
    // The page says it in the Ark's own word, and a call ends its listening on it.
    const thread = readFileSync("src/components/ask-animaldex/use-ask-thread.ts", "utf8");
    assert.equal(thread.includes('if (refusal.error === "animal_asleep") throw new AskAsleepError('), true);
    assert.equal(thread.includes('if (error instanceof AskAsleepError) return "asleep";'), true);
});

const message = (more: Partial<AskMessage>): AskMessage => ({
    id: "m", role: "assistant", text: "Something went wrong.", status: "failed", createdAt: new Date(1_000_000).toISOString(), ...more
} as AskMessage);

test("a call finds the turn that failed since it was sent: the last message of a thread, the animal's, failed", () => {
    const failed = message({});
    assert.equal(failedTurnSince({a: [message({role: "user", status: "complete"}), failed]}, 1_000_000), failed);
    // An older failure, a complete reply, or a thread that ends on their own message is not it.
    assert.equal(failedTurnSince({a: [failed]}, 1_000_000 + 5_000), null);
    assert.equal(failedTurnSince({a: [message({status: "complete"})]}, 1_000_000), null);
    assert.equal(failedTurnSince({a: [failed, message({role: "user", status: "complete"})]}, 1_000_000), null);
    assert.equal(failedTurnSince({}, 0), null);
    // The newest of several.
    const newer = message({id: "n", createdAt: new Date(1_000_500).toISOString()});
    assert.equal(failedTurnSince({a: [failed], b: [newer]}, 1_000_000), newer);
});

test("what the call says: the chat's own words; the day's limit, no Credits and asleep end the listening, a hiccup does not", () => {
    const labels = {failedLimitSignedIn: "Pesan hari ini habis.", failedNoCredits: "Kredit habis.", errorOffline: "Kamu sedang offline.", errorGeneric: "Coba lagi."};
    assert.deepEqual(callTurnFailureOf(message({limitNotice: "free"}), labels), {message: "Pesan hari ini habis.", ends: true});
    assert.deepEqual(callTurnFailureOf(message({limitNotice: "credits"}), labels), {message: "Kredit habis.", ends: true});
    assert.deepEqual(callTurnFailureOf(message({failureKind: "offline"}), labels), {message: "Kamu sedang offline.", ends: false});
    assert.deepEqual(callTurnFailureOf(message({failureKind: "asleep", text: "Tidur"}), labels), {message: "Tidur", ends: true});
    // No words for it (or none given): the stored text stands in, never nothing.
    assert.deepEqual(callTurnFailureOf(message({failureKind: "timeout"}), labels), {message: "Something went wrong.", ends: false});
    assert.deepEqual(callTurnFailureOf(message({limitNotice: "pro"}), null), {message: "Something went wrong.", ends: true});
});

test("the call: a failed turn is said, a limit ends the listening, and a talked-over reply keeps its cards", () => {
    const controller = readFileSync("src/components/ask-animaldex/voice-call/voice-call-controller.ts", "utf8");
    const screen = readFileSync("src/components/ask-animaldex/voice-call/voice-call-screen.tsx", "utf8");
    assert.equal(screen.includes("const failed = failedTurnSince(askSessionStore.all(), asked);"), true);
    assert.equal(screen.includes("throw new CallTurnFailure(failure.message, failure.ends);"), true);
    assert.equal(controller.includes('this.set({phase: "failed", failure: failed.message, said: "", spokenWords: []});'), true);
    assert.equal(controller.includes("notice: failed?.message ?? null"), true);
    assert.equal(screen.includes("state.notice ?? copy.listening"), true);
    // Only a reply that is taken back is cancelled; the turn's last frame is kept after a talk-over.
    assert.equal(controller.includes("if (this.carriesOn) this.params.cancelAsk();"), true);
    assert.equal(controller.includes("if (reply && !this.carriedOn) this.set({finished: {reply, done: this.turnDone}});"), true);
    const frames = controller.indexOf("if (frame.done === true) {");
    assert.equal(frames > 0 && frames < controller.indexOf("if (this.talkedOver) return;", frames), true);
    // The failure helper and the read of an order stay out of every page's first JS: only the call screen imports them.
    const button = readFileSync("src/components/ask-animaldex/voice-call/ask-voice-call-button.tsx", "utf8");
    assert.equal(button.includes("call-turn-failure"), false);
    assert.equal(button.includes('voice-call-controller"') && !/import type[^;]*voice-call-controller/.test(button) && /import \{[^}]*\} from "@\/components\/ask-animaldex\/voice-call\/voice-call-controller"/.test(button), false);
});
