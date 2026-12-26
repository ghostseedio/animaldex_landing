// TALK-WEB-CALLS-2: the second round on voice calls, points 3 to 8 (1 and 2 are in talk-web-calls.test.ts). The chat's own hooks, the
// call's turns and the call's controller are driven here, with the network and the recognizer played by the test.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {createElement} from "react";
import {renderToString} from "react-dom/server";

import {askSessionStore} from "@/components/ask-animaldex/ask-session-store";
import {useAskThread} from "@/components/ask-animaldex/use-ask-thread";
import {useAwareChat} from "@/components/ask-animaldex/use-aware-chat";
import {createCallTurns} from "@/components/ask-animaldex/voice-call/call-turns";
import {CallTurnFailure, VoiceCallController} from "@/components/ask-animaldex/voice-call/voice-call-controller";
import {callCopy} from "@/lib/ask-animaldex/call-copy";
import {callTurnFailureOf, failedTurnSince} from "@/lib/ask-animaldex/call-turn-failure";
import {mergeServerThread, type ServerChatRow} from "@/lib/ask-animaldex/chat-sync";
import {createAskMessage, loadAskThreads, saveAskThreads, type AskMessage} from "@/lib/ask-animaldex/thread";

type Body = Record<string, unknown>;
const CAPTURE = "11111111-1111-4111-8111-111111111111";
const SPECIES = "33333333-3333-4333-8333-333333333333";
const STEP = "44444444-4444-4444-8444-444444444444";
const TURN = {wentOn: false, onConnection: () => undefined};
const tick = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));
const until = async (done: () => boolean, ms = 8_000) => {
    const end = Date.now() + ms;
    while (!done() && Date.now() < end) await tick(10);
    assert.equal(done(), true, "it did not come to that in time");
};
const json = (body: unknown) => new Response(JSON.stringify(body), {status: 200, headers: {"Content-Type": "application/json"}});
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
const down = () => Promise.reject(new TypeError("Failed to fetch"));
async function withFetch(answer: (url: string, body: Body, signal?: AbortSignal | null) => Response | Promise<Response>, run: () => Promise<void>) {
    const real = globalThis.fetch;
    globalThis.fetch = (async (url: unknown, init?: RequestInit) => answer(String(url), JSON.parse(String(init?.body)) as Body, init?.signal)) as typeof fetch;
    try {
        await run();
    } finally {
        globalThis.fetch = real;
    }
}

let threads = 0;
const nextKey = () => `species:calls2-${threads += 1}`;
type Thread = {send: (question: string, options?: Body) => Promise<string | null>; retry: (id: string) => void; stop: (keep?: string, unanswered?: boolean) => void};
function openChat() {
    const key = nextKey();
    let api: Thread | null = null;
    renderToString(createElement(() => {
        api = useAskThread({threadKey: key, subject: {scope: "species", slug: "lion"}, locale: "en"} as unknown as Parameters<typeof useAskThread>[0]) as unknown as Thread;
        return null;
    }));
    return {key, chat: api as unknown as Thread, thread: () => askSessionStore.messages(key)};
}

/** The call itself, its recognizer and voice played by the test. */
function openCall(hearing: Body, params: Body, talkOver?: Body) {
    const context = {resume: async () => undefined, suspend: async () => undefined, createAnalyser: () => ({}), createGain: () => ({}), currentTime: 0};
    const call = new VoiceCallController({context, language: "en-US", hints: [], copy: callCopy("en"), ask: async () => null, cancelAsk: () => undefined, ...params} as unknown as ConstructorParameters<typeof VoiceCallController>[0]);
    const hears = (over: Body) => ({cancelTurn: () => undefined, stop: () => undefined, ...over});
    Object.assign(call, {
        microphone: {start: async () => undefined, stop: () => undefined, cancelsEcho: Boolean(talkOver), decibels: () => -120},
        voice: {stop: () => undefined, beginStream: () => undefined, enqueue: () => undefined, finishStream: async () => undefined, playClip: async () => undefined, decibels: () => -120},
        hearing: hears(hearing),
        ...(talkOver ? {serverHearing: hears({setAnimalTalking: () => undefined, wordsOverAnimal: (words: string) => words.split(" ").length, ...talkOver})} : {})
    });
    return call;
}

