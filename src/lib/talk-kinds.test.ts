import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import React, {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {isAppFeatureOn} from "@/lib/app-feature-flags";
import {crisisReplyText} from "@/lib/ask-animaldex/crisis-helplines";
import {companionWords} from "@/lib/companion-bond";
import {decodeOrderHints} from "@/lib/ark-order-hints";
import {TALK_KINDS_WORDS_EN, decodeTalkRead, talkIdeasMode, talkKindOfNext, talkReadDue, talkRow, type TalkIdea} from "@/lib/talk-kinds";

// TALK-WEB (2026-12-25): the chat with one's own animal shows its two kinds, the lesson and the Ark.

// The test runner's transform wants React in scope, the signs already as their file loads.
(globalThis as {React?: typeof React}).React = React;
const loadIdeas = () => import("@/components/ask-animaldex/talk-ideas");

/** The server's answer as agreed on, before it is live. */
const ANSWER = {
    ok: true,
    talk: true,
    lesson: {
        parts: [{id: "story", done: true}, {id: "warmup", done: false}, {id: "trial_1", done: false}, {id: "trial_2", done: false}, {id: "trial_3", done: false}],
        done: 1, of: 5, mastered: false, title: "Find your way home", next: "warmup", wait_until: null
    },
    ark: {state: "weak", text: "New here. Easy for a hawk to catch."},
    ideas: [
        {id: "lesson.warmup", kind: "lesson", text: "Quiz me"},
        {id: "lesson.trial", kind: "lesson", text: "Give me your Trial"},
        {id: "act.hide", kind: "ark", text: "Hide from the hawk", act: "hide"},
        {id: "ark.how", kind: "ark", text: "How are you doing?"}
    ],
    locale: "en",
    as_of: "2026-12-25T15:00:00Z"
};
const ideas = decodeTalkRead(ANSWER)?.ideas ?? [];
const conversation = readFileSync("src/components/ask-animaldex/ask-conversation.tsx", "utf8");
const texts = (row: ReturnType<typeof talkRow>) => row.map((item) => ("idea" in item ? item.idea.text : `next:${item.next.label}`));
const render = async (items: ReturnType<typeof talkRow>, held = false) => renderToStaticMarkup(createElement((await loadIdeas()).default, {items, held, words: TALK_KINDS_WORDS_EN, onIdea: () => undefined, onNext: () => undefined}));

test("the agreed answer: both kinds, lesson first, the order's act with it", () => {
    assert.deepEqual(ideas.map((idea) => [idea.kind, idea.text, idea.act ?? null]), [
        ["lesson", "Quiz me", null], ["lesson", "Give me your Trial", null], ["ark", "Hide from the hawk", "hide"], ["ark", "How are you doing?", null]
    ]);
    // Read once more as our own route hands it on.
    assert.deepEqual(decodeTalkRead({ok: true, talk: true, ...decodeTalkRead(ANSWER)}), decodeTalkRead(ANSWER));
});

test("an answer without `talk` is today's: nothing of the two kinds, and the order ideas read as before", () => {
    for (const raw of [{...ANSWER, talk: undefined}, {...ANSWER, talk: "true"}, {...ANSWER, ok: false}, {ok: false, reason: "off"}, null, "talk", [ANSWER]]) assert.equal(decodeTalkRead(raw), null);
    const older = {ok: true, ordered: false, title: "Try asking", hints: [{id: "act.rest", text: "Take a rest"}]};
    assert.equal(decodeTalkRead(older), null);
    assert.deepEqual(decodeOrderHints(older)?.hints, [{id: "act.rest", words: "Take a rest"}]);
});

test("the switch off or unknown: nothing new is asked or drawn", () => {
    assert.equal(isAppFeatureOn(null, "talk_two_kinds"), false);
    assert.equal(isAppFeatureOn({}, "talk_two_kinds"), false);
    assert.equal(isAppFeatureOn({talk_two_kinds: false}, "talk_two_kinds"), false);
    const hook = readFileSync("src/components/ask-animaldex/use-talk-kinds.ts", "utf8");
    assert.match(hook, /useAppFeatureFlag\("talk_two_kinds", false, enabled && Boolean\(captureId\)\)/);
    assert.match(hook, /if \(!active \|\| !captureId\) return undefined;/);
    assert.match(hook, /if \(!active\) return OFF;/);
    // Today's row only stands back while the two kinds are there or being asked for.
    assert.match(conversation, /held: talk\.phase !== "off"/);
    assert.match(conversation, /const talkMode = talk\.phase !== "on" \? "none"/);
    // Only the person's own animal's chat: never a visit or a Trial thread.
    assert.match(conversation, /enabled: ownerChat && messenger && !subject\.ark && !aboutTrial,/);
    // The server is asked for it only when the page asked.
    assert.match(readFileSync("src/app/api/ask/order-hints/route.ts", "utf8"), /const talk = body\.talk === true;/);
});

test("an unknown kind is not drawn, nor a third of one kind, a blank, a line break or a far too long one", () => {
    const read = decodeTalkRead({...ANSWER, ideas: [
        {id: "x", kind: "game", text: "Play"}, {id: "y", text: "No kind"}, null, "text",
        {id: "a", kind: "ark", text: "One", act: "go_to:water"}, {id: "b", kind: "ark", text: "Two"}, {id: "c", kind: "ark", text: "Three"},
        {id: "d", kind: "lesson", text: " "}, {id: "e", kind: "lesson", text: "Two\nlines"}, {id: "f", kind: "lesson", text: "x".repeat(81)}, {id: "g", kind: "lesson", text: "Quiz me"}
    ]});
    assert.deepEqual(read?.ideas, [{id: "g", kind: "lesson", text: "Quiz me"}, {id: "a", kind: "ark", text: "One", act: "go_to:water"}, {id: "b", kind: "ark", text: "Two"}]);
    assert.deepEqual(decodeTalkRead({...ANSWER, ideas: null})?.ideas, []);
});

const said = {role: "assistant", status: "complete", text: "Hello."};
const calm = {last: said, awaitingHello: false, talking: false, readAloud: false, typing: false, asleep: false, gone: false, busy: false};

test("the ideas are there when it is the person's turn, under a hello and under an answer", () => {
    assert.equal(talkIdeasMode(calm), "shown");
    assert.equal(talkIdeasMode({...calm, last: null}), "shown", "an empty chat, under its name");
    assert.equal(talkIdeasMode({...calm, last: null, awaitingHello: true}), "none");
});

test("not while an answer is written or read aloud, not asleep, not gone, not under their own or a failed message", () => {
    for (const change of [{talking: true}, {readAloud: true}, {asleep: true}, {gone: true}, {busy: true}]) assert.equal(talkIdeasMode({...calm, ...change}), "none", JSON.stringify(change));
    // Typing does not bring them back.
    assert.equal(talkIdeasMode({...calm, asleep: true, typing: true}), "none");
    for (const last of [{...said, role: "user"}, {...said, status: "failed"}, {...said, status: "streaming"}, {...said, warmup: {}}]) assert.equal(talkIdeasMode({...calm, last}), "none");
});

test("never under the fixed reply to an emergency, fresh or read again later, in any language it is written in", () => {
    assert.equal(talkIdeasMode({...calm, last: {...said, atOnce: true}}), "none");
    for (const languageName of ["English", "Arabic", "German", "Spanish", "French", "Japanese", "Hindi", "Swedish", "Indonesian", "Nowhere"]) {
        for (const again of [false, true]) for (const links of [false, true]) {
            const text = crisisReplyText({languageName, country: null, again, links});
            assert.equal(talkIdeasMode({...calm, last: {...said, text}}), "none", languageName);
        }
    }
});

test("typing hides the ideas and moves nothing: the same row, out of sight and out of reach", async () => {
    assert.equal(talkIdeasMode({...calm, typing: true}), "held");
    const row = talkRow(ideas, null);
    const shown = await render(row);
    const held = await render(row, true);
    assert.match(held, /class="[^"]*\binvisible\b[^"]*" aria-hidden="true"/);
    assert.doesNotMatch(shown, /invisible|aria-hidden="true" data-testid="talk-ideas"/);
    // `visibility: hidden` keeps the room and takes it from the keyboard: all else is the same.
    const plain = (html: string) => html.replace("invisible", "").replace(' aria-hidden="true" data-testid="talk-ideas"', ' data-testid="talk-ideas"').replace(/\s+/g, "");
    assert.equal(plain(held), plain(shown));
});

test("a reply's own next chip takes the place of the idea of its kind", () => {
    assert.deepEqual((["training", "trial", "lesson", "domain", "chart"] as const).map(talkKindOfNext), Array(5).fill("lesson"));
    assert.deepEqual((["order", "see", "ark"] as const).map(talkKindOfNext), Array(3).fill("ark"));
    assert.deepEqual((["ask", "catch"] as const).map(talkKindOfNext), [null, null]);
    assert.deepEqual(texts(talkRow(ideas, {type: "domain", label: "In a team"})), ["next:In a team", "Hide from the hawk", "How are you doing?"]);
    assert.deepEqual(texts(talkRow(ideas, {type: "see", label: "Show me"})), ["Quiz me", "Give me your Trial", "next:Show me"]);
    // An offer that is no chip (the quiz, the Trials, what it could do about another animal) hides its kind and no other.
    assert.deepEqual(texts(talkRow(ideas, null, ["lesson"])), ["Hide from the hawk", "How are you doing?"]);
    assert.deepEqual(texts(talkRow(ideas, null, ["ark"])), ["Quiz me", "Give me your Trial"]);
    assert.deepEqual(talkRow(ideas, null, ["lesson", "ark"]), []);
    // Ask and catch keep their plain look under the reply; the ideas stay as they are.
    assert.deepEqual(texts(talkRow(ideas, {type: "ask", label: "Why?"})), texts(talkRow(ideas, null)));
    // No idea of its kind: it still has its own place, lesson first.
    const arkOnly: TalkIdea[] = ideas.filter((idea) => idea.kind === "ark");
    assert.deepEqual(texts(talkRow(arkOnly, {type: "lesson", label: "Your lesson"}))[0], "next:Your lesson");
    assert.match(conversation, /nextOffer=\{message\.id === nextChipId && !talkNext \? message\.next \?\? null : null\}/, "never twice");
});

test("asked again after a part is done, a Trial taken, an order given, or two minutes; never while typing", () => {
    const quiet = {partDone: false, trialTaken: false, orderGiven: false, readAt: 1_000_000, now: 1_000_000 + 120_000};
    assert.equal(talkReadDue(quiet), false);
    assert.equal(talkReadDue({...quiet, now: quiet.now + 1}), true);
    assert.equal(talkReadDue({...quiet, readAt: null}), true);
    for (const change of [{partDone: true}, {trialTaken: true}, {orderGiven: true}]) assert.equal(talkReadDue({...quiet, ...change}), true);
    assert.match(conversation, /if \(!talkWanted \|\| composer\.length > 0 \|\| isSending\) return;/);
    // An act goes along as it came; without one the words are a plain message.
    assert.match(conversation, /noteAwareOrder\(idea\.act \?\? null\);\s+submit\(idea\.text, "chip"\);/);
});

test("keyboard and screen reader: real buttons, the word before the idea, the sign hidden from the reader", async () => {
    const html = await render(talkRow(ideas, null));
    assert.equal(html.match(/<button type="button"/g)?.length, 4);
    assert.doesNotMatch(html, /tabindex/i);
    assert.equal(html.match(/focus-visible:ring-2/g)?.length, 4);
    assert.match(html, /<span class="sr-only">Lesson: <\/span>Quiz me/);
    assert.match(html, /<span class="sr-only">Ark: <\/span>Hide from the hawk/);
    assert.equal(html.match(/<svg[^>]*aria-hidden="true"/g)?.length, 4, "each has its sign: colour alone is not enough");
    // Quiet: no heading.
    assert.doesNotMatch(html, /<h\d|role="heading"/);
    assert.match(html, /bg-\[#FF9F0A\]\/\[0\.14\] text-\[#FF9F0A\]/);
});

test("Arabic: the server's words as they are, nothing pinned to a side, English where a word is not translated yet", async () => {
    const arabic = decodeTalkRead({...ANSWER, ideas: [{id: "lesson.warmup", kind: "lesson", text: "اختبرني"}]})?.ideas ?? [];
    const html = await render(talkRow(arabic, {type: "ark", label: "مكانك"}));
    assert.match(html, /اختبرني/);
    assert.match(html, /text-start/);
    assert.doesNotMatch(html, /\b(?:text-left|text-right|m[lr]-\d|p[lr]-\d)/);
    const ar = JSON.parse(readFileSync("src/data/locales/ark/ar.json", "utf8")) as {companions: unknown};
    const words = companionWords(ar.companions).ark.talk;
    for (const key of Object.keys(TALK_KINDS_WORDS_EN) as (keyof typeof TALK_KINDS_WORDS_EN)[]) assert.ok(words[key], key);
    const en = JSON.parse(readFileSync("src/data/locales/en.json", "utf8")) as {companions: {ark: {talk: unknown}}};
    assert.deepEqual(en.companions.ark.talk, TALK_KINDS_WORDS_EN);
});
