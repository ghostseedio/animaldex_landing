// TALK-WEB-CALLS: voice calls on the website that do not break, one test per point. The chat's own hook and the call's own controller are
// driven here, with the network and the recognizer played by the test.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {createElement} from "react";
import {renderToString} from "react-dom/server";

import {askSessionStore} from "@/components/ask-animaldex/ask-session-store";
import {useAskThread} from "@/components/ask-animaldex/use-ask-thread";
import {CallMicrophone} from "@/components/ask-animaldex/voice-call/call-audio";
import {CallTurnFailure, VoiceCallController} from "@/components/ask-animaldex/voice-call/voice-call-controller";
import {CallListenError} from "@/components/ask-animaldex/voice-call/call-listener";
import {awareUpstreamBody} from "@/lib/ark-aware";
import {callCopy, callCopyWith} from "@/lib/ask-animaldex/call-copy";
import * as retry from "@/lib/ask-animaldex/call-retry";
import {mergeServerThread, type ServerChatRow} from "@/lib/ask-animaldex/chat-sync";
import {createAskMessage, loadAskThreads, saveAskThreads} from "@/lib/ask-animaldex/thread";

type Body = Record<string, unknown>;
type Thread = {
    send: (question: string, options?: Record<string, unknown>) => Promise<string | null>;
    retry: (id: string) => void;
    stop: (keep?: string, unanswered?: boolean) => void;
};

let threads = 0;
/** The chat's hook, as the page has it, on a thread of its own. */
function openChat() {
    const key = `species:calls-${threads += 1}`;
    let api: Thread | null = null;
    const Chat = () => {
        api = useAskThread({threadKey: key, subject: {scope: "species", slug: "lion"}, locale: "en"} as unknown as Parameters<typeof useAskThread>[0]) as unknown as Thread;
        return null;
    };
    renderToString(createElement(Chat));
    return {key, chat: api as unknown as Thread, thread: () => askSessionStore.messages(key)};
}

const encoder = new TextEncoder();
/** A stream of frames; `breaks`: the connection goes after them. */
function stream(frames: Body[], breaks = false): Response {
    let index = 0;
    return new Response(new ReadableStream({
        pull(controller) {
            if (index < frames.length) controller.enqueue(encoder.encode(`data: ${JSON.stringify(frames[index++])}\n\n`));
            else if (breaks) controller.error(new TypeError("network error"));
            else controller.close();
        }
    }), {status: 200, headers: {"Content-Type": "text/event-stream"}});
}

/** Plays the server: each request takes the next answer. Returns what was sent. */
async function withServer(answers: Array<() => Response | Promise<Response>>, run: (sent: Body[]) => Promise<void>) {
    const real = globalThis.fetch;
    const sent: Body[] = [];
    globalThis.fetch = (async (_url: unknown, init?: RequestInit) => {
        sent.push(JSON.parse(String(init?.body)) as Body);
        const answer = answers[sent.length - 1];
        if (!answer) throw new TypeError("no more answers");
        return answer();
    }) as typeof fetch;
    try {
        await run(sent);
    } finally {
        globalThis.fetch = real;
    }
}
const json = (body: unknown) => new Response(JSON.stringify(body), {status: 200, headers: {"Content-Type": "application/json"}});
const down = () => Promise.reject(new TypeError("Failed to fetch"));
const whole = (answer: string) => () => json({answer, follow_up_prompts: []});
const spoken = (answer: string) => () => stream([{delta: answer}, {done: true, follow_up_prompts: []}]);
const ID = /^[0-9a-f-]{36}$/;

type Heard = {listen: () => Promise<string | null>};
/** The call itself, its recognizer and voice played by the test. */
function openCall(hearing: Heard, params: Record<string, unknown>) {
    const states: Array<Record<string, unknown>> = [];
    const context = {resume: async () => undefined, suspend: async () => undefined, createAnalyser: () => ({}), createGain: () => ({}), currentTime: 0};
    const call = new VoiceCallController({context, language: "en-US", hints: [], copy: callCopy("en"), ask: async () => null, cancelAsk: () => undefined, ...params} as unknown as ConstructorParameters<typeof VoiceCallController>[0]);
    Object.assign(call, {
        microphone: {start: async () => undefined, stop: () => undefined, cancelsEcho: false, decibels: () => -120},
        voice: {stop: () => undefined, beginStream: () => undefined, enqueue: () => undefined, finishStream: async () => undefined, playClip: async () => undefined, decibels: () => -120},
        hearing: {cancelTurn: () => undefined, stop: () => undefined, ...hearing}
    });
    call.subscribe(() => states.push({...call.snapshot()}));
    return {call, states};
}
const until = async (done: () => boolean, ms = 4_000) => {
    const end = Date.now() + ms;
    while (!done() && Date.now() < end) await new Promise((resolve) => setTimeout(resolve, 10));
    assert.equal(done(), true, "it did not come to that in time");
};

