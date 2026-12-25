// TALK-WEB-HEAD: who sees the new Talk's head, and from when: the hook itself, run against a held answer, frame by frame.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import React, {createElement} from "react";
import {createRoot} from "react-dom/client";
import {forgetTalkLetIn, keepTalkLetIn, talkAnswerSays, wasLetIntoTalk, type TalkLetInStore} from "@/lib/talk-let-in";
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

/** Opens the chat once and lists what stood at its top, from the first frame to the last. */
async function open(store: TalkLetInStore, viewerId: string, answer: unknown): Promise<{heads: boolean[]; last: TalkKindsState}> {
    const root = page(store);
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => { release = resolve; });
    const asked: string[] = [];
    const before = globalThis.fetch;
    globalThis.fetch = (async (url: unknown) => {
        if (String(url).includes("/api/feature-flags")) return new Response(JSON.stringify({flags: {talk_two_kinds: true}}));
        asked.push(String(url));
        await held;
        if (answer instanceof Error) throw answer;
        return new Response(JSON.stringify(answer));
    }) as typeof fetch;
    const {useTalkKinds} = await import("@/components/ask-animaldex/use-talk-kinds");
    const seen: TalkKindsState[] = [];
    function Chat() {
        seen.push(useTalkKinds({captureId: CARD, viewerId, speciesProfileId: null, enabled: true, turn: 0, openedAt: 0}));
        return null;
    }
    const app = createRoot(root);
    // Until it is so, however busy the machine is; then a moment more, for anything that would still change.
    const until = async (is: () => boolean) => {
        for (let tries = 0; !is() && tries < 2000; tries += 1) await new Promise((resolve) => setTimeout(resolve, 5));
        await new Promise((resolve) => setTimeout(resolve, 25));
    };
    app.render(createElement(Chat));
    await until(() => seen.at(-1)?.phase === "asking" && asked.length > 0);
    assert.deepEqual(asked, ["/api/ask/order-hints"]);
    assert.equal(seen.at(-1)?.phase, "asking", "the answer is on its way");
    seen.push(seen.at(-1) as TalkKindsState);
    release();
    await until(() => seen.at(-1)?.phase !== "asking");
    app.unmount();
    await until(() => true);
    globalThis.fetch = before;
    // From the moment it asks: (before that the public switch itself is not read yet, and today's head stands for everybody).
    const asking = seen.findIndex((state) => state.phase === "asking");
    assert.ok(seen.slice(0, asking).every((state) => !state.head));
    return {heads: seen.slice(asking).map((state) => state.head), last: seen.at(-1) as TalkKindsState};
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
    assert.match(route, /const without = talk && said && said\.talk !== true \? \{talk: false, viewer_id: user\.id\} : \{\};/);
    assert.match(route, /if \(!upstream\.ok\) return json\(\{ok: false\}, 200\);/);
    assert.match(readFileSync("src/app/api/ask/context/route.ts", "utf8"), /viewerId: viewer\.signedIn \? viewer\.userId : null,/);
});
