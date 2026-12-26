import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {keepLessonAnswer, lessonAsk, noteLessonAnswer, withLessonAsk, type LessonAskInput} from "@/lib/ask-animaldex/lesson-answers";
import {decodeLessonAnswers, shownLessonAnswers} from "@/lib/lesson-answers";

// The apps' own tests of the same rules: `_shared/lesson-answers.test.ts`. Made-up words.
const turn: LessonAskInput = {
    captureId: "card",
    historySync: true,
    other: false,
    read: {safety: false, sensitive: false, ark: false, app: false},
    sensitive: false,
    history: [{role: "user", content: "hi"}, {role: "assistant", content: "I drop what is heavy. What are you holding onto today?"}],
    message: "An old letter I never sent",
    lesson: {principle_name: "Letting go", reflection_questions: ["What are you holding onto?"]}
};

test("the memory call is asked one thing more, and only a plain yes is kept", async () => {
    const ask = lessonAsk(turn)!;
    assert.equal(ask.question, "What are you holding onto today?");
    const prompts = withLessonAsk({system: "s", user: "u"}, ask);
    assert.ok(prompts.system.includes("lesson_answer") && prompts.user.includes("Letting go"));
    assert.deepEqual(withLessonAsk({system: "s", user: "u"}, null), {system: "s", user: "u"});
    const calls: unknown[] = [];
    const admin = {rpc: async (name: string, args: Record<string, unknown>) => { calls.push([name, args]); return {data: true, error: null}; }};
    for (const no of [{}, null, {lesson_answer: "true"}, {lesson_answer: false}]) {
        noteLessonAnswer(ask, no);
        await keepLessonAnswer(admin, "me", "message", ask);
    }
    assert.deepEqual(calls, []);
    noteLessonAnswer(ask, {lesson_answer: true});
    await keepLessonAnswer(admin, "me", "message", ask);
    // The person's own words are not sent: the database copies them from the kept message.
    assert.deepEqual(calls, [["keep_animal_lesson_answer_v1", {p_user: "me", p_message: "message", p_question: "What are you holding onto today?"}]]);
});

test("a doubt keeps nothing", () => {
    const none = (why: string, change: Partial<LessonAskInput>) => assert.equal(lessonAsk({...turn, ...change}), null, why);
    none("someone else's card", {captureId: null});
    none("chats not kept on the server", {historySync: false});
    none("an order, a Trial, a call, a tap, emergency words", {other: true});
    none("not read", {read: null});
    none("the safety check", {read: {...turn.read, safety: true}});
    none("a question back", {message: "What do you hold onto?"});
    none("one word", {message: "Letters"});
    none("money", {message: "We're behind on the rent"});
    none("the animal asked nothing", {history: [{role: "assistant", content: "I drop what is heavy."}]});
});

test("a failed save says nothing and throws nothing", async () => {
    const ask = {...lessonAsk(turn)!, answered: true};
    const warn = console.warn;
    const lines: string[] = [];
    console.warn = (...parts: unknown[]) => { lines.push(parts.join(" ")); };
    try {
        await keepLessonAnswer({rpc: async () => { throw new Error("An old letter I never sent"); }}, "me", "message", ask);
    } finally {
        console.warn = warn;
    }
    assert.ok(!lines.join().includes("letter"));
});

test("the route keeps it after the reply and after the transcript, on the reader's own card only", () => {
    const route = readFileSync("src/app/api/ask/stream/route.ts", "utf8");
    assert.match(route, /captureId: ownsCapture \? subject\.captureId : null,\n\s+historySync: settings\.historySync,/);
    assert.match(route, /await transcriptKept;\n\s+await keepLessonAnswer\(/);
    const card = readFileSync("src/app/[locale]/(authenticated)/app/capture/[id]/capture-detail-client.tsx", "utf8");
    assert.match(card, /answers=\{viewer\.isOwner \? \{captureId: capture\.id/);
});

test("the card reads what the server sends, the newest alone until Show more", () => {
    const rows = decodeLessonAnswers([
        {id: "b", question: "Q2?", answer: "Second", answered_at: "2026-12-26T12:30:00.123456+00:00"},
        {id: "a", question: "Q1?", answer: "First", answered_at: "2026-12-20T08:00:00+00:00"},
        {id: "x", question: "Q?", answer: " ", answered_at: "2026-12-20T08:00:00+00:00"},
        null
    ])!;
    assert.deepEqual(rows.map((row) => row.answer), ["Second", "First"]);
    assert.deepEqual(shownLessonAnswers(rows, false).map((row) => row.id), ["b"]);
    assert.equal(shownLessonAnswers(rows, true).length, 2);
    assert.equal(decodeLessonAnswers({message: "no such function"}), null);
});