/** A chat with its Warmup, as the page has it: two questions, the answers checked by the test's server. */
function openQuiz(first: AskMessage[], picks: Array<number | null>) {
    const key = nextKey();
    askSessionStore.replace(key, first);
    const posts: Body[] = [];
    const sent: string[] = [];
    const answers: number[] = [];
    const question = (index: number) => createAskMessage("assistant", "", {warmup: {runId: "run", speciesProfileId: SPECIES, index, total: 2, prompt: index === 0 ? "What do I eat?" : "Where do I sleep?", choices: index === 0 ? ["Grass", "Fish"] : ["In a den", "In a tree"]}});
    const questionNow = () => {
        const asked = [...askSessionStore.messages(key)].reverse().find((message) => message.warmup);
        return asked?.warmup && typeof asked.warmup.chosen !== "number" ? {messageId: asked.id, prompt: asked.warmup.prompt, choices: asked.warmup.choices} : null;
    };
    const change = (transform: (thread: AskMessage[]) => AskMessage[]) => askSessionStore.replace(key, transform(askSessionStore.messages(key)));
    const params = {
        enabled: true, captureId: CAPTURE, speciesProfileId: SPECIES, animalId: null, animalName: "Luna", slug: null, composer: "", dictationActive: false, onCall: true, animalBusy: false,
        get messages() { return askSessionStore.messages(key); },
        transformThread: change,
        updateMessage: (id: string, patch: Partial<AskMessage>) => change((thread) => thread.map((message) => (message.id === id ? {...message, ...patch} : message))),
        submit: (text: string) => sent.push(`typed: ${text}`),
        speak: () => undefined, stopSpeech: () => undefined,
        startWarmup: () => { change((thread) => [...thread, question(0)]); return true; },
        openWarmup: null,
        questionNow,
        answerWarmup: async (id: string, choice: number) => {
            answers.push(choice);
            change((thread) => thread.map((message) => (message.id === id && message.warmup ? {...message, warmup: {...message.warmup, chosen: choice}} : message)));
            if (answers.length === 2) return {result: "I got 2 of 2 right!"};
            change((thread) => [...thread, question(1)]);
            return {question: true as const};
        },
        guideTo: () => undefined
    };
    let aware: ReturnType<typeof useAwareChat> | null = null;
    renderToString(createElement(() => {
        aware = useAwareChat(params as unknown as Parameters<typeof useAwareChat>[0]);
        return null;
    }));
    const turns = createCallTurns(() => ({
        threadKey: key,
        send: async (text) => {
            sent.push(text);
            change((thread) => [...thread, createAskMessage("user", text), createAskMessage("assistant", "Good.")]);
            return "Good.";
        },
        stop: () => undefined,
        hear: aware?.hearOnCall
    }));
    const server = (_url: string, body: Body) => {
        posts.push(body);
        if (body.action !== "hear") return json({ok: true});
        const pick = picks.shift();
        return json(pick === null || pick === undefined ? {ok: true, pick: null} : {ok: true, pick});
    };
    const said = () => askSessionStore.messages(key).map((message) => `${message.role}: ${message.warmup?.prompt ?? message.text}`);
    const kept = () => posts.filter((body) => body.action === "keep").flatMap((body) => body.lines as Array<{id: string; text: string}>);
    return {key, turns, server, posts, sent, answers, said, kept, question};
}
const offer = (lesson: Body, label: string) => createAskMessage("assistant", "Shall we?", {}) && {
    ...createAskMessage("assistant", "Shall we?"),
    aware: {chips: [{id: "yes", label, kind: "lesson", ...lesson}, {id: "no", label: "Not now", kind: "skip"}], seenChoices: [], line: {id: "l", topic: "lesson.x", lesson: lesson.lesson, quizWords: {right: "Yes", wrong: "No", done: "Done", again: "Which one?"}}}
} as unknown as AskMessage;

