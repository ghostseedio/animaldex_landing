// TALK-WEB-WAY-BACK: a dead animal's way back with a Trial: what each state of the server's answer draws and does.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import React, {createElement} from "react";
import {renderToString} from "react-dom/server";
import {AskStepSection} from "@/components/ask-animaldex/ask-special";
import {companionWords} from "@/lib/companion-bond";
import {askSessionStore} from "@/components/ask-animaldex/ask-session-store";
import {sayInCardChat} from "@/components/ark/ark-way-back-button";
import {arkTrialReviveCode, createArkWayBackReader, decodeArkWayBack, type ArkWayBack} from "@/lib/ark-way-back";
import type {ArkCaptureLife} from "@/lib/ark-capture-lives";

(globalThis as {React?: typeof React}).React = React;

const CARD = "11111111-1111-4111-8111-111111111111";
const SPECIES = "33333333-3333-4333-8333-333333333333";
const STEP = "44444444-4444-4444-8444-444444444444";
const offer = {button: "Bring Luna back", note: "Free with a finished Trial.", trial: {species_profile_id: SPECIES, frequency: "LOW"}};
const button = {kind: "button", button: offer.button, note: offer.note, trial: {speciesProfileId: SPECIES, frequency: "LOW"}};
const none = {kind: "none"};
const alive = {capture_id: CARD, status: "alive", hearts: 1};
type Call = {method: string; url: string; body: unknown};

/** One bar against the test's server: `ways` for each read, `revive` for each revive. */
function bar(ways: unknown[], revive: Array<{status: number; body: unknown}> = []) {
    const calls: Call[] = [];
    const drawn: ArkWayBack[] = [];
    const back: Array<{life: ArkCaptureLife | null; said: string}> = [];
    const reader = createArkWayBackReader({
        captureId: CARD,
        onChange: (way) => drawn.push(way),
        onBack: (life, said) => back.push({life, said}),
        fetcher: (async (url: unknown, init?: RequestInit) => {
            const method = init?.method ?? "GET";
            calls.push({method, url: String(url), body: init?.body ? JSON.parse(String(init.body)) : null});
            const answer = method === "POST" ? revive.shift() : {status: 200, body: {ok: true, way: ways.shift()}};
            if (!answer) throw new TypeError("Failed to fetch");
            return new Response(JSON.stringify(answer.body), {status: answer.status});
        }) as typeof fetch
    });
    return {reader, calls, drawn, back};
}

test("off, not_gone, an unknown state, an error or nothing at all: the bar as it is", async () => {
    for (const raw of [{state: "off"}, {state: "not_gone"}, {state: "soon", ...offer}, {}, null, "ready", []]) assert.deepEqual(decodeArkWayBack(raw), none, JSON.stringify(raw));
    const failing = createArkWayBackReader({captureId: CARD, onChange: (way) => assert.deepEqual(way, none), onBack: () => assert.fail(), fetcher: async () => new Response(JSON.stringify({ok: false}), {status: 401})});
    await failing.read();
});

test("needs_trial: the button, its line and the Trial, only when all of them are there", async () => {
    const {reader, drawn, calls} = bar([{state: "needs_trial", ...offer}]);
    await reader.read();
    assert.deepEqual(drawn, [button]);
    assert.deepEqual(calls.map((call) => [call.method, call.url]), [["GET", `/api/app/ark/revive?captureId=${CARD}`]]);
    assert.deepEqual(decodeArkWayBack([{state: "needs_trial", ...offer}]), button, "a one-row table");
    for (const missing of ["button", "note", "trial"]) assert.deepEqual(decodeArkWayBack({state: "needs_trial", ...offer, [missing]: undefined}), none, missing);
    assert.deepEqual(decodeArkWayBack({state: "needs_trial", ...offer, trial: {species_profile_id: SPECIES, frequency: "SOMETIMES"}}), none);
});

test("trial_open: with its step no button, the step's card carries on; with an offer the button", () => {
    assert.deepEqual(decodeArkWayBack({state: "trial_open", step_id: STEP}), {kind: "open", stepId: STEP});
    assert.deepEqual(decodeArkWayBack({state: "trial_open", ...offer}), button);
    assert.deepEqual(decodeArkWayBack({state: "trial_open"}), none);
});

test("ready: it comes back at once, once, and says its words", async () => {
    const {reader, calls, back} = bar([{state: "ready", said: "I am back."}, {state: "ready", said: "I am back."}], [{status: 200, body: {ok: true, life: alive}}]);
    await Promise.all([reader.read(), reader.read()]);
    await reader.read();
    assert.deepEqual(calls.filter((call) => call.method === "POST").map((call) => [call.url, call.body]), [["/api/app/ark/revive", {captureId: CARD, with: "trial"}]]);
    assert.deepEqual(back.map((item) => [item.life?.captureId, item.life?.status, item.said]), [[CARD, "alive", "I am back."]]);
    await sayInCardChat(CARD, "I am back.");
    assert.deepEqual(askSessionStore.messages(`capture:${CARD}`).map((message) => [message.role, message.text]), [["assistant", "I am back."]]);
    assert.deepEqual(decodeArkWayBack({state: "ready"}), none);
});

