import assert from "node:assert/strict";
import test from "node:test";
import {awareRequestFields} from "@/components/ark/ark-aware-fields";
import {
    awareHear,
    awareInsist,
    awareSkip,
    awareAcceptStep,
    runAwareChip,
    type AwareChipContext
} from "@/components/ark/ark-aware-actions";
import {
    awareNow,
    noteAwareTap,
    setAwareChat,
    setAwareFocus,
    setAwareGuide,
    setAwareGuideStarter,
    setAwarePendingAsk,
    takeAwarePendingAsk,
    type AwareChatSink
} from "@/components/ark/ark-aware-store";
import {decodeAwareChip, type AwareChip} from "@/lib/ark-aware";

const OWN = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const CAP = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const DEER = "70000000-0000-4000-8000-000000000001";
const STEP = "50000000-0000-4000-8000-000000000001";
const SPECIES = "60000000-0000-4000-8000-000000000001";

const chip = (raw: Record<string, unknown>): AwareChip => decodeAwareChip({id: "c", label: "x", ...raw})!;

function fetcher(answers: Record<string, unknown>, calls: Array<{url: string; body: Record<string, unknown>}> = []): typeof fetch {
    return (async (url: string, init?: RequestInit) => {
        const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
        calls.push({url, body});
        const key = `${url}:${body.action ?? ""}`;
        return {ok: key in answers, json: async () => answers[key]} as Response;
    }) as unknown as typeof fetch;
}

function sinkStub(log: string[]): AwareChatSink {
    return {
        captureId: CAP, animalId: OWN, speciesProfileId: SPECIES, animalName: "Rusty", slug: "red-fox",
        visible: () => true, voice: () => false, busy: () => ({typing: false, speaking: false}), lastInputAt: () => null,
        append: () => log.push("append"),
        send: (text, tapped) => log.push(`send:${text}:${tapped ?? ""}`),
        warmup: (spid) => { log.push(`warmup:${spid}`); return true; },
        say: (text) => log.push(`say:${text}`),
        celebrate: () => log.push("celebrate"),
        settle: () => log.push("settle")
    };
}

function context(log: string[], over: Partial<AwareChipContext> = {}): AwareChipContext {
    return {
        captureId: CAP,
        line: {id: "l1", topic: "need.hungry"},
        sink: null,
        say: (text) => log.push(`say:${text}`),
        done: () => log.push("done"),
        startQuiz: (spid) => log.push(`quiz:${spid}`),
        celebrate: () => log.push("celebrate"),
        openChat: (ask, tapped) => log.push(`open:${ask}:${tapped ?? ""}`),
        guideTo: (id) => log.push(`guide:${id}`),
        ...over
    };
}

test("the store: focus, guide, chat, and the tap that goes with the next message once", () => {
    const scene = () => ({
        locate: (id: string) => (id === OWN ? {x: 0, y: 0, z: 0, height: 1} : {x: 20, y: 0, z: 0, height: 1}),
        screenOf: (_x: number, _y: number, _z: number, out: {x: number; y: number; front: boolean}) => Object.assign(out, {x: 300, y: 100, front: true}),
        relationView: () => ({width: 600, height: 400}),
        practiceNearby: () => [{id: DEER, drawn: true, town: false, distance: 20}],
        practiceRoster: () => [],
        practiceState: () => ({id: OWN, drawn: true, town: false, distance: 0})
    });
    setAwareFocus({animalId: OWN, name: "Rusty", modelSlug: "red-fox", speciesProfileIds: [SPECIES], scene});
    assert.equal(awareNow().focus?.animalId, OWN);
    const fields = awareRequestFields();
    assert.deepEqual(fields, {visible_animals: [{id: DEER, x: 0.5, y: 0.25, dist_m: 20}]});
    noteAwareTap(DEER);
    assert.equal(awareRequestFields().tapped_animal_id, DEER);
    assert.equal(awareRequestFields().tapped_animal_id, undefined, "a tap goes with one message only");
    setAwareGuide({mode: "live", since: 1});
    assert.equal(awareNow().guide?.mode, "live");
    // Leaving the Ark's own animal drops the guide with it.
    setAwareFocus(null);
    assert.equal(awareNow().guide, null);
    assert.deepEqual(awareRequestFields(), {}, "no scene on screen: no field");
});

test("a message an aware chip sent while no chat was open waits for that animal's chat, once", () => {
    setAwarePendingAsk({animalId: OWN.toUpperCase(), text: "Go and eat something", tappedAnimalId: null});
    assert.equal(takeAwarePendingAsk(["bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"]), null);
    const taken = takeAwarePendingAsk([null, OWN]);
    assert.equal(taken?.text, "Go and eat something");
    assert.equal(takeAwarePendingAsk([OWN]), null);
});