test("3. a Warmup answered on a call: taken as an answer, in the chat once, kept once, and the call goes on with it", async () => {
    const quiz = openQuiz([], [1, 0]);
    askSessionStore.replace(quiz.key, [quiz.question(0)]);
    await withFetch(quiz.server, async () => {
        assert.equal(await quiz.turns.ask("the fish", () => undefined, TURN), "Where do I sleep? In a den. In a tree.", "the call says the next question");
        assert.deepEqual(quiz.sent, [], "never a chat message");
        assert.equal(await quiz.turns.ask("in a den", () => undefined, TURN), "Good.", "the result goes to the animal as the call's turn");
        await tick();
    });
    assert.deepEqual([quiz.answers, quiz.sent], [[1, 0], ["I got 2 of 2 right!"]]);
    assert.deepEqual(quiz.said(), ["assistant: What do I eat?", "user: the fish", "assistant: Where do I sleep?", "user: in a den", "user: I got 2 of 2 right!", "assistant: Good."]);
    assert.deepEqual(quiz.kept().map((line) => line.text), ["What do I eat?", "the fish", "Where do I sleep?", "in a den"]);
    assert.equal(new Set(quiz.kept().map((line) => line.id)).size, 4);
});

test("3. words that answer nothing are an ordinary message; the call reads the page's own answering", async () => {
    const quiz = openQuiz([], [null]);
    askSessionStore.replace(quiz.key, [quiz.question(0)]);
    await withFetch(quiz.server, async () => assert.equal(await quiz.turns.ask("what is that noise", () => undefined, TURN), "Good."));
    assert.deepEqual([quiz.sent, quiz.kept()], [["what is that noise"], []]);
    const page = readFileSync("src/components/ask-animaldex/ask-conversation.tsx", "utf8");
    assert.match(page, /hear=\{awareChat\.hearOnCall\}/);
});

test("3. the quiz the animal offers by itself: a spoken yes begins it, no answer is asked again", async () => {
    const quiz = openQuiz([offer({lesson: "warmup", speciesProfileId: SPECIES}, "Two quick questions")], [0, null, 1]);
    await withFetch(quiz.server, async () => {
        assert.equal(await quiz.turns.ask("yes please", () => undefined, TURN), "What do I eat? Grass. Fish.");
        assert.equal(await quiz.turns.ask("hmm well", () => undefined, TURN), "Which one?");
        assert.equal(await quiz.turns.ask("the fish", () => undefined, TURN), "Where do I sleep? In a den. In a tree.");
        await tick();
    });
    assert.deepEqual([quiz.sent, quiz.answers], [[], [1]]);
    assert.deepEqual(quiz.said().slice(0, 3), ["assistant: Shall we?", "user: yes please", "assistant: What do I eat?"]);
    assert.equal(quiz.posts.some((body) => body.action === "skip"), false, "a yes is not letting it pass");
});

test("3. a spoken yes takes the offered Trial, a spoken no puts it off; the words go to the animal once", async () => {
    for (const [pick, words, action] of [[0, "yes", "accept"], [1, "no thanks", "skip"]] as const) {
        const quiz = openQuiz([offer({lesson: "step", stepId: STEP}, "Yes, let's")], [pick]);
        await withFetch(quiz.server, async () => { await quiz.turns.ask(words, () => undefined, TURN); });
        assert.deepEqual(quiz.posts.map((body) => body.action), ["hear", action]);
        assert.deepEqual(quiz.said(), ["assistant: Shall we?", `user: ${words}`, "assistant: Good."]);
        assert.equal(askSessionStore.messages(quiz.key)[0].aware, undefined, "its chips are gone before the words stand, so nothing counts them as a skip");
    }
});

