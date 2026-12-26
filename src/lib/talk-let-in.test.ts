// TALK-WEB-HEAD: who sees the new Talk's head, and from when: the hook itself, run against a held answer, frame by frame.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import React, {createElement} from "react";
import {createRoot} from "react-dom/client";
import {forgetTalkLetIn, keepTalkLetIn, talkAnswerSays, wasLetIntoTalk, type TalkLetInStore} from "@/lib/talk-let-in";
import {decodeOrderHints} from "@/lib/ark-order-hints";
import {TALK_IDEAS_WAIT_MS, type TalkAsk} from "@/lib/talk-kinds";
import type {TalkKindsState} from "@/components/ask-animaldex/use-talk-kinds";

(globalThis as {React?: typeof React}).React = React;

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const CARD = "33333333-3333-4333-8333-333333333333";
const talk = (viewer: string) => ({ok: true, talk: true, viewer_id: viewer, lesson: null, ark: {state: "weak", text: ""}, ideas: []});
/** Not let in, with today's ideas; and the same where those are closed too. */
const without = (viewer: string) => ({ok: true, talk: false, viewer_id: viewer, title: "Try asking", hints: []});
const closed = (viewer: string) => ({ok: false, talk: false, viewer_id: viewer});

function browser(): TalkLetInStore & {keys: () => string[]} {
    const kept = new Map<string, string>();
    return {
        get length() { return kept.size; },
        key: (index) => [...kept.keys()][index] ?? null,
        getItem: (key) => kept.get(key) ?? null,
        setItem: (key, value) => void kept.set(key, value),
        removeItem: (key) => void kept.delete(key),
        keys: () => [...kept.keys()]
    };
}

/** The least of a page that React needs for a component that draws nothing. */
function page(store: TalkLetInStore) {
    const node = {nodeType: 1, nodeName: "DIV", tagName: "DIV", namespaceURI: "http://www.w3.org/1999/xhtml", addEventListener: () => undefined, removeEventListener: () => undefined, textContent: "", firstChild: null, lastChild: null} as Record<string, unknown>;
    const document = {nodeType: 9, nodeName: "#document", addEventListener: () => undefined, removeEventListener: () => undefined, documentElement: node, activeElement: null, defaultView: null};
    node.ownerDocument = document;
    const window = {document, localStorage: store, setTimeout, clearTimeout, addEventListener: () => undefined, removeEventListener: () => undefined, event: undefined, HTMLIFrameElement: class {}};
    Object.assign(globalThis, {window, document});
    return node as unknown as Element;
}

/** Opens the chat once and lists what stood at its top, from the first frame to the last. `later`: what the server says each time it is asked again. */
async function open(store: TalkLetInStore, viewerId: string, answer: unknown, later: unknown[] = []): Promise<{heads: boolean[]; last: TalkKindsState; after: TalkKindsState[]; asked: number}> {
    const root = page(store);
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => { release = resolve; });
    const asked: string[] = [];
    const before = globalThis.fetch;
    globalThis.fetch = (async (url: unknown) => {
        if (String(url).includes("/api/feature-flags")) return new Response(JSON.stringify({flags: {talk_two_kinds: true}}));
        asked.push(String(url));
        const said = asked.length === 1 ? answer : later[asked.length - 2];
        await held;
        if (said instanceof Error) throw said;
        return new Response(JSON.stringify(said));
    }) as typeof fetch;
    const {useTalkKinds} = await import("@/components/ask-animaldex/use-talk-kinds");
    const seen: TalkKindsState[] = [];
    function Chat({turn}: {turn: number}) {
        seen.push(useTalkKinds({captureId: CARD, viewerId, speciesProfileId: null, enabled: true, turn, ask: {said: [], next: []}, typing: false, openedAt: 0}));
        return null;
    }
    const app = createRoot(root);
    // Until it is so, however busy the machine is; then a moment more, for anything that would still change.
    const until = async (is: () => boolean) => {
        for (let tries = 0; !is() && tries < 2000; tries += 1) await new Promise((resolve) => setTimeout(resolve, 5));
        await new Promise((resolve) => setTimeout(resolve, 25));
    };
    app.render(createElement(Chat, {turn: 0}));
    await until(() => seen.at(-1)?.phase === "asking" && asked.length > 0);
    assert.deepEqual(asked, ["/api/ask/order-hints"]);
    assert.equal(seen.at(-1)?.phase, "asking", "the answer is on its way");
    seen.push(seen.at(-1) as TalkKindsState);
    release();
    await until(() => seen.at(-1)?.phase !== "asking" || seen.at(-1)?.unread === true);
    // What stood after each answer: the chat asks again when a reply of the animal has ended (`turn`).
    const after = [seen.at(-1) as TalkKindsState];
    for (let turn = 1; turn <= later.length; turn += 1) {
        const drawn = seen.length;
        app.render(createElement(Chat, {turn}));
        // Drawn once for the turn and once more for its answer.
        await until(() => (asked.length === turn + 1 && seen.length >= drawn + 2) || seen.at(-1)?.phase === "off");
        after.push(seen.at(-1) as TalkKindsState);
    }
    app.unmount();
    await until(() => true);
    globalThis.fetch = before;
    // From the moment it asks: (before that the public switch itself is not read yet, and today's head stands for everybody).
    const asking = seen.findIndex((state) => state.phase === "asking");
    assert.ok(seen.slice(0, asking).every((state) => !state.head));
    return {heads: seen.slice(asking).map((state) => state.head), last: seen.at(-1) as TalkKindsState, after, asked: asked.length};
}
const all = (heads: boolean[], value: boolean) => assert.ok(heads.length > 1 && heads.every((head) => head === value), String(heads));

