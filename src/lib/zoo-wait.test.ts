// The zoo wait (contract v2.3), against stand-in answers in the server's shape: who is locked, what is drawn, when it is asked, what is charged.
import assert from "node:assert/strict";
import {readFileSync, readdirSync} from "node:fs";
import test from "node:test";
import React, {createElement} from "react";
import {createRoot} from "react-dom/client";
import {renderToStaticMarkup} from "react-dom/server";
import {AppRouterContext} from "next/dist/shared/lib/app-router-context.shared-runtime";
import {askTurnVisuals} from "@/lib/ask-animaldex/rich";
import {COMPANION_WORDS_EN, companionWords} from "@/lib/companion-bond";
import {fillPluralWords} from "@/lib/plural-words";
import {decodeTalkRead} from "@/lib/talk-kinds";
import {ZOO_WAIT_WORDS_EN, decodeZooWait, zooWaitLine, zooWaitOfRefusal, zooWaitShare, type ZooWait} from "@/lib/zoo-wait";

(globalThis as {React?: typeof React}).React = React;

const CARD = "33333333-3333-4333-8333-333333333333";
const DAY = 86_400_000;
/** Noon where the test runs, so that the days are the reader's own. */
const NOW = new Date(2026, 11, 26, 12).getTime();
const at = (days: number) => new Date(NOW + days * DAY).toISOString();
const WAIT = {animal_id: "44444444-4444-4444-8444-444444444444", since: at(-18), release_at: at(12), days: 30, days_left: 12, price: null as number | null, balance: null as number | null};
const wait = (more: Partial<typeof WAIT> = {}) => decodeZooWait({...WAIT, ...more}) as ZooWait;

test("missing, null or badly formed means no lock", () => {
    for (const raw of [undefined, null, "", 12, [], {}, {...WAIT, animal_id: null}, {...WAIT, animal_id: " "}, {...WAIT, since: null}, {...WAIT, release_at: "soon"}, {...WAIT, release_at: undefined}, {...WAIT, release_at: WAIT.since}]) {
        assert.equal(decodeZooWait(raw), null, JSON.stringify(raw));
    }
    assert.deepEqual(decodeZooWait(decodeZooWait(WAIT)), decodeZooWait(WAIT), "passed on by the website's own route and read again");
    // A price that is no price is none; the wait itself stands.
    for (const price of [null, undefined, 0, -5, 2.5, "7"]) assert.equal(decodeZooWait({...WAIT, price})?.price, null);
    assert.deepEqual([decodeZooWait({...WAIT, price: 7, balance: 0})?.price, decodeZooWait({...WAIT, price: 7, balance: 0})?.balance], [7, 0]);
});

test("only the chat's own refusal locks it", () => {
    assert.equal(zooWaitOfRefusal(409, {error: "animal_waiting", wait: WAIT})?.release_at, WAIT.release_at);
    for (const [status, body] of [[409, {error: "animal_waiting"}], [409, {error: "animal_waiting", wait: {}}], [409, {error: "animal_asleep", wait: WAIT}], [200, {error: "animal_waiting", wait: WAIT}], [409, null]] as const) {
        assert.equal(zooWaitOfRefusal(status, body), null);
    }
});

test("the bar: how much is over, between nothing and all of it", () => {
    assert.equal(zooWaitShare(WAIT, NOW), 0.6);
    assert.equal(zooWaitShare(WAIT, NOW - 40 * DAY), 0);
    assert.equal(zooWaitShare(WAIT, NOW + 40 * DAY), 1);
});

test("the line: days, then tomorrow, then today; never hours", () => {
    const line = (days: number, days_left: number | null) => zooWaitLine({release_at: at(days), days_left}, ZOO_WAIT_WORDS_EN, "en", NOW);
    assert.equal(line(12, 12), "Released in 12 days");
    assert.equal(line(12, null), "Released in 12 days");
    assert.equal(line(2, 2), "Released in 2 days");
    assert.equal(line(1, 1), "Released tomorrow");
    assert.equal(line(0.3, 1), "Released today");
    assert.equal(line(0.7, 1), "Released tomorrow", "early the next morning");
    assert.equal(line(-1, 0), "Released today", "its time has come and the page has not asked again yet");
});