test("3. they speak on, or close the call, while an answer is being heard: nothing is taken twice or lost", async () => {
    const quiz = openQuiz([], [1]);
    askSessionStore.replace(quiz.key, [quiz.question(0)]);
    await withFetch(quiz.server, async () => {
        const half = quiz.turns.ask("the", () => undefined, TURN);
        quiz.turns.cancelAsk("taken back");
        assert.equal(await half, null);
        assert.deepEqual([quiz.answers, quiz.said().length], [[], 1]);
    });
    const closed = openQuiz([], [null]);
    askSessionStore.replace(closed.key, [closed.question(0)]);
    await withFetch(closed.server, async () => {
        const asking = closed.turns.ask("who are you", () => undefined, TURN);
        closed.turns.cancelAsk("unanswered");
        await asking;
    });
    assert.deepEqual(askSessionStore.messages(closed.key).slice(1).map((message) => [message.text, message.failureKind ?? null]), [["who are you", null], ["", "unanswered"]]);
});

test("4. all tries failed after it had begun to speak: what was said stays, failed, and is not read again", async () => {
    const {chat, thread} = openChat();
    let asked = 0;
    let clips = 0;
    let listens = 0;
    const call = openCall({listen: () => ((listens += 1) === 1 ? Promise.resolve("Where do you sleep?") : new Promise(() => undefined))}, {
        ask: async (said: string, onEvent: unknown, turn: {onConnection: unknown}) => {
            const from = Date.now();
            const reply = await chat.send(said, {onCallEvent: onEvent, onCallConnection: turn.onConnection});
            const failed = reply === null ? failedTurnSince({t: thread()}, from) : null;
            if (failed) throw new CallTurnFailure(callTurnFailureOf(failed, {errorNetwork: "The connection was lost."}).message, false);
            return reply;
        },
        speak: async () => { clips += 1; return {kind: "none"}; }
    });
    await withFetch(() => ((asked += 1) === 1
        ? stream([{call_voice: {available: true, sample_rate: 24000}}, {delta: "I sleep in "}, {words: [{text: "I", start: 0, end: 1}, {text: "sleep", start: 1, end: 2}]}, {audio: "AAAA"}], true)
        : down()), async () => {
        call.start();
        await until(() => listens === 2);
    });
    const last = thread().at(-1);
    assert.equal(asked, 3);
    assert.deepEqual([last?.status, last?.saidSoFar], ["failed", "I sleep in"]);
    assert.equal(last?.failureKind, "network");
    assert.equal(clips, 0, "not read a second time");
    assert.equal(call.snapshot().notice, "The connection was lost.");
    call.end();
    const page = readFileSync("src/components/ask-animaldex/ask-conversation.tsx", "utf8");
    assert.equal(page.split("{message.saidSoFar ? ").length, 3, "drawn above the reason in both looks of the chat");
});

test("5. they speak during Reconnecting: the repeats end at once and their new words go", async () => {
    const asked: string[] = [];
    const stops: string[] = [];
    let over: ((partial: string) => void) | null = null;
    let finish: (words: string) => void = () => undefined;
    let release: (reply: null) => void = () => undefined;
    let first = true;
    const call = openCall({listen: () => (first ? (first = false, Promise.resolve("Tell me a story")) : new Promise(() => undefined))}, {
        ask: (said: string, onEvent: (frame: Body) => void, turn: {onConnection: (state: Body) => void}) => {
            asked.push(said);
            if (asked.length > 1) return new Promise(() => undefined);
            onEvent({call_voice: {available: true, sample_rate: 24000}});
            onEvent({audio: "AAAA"});
            turn.onConnection({reconnecting: true, startsOver: false});
            // It keeps trying until it is told to stop.
            return new Promise((resolve) => { release = resolve; });
        },
        cancelAsk: (how: string) => { stops.push(how); release(null); }
    }, {listen: (_language: string, partial: (words: string) => void) => {
        over = partial;
        return new Promise((resolve) => { finish = resolve; });
    }});
    call.start();
    await until(() => call.snapshot().reconnecting && over !== null);
    (over as unknown as (words: string) => void)("never mind that");
    finish("never mind that");
    await until(() => asked.length === 2, 1_000);
    assert.deepEqual([asked, stops], [["Tell me a story", "never mind that"], ["keeps"]]);
    call.end();
});

const row = (patch: Partial<ServerChatRow>): ServerChatRow => ({id: "r", role: "assistant", body: "", client_message_id: null, reply_to: null, is_greeting: false, meta: {}, created_at: "2026-12-25T10:00:00.000Z", ...patch});