test("never let in: today's head from the first moment to the last, whatever the answer", async () => {
    for (const answer of [without(A), closed(A), {ok: false}, new TypeError("Failed to fetch")]) {
        const store = browser();
        all((await open(store, A, answer)).heads, false);
        assert.deepEqual(store.keys(), []);
    }
});

test("the first time let in: today's head until the answer, then the new one, and it is remembered", async () => {
    const store = browser();
    const {heads} = await open(store, A, talk(A));
    assert.deepEqual([heads[0], heads.at(-1)], [false, true]);
    assert.equal(wasLetIntoTalk(A, store), true);
});

test("let in before: the new head from the moment it asks", async () => {
    const store = browser();
    keepTalkLetIn(talk(A), store);
    all((await open(store, A, talk(A))).heads, true);
});

test("let in before and now refused: today's head with the answer, and from the first moment the next time", async () => {
    for (const refusal of [without(A), closed(A)]) {
        const store = browser();
        keepTalkLetIn(talk(A), store);
        const {heads} = await open(store, A, refusal);
        assert.deepEqual([heads[0], heads.at(-1)], [true, false]);
        assert.equal(wasLetIntoTalk(A, store), false);
        all((await open(store, A, refusal)).heads, false);
    }
});

test("another account in the same browser has nothing of the first one's, and takes nothing from it", async () => {
    const store = browser();
    keepTalkLetIn(talk(A), store);
    all((await open(store, B, without(B))).heads, false);
    assert.deepEqual([wasLetIntoTalk(A, store), wasLetIntoTalk(B, store), wasLetIntoTalk(null, store)], [true, false, false]);
});

test("a failed read changes nothing: not the head, not what is remembered", async () => {
    for (const failure of [new TypeError("Failed to fetch"), {ok: false}]) {
        const store = browser();
        keepTalkLetIn(talk(A), store);
        const {heads, last} = await open(store, A, failure);
        all(heads, true);
        assert.equal(last.read, null);
        assert.equal(wasLetIntoTalk(A, store), true);
    }
    assert.deepEqual([null, undefined, "", [], {ok: false}, {talk: true}].map(talkAnswerSays), Array(6).fill("nothing"));
});

/** Today's ideas, from a server that could not read the new Talk this time. */
const unread = (viewer: string) => ({ok: true, talk_unread: true, viewer_id: viewer, title: "Try asking", hints: [{id: "a", text: "Take a rest"}]});

