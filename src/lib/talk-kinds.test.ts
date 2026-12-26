import assert from "node:assert/strict";
import {readFileSync, readdirSync} from "node:fs";
import test from "node:test";
import React, {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {isAppFeatureOn} from "@/lib/app-feature-flags";
import {crisisReplyText} from "@/lib/ask-animaldex/crisis-helplines";
import {orderActFromRequest} from "@/lib/ask-animaldex/ark-orders/chip-order";
import {createAskMessage, loadAskThreads, saveAskThreads} from "@/lib/ask-animaldex/thread";
import {companionWords} from "@/lib/companion-bond";
import {decodeOrderHints} from "@/lib/ark-order-hints";
import {TALK_KINDS_WORDS_EN, decodeTalkRead, historyReadDue, isTalkReport, cleanTalkAsk, lastMessageSentAt, talkAsk, talkAsksAfter, talkIdeasMode, talkKindOfNext, talkOfferable, talkQuiet, talkRow, talkStatusPlaces, talkStatusesAfter, talkUnsaid, type TalkIdea, type TalkRead} from "@/lib/talk-kinds";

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
/** As drawn, the filled one with a star. */
const texts = (row: ReturnType<typeof talkRow>) => row.map((item) => `${item.recommended ? "*" : ""}${"idea" in item ? item.idea.text : `next:${item.next.label}`}`);
const render = async (items: ReturnType<typeof talkRow>, held = false) => renderToStaticMarkup(createElement((await loadIdeas()).default, {items, held, words: TALK_KINDS_WORDS_EN, onIdea: () => undefined, onNext: () => undefined}));

test("the agreed answer: both kinds in the server's order, the order's act with it, the recommended one marked", () => {
    assert.deepEqual(ideas.map((idea) => [idea.kind, idea.text, idea.act ?? null]), [
        ["lesson", "Quiz me", null], ["lesson", "Give me your Trial", null], ["ark", "Hide from the hawk", "hide"], ["ark", "How are you doing?", null]
    ]);
    const two = {...ANSWER, ideas: [{id: "talk.next", kind: "ark", text: "Who is near you?", recommended: true}, {id: "lesson.warmup", kind: "lesson", text: "Quiz me", recommended: "yes"}]};
    assert.deepEqual(decodeTalkRead(two)?.ideas, [{id: "talk.next", kind: "ark", text: "Who is near you?", recommended: true}, {id: "lesson.warmup", kind: "lesson", text: "Quiz me"}]);
    // Read once more as our own route hands it on.
    for (const raw of [ANSWER, two]) assert.deepEqual(decodeTalkRead({ok: true, talk: true, ...decodeTalkRead(raw)}), decodeTalkRead(raw));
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
    assert.match(hook, /return enabled && switchedOn && known\?\.today !== undefined \? \{\.\.\.OFF, head, today: known\.today\} : \{\.\.\.OFF, head\};/);
    // Somebody who is not let in: that one answer is today's chat, not asked for again.
    assert.match(conversation, /given: talk\.today/);
    assert.match(readFileSync("src/components/ask-animaldex/use-order-hints.ts", "utf8"), /given !== undefined \? Promise\.resolve\(given\) : fetch\(/);
    // Today's row only stands back while the two kinds are there or being asked for.
    assert.match(conversation, /held: talk\.phase !== "off"/);
    assert.match(conversation, /const talkMode = talk\.phase !== "on" \? "none"/);
    // Only the person's own animal's chat: never a visit or a Trial thread.
    assert.match(conversation, /enabled: ownerChat && messenger && !subject\.ark && !aboutTrial,/);
    // The server is asked for it only when the page asked, and then told it is the web.
    assert.match(readFileSync("src/app/api/ask/order-hints/route.ts", "utf8"), /\.\.\.\(talk \? \{talk: true, platform: "web", \.\.\.cleanTalkAsk\(body\)\} : \{\}\)/);
    assert.match(readFileSync("src/app/api/ask/order-hints/route.ts", "utf8"), /const talk = body\.talk === true;/);
});

test("an unknown kind is not drawn, nor a blank, a line break, the same words twice or a far too long one; four are kept", () => {
    const read = decodeTalkRead({...ANSWER, ideas: [
        {id: "x", kind: "game", text: "Play"}, {id: "y", text: "No kind"}, null, "text",
        {id: "a", kind: "ark", text: "One", act: "go_to:water"}, {id: "b", kind: "ark", text: "Two"}, {id: "c", kind: "ark", text: "One"},
        {id: "d", kind: "lesson", text: " "}, {id: "e", kind: "lesson", text: "Two\nlines"}, {id: "f", kind: "lesson", text: "x".repeat(81)}, {id: "g", kind: "lesson", text: "Quiz me"},
        {id: "h", kind: "ark", text: "Four"}, {id: "i", kind: "ark", text: "Five"}
    ]});
    assert.deepEqual(read?.ideas, [{id: "a", kind: "ark", text: "One", act: "go_to:water"}, {id: "b", kind: "ark", text: "Two"}, {id: "g", kind: "lesson", text: "Quiz me"}, {id: "h", kind: "ark", text: "Four"}]);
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

test("no ideas under an answer to something that hurts, in this visit and shortly after; what the reply offers itself stays", () => {
    const answered = Date.parse("2026-12-26T10:00:00Z");
    const minutes = (count: number) => answered + count * 60_000;
    const last = {quiet: true, createdAt: new Date(answered).toISOString()};
    // The chat was open when it came, however long ago; opened again within half an hour; later.
    for (const [openedAt, quiet] of [[minutes(-300), true], [minutes(29), true], [minutes(30), false]] as const) assert.equal(talkQuiet(last, openedAt), quiet, String(openedAt - answered));
    for (const other of [null, {createdAt: last.createdAt}, {...last, quiet: false}]) assert.equal(talkQuiet(other, minutes(0)), false);
    assert.ok(conversation.includes("items={talkRow(talkAsking || talkQuiet(talkLast, visit.openedAt) ? [] : talkUnsaid(talkOfferable(talk.read?.ideas ?? [], openStep !== null), messages), talkReplyNext, talkOffered)}"));
    assert.deepEqual(texts(talkRow([], {type: "trial", label: "Try it"})), ["*next:Try it"]);
    // Kept with the thread, so it still holds when the page is loaded again.
    const stored = new Map<string, string>();
    const storage = {getItem: (key: string) => stored.get(key) ?? null, setItem: (key: string, value: string) => void stored.set(key, value), removeItem: (key: string) => void stored.delete(key)};
    saveAskThreads(storage, {one: [createAskMessage("user", "I feel lonely"), createAskMessage("assistant", "Sit with me.", {quiet: true}), createAskMessage("user", "And now?"), createAskMessage("assistant", "Walk.")]});
    assert.deepEqual(loadAskThreads(storage).one.map((message) => message.quiet ?? null), [null, true, null, null]);
    const hook = readFileSync("src/components/ask-animaldex/use-ask-thread.ts", "utf8");
    for (const frame of ["event", "whole"]) assert.ok(hook.includes(`quiet = ${frame}.talk_quiet === true;`), frame);
});

test("the empty field says \"Message Biscuit\" where the new Talk is on, in every language; every other chat keeps its words", () => {
    const field = conversation.slice(conversation.indexOf("const placeholder ="), conversation.indexOf("const visitorPlaceholder ="));
    const order = ['talk.phase === "on" && animalName', "words.ark.talk.message", "orderHints && animalName && !aboutTrial", "words.ark.match.askToDoSomething", "labels.sayHey"].map((part) => field.indexOf(part));
    assert.ok(order.every((place, index) => place > (order[index - 1] ?? 0)), String(order));
    const folder = "src/data/locales/ark";
    const files = ["src/data/locales/en.json", "src/data/locales/id.json", ...readdirSync(folder).filter((name) => name.endsWith(".json")).map((name) => `${folder}/${name}`)];
    const said = files.map((file) => (/"seeCard": "[^\n]*\n\s*"message": ("[^\n]*")/.exec(readFileSync(file, "utf8"))?.[1] ?? "null"));
    assert.equal(files.length, 45);
    said.forEach((words, index) => assert.equal((JSON.parse(words) as string | null)?.split("{name}").length, 2, files[index]));
    assert.equal(JSON.parse(said[0]), TALK_KINDS_WORDS_EN.message);
    // Only English says it in English.
    assert.equal(said.filter((words) => words === said[0]).length, 1);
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

test("two buttons at most, in the server's order, the recommended one filled", () => {
    const [quiz, trial, hide, how] = ideas;
    // An answer without `recommended`: the first.
    assert.deepEqual(texts(talkRow(ideas, null)), ["*Quiz me", "Give me your Trial"]);
    assert.deepEqual(texts(talkRow([hide, quiz], null)), ["*Hide from the hawk", "Quiz me"], "no sorting by kind");
    assert.deepEqual(texts(talkRow([quiz, {...how, recommended: true}], null)), ["Quiz me", "*How are you doing?"]);
    // The recommended one cannot be drawn now (no Trial is open, or just said): the one that is left is filled.
    assert.deepEqual(texts(talkRow([trial], null)), ["*Give me your Trial"]);
    assert.deepEqual(talkRow([], null), []);
});

test("a reply's own next chip or card is the recommended one, with one idea of the other kind beside it", () => {
    assert.deepEqual((["training", "trial", "lesson", "domain", "chart"] as const).map(talkKindOfNext), Array(5).fill("lesson"));
    assert.deepEqual((["order", "see", "ark"] as const).map(talkKindOfNext), Array(3).fill("ark"));
    assert.deepEqual((["ask", "catch"] as const).map(talkKindOfNext), [null, null]);
    const marked = ideas.map((idea, index) => (index === 0 ? {...idea, recommended: true as const} : idea));
    assert.deepEqual(texts(talkRow(marked, {type: "domain", label: "In a team"})), ["*next:In a team", "Hide from the hawk"]);
    assert.deepEqual(texts(talkRow(marked, {type: "see", label: "Show me"})), ["*next:Show me", "Quiz me"], "one is filled, never two");
    // An offer that is no chip (the quiz, the Trials, what it could do about another animal) is filled in its own way.
    assert.deepEqual(texts(talkRow(marked, null, ["lesson"])), ["Hide from the hawk"]);
    assert.deepEqual(texts(talkRow(marked, null, ["ark"])), ["Quiz me"]);
    assert.deepEqual(talkRow(ideas, null, ["lesson", "ark"]), []);
    assert.deepEqual(texts(talkRow(ideas, {type: "see", label: "Show me"}, ["lesson"])), ["*next:Show me"]);
    // Ask and catch keep their plain look under the reply: one idea, so that it is two in all.
    assert.deepEqual(texts(talkRow(ideas, {type: "ask", label: "Why?"})), ["*Quiz me"]);
    assert.match(conversation, /nextOffer=\{message\.id === nextChipId && !talkNext \? message\.next \?\? null : null\}/, "never twice");
});

const user = (text: string, more = {}) => createAskMessage("user", text, more);
const animal = (text: string, more = {}) => createAskMessage("assistant", text, more);

test("what is sent with the ask: the person's own words since the hello, the answer's questions, what it was about", () => {
    assert.deepEqual(talkAsk([]), {said: [], next: []});
    const hello = [user("Long ago"), animal("Old answer"), animal("Hello!", {isGreeting: true, followUpPrompts: ["Where were you?"]})];
    assert.deepEqual(talkAsk(hello), {said: [], next: ["Where were you?"]}, "nothing said at a hello");
    const long = "a".repeat(199) + "\u{1F43E}\u{1F43E}";
    const thread = [...hello, ...["One", "Two", "Three", "Four"].map((text) => user(text)), user("Said aloud", {call: true}), user("Line\n one "), user(long), user("How are you doing on the Ark?"),
        animal("Weak, but I hide well.", {followUpPrompts: ["Who hunts you?", "Set up Wild Profile", "Where do you hide?"], about: "ark"})];
    // The newest six, oldest first; nothing from before the hello, nothing the animal said, nothing said on a call; cut at 200, no sign in halves.
    assert.deepEqual(talkAsk(thread, ["Set up Wild Profile"]), {
        said: ["Two", "Three", "Four", "Line one", "a".repeat(199) + "\u{1F43E}", "How are you doing on the Ark?"],
        next: ["Who hunts you?", "Where do you hide?"], about: "ark"
    });
    // An answer that failed or is not there yet brought nothing.
    assert.deepEqual(talkAsk([...thread, user("And now?")]).next, []);
    assert.equal("about" in talkAsk([...thread, animal("...", {status: "failed", about: "ark"})]), false);
    // `about` is kept with the thread, and read from both forms of an answer and from a hello.
    const stored = new Map<string, string>();
    const storage = {getItem: (key: string) => stored.get(key) ?? null, setItem: (key: string, value: string) => void stored.set(key, value), removeItem: (key: string) => void stored.delete(key)};
    saveAskThreads(storage, {one: [user("Hi"), animal("I hid.", {about: "ark"})]});
    assert.deepEqual(talkAsk(loadAskThreads(storage).one), {said: ["Hi"], next: [], about: "ark"});
    const reader = readFileSync("src/components/ask-animaldex/use-ask-thread.ts", "utf8");
    for (const frame of ["event", "whole"]) assert.ok(reader.includes(`aboutArk = ${frame}.about === "ark";`), frame);
});

test("our own route lets only strings on, no more and no longer than agreed, and leaves out what was not sent", () => {
    assert.deepEqual(cleanTalkAsk({}), {});
    assert.deepEqual(cleanTalkAsk({said: "Hi", next: {0: "x"}, about: "lesson"}), {});
    assert.deepEqual(cleanTalkAsk({said: [], next: [], about: ["ark"]}), {said: [], next: []});
    assert.deepEqual(cleanTalkAsk({said: ["1", "2", 3, null, {text: "x"}, " ", "6", "7", "8".repeat(5000)], next: ["a", {}, "b", "c"], about: "ark"}),
        {said: ["6", "7", "8".repeat(200)], next: ["a", "b"], about: "ark"});
});

test("nothing is offered that the person has just said, typed, tapped or on a call", () => {
    const left = (...messages: ReturnType<typeof user>[]) => talkUnsaid(ideas, messages).map((idea) => idea.text);
    assert.equal(left().length, 4);
    // The answer from before comes back after three seconds: without what was tapped, and the other one is filled.
    const tapped = [animal("Hello!", {isGreeting: true}), user("Quiz me"), animal("First question.")];
    assert.deepEqual(texts(talkRow(talkUnsaid(ideas.slice(0, 2), tapped), null)), ["*Give me your Trial"]);
    assert.deepEqual(left(user(" how are you  doing")), ["Quiz me", "Give me your Trial", "Hide from the hawk"], "typed without its mark");
    assert.deepEqual(left(user("Hide from the hawk!", {call: true})), ["Quiz me", "Give me your Trial", "How are you doing?"]);
    // The animal's words are not the person's, and what was said before the hello or long ago may come again.
    assert.equal(left(user("Quiz me"), animal("Quiz me", {isGreeting: true})).length, 4);
    assert.equal(left(user("Quiz me"), ...["1", "2", "3", "4", "5", "6"].map((text) => user(text))).length, 4);
    // Other scripts end their sentences otherwise.
    assert.deepEqual(talkUnsaid([{id: "ark.how", kind: "ark", text: "元気？"}], [user("元気")]), []);
});

test("asked again as every answer ends, a hello's too; never while typing, talking or on a call", () => {
    assert.equal(talkAsksAfter(said), true);
    for (const last of [null, {...said, role: "user"}, {...said, status: "failed"}, {...said, status: "streaming"}, {...said, warmup: {}}, {...said, atOnce: true}, {...said, text: "See findahelpline.com"}]) assert.equal(talkAsksAfter(last), false, JSON.stringify(last));
    assert.doesNotMatch(conversation, /talkReadDue|TALK_READ_KEEPS_MS/, "no waiting rule");
    // Noticed while drawing, so that the ideas from before the answer are not seen under it for one frame.
    assert.match(conversation, /if \(talkedLast !== animalTalking\) \{\s*setTalkedLast\(animalTalking\);\s*if \(!animalTalking && talkAsksAfter\(messages\[messages\.length - 1\] \?\? null\)\) setTalkWanted\("answer"\);/);
    assert.match(conversation, /if \(!talkWanted \|\| talkTyping \|\| animalTalking \|\| onCall\) return;/);
    assert.match(conversation, /const talkTyping = composer\.length > 0 \|\| mentions\.length > 0;/);
    assert.match(conversation, /const talkAsking = talkWanted === "answer" \|\| \(talkTurn\.afterAnswer && talk\.asking\);/);
    // An act goes along as it came; without one the words are a plain message.
    assert.match(conversation, /noteAwareOrder\(idea\.act \?\? null\);\s+submit\(idea\.text, "chip"\);/);
});

test("keyboard and screen reader: real buttons, the word before the idea, the sign hidden from the reader", async () => {
    const html = await render(talkRow([ideas[0], ideas[2]], null));
    assert.equal(html.match(/<button type="button"/g)?.length, 2);
    assert.doesNotMatch(html, /tabindex|autofocus/i);
    assert.equal(html.match(/focus-visible:ring-2/g)?.length, 2);
    assert.match(html, /<span class="sr-only">Lesson: <\/span>Quiz me/);
    assert.match(html, /<span class="sr-only">Ark: <\/span>Hide from the hawk/);
    assert.equal(html.match(/<svg[^>]*aria-hidden="true"/g)?.length, 2, "each has its sign: colour alone is not enough");
    assert.deepEqual([...html.matchAll(/data-sign="(\w+)"/g)].map((match) => match[1]), ["lesson", "ark"]);
    assert.doesNotMatch(html, /stroke=/, "the app's own signs, filled");
    // Quiet: no heading.
    assert.doesNotMatch(html, /<h\d|role="heading"/);
});

test("the recommended one is filled with its kind's colour, words and sign dark; the other keeps its plain look, and both one shape", async () => {
    const [quiz, , hide] = ideas;
    const looks = async (row: ReturnType<typeof talkRow>) => [...(await render(row)).matchAll(/data-kind="(\w+)"( data-recommended="1")?><span class="([^"]*)"><svg[^>]*class="([^"]*)"/g)].map(([, kind, filled, look, sign]) => ({kind, filled: Boolean(filled), look, sign}));
    const [orange, quietArk] = await looks(talkRow([quiz, hide], null));
    const [green, quietLesson] = await looks(talkRow([hide, quiz], null));
    assert.deepEqual([orange, quietArk, green, quietLesson].map((one) => [one.kind, one.filled]), [["lesson", true], ["ark", false], ["ark", true], ["lesson", false]]);
    assert.match(orange.look, /bg-\[#FF9F0A\] text-canvas-950/);
    assert.match(green.look, /bg-primary-400 text-canvas-950/);
    for (const one of [orange, green]) assert.doesNotMatch(one.sign, /text-/, "the sign has the colour of the words");
    assert.match(quietLesson.look, /bg-\[#FF9F0A\]\/\[0\.14\] text-\[#FF9F0A\]/);
    assert.match(quietArk.look, /bg-white\/\[0\.05\] text-white/);
    const shape = (look: string) => look.split(" ").filter((name) => !/bg-|(?:^|:)text-(?!\[14px\])/.test(name)).join(" ");
    assert.equal(new Set([orange, quietArk, green, quietLesson].map((one) => shape(one.look))).size, 1);
    assert.doesNotMatch(orange.look + green.look, /rounded-full|shadow|blur/);
    // Dark words on either: at least 4.5 to 1, also while pressed.
    const css = readFileSync("src/app/[locale]/_assets/globals.css", "utf8");
    const token = (name: string) => (new RegExp(`--c-${name}: (\\d+) (\\d+) (\\d+);`).exec(css) ?? []).slice(1).map(Number);
    const light = (rgb: number[]) => rgb.map((part) => part / 255).map((part) => (part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4)).reduce((sum, part, index) => sum + part * [0.2126, 0.7152, 0.0722][index], 0);
    const words = [7, 16, 11];
    const pressedOrange = [255, 159, 10].map((part, index) => part * 0.8 + words[index] * 0.2);
    for (const fill of [[255, 159, 10], pressedOrange, token("primary-300"), token("primary-400"), token("primary-500")]) assert.ok((light(fill) + 0.05) / (light(words) + 0.05) >= 4.5, String(fill));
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

const read = decodeTalkRead(ANSWER) as TalkRead;
const drawStatus = async (raw: unknown, words = TALK_KINDS_WORDS_EN, locale = "en") => {
    const Status = (await import("@/components/ask-animaldex/talk-status")).default;
    const {lesson, ark} = decodeTalkRead(raw) as TalkRead;
    return renderToStaticMarkup(createElement(Status, {status: {lesson, ark}, growth: {level: null, earned: null}, words: {...companionWords({}).ark, talk: words}, locale, lessonLine: null, onArk: () => undefined}));
};
const plainText = (html: string) => html.replace(/<\/(?:p|button)>/g, " ").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();

test("the status: its lesson with five dots, then the Ark in words, with its sentence", async () => {
    assert.deepEqual(read.lesson, {parts: [true, false, false, false, false], done: 1, of: 5, mastered: false});
    assert.deepEqual(read.ark, {state: "weak", text: "New here. Easy for a hawk to catch."});
    const html = await drawStatus(ANSWER);
    assert.equal(plainText(html), "Its lesson 1 of 5 Weak on the Ark New here. Easy for a hawk to catch.");
    assert.equal(html.match(/data-done="1"/g)?.length, 1);
    assert.equal(html.match(/data-done="0"/g)?.length, 4);
    // Quiet: no heading, no box.
    assert.doesNotMatch(html, /<h\d|role="heading"|\bbg-white|border-white/);
    const all = {...ANSWER, lesson: {...ANSWER.lesson, done: 5, mastered: true, parts: ANSWER.lesson.parts.map((part) => ({...part, done: true}))}};
    assert.match(plainText(await drawStatus(all)), /^Its lesson Mastered Weak/);
});

test("every known state has its words; an unknown one, gone and not aboard draw no Ark line", async () => {
    const said: Record<string, string> = {weak: "Weak on the Ark", growing: "Growing on the Ark", strong: "Strong on the Ark", own: "On its own", safe: "Safe"};
    for (const [state, words] of Object.entries(said)) assert.equal(plainText(await drawStatus({...ANSWER, ark: {state, text: ""}})), `Its lesson 1 of 5 ${words}`);
    for (const state of ["gone", "not_aboard", "flying", null]) assert.equal(plainText(await drawStatus({...ANSWER, ark: {state, text: "x"}})), "Its lesson 1 of 5");
    assert.equal(await drawStatus({...ANSWER, ark: null, lesson: null}), "");
});

test("safe: the server's sentence alone, in one line, and the word only without a sentence", async () => {
    const safe = async (text: string | null) => drawStatus({...ANSWER, ark: {state: "safe", text}});
    const html = await safe("Safe in a zoo");
    assert.equal(plainText(html), "Its lesson 1 of 5 Safe in a zoo");
    // It is the line itself, beside the Ark's sign, not the quiet one under it.
    assert.match(html, /<bdi class="[^"]*">Safe in a zoo<\/bdi>/);
    assert.doesNotMatch(html, /text-ink-300">Safe/);
    for (const none of ["", null]) assert.equal(plainText(await safe(none)), "Its lesson 1 of 5 Safe");
    // Every other state keeps its word with the fact under it.
    assert.match(plainText(await drawStatus({...ANSWER, ark: {state: "strong", text: "Safe in a zoo"}})), /Strong on the Ark Safe in a zoo$/);
});

test("it stands where the chat opens, and once more after a part of the lesson was done", () => {
    const old = [{createdAt: "2026-12-24T10:00:00Z"}, {createdAt: "2026-12-24T10:01:00Z"}];
    const opened = Date.parse("2026-12-25T12:00:00Z");
    const first = talkStatusesAfter([], read, opened);
    assert.deepEqual([...talkStatusPlaces(first, []).keys()], [0], "an empty chat: first");
    assert.deepEqual([...talkStatusPlaces(first, old).keys()], [2], "after the last old message");
    const now = [...old, {createdAt: "2026-12-25T12:00:05Z"}, {createdAt: "2026-12-25T12:01:00Z"}, {createdAt: "2026-12-25T12:01:01Z"}];
    assert.deepEqual([...talkStatusPlaces(first, now).keys()], [2], "before the hello, and it stays there");
    // The same read again adds nothing; one more part done adds one.
    assert.equal(talkStatusesAfter(first, read, opened + 1), first);
    const further: TalkRead = {...read, lesson: {parts: [true, true, false, false, false], done: 2, of: 5, mastered: false}};
    const second = talkStatusesAfter(first, further, Date.parse("2026-12-25T12:01:30Z"));
    assert.deepEqual([...talkStatusPlaces(second, now).entries()].map(([index, status]) => [index, status.lesson?.done]), [[2, 1], [5, 2]]);
    // A new conversation, nothing in it yet: the newer one alone.
    assert.deepEqual([...talkStatusPlaces(second, []).values()].map((status) => status.lesson?.done), [2]);
});

test("the status opens what exists: the lesson's information and the Ark; it is never a message", () => {
    assert.match(conversation, /line=\{\{content, className\}\}/);
    assert.match(conversation, /askNextTapAction\(\{type: "ark", label: ""\}/);
    const sheet = readFileSync("src/components/ask-animaldex/chat-lesson-info.tsx", "utf8");
    assert.equal(sheet.match(/setOpen\(true\)/g)?.length, 2, "both ways open the one sheet, with its AI notice");
    assert.doesNotMatch(readFileSync("src/components/ask-animaldex/use-ask-thread.ts", "utf8"), /talk-kinds|talk-status/);
});

test("the status in Arabic: its own digits, nothing pinned to a side, the quiet line under the words", async () => {
    const html = await drawStatus({...ANSWER, ark: {state: "strong", text: "قوي"}}, {...TALK_KINDS_WORDS_EN, partsDone: "{done} من {total}"}, "ar-EG");
    assert.match(plainText(html), /١ من ٥/);
    assert.match(html, /<bdi [^>]*>١ من ٥<\/bdi>/, "in order while its words are still English");
    assert.doesNotMatch(html, /\b(?:text-left|text-right|m[lr]-\d|p[lr]-)/);
});

test("the menu: four rows and the rest under Settings, sounds after the voice; today's menu while the switch is off", async () => {
    const {buildAskChatMenu} = await import("@/components/ask-animaldex/ask-chat-audio");
    const item = (label: string) => ({label, onSelect: () => undefined});
    const shared = {
        labels: {chatOptions: "", voiceOff: "", voiceOn: "", hearCall: "Hear its call", animalSounds: "Sounds", soundCredits: "Whose recordings", settings: "Settings"},
        bank: {kind: "species", credits: [{}]} as unknown as Parameters<typeof buildAskChatMenu>[0]["bank"],
        soundsOn: true, onSounds: () => undefined, onHearCall: () => undefined, onCredits: () => undefined,
        settingsItems: [item("Mute"), item("Memory"), item("Not this")]
    };
    assert.deepEqual(buildAskChatMenu({...shared, settingsLead: [item("Name it"), item("Voice")]}).settings.map((row) => row.label),
        ["Name it", "Voice", "Hear its call", "Sounds", "Whose recordings", "Mute", "Memory", "Not this"]);
    assert.deepEqual(buildAskChatMenu(shared).settings.map((row) => row.label), ["Mute", "Memory", "Not this", "Hear its call", "Sounds", "Whose recordings"]);
    const rows = conversation.slice(conversation.indexOf("const talkMenuRows"), conversation.indexOf("const talkSettingsLead"));
    const at = ["words.ark.talk.seeCard", "words.ark.match.pastConversations", "...askAnotherItems"].map((row) => rows.indexOf(row));
    assert.ok(at.every((place, index) => place > (at[index - 1] ?? -1)), String(at));
    assert.doesNotMatch(rows, /debate|gather/i);
    assert.match(conversation, /const chatExtraItems: AskMenuItem\[\] = talkMenu \? talkMenuRows : \[/);
    assert.match(conversation, /const talkMenu = talk\.head;/);
});

test("an open chat asks for new messages briskly for half a minute after one was sent, then every twenty seconds", () => {
    const reads = (sentAt: number, from: number, until: number) => {
        let readAt = from;
        const at: number[] = [];
        for (let now = from + 4000; now <= until; now += 4000) if (historyReadDue({sentAt, readAt, now})) { at.push(now); readAt = now; }
        return at;
    };
    const start = 1_000_000;
    assert.equal(reads(start, start, start + 28_000).length, 7, "every four seconds");
    assert.deepEqual(reads(0, start, start + 60_000).map((at) => at - start), [20_000, 40_000, 60_000]);
    assert.equal(lastMessageSentAt([{role: "user", createdAt: "2026-12-25T12:00:00Z"}, {role: "assistant", createdAt: "2026-12-25T12:00:05Z"}]), Date.parse("2026-12-25T12:00:00Z"));
    assert.equal(lastMessageSentAt([]), 0);
    // Off: every four seconds, as before.
    assert.match(conversation, /if \(historyCalmRef\.current && !historyReadDue\(/);
    assert.match(conversation, /historyCalmRef\.current = talk\.phase === "on";/);
});

test("the server's other answers: asleep, dead, at home, mastered, no lesson, an order to a place", async () => {
    const asleep = {...ANSWER, ark: {state: "weak", text: "Asleep until 17:31"}, ideas: []};
    assert.equal(plainText(await drawStatus(asleep)), "Its lesson 1 of 5 Weak on the Ark Asleep until 17:31");
    assert.equal(await render(talkRow(decodeTalkRead(asleep)?.ideas ?? [], null)), "", "no ideas, no empty row");
    const dead = {...ANSWER, ark: {state: "gone", text: "Caught by a lion"}, ideas: []};
    assert.equal(plainText(await drawStatus(dead)), "Its lesson 1 of 5");
    assert.deepEqual(decodeTalkRead(dead)?.ideas, []);
    const home = {...ANSWER, ark: {state: "safe", text: "Safe at home"}, ideas: [{id: "ark.how", kind: "ark", text: "How are you doing on the Ark?"}]};
    assert.match(plainText(await drawStatus(home)), /1 of 5 Safe at home$/);
    assert.deepEqual(decodeTalkRead(home)?.ideas.map((idea) => idea.act ?? null), [null]);
    const mastered = {...ANSWER, lesson: {...ANSWER.lesson, done: 5, mastered: true, next: null, parts: ANSWER.lesson.parts.map((part) => ({...part, done: true}))}, ark: {state: "own", text: ""}};
    const html = await drawStatus(mastered);
    assert.equal(plainText(html), "Its lesson Mastered On its own");
    assert.equal(html.match(/data-done="1"/g)?.length, 5);
    // No lesson: no line and no dots, only the Ark.
    const none = await drawStatus({...ANSWER, lesson: null, stay_on_ark: true});
    assert.equal(plainText(none), "Weak on the Ark New here. Easy for a hawk to catch.");
    assert.doesNotMatch(none, /data-done/);
    // The place goes along as it came, and our own chat route reads it.
    const place = decodeTalkRead({...ANSWER, ideas: [{id: "go.shade", kind: "ark", text: "Go to the shade", act: "go_to:shade"}]})?.ideas[0];
    assert.equal(place?.act, "go_to:shade");
    assert.equal(orderActFromRequest(place?.act), "go_to:shade");
});

test("\"I did it\" opens the report on the open Trial and never goes out as words; without a Trial it is not there", () => {
    const story = {id: "lesson.story", kind: "lesson" as const, text: "Tell me your story"};
    const done = {id: "lesson.did_it", kind: "lesson" as const, text: "I did it"};
    const hide = {id: "act.hide", kind: "ark" as const, text: "Hide from the hawk", act: "act.hide"};
    assert.deepEqual(talkOfferable([story, done, hide], true), [story, done, hide]);
    assert.deepEqual(talkOfferable([story, done, hide], false), [story, hide]);
    assert.deepEqual([story, done, hide].map(isTalkReport), [false, true, false]);
    // In the chat: the report comes before anything is said, and the row knows whether a Trial is open.
    assert.match(conversation, /onIdea=\{\(idea\) => \{[^}]*\}\);\s*if \(isTalkReport\(idea\)\) \{\s*startReport\(\);\s*return;\s*\}[\s\S]{0,260}submit\(idea\.text, "chip"\)/);
    assert.match(conversation, /talkOfferable\(talk\.read\?\.ideas \?\? \[\], openStep !== null\)/);
    // Recommended, and no Trial is open: the other one is left, filled.
    assert.deepEqual(texts(talkRow(talkOfferable([{...done, recommended: true}, hide], false), null)), ["*Hide from the hawk"]);
});