test("1. a dropped connection comes back by itself: three asks at most in all, the words so far stay", async () => {
    const {chat, thread} = openChat();
    const seen: string[] = [];
    await withServer([() => stream([{delta: "I sleep "}], true), down, spoken("I sleep in the shade.")], async (sent) => {
        const reply = await chat.send("Where do you sleep?", {
            onCallEvent: () => undefined,
            onCallConnection: (state: {reconnecting: boolean}) => seen.push(`${state.reconnecting ? "away" : "back"}: ${thread().at(-1)?.text.trim()}`)
        });
        assert.equal(reply, "I sleep in the shade.");
        assert.equal(sent.length, 3);
        assert.equal(new Set(sent.map((body) => body.requestId)).size, 1);
    });
    assert.equal(seen.includes("away: I sleep"), true, "the words so far stay while it reconnects");
    assert.deepEqual(thread().map((message) => [message.role, message.status]), [["user", "complete"], ["assistant", "complete"]]);
    // Three asks in all under one id, whatever went wrong: the server gives two repeats for free, a fourth ask would be paid for again.
    assert.deepEqual([0, 1, 2, 3].map((dropped) => retry.callRetryWait("dropped", {dropped, failed: 0})), [1_000, 2_000, null, null]);
    assert.deepEqual([retry.callRetryWait("failed", {dropped: 1, failed: 0}) !== null, retry.callRetryWait("failed", {dropped: 2, failed: 0}), retry.callRetryWait("dropped", {dropped: 1, failed: 1})], [true, null, null]);
});

test("1. one turn is sent three times at most, whatever goes wrong on the way", async () => {
    const broken = () => new Response("{}", {status: 503});
    for (const answers of [[down, down, down, spoken("no")], [broken, down, down, spoken("no")], [down, broken, broken, spoken("no")]]) {
        const {chat} = openChat();
        await withServer(answers, async (sent) => {
            await chat.send("Are you there?", {onCallEvent: () => undefined, onCallConnection: () => undefined});
            assert.equal(sent.length, 3);
            assert.equal(new Set(sent.map((body) => body.requestId)).size, 1);
        });
    }
    assert.equal(retry.CALL_ONLINE_WAIT_MS, 8_000);
});

/** A real microphone (`CallMicrophone`) on a call, its track played by the test. */
async function withTrack(run: (track: {stopped: boolean}, microphone: CallMicrophone) => Promise<void>) {
    const track = {stopped: false, stop() { this.stopped = true; }, getSettings: () => ({echoCancellation: false})};
    const node = () => ({connect: () => undefined, disconnect: () => undefined, fftSize: 0});
    const media = Object.getOwnPropertyDescriptor(navigator, "mediaDevices");
    Object.defineProperty(navigator, "mediaDevices", {configurable: true, value: {getUserMedia: async () => ({getAudioTracks: () => [track], getTracks: () => [track]})}});
    try {
        await run(track, new CallMicrophone({createMediaStreamSource: node, createAnalyser: node} as unknown as AudioContext));
    } finally {
        if (media) Object.defineProperty(navigator, "mediaDevices", media);
        else delete (navigator as unknown as Record<string, unknown>).mediaDevices;
    }
}