test("the server could not read it this time, let in before: the new head and what stood there stay, and the next answer that ends asks again", async () => {
    assert.equal(talkAnswerSays(unread(A)), "nothing");
    const store = browser();
    keepTalkLetIn(talk(A), store);
    // From the start: nothing of today's comes under the new head, and the next answer brings the new Talk.
    const first = await open(store, A, unread(A), [unread(A), new TypeError("Failed to fetch"), talk(A)]);
    all(first.heads, true);
    assert.equal(first.asked, 4);
    assert.deepEqual(first.after.map((state) => [state.phase, state.today]), [["asking", undefined], ["asking", undefined], ["asking", undefined], ["on", undefined]]);
    // In the middle: the lines that stood there stay.
    const mid = await open(store, A, talk(A), [unread(A), talk(A)]);
    all(mid.heads, true);
    assert.deepEqual(mid.after.map((state) => [state.phase, state.read?.ark?.state, state.statuses.length]), Array(3).fill(["on", "weak", 1]));
    assert.equal(wasLetIntoTalk(A, store), true);
});

test("the server could not read it this time, never let in: today's chat with today's ideas, and nothing is remembered", async () => {
    const store = browser();
    const {heads, last, asked} = await open(store, A, unread(A), [talk(A)]);
    all(heads, false);
    assert.equal(last.phase, "off");
    assert.equal(asked, 1);
    assert.deepEqual(decodeOrderHints(last.today)?.hints, [{id: "a", words: "Take a rest"}]);
    assert.deepEqual(store.keys(), []);
});

/** The open chat with its own clock, one answer of the server at a time. */
async function chat() {
    const store = browser();
    const root = page(store);
    let now = 0;
    const timers = new Map<number, {at: number; run: () => void}>();
    Object.assign((globalThis as unknown as {window: object}).window, {
        setTimeout: (run: () => void, ms: number) => { timers.set(timers.size + 1, {at: now + ms, run}); return timers.size; },
        clearTimeout: (id: number) => void timers.set(id, {at: Infinity, run: () => undefined})
    });
    const asked: {body: Record<string, unknown>; answer: (said: unknown) => void}[] = [];
    const before = globalThis.fetch;
    globalThis.fetch = (async (url: unknown, init?: RequestInit) => {
        if (String(url).includes("/api/feature-flags")) return new Response(JSON.stringify({flags: {talk_two_kinds: true}}));
        return new Promise<Response>((resolve, reject) => {
            asked.push({body: JSON.parse(String(init?.body)) as Record<string, unknown>, answer: (said) => (said instanceof Error ? reject(said) : resolve(new Response(JSON.stringify(said))))});
            init?.signal?.addEventListener("abort", () => reject(new Error("aborted")));
        });
    }) as typeof fetch;
    const {useTalkKinds} = await import("@/components/ask-animaldex/use-talk-kinds");
    let state: TalkKindsState | null = null;
    function Chat({turn, ask, typing}: {turn: number; ask: TalkAsk; typing: boolean}) {
        state = useTalkKinds({captureId: CARD, viewerId: A, speciesProfileId: null, enabled: true, turn, ask, typing, openedAt: 0});
        return null;
    }
    const app = createRoot(root);
    const settle = () => new Promise((resolve) => setTimeout(resolve, 40));
    const draw = async (turn: number, more: {ask?: TalkAsk; typing?: boolean} = {}) => {
        app.render(createElement(Chat, {turn, ask: more.ask ?? {said: [], next: []}, typing: more.typing ?? false}));
        await settle();
    };
    return {
        draw,
        asked,
        answer: async (said: unknown) => { asked.at(-1)?.answer(said); await settle(); },
        pass: async (ms: number) => {
            now += ms;
            for (const [id, timer] of [...timers]) if (timer.at <= now) { timers.set(id, {at: Infinity, run: () => undefined}); timer.run(); }
            await settle();
        },
        /** Whether what it holds is from before this answer, and the ideas it holds. */
        holds: () => [state?.asking, state?.read?.ideas.map((idea) => idea.text).join(", ")],
        close: () => { app.unmount(); globalThis.fetch = before; }
    };
}
const offers = (...texts: string[]) => ({...talk(A), ideas: texts.map((text, index) => ({id: `idea.${index}`, kind: "ark", text}))});