test("the talk read: with a wait at the top of the answer there are no ideas, though the server still sends some", () => {
    const answer = {ok: true, talk: true, lesson: null, ark: {state: "safe", text: "Safe in a zoo"}, ideas: [{id: "ark.now", kind: "ark", text: "How are you?"}]};
    assert.deepEqual(decodeTalkRead({...answer, wait: WAIT}), {lesson: null, ark: answer.ark, ideas: [], wait: wait()});
    assert.deepEqual(decodeTalkRead(decodeTalkRead({...answer, wait: WAIT}) && {ok: true, talk: true, ...decodeTalkRead({...answer, wait: WAIT})})?.wait, wait());
    for (const none of [null, {}, "x"]) {
        const read = decodeTalkRead({...answer, wait: none});
        assert.deepEqual([read?.wait, read?.ideas.length], [null, 1]);
    }
    assert.equal("wait" in (decodeTalkRead(answer) ?? {}), false, "a server from before says nothing about it");
});

test("the person's own chat says it draws the wait, on a call too; nobody else's does", () => {
    const says = (params: Partial<Parameters<typeof askTurnVisuals>[0]>) => askTurnVisuals({ownerVisuals: null, richColumns: 40, ...params}).supported_visuals ?? [];
    assert.ok(says({zooWait: true}).includes("zoo_wait"));
    assert.ok(says({zooWait: true, call: true}).includes("zoo_wait"));
    assert.equal(says({}).includes("zoo_wait"), false);
    assert.equal(says({zooWait: true}).at(-1), "rich", "the last one stays the last");
});

test("the words are the locale file's", () => {
    const en = JSON.parse(readFileSync("src/data/locales/en.json", "utf8")) as {companions: {ark: {zooWait: unknown}}};
    assert.deepEqual(en.companions.ark.zooWait, ZOO_WAIT_WORDS_EN);
    assert.equal(COMPANION_WORDS_EN.ark.zooWait, ZOO_WAIT_WORDS_EN);
});

const draw = async (element: React.ReactElement) => renderToStaticMarkup(createElement(AppRouterContext.Provider, {value: {} as never}, element));
const bar = async (more: Partial<typeof WAIT> = {}) => {
    const {default: ZooWaitBar} = await import("@/components/ark/zoo-wait-bar");
    return draw(createElement(ZooWaitBar, {wait: wait(more), captureId: CARD, name: "Luna", locale: "en", now: NOW}));
};

test("without a price nothing about Credits is drawn, and no button", async () => {
    for (const balance of [null, 40]) {
        const html = await bar({balance});
        assert.match(html, /Released in 12 days/);
        assert.match(html, /width:60\.0%/);
        assert.doesNotMatch(html, /<button|<a |Credit|Release now/);
    }
    assert.match(await bar({price: 7, balance: 40}), /<button[^>]*data-testid="zoo-wait-now"[^>]*>Release now · 7 Credits</);
    assert.doesNotMatch(await bar({price: 7, balance: 40}), /zoo-wait-spend/, "it asks once more first");
});

test("no amount is written into the code", () => {
    for (const file of ["src/lib/zoo-wait.ts", "src/components/ark/zoo-wait-bar.tsx", "src/components/ark/use-zoo-wait.ts", "src/app/api/ark/zoo-wait/route.ts"]) {
        assert.doesNotMatch(readFileSync(file, "utf8"), /\d+ Credit/, file);
    }
});

test("lesson and Trial buttons stay in sight and say when", async () => {
    const {AskWarmupOfferSection, AskTrialsSection} = await import("@/components/ask-animaldex/ask-special");
    const {TrialRows} = await import("@/components/companions/step-views");
    const {default: PrimaryStepButton} = await import("@/components/card-level/primary-step-button");
    const trial = {id: "t", frequency: "daily", title: "Watch first", instructions: "Look before you act.", motionStoryboard: null} as never;
    const nothing = () => undefined;
    const lesson = (after: string | null) => draw(createElement(AskWarmupOfferSection, {words: COMPANION_WORDS_EN, powerName: "Patience", questionCount: 2, state: "offer", disabled: false, after, onTake: nothing, onSkip: nothing}));
    const trials = (after: string | null) => draw(createElement(AskTrialsSection, {name: "Luna", words: COMPANION_WORDS_EN, trials: [trial], currentFrequency: null, working: null, problem: null, disabled: false, after, onPick: nothing}));
    const rows = (after: string | null) => draw(createElement(TrialRows, {trials: [trial], name: "Luna", words: COMPANION_WORDS_EN, onMakeStep: nothing, after}));
    for (const section of [lesson, trials, rows]) {
        const waits = await section(ZOO_WAIT_WORDS_EN.after);
        assert.match(waits, /<button[^>]*disabled=""/);
        assert.match(waits, /After its release/);
        const free = await section(null);
        assert.doesNotMatch(free, /disabled=""|After its release/);
        assert.equal((waits.match(/<button/g) ?? []).length, (free.match(/<button/g) ?? []).length);
    }
    const step = (kind: "trial" | "talk") => draw(createElement(PrimaryStepButton, {step: kind, onClick: nothing, waits: true}));
    assert.match(await step("trial"), /disabled=""/);
    assert.doesNotMatch(await step("talk"), /disabled=""/, "its chat says how long");
});