test("2. a call that has stopped lets go of the microphone at once: hearing failed, the voice used up, the day's limit", async () => {
    const cases: Array<[string, Heard, Record<string, unknown>]> = [
        ["failed", {listen: async () => { throw new CallListenError("not-allowed"); }}, {}],
        ["voiceUsedUp", {listen: async () => "Hello there"}, {ask: async () => "Hi.", speak: async () => ({kind: "limit"})}],
        ["voiceUsedUp", {listen: async () => "Hello there"}, {ask: async (_said: string, onEvent: (frame: Body) => void) => {
            onEvent({call_voice: {available: false, reason: "speech_limit_reached"}});
            return "Hi.";
        }}],
        ["failed", {listen: async () => "Hello there"}, {ask: async () => { throw new CallTurnFailure("Used up.", true); }}]
    ];
    for (const [phase, hearing, params] of cases) {
        await withTrack(async (track, microphone) => {
            const {call} = openCall(hearing, params);
            Object.assign(call, {microphone});
            call.start();
            await until(() => call.phase === phase);
            assert.equal(track.stopped, true, `${phase}: the track is stopped without the screen closing`);
        });
    }
});

test("1. the recognizer's connection comes back too, shown as Reconnecting, with what was heard before it went", async () => {
    let listens = 0;
    const asked: string[] = [];
    const {call, states} = openCall({
        listen: async (...args: unknown[]) => {
            listens += 1;
            const partial = args[1] as (text: string) => void;
            if (listens === 1) {
                partial("tell me");
                throw new CallListenError("network");
            }
            if (listens === 2) return "about your day";
            return new Promise<string | null>(() => undefined);
        }
    } as unknown as Heard, {ask: async (said: string) => { asked.push(said); return "It was long."; }});
    call.start();
    await until(() => asked.length === 1);
    assert.deepEqual(asked, ["tell me about your day"]);
    assert.equal(states.some((state) => state.reconnecting === true && state.heard === "tell me"), true);
    assert.equal(states.some((state) => state.phase === "failed"), false);
    call.end();
    assert.deepEqual([callCopy("en").reconnecting, callCopy("id").reconnecting], ["Reconnecting…", "Menghubungkan ulang…"]);
    assert.equal(callCopyWith("de", {connecting: "Verbinden…"}).reconnecting, "Verbinden…", "never an English word in another language");
});

test("2. a call's turn asked again is the same turn: call, keeps_call and its id, in one piece and from the chat's Try again", async () => {
    const {chat, thread} = openChat();
    await withServer([() => stream([{audio: "AAAA", sample_rate: 24000}, {delta: "I "}], true), whole("I rest."), whole("I rest again.")], async (sent) => {
        await chat.send("What do you do?", {onCallEvent: () => undefined, onCallConnection: () => undefined});
        assert.equal(sent.length, 2);
        assert.equal(sent[1].mode, "complete", "some of its voice was heard: the rest comes in one piece");
        const asked = thread()[0];
        askSessionStore.replace(openKey(thread), [asked, createAskMessage("assistant", "", {status: "failed"})]);
        chat.retry(thread()[1].id);
        await until(() => sent.length === 3 && thread().at(-1)?.status === "complete");
        for (const body of sent) assert.deepEqual([body.call, body.keeps_call, body.requestId], [true, true, asked.id]);
        assert.match(asked.id, ID);
    });
});
/** The key of the thread a test has open. */
function openKey(thread: () => unknown): string {
    return Object.keys(askSessionStore.all()).find((key) => askSessionStore.messages(key) === thread()) ?? "";
}

test("3. an answer the page takes itself is kept: the action, eight lines at most, each id once", async () => {
    const capture = "11111111-1111-4111-8111-111111111111";
    const id = (n: number) => `22222222-2222-4222-8222-2222222222${String(n).padStart(2, "0")}`;
    const line = (n: number, who = "person") => ({id: id(n), who, text: `line ${n}`, at: "2026-12-25T10:00:00.000Z"});
    const body = awareUpstreamBody({action: "keep", capture_id: capture, keeps_call: true, surface: "web", lines: [line(1, "animal"), line(2), line(2), {...line(3), who: "server"}, {...line(4), id: "x"}], junk: 1});
    assert.deepEqual(body, {action: "keep", capture_id: capture, keeps_call: true, surface: "web", lines: [line(1, "animal"), line(2)]});
    assert.equal((awareUpstreamBody({action: "keep", capture_id: capture, lines: Array.from({length: 12}, (_, n) => line(n))}) as {lines: unknown[]}).lines.length, 8);
    assert.equal(awareUpstreamBody({action: "keep", capture_id: capture, lines: []}), null);

    const {awareKeep} = await import("@/components/ark/ark-aware-actions");
    const sent: string[] = [];
    await awareKeep(capture, [line(1, "animal") as never, line(2) as never], (async (_url: unknown, init: RequestInit) => {
        sent.push(String(init.body));
        return sent.length === 1 ? new Response(null, {status: 503}) : json({ok: true});
    }) as never, [1, 1]);
    assert.equal(sent.length, 2);
    assert.equal(sent[0], sent[1], "sent again with the same ids");
});