test("6. a question the page kept, stored under its own id as `reply_to`, is not read back a second time", () => {
    const question = createAskMessage("assistant", "", {warmup: {runId: "run", speciesProfileId: SPECIES, index: 0, total: 2, prompt: "What do I eat?", choices: ["Grass", "Fish"]}});
    const again = createAskMessage("assistant", "Which one?");
    const words = createAskMessage("user", "hmm");
    const local = [question, words, again];
    assert.equal(mergeServerThread(local, [
        row({id: "a", body: "What do I eat?", reply_to: question.id}),
        row({id: "b", role: "user", body: "hmm", client_message_id: words.id}),
        row({id: "c", body: "Which one, then?", reply_to: again.id})
    ]), null);
    assert.equal(mergeServerThread([createAskMessage("user", "Hello"), createAskMessage("assistant", "Hi."), question], [row({body: "What do I eat?", reply_to: "99999999-9999-4999-8999-999999999999"})]), null);
});

test("7. a call's unanswered question is still there after the page is loaded again, with Try again; a typed one is not", () => {
    const box = new Map<string, string>();
    const storage = {getItem: (key: string) => box.get(key) ?? null, setItem: (key: string, value: string) => void box.set(key, value), removeItem: (key: string) => void box.delete(key)};
    const asked = createAskMessage("user", "Are you there?", {call: true});
    const failed = {...createAskMessage("assistant", "", {status: "failed", failureKind: "network"}), saidSoFar: "I am"} as AskMessage;
    saveAskThreads(storage, {call: [asked, failed], typed: [createAskMessage("user", "Hello?"), createAskMessage("assistant", "", {status: "failed"})]});
    const loaded = loadAskThreads(storage);
    assert.deepEqual(loaded.call?.map((message) => [message.id, message.status, message.call ?? null, message.failureKind ?? null, message.saidSoFar ?? null]), [
        [asked.id, "complete", true, null, null], [failed.id, "failed", null, "network", "I am"]
    ]);
    assert.equal(loaded.typed, undefined);
    // Answered on the server after all: the answer takes its place.
    assert.deepEqual(mergeServerThread(loaded.call, [row({body: "I am here.", reply_to: asked.id})])?.map((message) => message.text), ["Are you there?", "I am here."]);
});

test("8. the day's messages used up: the call stops, says why and offers Pro; nothing is offered where nothing may be bought", async () => {
    const labels = {failedLimitSignedIn: "That was today's messages.", limitCtaSignedIn: "See Pro", limitHrefSignedIn: "/pro", failedLimitPro: "Back tomorrow."};
    const refused = (limitNotice: "free" | "pro") => callTurnFailureOf({...createAskMessage("assistant", "", {status: "failed"}), limitNotice} as AskMessage, labels);
    assert.deepEqual(refused("free"), {message: "That was today's messages.", ends: true, offer: {label: "See Pro", href: "/pro"}});
    assert.deepEqual(refused("pro"), {message: "Back tomorrow.", ends: true});
    const call = openCall({listen: async () => "Hello there"}, {ask: async () => {
        const failure = refused("free");
        throw new (CallTurnFailure as unknown as new (message: string, ends: boolean, offer: unknown) => Error)(failure.message, failure.ends, (failure as Body).offer);
    }});
    call.start();
    await until(() => call.phase === "failed");
    assert.deepEqual([call.snapshot().failure, (call.snapshot() as unknown as Body).offer], ["That was today's messages.", {label: "See Pro", href: "/pro"}]);
    const screen = readFileSync("src/components/ask-animaldex/voice-call/voice-call-screen.tsx", "utf8");
    assert.match(screen, /href=\{offer\.href\}/);
    assert.match(screen, /chatLabels \?\? kept/, "told in the chat's own words, already here");
    // The message line, which holds the call, is not swapped for the limit notice while the call is open.
    assert.match(readFileSync("src/components/ask-animaldex/ask-conversation.tsx", "utf8"), /messenger && quota\.reached && !showingMemory && !onCall \?/);
});