test("after an answer the ideas from before it wait out of sight, three seconds at most; late ones take their place unless the person types", async () => {
    const open = await chat();
    await open.draw(0);
    assert.deepEqual(open.asked[0].body, {capture_id: CARD, species_profile_id: null, talk: true, said: [], next: []});
    await open.answer(offers("Hide", "Rest"));
    assert.deepEqual(open.holds(), [false, "Hide, Rest"]);
    // An answer has ended: asked with what was said, and the old ones are known to be old until the new ones are there.
    await open.draw(1, {ask: {said: ["Hide"], next: ["Why there?"], about: "ark"}});
    assert.deepEqual([open.asked[1].body.said, open.asked[1].body.next, open.asked[1].body.about], [["Hide"], ["Why there?"], "ark"]);
    assert.deepEqual(open.holds(), [true, "Hide, Rest"]);
    await open.answer(offers("Why there?", "Rest"));
    assert.deepEqual(open.holds(), [false, "Why there?, Rest"]);
    // It fails: the old ones are back at once.
    await open.draw(2);
    assert.deepEqual(open.holds(), [true, "Why there?, Rest"]);
    await open.answer(new TypeError("Failed to fetch"));
    assert.deepEqual(open.holds(), [false, "Why there?, Rest"]);
    // It takes long: back after three seconds, and the late ones still take their place.
    await open.draw(3);
    await open.pass(TALK_IDEAS_WAIT_MS - 1);
    assert.equal(open.holds()[0], true);
    await open.pass(1);
    assert.deepEqual(open.holds(), [false, "Why there?, Rest"]);
    await open.answer(offers("Drink"));
    assert.deepEqual(open.holds(), [false, "Drink"]);
    // Late, and the person has started typing: they stay.
    await open.draw(4);
    await open.pass(TALK_IDEAS_WAIT_MS);
    await open.draw(4, {typing: true});
    await open.answer(offers("Swim"));
    assert.deepEqual(open.holds(), [false, "Drink"]);
    // Never answered: given up, and the next answer asks again.
    await open.draw(5);
    await open.pass(TALK_IDEAS_WAIT_MS);
    await open.pass(60_000);
    assert.deepEqual(open.holds(), [false, "Drink"]);
    await open.draw(6);
    await open.answer(offers("Climb"));
    assert.deepEqual(open.holds(), [false, "Climb"]);
    assert.equal(open.asked.length, 7);
    open.close();
});

test("signing out forgets every account, wherever it is done, and nothing else in the browser", () => {
    const store = browser();
    store.setItem("something.else", "1");
    keepTalkLetIn(talk(A), store);
    keepTalkLetIn(talk(B), store);
    forgetTalkLetIn(store);
    assert.deepEqual(store.keys(), ["something.else"]);
    const app = "src/app/[locale]";
    for (const path of [`${app}/(composited)/account/account-sign-out-button.tsx`, `${app}/(composited)/u/[handle]/profile-sign-out-button.tsx`, `${app}/(authenticated)/app/_components/app-shell.tsx`, `${app}/(authenticated)/app/settings/_components/settings-client.tsx`]) {
        const source = readFileSync(path, "utf8");
        assert.equal(source.match(/forgetTalkLetIn\(\)/g)?.length, source.match(/fetch\("\/api\/auth\/logout"/g)?.length, path);
    }
    // Signed out any other way (it ran out, another tab): the next chat clears it.
    assert.match(readFileSync("src/components/ask-animaldex/ask-conversation.tsx", "utf8"), /if \(signedOut\) forgetTalkLetIn\(\);/);
});

test("the route says whom the answer is for, and tells a refusal from a server it could not reach", () => {
    const route = readFileSync("src/app/api/ask/order-hints/route.ts", "utf8");
    assert.match(route, /const without = talk && said && said\.talk !== true \? \{\.\.\.\(said\.talk_unread === true \? \{talk_unread: true\} : \{talk: false\}\), viewer_id: user\.id\} : \{\};/);
    assert.match(route, /if \(!upstream\.ok\) return json\(\{ok: false\}, 200\);/);
    assert.match(readFileSync("src/app/api/ask/context/route.ts", "utf8"), /viewerId: viewer\.signedIn \? viewer\.userId : null,/);
});
