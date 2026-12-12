import {publishAskIntentAck} from "@/lib/ask-animaldex/intent-ack-publish";
import assert from "node:assert/strict";
import {test} from "node:test";
import React, {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {AskIntentChipView} from "@/components/ask-animaldex/ask-intent-chip";
import {isAppFeatureOn, WEB_FEATURE_FLAGS} from "@/lib/app-feature-flags";
import {arkIntentGet, arkIntentPost, type ArkIntentDeps} from "@/lib/ark-intent-route";
import {
    ASK_INTENTS,
    askIntentAfterPut,
    askIntentCanTap,
    askIntentLine,
    askIntentRefusal,
    askIntentShown,
    decodeAskIntentChip,
    decodeAskIntentRows,
    resolveAskIntent,
    storedAskIntentChip,
    type AskIntentChip
} from "@/lib/ask-animaldex/intent-chip";
import {createAskMessage, loadAskThreads, saveAskThreads, type AskThreadStorage} from "@/lib/ask-animaldex/thread";

(globalThis as {React?: typeof React}).React = React;

const CAPTURE = "11111111-1111-4111-8111-111111111111";
const REQUEST = "22222222-2222-4222-8222-222222222222";
const SENT = {capture_id: CAPTURE, intent: "rest", label: "Rest by the den?", request_id: REQUEST};

function chip(): AskIntentChip {
    return decodeAskIntentChip(SENT)!;
}

test("done.intent_chip is read; a missing, unknown or broken one is no chip", () => {
    assert.deepEqual(chip(), {captureId: CAPTURE, intent: "rest", label: "Rest by the den?", requestId: REQUEST, status: "offered"});
    for (const intent of ASK_INTENTS) assert.equal(decodeAskIntentChip({...SENT, intent})?.intent, intent);
    for (const raw of [undefined, null, "rest", [], {}, {...SENT, intent: "do_a_backflip"}, {...SENT, label: "  "}, {...SENT, capture_id: "x"}, {...SENT, request_id: undefined}]) {
        assert.equal(decodeAskIntentChip(raw), null, JSON.stringify(raw) ?? "undefined");
    }
});

test("the chip is kept with its reply, and a tap that never came back is offered again", () => {
    const stored = new Map<string, string>();
    const storage: AskThreadStorage = {
        getItem: (key) => stored.get(key) ?? null,
        setItem: (key, value) => void stored.set(key, value),
        removeItem: (key) => void stored.delete(key)
    };
    const pending = askIntentAfterPut(chip(), {ok: true, id: 7, effective_ark_day: 41}, 1_000);
    saveAskThreads(storage, {a: [createAskMessage("assistant", "I'm tired.", {intentChip: pending})]});
    assert.deepEqual(loadAskThreads(storage).a?.[0]?.intentChip, pending);
    assert.equal(storedAskIntentChip({...pending, status: "sending"})?.status, "offered");
    assert.equal(storedAskIntentChip({...pending, intent: "nope"}), null);
    // A reply without one is stored as before.
    assert.equal("intentChip" in createAskMessage("assistant", "Hello."), false);
});

test("refusal codes map to their reasons and only a passing failure can be tapped again", () => {
    const table: [string, string, string][] = [
        ["not_now", "off", "notNow"], ["not_now", "steered", "steered"], ["not_now", "dead", "dead"],
        ["not_now", "not_applicable", "notNow"], ["not_now", "hunters_absent", "huntersAbsent"],
        ["cooling_down", "one_per_day", "planned"], ["cooling_down", "user_minute", "tooQuick"],
        ["cooling_down", "animal_day_cap", "dayCap"], ["cooling_down", "user_day_cap", "dayCap"],
        ["not_here", "not_yours", "notYours"], ["not_here", "kind", "kind"], ["not_here", "age", "age"],
        ["retry", "lock", "busy"], ["something_new", "who_knows", "notNow"]
    ];
    for (const [code, reason, expected] of table) assert.equal(askIntentRefusal(code, reason), expected, `${code}/${reason}`);
    const planned = askIntentAfterPut(chip(), {ok: false, code: "cooling_down", reason: "one_per_day"}, 1);
    assert.equal(askIntentLine(planned, "en"), "Already planned for today");
    assert.equal(askIntentLine(planned, "id"), "Sudah direncanakan untuk hari ini");
    assert.equal(askIntentCanTap(planned), false);
    for (const body of [null, "oops", {ok: false, code: "retry", reason: "lock"}, {ok: false, code: "cooling_down", reason: "user_minute"}]) {
        const after = askIntentAfterPut(chip(), body, 1);
        assert.equal(askIntentCanTap(after), true, JSON.stringify(body));
        // A later success clears the refusal.
        assert.equal("refusal" in askIntentAfterPut(after, {ok: true}, 2), false);
    }
});

test("pending says so, and the next open reads the outcome", () => {
    const pending = askIntentAfterPut(chip(), {ok: true, id: "7", effective_ark_day: 41}, 10_000);
    assert.equal(askIntentLine(pending, "en"), "It'll try today");
    const rows = (row: Record<string, unknown>) => decodeAskIntentRows([{id: "7", request_id: REQUEST, intent: "rest", effective_ark_day: 41, ...row}])!;
    assert.equal(resolveAskIntent(pending, rows({outcome: "followed"}), 20_000).status, "followed");
    assert.equal(resolveAskIntent(pending, rows({outcome: "declined"}), 20_000).status, "declined");
    assert.equal(resolveAskIntent(pending, rows({outcome: "blocked_by_other"}), 20_000).status, "missed");
    assert.equal(resolveAskIntent(pending, rows({status: "void"}), 20_000).status, "missed");
    assert.equal(resolveAskIntent(pending, rows({status: "pending", outcome: null}), 20_000), pending);
    assert.equal(resolveAskIntent(pending, [], 20_000), pending);
    assert.equal(resolveAskIntent(pending, [], 10_000 + 3 * 3_600_000).status, "expired");
    assert.deepEqual(decodeAskIntentRows({ok: true, intents: []}), []);
    assert.equal(decodeAskIntentRows({ok: false}), null);
});

test("bond_chat_intents off: no chip is drawn", () => {
    assert.ok((WEB_FEATURE_FLAGS as readonly string[]).includes("bond_chat_intents"));
    assert.equal(isAppFeatureOn({}, "bond_chat_intents"), false);
    for (const each of [chip(), askIntentAfterPut(chip(), {ok: true}, 1)]) {
        // The chat passes no capture with the switch off.
        assert.equal(askIntentShown(each, {captureId: null, isNewestReply: true}), false);
    }
    assert.equal(askIntentShown(chip(), {captureId: CAPTURE, isNewestReply: true}), true);
    assert.equal(askIntentShown(chip(), {captureId: CAPTURE, isNewestReply: false}), false);
    assert.equal(askIntentShown(chip(), {captureId: REQUEST, isNewestReply: true}), false);
    assert.equal(askIntentShown(askIntentAfterPut(chip(), {ok: true}, 1), {captureId: CAPTURE, isNewestReply: false}), true);
    assert.equal(askIntentShown({...chip(), status: "expired"}, {captureId: CAPTURE, isNewestReply: true}), false);
});

test("the chip draws its words, a tick, and the line after", () => {
    const render = (each: AskIntentChip) => renderToStaticMarkup(createElement(AskIntentChipView, {chip: each, locale: "en", onTap: () => undefined}));
    const offered = render(chip());
    assert.match(offered, /Rest by the den\?/);
    assert.match(offered, /✓/);
    assert.doesNotMatch(offered, /disabled|chat-intent-status/);
    const pending = render(askIntentAfterPut(chip(), {ok: true}, 1));
    assert.match(pending, /disabled/);
    assert.match(pending, /It&#x27;ll try today/);
});

type Call = {name: string; args: Record<string, unknown>};

function deps(options: {user?: boolean; on?: boolean; data?: unknown; error?: unknown} = {}) {
    const calls: Call[] = [];
    const value: ArkIntentDeps = {
        client: {
            auth: {getUser: async () => ({data: {user: options.user === false ? null : {id: "u"}}})},
            rpc: async (name, args) => {
                calls.push({name, args});
                return {data: options.data ?? null, error: options.error ?? null};
            }
        },
        flags: async () => ({bond_chat_intents: options.on !== false})
    };
    return {value, calls};
}

const post = (body: unknown, headers: Record<string, string> = {}) =>
    new Request("https://animaldex.app/api/ark/intent", {method: "POST", headers, body: JSON.stringify(body)});
const BODY = {capture_id: CAPTURE, intent: "rest", request_id: REQUEST};

test("/api/ark/intent: cross-site and signed-out are refused before anything runs", async () => {
    const cross = deps();
    assert.equal((await arkIntentPost(post(BODY, {"sec-fetch-site": "cross-site"}), cross.value)).status, 403);
    const out = deps({user: false});
    assert.equal((await arkIntentPost(post(BODY), out.value)).status, 401);
    assert.deepEqual([...cross.calls, ...out.calls], []);
});

test("/api/ark/intent: the switch off calls no RPC", async () => {
    const off = deps({on: false});
    assert.deepEqual((await arkIntentPost(post(BODY), off.value)).body, {ok: false, code: "not_now", reason: "off"});
    assert.deepEqual((await arkIntentGet(new Request(`https://animaldex.app/api/ark/intent?capture_id=${CAPTURE}`), off.value)).body, {ok: false, code: "not_now", reason: "off"});
    assert.deepEqual(off.calls, []);
});

test("/api/ark/intent: a good body puts it with the reader's client; a bad one does not", async () => {
    const good = deps({data: {ok: true, id: 3, status: "pending"}});
    assert.deepEqual((await arkIntentPost(post(BODY), good.value)).body, {ok: true, id: 3, status: "pending"});
    assert.deepEqual(good.calls, [{name: "voyage_chat_intent_put_v1", args: {p_capture: CAPTURE, p_intent: "rest", p_request: REQUEST}}]);
    const bad = deps();
    for (const body of [{...BODY, intent: "nope"}, {...BODY, capture_id: "x"}, {intent: "rest"}, null]) {
        assert.equal((await arkIntentPost(post(body), bad.value)).status, 400);
    }
    assert.deepEqual(bad.calls, []);
    const failed = deps({error: {message: "secret detail"}});
    assert.deepEqual((await arkIntentPost(post(BODY), failed.value)).body, {ok: false, code: "retry", reason: "lock"});
});

test("/api/ark/intent: GET lists the outcomes", async () => {
    const read = deps({data: [{intent: "rest", outcome: "followed"}]});
    const answer = await arkIntentGet(new Request(`https://animaldex.app/api/ark/intent?capture_id=${CAPTURE}`), read.value);
    assert.deepEqual(answer.body, {ok: true, intents: [{intent: "rest", outcome: "followed"}]});
    assert.deepEqual(read.calls, [{name: "voyage_chat_intents_for_v1", args: {p_capture: CAPTURE}}]);
    assert.equal((await arkIntentGet(new Request("https://animaldex.app/api/ark/intent"), read.value)).status, 400);
});

test("a taken wish is told to the Ark in this browser, keeping only the recent ones", () => {
    let stored: string | null = JSON.stringify([{animalId: "old", intent: "rest", at: 0}]);
    const posted: unknown[] = [];
    const target = {read: () => stored, write: (value: string) => void (stored = value), post: (ack: unknown) => void posted.push(ack)};
    const at = 3_600_000;
    publishAskIntentAck("ABCDEF00-0000-4000-8000-000000000001", "rest", at, target);
    const ack = {animalId: "abcdef00-0000-4000-8000-000000000001", intent: "rest", at};
    assert.deepEqual(posted, [ack]);
    assert.deepEqual(JSON.parse(stored!), [ack]);
    publishAskIntentAck(null, "rest", at, target);
    assert.equal(posted.length, 1);
    // Blocked storage never stops the message.
    publishAskIntentAck(ack.animalId, "hide", at, {...target, write: () => { throw new Error("full"); }});
    assert.equal(posted.length, 2);
});