test("the level sheet: its lesson's rows wait, what is done and the rest do not", async () => {
    const {LevelSheetRow} = await import("@/components/card-level/level-sheet");
    const {ARK_LEVELS_WORDS_EN} = await import("@/lib/card-level-words");
    const row = (id: string, after: string | null, done = false) => draw(createElement(LevelSheetRow, {row: {id, title: id, detail: null, note: null, done, next: !done} as never, words: ARK_LEVELS_WORDS_EN, tappable: true, after, onTap: () => undefined}));
    for (const id of ["read", "video", "training", "trial", "power"]) {
        const waits = await row(id, ZOO_WAIT_WORDS_EN.after);
        assert.match(waits, /<button[^>]*disabled=""/, id);
        assert.match(waits, /After its release/, id);
        assert.doesNotMatch(waits, /level-row-next/, `${id}: not the next step yet`);
        assert.doesNotMatch(await row(id, null), /disabled=""|After its release/, id);
        assert.doesNotMatch(await row(id, ZOO_WAIT_WORDS_EN.after, true), /disabled=""|After its release/, `${id}: done`);
    }
    for (const id of ["ark", "catch"]) assert.doesNotMatch(await row(id, ZOO_WAIT_WORDS_EN.after), /disabled=""|After its release/, id);
});

test("the Ark's own card: the bar instead of the release, in the page's language", async () => {
    // (The route itself is for the server only: what it answers is made here the same way.)
    assert.match(readFileSync("src/app/api/ark/words/route.ts", "utf8"), /get\("wait"\) === "1" \? companionWords\(messages\.companions\)\.ark : null;[\s\S]*wait: \{zooWait: own\.zooWait, lives: own\.lives\}/);
    const german = companionWords(JSON.parse(readFileSync("src/data/locales/ark/de.json", "utf8")).companions).ark;
    const bar = await draw(createElement((await import("@/components/ark/zoo-wait-bar")).default, {wait: wait({price: 7}), captureId: CARD, name: "Luna", locale: "de", words: german.zooWait, lifeWords: german.lives, now: NOW}));
    assert.match(bar, /Wird in 12 Tagen freigelassen/);
    assert.match(bar, /Jetzt freilassen · 7 Credits/);
    assert.equal(german.lives.releaseConfirm.startsWith("Entlassen"), true);
    const card = readFileSync("src/app/[locale]/(composited)/ark/ark-release.tsx", "utf8");
    const at = (text: string) => { assert.ok(card.includes(text), text); return card.indexOf(text); };
    assert.ok(at("if (wait === undefined) return null;") < at("<ZooWaitBar"));
    assert.ok(at("<ZooWaitBar") < at("<ArkReleaseOffer"), "the offer is only reached with no wait");
    assert.match(readFileSync("src/app/[locale]/(composited)/ark/ark-time-left.tsx", "utf8"), /<ArkRelease [^>]*captureId=\{captureId\}/);
    assert.match(readFileSync("src/app/[locale]/(composited)/ark/ark-animal-card.tsx", "utf8"), /release=\{Link\}[^\n]*captureId=\{animal\.mine \? lives\?\.entry\.captureId \?\? null : null\}/);
});