test("3. a question answered aloud stands in the thread and is sent to be kept", () => {
    // (The page's "aloud" state is set by the animal's own offer, inside the hook: the wiring is read here, the parts are run above.)
    const source = readFileSync("src/components/ask-animaldex/use-aware-chat.ts", "utf8");
    const hear = source.slice(source.indexOf("const hear = "));
    assert.match(hear, /createAskMessage\("user", said\.trim\(\)\)/);
    assert.match(hear, /awareKeep\(captureId, kept\)/);
});

test("4. they spoke on after a pause: one message, and its first half does not come back with the next read", () => {
    const half = createAskMessage("user", "Tell me about", {call: true});
    const before = [createAskMessage("user", "Hello"), createAskMessage("assistant", "Hi.")];
    const taken = retry.withoutFirstHalf([...before, half]);
    assert.deepEqual([taken.thread, taken.joins], [before, [half.id]]);
    assert.deepEqual(retry.withoutFirstHalf(before).joins, [], "an answer that stands is never taken back");

    const message = createAskMessage("user", "Tell me about your cubs", {call: true, joins: taken.joins});
    const local = [...before, message, createAskMessage("assistant", "They are loud.")];
    const box = new Map<string, string>();
    const storage = {getItem: (key: string) => box.get(key) ?? null, setItem: (key: string, value: string) => void box.set(key, value), removeItem: (key: string) => void box.delete(key)};
    saveAskThreads(storage, {t: local});
    const kept = loadAskThreads(storage).t;
    const row = (patch: Partial<ServerChatRow>): ServerChatRow => ({id: "r", role: "user", body: "", client_message_id: null, reply_to: null, is_greeting: false, meta: {}, created_at: half.createdAt, ...patch});
    assert.equal(mergeServerThread(kept, [
        row({id: "a", body: half.text, client_message_id: half.id}),
        row({id: "b", role: "assistant", body: "About what?", reply_to: half.id})
    ]), null);
});

test("5. closed before the animal speaks: the question stays, with Try again under it", async () => {
    const {chat, thread} = openChat();
    const real = globalThis.fetch;
    globalThis.fetch = ((_url: unknown, init?: RequestInit) => new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
    })) as typeof fetch;
    try {
        const asking = chat.send("Are you there?", {onCallEvent: () => undefined, onCallConnection: () => undefined});
        chat.stop(undefined, true);
        await asking;
    } finally {
        globalThis.fetch = real;
    }
    assert.deepEqual(thread().map((message) => [message.role, message.status, message.failureKind ?? null]), [["user", "complete", null], ["assistant", "failed", "unanswered"]]);

    const stops: string[] = [];
    let listens = 0;
    const {call} = openCall({listen: async () => ((listens += 1) === 1 ? "Are you there?" : new Promise<string | null>(() => undefined))}, {
        ask: () => new Promise(() => undefined),
        cancelAsk: (how: string) => stops.push(how)
    });
    call.start();
    await until(() => call.phase === "thinking");
    call.end();
    assert.deepEqual(stops, ["unanswered"]);
});

test("6. a failed turn is asked again once by itself; a limit is not", async () => {
    const {chat, thread} = openChat();
    const options = () => ({onCallEvent: () => undefined, onCallConnection: () => undefined});
    const broken = () => new Response(JSON.stringify({error: "unavailable"}), {status: 503});
    await withServer([broken, spoken("Now I hear you.")], async (sent) => {
        assert.equal(await chat.send("Can you hear me?", options()), "Now I hear you.");
        assert.equal(sent.length, 2);
        assert.equal(sent[0].requestId, sent[1].requestId);
    });
    await withServer([broken, broken, spoken("no")], async (sent) => {
        assert.equal(await chat.send("And now?", options()), null);
        assert.equal(sent.length, 2, "once, then it is told");
    });
    assert.equal(thread().at(-1)?.status, "failed");
    await withServer([() => new Response("{}", {status: 429}), spoken("no")], async (sent) => {
        await chat.send("One more?", options());
        assert.equal(sent.length, 1);
    });
});
