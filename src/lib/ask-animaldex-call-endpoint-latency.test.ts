import assert from "node:assert/strict";
import test, {afterEach, beforeEach} from "node:test";
import {CallListener} from "@/components/ask-animaldex/voice-call/call-listener";
import type {CallMicrophone} from "@/components/ask-animaldex/voice-call/call-audio";

// WEB-ARK-VOICE (owner 2026-12-21: "try get animals to respond as fast as possible so it feels live"): the first wait between the
// end of their speech and the animal's first sound is the call's end-of-turn silence. This drives the REAL `CallListener` with a
// scripted recognizer and fake timers and measures, in virtual milliseconds, from the recognizer's last word to the turn being
// sent. Before this lane: a finished sentence or a question 1300 ms, a sentence Chrome settled 1300, one left open 2400.

type Results = {length: number; [index: number]: {isFinal: boolean; length: number; 0: {transcript: string}}};

class FakeRecognition {
    static last: FakeRecognition | null = null;
    lang = "";
    continuous = false;
    interimResults = false;
    maxAlternatives = 1;
    onresult: ((event: {resultIndex: number; results: Results}) => void) | null = null;
    onerror: ((event: {error: string}) => void) | null = null;
    onend: (() => void) | null = null;
    start() {
        FakeRecognition.last = this;
    }
    stop() {}
    abort() {}
    say(transcript: string, isFinal: boolean) {
        const result = {isFinal, length: 1, 0: {transcript}};
        this.onresult?.({resultIndex: 0, results: {length: 1, 0: result}});
    }
}

const quiet = {cancelsEcho: false, track: null, decibels: () => -90} as unknown as CallMicrophone;

/** The slice of node:test's fake timers these tests use (the repo's @types/node types the test context without `mock`). */
type FakeTimers = {enable(options: {apis: string[]}): void; tick(ms: number): void};
const fake = (t: unknown): FakeTimers => (t as {mock: {timers: FakeTimers}}).mock.timers;

beforeEach(() => {
    (globalThis as unknown as {window: unknown}).window = {SpeechRecognition: FakeRecognition};
});
afterEach(() => {
    delete (globalThis as unknown as {window?: unknown}).window;
    FakeRecognition.last = null;
});

/** Milliseconds from the recognizer's last word to `listen()` resolving, for these results (the last one being the last word). */
async function endpointDelay(timers: FakeTimers, results: Array<{text: string; final: boolean}>): Promise<number> {
    const listener = new CallListener(quiet);
    let heardAt: number | null = null;
    let elapsed = 0;
    const turn = listener.listen("en-US", () => undefined).then((said) => {
        heardAt = elapsed;
        return said;
    });
    const recognition = FakeRecognition.last!;
    let lastWordAt = 0;
    for (const result of results) {
        recognition.say(result.text, result.final);
        lastWordAt = elapsed;
        // (Words come every 200 ms while they speak.)
        timers.tick(200);
        elapsed += 200;
    }
    // Their last word is 200 ms back; wait out the silence, a millisecond at a time.
    while (heardAt === null && elapsed < 10_000) {
        timers.tick(10);
        elapsed += 10;
        await Promise.resolve();
    }
    await turn;
    return (heardAt ?? Infinity) - lastWordAt;
}

test("a question is sent 450 ms after its last word (it was 1300)", async (t) => {
    const timers = fake(t);
    timers.enable({apis: ["setTimeout"]});
    const ms = await endpointDelay(timers, [{text: "where", final: false}, {text: "where do you", final: false}, {text: "where do you sleep?", final: false}]);
    assert.ok(ms >= 450 && ms <= 480, `${ms} ms`);
});

test("a finished sentence is sent 750 ms after its last word (it was 1300)", async (t) => {
    const timers = fake(t);
    timers.enable({apis: ["setTimeout"]});
    const ms = await endpointDelay(timers, [{text: "I", final: false}, {text: "I like your feathers.", final: false}]);
    assert.ok(ms >= 750 && ms <= 780, `${ms} ms`);
});

test("a sentence the recognizer settled itself (Chrome: no punctuation) is sent 500 ms after (it was 1300)", async (t) => {
    const timers = fake(t);
    timers.enable({apis: ["setTimeout"]});
    const ms = await endpointDelay(timers, [{text: "where", final: false}, {text: "where do you sleep", final: false}, {text: "where do you sleep", final: true}]);
    assert.ok(ms >= 500 && ms <= 530, `${ms} ms`);
});

test("a thought left open waits 1700 ms (it was 2400): a pause to think is still not the end", async (t) => {
    const timers = fake(t);
    timers.enable({apis: ["setTimeout"]});
    const ms = await endpointDelay(timers, [{text: "I was", final: false}, {text: "I was wondering about", final: false}]);
    assert.ok(ms >= 1700 && ms <= 1730, `${ms} ms`);
});