test("two bars of one animal: only one of them asks for it back", async () => {
    let posts = 0;
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => { release = resolve; });
    const open = () => createArkWayBackReader({captureId: CARD, onChange: () => undefined, onBack: () => undefined, fetcher: (async (_url: unknown, init?: RequestInit) => {
        if (init?.method !== "POST") return new Response(JSON.stringify({ok: true, way: {state: "ready", said: "Hi."}}));
        posts += 1;
        await held;
        return new Response(JSON.stringify({ok: true, life: alive}));
    }) as typeof fetch});
    const first = open().read();
    const second = open().read();
    await second;
    release();
    await first;
    assert.equal(posts, 1);
});

test("a revive that is refused: read again and drawn as it says; never tried a second time by itself", async () => {
    for (const code of ["not_gone", "needs_trial", "off", "not_revivable", "not_yours"]) {
        assert.equal(arkTrialReviveCode(code), code);
        const {reader, calls, drawn, back} = bar([{state: "ready", said: "Hi."}, {state: "needs_trial", ...offer}, {state: "ready", said: "Hi."}], [{status: 409, body: {ok: false, code}}]);
        await reader.read();
        assert.deepEqual([calls.map((call) => call.method), drawn.at(-1), back], [["GET", "POST", "GET"], button, []]);
        await reader.read();
        assert.deepEqual([calls.filter((call) => call.method === "POST").length, drawn.at(-1)], [1, none]);
    }
    assert.equal(arkTrialReviveCode("the office is closed"), "failed");
});

test("the Trial card in a dead animal's chat has no \"A different Trial\"; everything else stays, and alive it is as always", () => {
    const words = companionWords(JSON.parse(readFileSync("src/data/locales/en.json", "utf8")).askAnimalDex?.companions);
    const card = (dead: boolean) => renderToString(createElement(AskStepSection, {
        text: "Sit still.", resolution: {kind: "live", step: {id: STEP, step: "Sit still.", trialFrequency: "LOW", hasReport: false}},
        trialFrequency: "LOW", speciesProfileId: SPECIES, name: "Luna", words, busy: false, problem: null, onPrimary: () => undefined,
        onAskAnother: {label: "Ask another animal", onClick: () => undefined}, ...(dead ? {} : {onOther: () => undefined})
    } as unknown as Parameters<typeof AskStepSection>[0]));
    const buttons = (html: string) => ["step-did-it", "step-other", "step-ask-another"].filter((id) => html.includes(`data-testid="${id}"`));
    assert.deepEqual(buttons(card(true)), ["step-did-it", "step-ask-another"]);
    assert.deepEqual(buttons(card(false)), ["step-did-it", "step-other", "step-ask-another"]);
    assert.match(readFileSync("src/components/ask-animaldex/ask-conversation.tsx", "utf8"), /onOther=\{deadChat \? undefined : /);
    assert.match(readFileSync("src/components/ask-animaldex/ask-conversation.tsx", "utf8"), /onDropped=\{deadChat \? undefined : /, "nor on its Bond screen");
});

test("the wiring: where the button stands, what a tap sends, and the message bar only for the report", () => {
    const read = (path: string) => readFileSync(path, "utf8");
    const dead = read("src/components/ark/ark-dead-chat-bar.tsx");
    for (const [above, below] of [["{three.useHeart}", "survival-catch-another"], ["{reviveLabel}", "ark-recatch\""]]) {
        const from = dead.indexOf(above);
        const at = dead.indexOf("{wayBack}", from);
        assert.ok(from > 0 && at > from && at < dead.indexOf(below, from), above);
    }
    const chat = read("src/components/ask-animaldex/ask-conversation.tsx");
    assert.match(chat, /stepFromTrial\(trial\.speciesProfileId, trial\.frequency\)/);
    assert.match(chat, /\{deadChat && !reporting && lifeCaptureId/);
    // "I've done it" always opens the report there, also a second time; its answer has the way back read again.
    assert.match(chat, /if \(step\.hasReport && !deadChat\) \{/);
    assert.match(chat, /\.then\(\(\) => \{ if \(deadChat\) noteArkWayBack\(lifeCaptureId\); \}\);/);
    assert.match(chat, /if \(update\.event\.stepDone\) noteArkWayBack\(lifeCaptureId\);/);
    const route = read("src/app/api/app/ark/revive/route.ts");
    assert.match(route, /rpc\("ark_revive_with_trial_v1", \{p_capture_id: captureId\}\)/);
    assert.match(route, /rpc\("ark_trial_way_back_v1", \{p_capture_id: captureId\}\)/);
});