test("every language says it, with a number wherever one is meant", () => {
    const files = [["id", "src/data/locales/id.json"], ...readdirSync("src/data/locales/ark").filter((file) => file.endsWith(".json")).map((file) => [file.slice(0, -5), `src/data/locales/ark/${file}`])];
    assert.equal(files.length, 44);
    for (const [language, file] of files) {
        const words = JSON.parse(readFileSync(file, "utf8")).companions.ark.zooWait as typeof ZOO_WAIT_WORDS_EN;
        assert.deepEqual(Object.keys(words), Object.keys(ZOO_WAIT_WORDS_EN), language);
        for (const [key, said] of Object.entries(words)) assert.notEqual(said, ZOO_WAIT_WORDS_EN[key as keyof typeof ZOO_WAIT_WORDS_EN], `${language}: ${key}`);
        for (const n of [3, 7, 14, 21, 30, 60, 90]) {
            const number = new Intl.NumberFormat(language).format(n);
            assert.ok(fillPluralWords(words.inDays, {days: n}, language).includes(number), `${language}: ${n} days`);
            assert.ok(fillPluralWords(words.now, {credits: n}, language).includes(number), `${language}: ${n} Credits`);
        }
    }
});

/** Answers in turn; what was asked, in order. */
async function answering<T>(answers: unknown[], run: (asked: {url: string; body: unknown}[]) => Promise<T>): Promise<T> {
    const before = globalThis.fetch;
    const asked: {url: string; body: unknown}[] = [];
    globalThis.fetch = (async (url: unknown, init?: {body?: string}) => {
        const answer = answers[asked.length];
        asked.push({url: String(url), body: init?.body ? JSON.parse(init.body) : null});
        if (answer instanceof Error) throw answer;
        return answer instanceof Response ? answer : new Response(JSON.stringify(answer ?? null));
    }) as typeof fetch;
    try {
        return await run(asked);
    } finally {
        globalThis.fetch = before;
    }
}

test("a release is only sent at the price that was shown", async () => {
    const {releaseForPrice} = await import("@/components/ark/zoo-wait-bar");
    const {arkReleaseQuoteFromApi} = await import("@/lib/ark-release");
    const quote = (credits: number | null, eligible = true) => ({quote: {available: true, eligible, reasons: eligible ? [] : ["not_now"], credits, balance: 40, tier: null, island: "wild", wildSkill: 0.2, hasPower: false, rescue: false, nextAt: null}});
    assert.equal(arkReleaseQuoteFromApi(quote(7).quote)?.credits, 7, "the stand-in quote is one the page can read");
    // Another price, or none (releases are free today), or not now: nothing is sent.
    for (const other of [quote(9), quote(0), quote(null), quote(7, false)]) {
        await answering([other], async (asked) => {
            assert.equal(await releaseForPrice("a", 7, "key"), "notNow");
            assert.deepEqual(asked.map((one) => one.body), [null]);
        });
    }
    for (const failed of [new TypeError("Failed to fetch"), new Response("", {status: 502}), {quote: null}]) {
        await answering([failed], async (asked) => {
            assert.equal(await releaseForPrice("a", 7, "key"), "failed");
            assert.equal(asked.length, 1);
        });
    }
    await answering([quote(7), {ok: false, code: "insufficient_credits"}], async (asked) => {
        assert.equal(await releaseForPrice("a", 7, "key"), "noCredits");
        assert.deepEqual(asked[1], {url: "/api/ark/release", body: {animalId: "a", clientKey: "key"}}, "the page names no price: the server does");
    });
    const release = {releaseId: "r", animalId: WAIT.animal_id, creditsSpent: 7, balance: 33, island: "wild", wildSkill: 0.2, rescue: false};
    await answering([quote(7), {ok: true, release}], async () => assert.equal((await releaseForPrice("a", 7, "key") as {animalId?: string}).animalId, WAIT.animal_id));
});