test("chips: send goes through the chat when there is one, else opens it with the message", async () => {
    const log: string[] = [];
    await runAwareChip(context(log, {sink: sinkStub(log)}), chip({kind: "send", send: "Go and eat something", tapped_animal_id: DEER}));
    assert.deepEqual(log, [`send:Go and eat something:${DEER}`, "done"]);
    const none: string[] = [];
    await runAwareChip(context(none), chip({kind: "send", send: "Go and eat something"}));
    assert.deepEqual(none, ["open:Go and eat something:", "done"]);
});

test("chips: slow and turn back use the guide's own controls when the page has them", async () => {
    const log: string[] = [];
    setAwareGuide({mode: "live", since: 1, slow: () => log.push("slow"), turnBack: () => log.push("back")});
    await runAwareChip(context(log), chip({kind: "client", action: "slow"}));
    await runAwareChip(context(log), chip({kind: "client", action: "turn_back"}));
    setAwareGuide(null);
    await runAwareChip(context(log), chip({kind: "client", action: "slow"}));
    assert.deepEqual(log, ["slow", "done", "back", "done", "done"]);
});

test("chips: lead me closer starts guiding toward that animal", async () => {
    const log: string[] = [];
    setAwareGuideStarter(() => log.push("starter"));
    await runAwareChip(context(log), chip({kind: "client", action: "guide_to", tapped_animal_id: DEER}));
    setAwareGuideStarter(null);
    assert.deepEqual(log, [`guide:${DEER}`, "done"]);
});

test("chips: Do it anyway says the server's line; Not now tells the server; a failing server just lets the chips go", async () => {
    const calls: Array<{url: string; body: Record<string, unknown>}> = [];
    const f = fetcher({"/api/ark/aware:insist": {ok: true, text: "Okay… if you say so."}, "/api/ark/aware:skip": {ok: true}}, calls);
    const log: string[] = [];
    await runAwareChip(context(log, {fetcher: f}), chip({kind: "insist", about: "injury"}));
    assert.deepEqual(log, ["say:Okay… if you say so.", "done"]);
    assert.deepEqual(calls[0].body, {action: "insist", capture_id: CAP, about: "injury"});
    const skipLog: string[] = [];
    await runAwareChip(context(skipLog, {fetcher: f}), chip({kind: "skip"}));
    assert.deepEqual(calls[1].body, {action: "skip", capture_id: CAP, topic: "need.hungry"});
    assert.deepEqual(skipLog, ["done"]);
    const down: string[] = [];
    await runAwareChip(context(down, {fetcher: fetcher({})}), chip({kind: "insist", about: "injury"}));
    assert.deepEqual(down, ["done"]);
    assert.equal(await awareInsist(CAP, "injury", fetcher({})), null);
    await awareSkip(CAP, "x", fetcher({}));
});

test("chips: a Warmup starts in the chat's own thread; with no chat it is the strip's; a step is accepted the normal way, then a celebration", async () => {
    const inChat: string[] = [];
    await runAwareChip(context(inChat, {sink: sinkStub(inChat)}), chip({kind: "lesson", lesson: "warmup", species_profile_id: SPECIES}));
    assert.deepEqual(inChat, [`warmup:${SPECIES}`, "done"]);
    const inStrip: string[] = [];
    await runAwareChip(context(inStrip), chip({kind: "lesson", lesson: "warmup", species_profile_id: SPECIES}));
    assert.deepEqual(inStrip, [`quiz:${SPECIES}`, "done"]);
    const calls: Array<{url: string; body: Record<string, unknown>}> = [];
    const accepted: string[] = [];
    await runAwareChip(context(accepted, {fetcher: fetcher({"/api/app/steps:accept": {ok: true, step: {}}}, calls)}), chip({kind: "lesson", lesson: "step", step_id: STEP}));
    assert.deepEqual(calls[0], {url: "/api/app/steps", body: {action: "accept", stepId: STEP}});
    assert.deepEqual(accepted, ["celebrate", "done"]);
    const refused: string[] = [];
    await runAwareChip(context(refused, {fetcher: fetcher({})}), chip({kind: "lesson", lesson: "step", step_id: STEP}));
    assert.deepEqual(refused, ["done"], "a step that could not be accepted is no celebration");
    assert.equal(await awareAcceptStep(STEP, fetcher({"/api/app/steps:accept": {ok: false}})), false);
});

test("hear: which choice they meant, or none", async () => {
    const f = fetcher({"/api/ark/aware:hear": {ok: true, pick: 2}});
    assert.equal(await awareHear(CAP, "the third one", ["a", "b", "c"], "Which?", f), 2);
    assert.equal(await awareHear(CAP, "banana", ["a", "b", "c"], "Which?", fetcher({"/api/ark/aware:hear": {ok: true, pick: null}})), null);
    assert.equal(await awareHear(CAP, "x", ["a", "b"], "Which?", fetcher({})), null);
    setAwareChat(null);
});