test("asked as it opens and on every return; a failed read shows no lock, and an older read never undoes a newer word", async () => {
    let seenAgain: () => void = () => undefined;
    const node = {nodeType: 1, nodeName: "DIV", tagName: "DIV", namespaceURI: "http://www.w3.org/1999/xhtml", addEventListener: () => undefined, removeEventListener: () => undefined, textContent: "", firstChild: null, lastChild: null} as Record<string, unknown>;
    const document = {nodeType: 9, nodeName: "#document", visibilityState: "visible", addEventListener: (name: string, heard: () => void) => { if (name === "visibilitychange") seenAgain = heard; }, removeEventListener: () => undefined, documentElement: node, activeElement: null, defaultView: null};
    node.ownerDocument = document;
    Object.assign(globalThis, {window: {document, setTimeout, clearTimeout, addEventListener: () => undefined, removeEventListener: () => undefined, event: undefined, HTMLIFrameElement: class {}}, document});
    const {noteZooWait, useZooWait, useZooWaitRead} = await import("@/components/ark/use-zoo-wait");
    const settle = () => new Promise((resolve) => setTimeout(resolve, 40));
    await answering([{wait: WAIT}, new Response("", {status: 502}), {wait: WAIT}, {wait: null}, {wait: WAIT}], async (asked) => {
        const seen: (ZooWait | null)[] = [];
        const read: (ZooWait | null | undefined)[] = [];
        const Part = () => {
            seen.push(useZooWait(CARD));
            read.push(useZooWaitRead(CARD));
            return null;
        };
        const app = createRoot(node as unknown as Element);
        app.render(createElement(React.Fragment, null, createElement(Part), createElement(Part)));
        await settle();
        assert.equal(seen[0], null, "nothing from before decides it");
        assert.equal(read[0], undefined, "not known yet is not the same as no wait");
        assert.deepEqual(asked.map((one) => one.url), [`/api/ark/zoo-wait?capture=${CARD}`], "one read for both parts");
        assert.deepEqual(seen.at(-1), wait());
        seenAgain();
        await settle();
        assert.equal(seen.at(-1), null, "the read failed");
        assert.equal(read.at(-1), null);
        // The chat is refused while a read is on its way that says otherwise.
        seenAgain();
        await settle();
        assert.deepEqual(seen.at(-1), wait());
        seenAgain();
        noteZooWait(CARD, wait({days_left: 11}));
        await settle();
        assert.equal(seen.at(-1)?.days_left, 11);
        app.unmount();
        await settle();
        const drawn = seen.length;
        const again = createRoot(node as unknown as Element);
        again.render(createElement(Part));
        await settle();
        assert.equal(seen[drawn], null, "opened again: asked again, not remembered");
        assert.equal(asked.length, 5);
        assert.deepEqual(seen.at(-1), wait());
        again.unmount();
        await settle();
    });
});

test("in the chat the bar takes the place of the message bar, and a refused message is taken back", () => {
    const chat = readFileSync("src/components/ask-animaldex/ask-conversation.tsx", "utf8");
    assert.match(chat, /asleep: Boolean\(asleepLine\) \|\| zooWait !== null/, "no ideas while it waits");
    assert.ok(chat.indexOf(") : zooWait && lifeCaptureId && !aiGate.blocked") < chat.indexOf("<DictationStrip"), "the bar is drawn instead of the message bar");
    const thread = readFileSync("src/components/ask-animaldex/use-ask-thread.ts", "utf8");
    const refused = thread.slice(thread.indexOf("} else if (error instanceof AskAnimalWaitingError) {"));
    assert.match(refused.slice(0, 700), /message\.id !== placeholderId && message\.id !== requestId[\s\S]*onAnimalWaiting\?\.\(error\.wait\)/);
    assert.equal((thread.match(/zooWait: callbacks\.current\.ownerChat && !subject\.ark/g) ?? []).length, 2, "a turn, a call and the hello say it");
});

test("the chat's stream stops only for a page that draws the wait, after an emergency, and gives the message back", () => {
    const route = readFileSync("src/app/api/ask/stream/route.ts", "utf8");
    const asked = route.slice(route.indexOf("const zooWaitPending"), route.indexOf("if (availableAskProviders("));
    assert.ok(asked.includes("body.supported_visuals.includes(ZOO_WAIT_VISUAL)") && asked.includes("!ASK_CRISIS_PATTERN.test(question ?? \"\")"));
    assert.ok(asked.includes('service.rpc("zoo_wait_read", {p_user: viewer.userId, p_capture: subject.captureId})'));
    // (A read that fails, or a wait this page could not draw, is no wait.)
    assert.ok(asked.includes("error || !decodeZooWait(data) ? null : data") && asked.includes(", () => null)"));
    const at = route.indexOf("const zooWait = await zooWaitPending;");
    const stop = route.slice(at, route.indexOf("const sleepBlock = await", at));
    const order = ["await crisisFor()", "return await crisisResponse(crisis)", "await refund();", 'return askJson({error: "animal_waiting", wait: zooWait}, 409);'].map((part) => stop.indexOf(part));
    assert.ok(at > 0 && order.every((place, i) => place > 0 && (i === 0 || place > order[i - 1])), order.join(","));
});
