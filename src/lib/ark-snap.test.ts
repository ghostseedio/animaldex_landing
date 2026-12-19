import assert from "node:assert/strict";
import {readFileSync, readdirSync} from "node:fs";
import test from "node:test";
import React, {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";

// ARK-SNAPS on the web (owner, 2026-12-14): the animal may send a real still of itself from the shared Ark, as
// ```animaldex-snap {"snap":"<uuid>"}```. The chat reads it (`ark_snap_v1`, public), shows the 4:5 still with
// "On the Ark · 40 min. ago" under it, and a tap opens the Ark on the animal; a snap the server does not know draws
// nothing. The RPC is not in production yet: every read here is a mock.
import {
    ARK_SNAP_CAPTION_EN,
    ARK_SNAP_CLIP_POLL_MAX_MS,
    ARK_SNAP_DEVELOPING_EN,
    ARK_SNAP_LONG_DEVELOPING_MS,
    ARK_SNAP_FILMING_EN,
    ARK_SNAP_FOR_REQUEST_RPC,
    ARK_SNAP_MISSING_MS,
    ARK_SNAP_MOMENT_S,
    ARK_SNAP_POLL_MAX_ERRORS,
    ARK_SNAP_POLL_MAX_MS,
    ARK_SNAP_POLL_MS,
    ARK_SNAP_REPLAY_POLL_MAX_MS,
    ARK_SNAP_REQUEST_COOLDOWN_MS,
    ARK_SNAP_REQUEST_RPC,
    ARK_SNAP_RPC,
    ARK_SNAP_SOUND_EN,
    ARK_SNAP_TAKING_EN,
    arkSnapAge,
    arkSnapCaption,
    arkSnapCaptionFor,
    arkSnapDisplayAspect,
    arkSnapFilmLength,
    arkSnapHref,
    arkSnapIsPortrait,
    arkSnapIsTall,
    arkSnapShowsItsPlace,
    arkSnapSpoken,
    decodeArkSnapRetry,
    retryArkSnap,
    arkSnapFilming,
    arkSnapLabel,
    arkSnapPendingLabel,
    arkSnapPollMax,
    arkSnapRequestMode,
    arkSnapSoundLabel,
    arkSnapTaking,
    createArkSnapReader,
    createArkSnapRequestReader,
    createArkSnapRequester,
    decodeArkSnap,
    decodeArkSnapForRequest,
    decodeArkSnapRequestAnswer,
    decodeSnapFence,
    decodeSnapRequestEvent,
    decodeSnapRequestFence,
    decodeSnapRequestKind,
    isArkSnapId,
    isMissingArkSnapFunction,
    pollArkSnapRequest,
    type ArkSnap
} from "@/lib/ark-snap";
import {askVisualIdentity, askVisualSpokenSummary, decodeAskVisual} from "@/lib/ask-animaldex/visuals";
import {askCopyText, askTurnVisuals} from "@/lib/ask-animaldex/rich";
import {askReplyPieces} from "@/lib/ask-animaldex/thread-layout";
import {askMarkdownPlainText, parseAskMarkdown} from "@/lib/ask-animaldex/markdown";
import {COMPANION_WORDS_EN} from "@/lib/companion-bond";
import ArkSnapFrame, {ArkSnapMissed, ArkSnapPending} from "@/components/ask-animaldex/ark-snap-frame";
import ArkSnapClipFrame from "@/components/ask-animaldex/ark-snap-clip";

const SNAP = "5a5a5a5a-1111-4111-8111-5a5a5a5a5a5a";
const REQ = "6b6b6b6b-2222-4222-8222-6b6b6b6b6b6b";
const CAPTURE = "7d1c4a2e-1b2c-4d3e-8f90-a1b2c3d4e5f6";
const ANIMAL = "0b3c9a52-7c1d-4f0e-9a42-1d6f5e8b7c20";
const NOW = Date.parse("2026-12-14T12:00:00Z");

function row(overrides: Record<string, unknown> = {}) {
    return {
        id: SNAP,
        capture_id: "7d1c4a2e-1b2c-4d3e-8f90-a1b2c3d4e5f6",
        voyage_animal_id: ANIMAL,
        image_url: "https://example.supabase.co/storage/v1/object/public/ark-snaps/a/b.jpg",
        width: 1080,
        height: 1350,
        taken_at: "2026-12-14T11:20:00Z",
        state: {activity: "asleep", place_words: "under the log", near: [], hour: 18},
        ...overrides
    };
}

// MARK: - The fence

test("the fence names one snap by uuid, and anything else is no snap", () => {
    assert.deepEqual(decodeAskVisual("animaldex-snap", `{"snap":"${SNAP}"}`), {kind: "snap", spec: {snap: SNAP, request: null, kind: null, event: null}});
    // Lower-cased and trimmed, and the spellings a model might write.
    assert.deepEqual(decodeAskVisual("animaldex-snap", `{"snap":" ${SNAP.toUpperCase()} "}`), {kind: "snap", spec: {snap: SNAP, request: null, kind: null, event: null}});
    assert.deepEqual(decodeAskVisual("animaldex-snap", `{"snap_id":"${SNAP}"}`), {kind: "snap", spec: {snap: SNAP, request: null, kind: null, event: null}});
    assert.deepEqual(decodeAskVisual("animaldex-snap", `{"snapId":"${SNAP}"}`), {kind: "snap", spec: {snap: SNAP, request: null, kind: null, event: null}});
    assert.deepEqual(decodeAskVisual("animaldex-snap", `{"id":"${SNAP}"}`), {kind: "snap", spec: {snap: SNAP, request: null, kind: null, event: null}});
    // Not a uuid, not a string, nothing named, not an object, not JSON: no snap (never raw JSON in the chat).
    assert.equal(decodeAskVisual("animaldex-snap", '{"snap":"my-selfie"}'), null);
    assert.equal(decodeAskVisual("animaldex-snap", '{"snap":12}'), null);
    assert.equal(decodeAskVisual("animaldex-snap", '{"snap":null}'), null);
    assert.equal(decodeAskVisual("animaldex-snap", "{}"), null);
    assert.equal(decodeAskVisual("animaldex-snap", `["${SNAP}"]`), null);
    assert.equal(decodeAskVisual("animaldex-snap", "not json"), null);
    assert.equal(decodeSnapFence({snap: SNAP}), SNAP);
    assert.equal(isArkSnapId(SNAP), true);
    assert.equal(isArkSnapId("5a5a5a5a-1111-4111-8111-5a5a5a5a5a5"), false);
    assert.equal(isArkSnapId(undefined), false);
});

test("an unknown animaldex fence is dropped by a client that does not know it, as before", () => {
    // What a build before this one does with the same words: the language is not one it draws, so the block is dropped.
    assert.equal(decodeAskVisual("animaldex-selfie", `{"snap":"${SNAP}"}`), null);
    assert.equal(decodeAskVisual("animaldex-snapshot", `{"snap":"${SNAP}"}`), null);
});

test("the thread lays a snap out as its own drawing between the animal's words, and drops an undecodable one", () => {
    const reply = `Hey, sorry, I'm still half asleep.\n\n\`\`\`animaldex-snap\n{"snap":"${SNAP}"}\n\`\`\`\n\nWhat's up?`;
    assert.deepEqual(askReplyPieces(reply, true).map((piece) => piece.kind), ["bubble", "visual", "bubble"]);
    const broken = "Hey.\n\n```animaldex-snap\n{\"snap\":\"nope\"}\n```";
    assert.deepEqual(askReplyPieces(broken, true).map((piece) => piece.kind), ["bubble"]);
    // Still arriving: the placeholder holds its place, never the JSON.
    assert.deepEqual(askReplyPieces("Hey.\n\n```animaldex-snap\n{\"snap\":\"5a5a", false).map((piece) => piece.kind), ["bubble", "visual"]);
    const blocks = parseAskMarkdown(reply);
    assert.deepEqual(blocks.map((block) => block.kind), ["paragraph", "visual", "paragraph"]);
});

test("copied, spoken and keyed: the still is looked at, never read out or copied as JSON", () => {
    const reply = `Hey, sorry, I'm still half asleep.\n\n\`\`\`animaldex-snap\n{"snap":"${SNAP}"}\n\`\`\`\n\nWhat's up?`;
    assert.equal(askCopyText(reply), "Hey, sorry, I'm still half asleep.\n\nWhat's up?");
    assert.equal(askMarkdownPlainText(reply), "Hey, sorry, I'm still half asleep. What's up?");
    const snap = decodeAskVisual("animaldex-snap", `{"snap":"${SNAP}"}`);
    assert.ok(snap);
    assert.equal(askVisualSpokenSummary(snap), "");
    assert.equal(askVisualIdentity(snap), `snap-${SNAP}`);
});

// MARK: - The request form of the fence (contract v2)

test("a request fence names a still being taken by uuid; a finished snap wins if both are named", () => {
    assert.deepEqual(decodeAskVisual("animaldex-snap", `{"request":"${REQ}"}`), {kind: "snap", spec: {snap: null, request: REQ, kind: null, event: null}});
    assert.deepEqual(decodeAskVisual("animaldex-snap", `{"request_id":" ${REQ.toUpperCase()} "}`), {kind: "snap", spec: {snap: null, request: REQ, kind: null, event: null}});
    assert.deepEqual(decodeAskVisual("animaldex-snap", `{"requestId":"${REQ}"}`), {kind: "snap", spec: {snap: null, request: REQ, kind: null, event: null}});
    assert.deepEqual(decodeAskVisual("animaldex-snap", `{"snap":"${SNAP}","request":"${REQ}"}`), {kind: "snap", spec: {snap: SNAP, request: null, kind: null, event: null}});
    assert.equal(decodeAskVisual("animaldex-snap", '{"request":"soon"}'), null);
    assert.equal(decodeAskVisual("animaldex-snap", '{"request":7}'), null);
    assert.equal(decodeAskVisual("animaldex-snap", '{"request":null}'), null);
    assert.equal(decodeSnapRequestFence({request: REQ}), REQ);
    assert.equal(decodeSnapRequestFence({snap: SNAP}), null);
    // Keyed apart from a finished snap, so React keeps its placeholder through the stream.
    const request = decodeAskVisual("animaldex-snap", `{"request":"${REQ}"}`);
    assert.ok(request);
    assert.equal(askVisualIdentity(request), `snap-request-${REQ}`);
    assert.equal(askVisualSpokenSummary(request), "");
    const reply = `Sure, give me a second.\n\n\`\`\`animaldex-snap\n{"request":"${REQ}"}\n\`\`\`\n\nHere it comes.`;
    assert.deepEqual(askReplyPieces(reply, true).map((piece) => piece.kind), ["bubble", "visual", "bubble"]);
    assert.equal(askCopyText(reply), "Sure, give me a second.\n\nHere it comes.");
    assert.equal(askMarkdownPlainText(reply), "Sure, give me a second. Here it comes.");
});

test("ark_snap_for_request_v1: null and queued wait, done brings the still, failed (or an unreadable still) ends", () => {
    assert.equal(ARK_SNAP_FOR_REQUEST_RPC, "ark_snap_for_request_v1");
    assert.deepEqual(decodeArkSnapForRequest(null), {state: "pending"});
    assert.deepEqual(decodeArkSnapForRequest(undefined), {state: "pending"});
    assert.deepEqual(decodeArkSnapForRequest({status: "queued", snap: null}), {state: "pending"});
    assert.deepEqual(decodeArkSnapForRequest({status: "QUEUED"}), {state: "pending"});
    // A status a newer server adds waits; the 240 s end it.
    assert.deepEqual(decodeArkSnapForRequest({status: "shooting"}), {state: "pending"});
    assert.deepEqual(decodeArkSnapForRequest("queued"), {state: "pending"});
    assert.deepEqual(decodeArkSnapForRequest({status: "failed", snap: null}), {state: "failed"});
    const done = decodeArkSnapForRequest({status: "done", snap: row()});
    assert.equal(done.state, "done");
    assert.equal(done.state === "done" ? done.snap.id : null, SNAP);
    // The one-row list some REST layers hand back.
    assert.equal(decodeArkSnapForRequest([{status: "done", snap: row()}]).state, "done");
    // "done" without a still it can draw is a failure, not a placeholder for ever.
    assert.deepEqual(decodeArkSnapForRequest({status: "done", snap: null}), {state: "failed"});
    assert.deepEqual(decodeArkSnapForRequest({status: "done", snap: row({image_url: "javascript:alert(1)"})}), {state: "failed"});
    assert.deepEqual(decodeArkSnapForRequest({status: "done", snap: row({taken_at: null})}), {state: "failed"});
});

type PollResult = ArkSnap | null | "running";

/** The slice of node:test's fake timers these tests use (the repo's @types/node types the test context without `mock`). */
type FakeTimers = {enable(options: {apis: string[]; now?: number}): void; tick(ms: number): void};

function fake(t: unknown): FakeTimers {
    return (t as {mock: {timers: FakeTimers}}).mock.timers;
}

/** The id of the still a poll ended with, null for nothing, "running" while it is still going. */
function snapIdOf(result: PollResult): string | null {
    return result === "running" || result === null ? (result === "running" ? "running" : null) : result.id;
}

/** Drives `pollArkSnapRequest` on fake timers: lets the promise chain settle, then moves the clock one interval, until it ends. */
async function drive(timers: FakeTimers, poll: Promise<ArkSnap | null>, max = 120): Promise<{result: PollResult; ticks: number}> {
    let result: PollResult = "running";
    void poll.then((value) => {
        result = value;
    });
    let ticks = 0;
    for (; ticks < max; ticks += 1) {
        await new Promise((resolve) => setImmediate(resolve));
        if (result !== "running") break;
        timers.tick(ARK_SNAP_POLL_MS);
    }
    await new Promise((resolve) => setImmediate(resolve));
    return {result, ticks};
}

test("the placeholder asks every 3 s: null, then queued, then done shows the still", async (t) => {
    fake(t).enable({apis: ["setTimeout", "Date"], now: NOW});
    assert.equal(ARK_SNAP_POLL_MS, 3_000);
    assert.equal(ARK_SNAP_POLL_MAX_MS, 240_000);
    const calls: Array<{id: string; at: number}> = [];
    const answers: unknown[] = [null, {status: "queued", snap: null}, {status: "queued"}, {status: "done", snap: row()}];
    const rpc = async (id: string) => {
        calls.push({id, at: Date.now() - NOW});
        return {data: answers[Math.min(calls.length - 1, answers.length - 1)], error: null};
    };
    const {result} = await drive(fake(t), pollArkSnapRequest(REQ.toUpperCase(), rpc));
    assert.equal(snapIdOf(result), SNAP);
    // The first ask is at once, the rest 3 s apart, with the request's own id.
    assert.deepEqual(calls.map((call) => call.at), [0, 3_000, 6_000, 9_000]);
    assert.deepEqual(Array.from(new Set(calls.map((call) => call.id))), [REQ]);
});

test("a request still queued at 240 s ends as a miss, after the ask at 240 s and no more", async (t) => {
    fake(t).enable({apis: ["setTimeout", "Date"], now: NOW});
    const calls: number[] = [];
    const rpc = async () => {
        calls.push(Date.now() - NOW);
        return {data: {status: "queued", snap: null}, error: null};
    };
    const {result} = await drive(fake(t), pollArkSnapRequest(REQ, rpc));
    assert.equal(result, null);
    assert.equal(calls[0], 0);
    assert.equal(calls[calls.length - 1], ARK_SNAP_POLL_MAX_MS);
    assert.equal(calls.length, 81);
    // Nothing more is asked afterwards.
    fake(t).tick(60_000);
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(calls.length, 81);
});

test("failed ends the wait at once; calls that fail end it only in a run, and one hiccup does not", async (t) => {
    fake(t).enable({apis: ["setTimeout", "Date"], now: NOW});
    let failedCalls = 0;
    const failed = await drive(fake(t), pollArkSnapRequest(REQ, async () => {
        failedCalls += 1;
        return {data: {status: "failed", snap: null}, error: null};
    }));
    assert.equal(failed.result, null);
    assert.equal(failedCalls, 1);

    // The function is not in production yet: every call errors, so the wait ends after a run of them, not after 90 s.
    let missingCalls = 0;
    const missing = await drive(fake(t), pollArkSnapRequest(REQ, async () => {
        missingCalls += 1;
        return {data: null, error: {code: "PGRST202", message: "Could not find the function"}};
    }));
    assert.equal(missing.result, null);
    assert.equal(missingCalls, ARK_SNAP_POLL_MAX_ERRORS);

    // A thrown call (the network blinks) and an error in the middle: the wait goes on and the still arrives.
    let hiccups = 0;
    const answers: Array<() => Promise<{data: unknown; error: unknown}>> = [
        async () => {
            throw new Error("offline");
        },
        async () => ({data: null, error: {message: "502"}}),
        async () => ({data: {status: "queued"}, error: null}),
        async () => ({data: {status: "done", snap: row()}, error: null})
    ];
    const hiccup = await drive(fake(t), pollArkSnapRequest(REQ, async () => answers[hiccups++]()));
    assert.equal(snapIdOf(hiccup.result), SNAP);
    assert.equal(hiccups, 4);

    // An id that is no uuid is never asked.
    let asked = 0;
    assert.equal(await pollArkSnapRequest("nope", async () => {
        asked += 1;
        return {data: null, error: null};
    }), null);
    assert.equal(asked, 0);
});

test("one poll per request, shared; a finished still is kept, an ended one for a minute", async (t) => {
    fake(t).enable({apis: ["setTimeout", "Date"], now: NOW});
    let calls = 0;
    const reader = createArkSnapRequestReader(async () => {
        calls += 1;
        return {data: calls < 2 ? null : {status: "done", snap: row()}, error: null};
    });
    assert.equal(reader.peek(REQ), undefined);
    // Two blocks for one request (a remount) share the poll.
    const first = reader.read(REQ);
    const second = reader.read(REQ.toUpperCase());
    const {result} = await drive(fake(t), first);
    assert.equal(snapIdOf(result), SNAP);
    assert.equal((await second)?.id, SNAP);
    assert.equal(calls, 2);
    // Kept against the request id: later looks ask nothing.
    assert.equal(reader.peek(REQ)?.id, SNAP);
    assert.equal((await reader.read(REQ))?.id, SNAP);
    assert.equal(calls, 2);

    // A request that failed: nothing, remembered for a minute (no re-poll on a remount), then asked again.
    let clock = NOW;
    let failedCalls = 0;
    const ended = createArkSnapRequestReader(async () => {
        failedCalls += 1;
        return {data: {status: "failed"}, error: null};
    }, {now: () => clock});
    assert.equal(await ended.read(REQ), null);
    assert.equal(ended.peek(REQ), null);
    assert.equal(await ended.read(REQ), null);
    assert.equal(failedCalls, 1);
    clock += ARK_SNAP_MISSING_MS + 1;
    assert.equal(ended.peek(REQ), undefined);
    assert.equal(await ended.read(REQ), null);
    assert.equal(failedCalls, 2);
    assert.equal(await ended.read("nope"), null);
    assert.equal(failedCalls, 2);
});

test("the placeholder is a status in the photo's own slot, in the reader's words, with English as the fallback", () => {
    assert.equal(ARK_SNAP_TAKING_EN, "Taking a photo…");
    assert.equal(arkSnapTaking("Sedang memotret…"), "Sedang memotret…");
    assert.equal(arkSnapTaking(null), "Taking a photo…");
    assert.equal(arkSnapTaking("   "), "Taking a photo…");
    const html = renderToStaticMarkup(createElement(ArkSnapPending, {label: "Sedang memotret…", developing: "Masih dicetak…"}));
    assert.match(html, /role="status"/);
    assert.match(html, /aria-label="Sedang memotret…"/);
    // The caption row under the slot, in the same place the finished photo's is (so nothing moves when it arrives).
    assert.ok(html.includes(">Sedang memotret…<"));
    assert.match(html, /aspect-ratio:0\.8/);
    assert.match(html, /max-width:360px/);
    assert.match(html, /data-testid="chat-snap-sheen"/);
    // No link, no picture: nothing to tap or load until the still is there.
    assert.equal(html.includes("<a "), false);
    assert.equal(html.includes("<img"), false);
    assert.equal(html.includes("<button"), false);
});

test("after 25 s the words say it is still developing; nothing ever says error", () => {
    assert.equal(ARK_SNAP_LONG_DEVELOPING_MS, 25_000);
    assert.equal(ARK_SNAP_DEVELOPING_EN, "Still developing…");
    // A wait that began 30 s ago already says it.
    const html = renderToStaticMarkup(createElement(ArkSnapPending, {label: "Taking a photo…", developing: "Still developing…", startedAt: Date.now() - 30_000}));
    assert.ok(html.includes(">Still developing…<"));
    assert.equal(/error/i.test(html), false);
    // The aria-label stays the first words (announced once, as a status).
    assert.match(html, /aria-label="Taking a photo…"/);
});

test("a photo that did not come is one quiet honest line, with Try again only where the chat can ask", () => {
    const withRetry = renderToStaticMarkup(createElement(ArkSnapMissed, {text: "Couldn’t get a clear shot. Try again in a bit.", tryAgain: "Try again", onRetry: async () => undefined}));
    assert.ok(withRetry.includes("Couldn’t get a clear shot. Try again in a bit."));
    assert.match(withRetry, /<button[^>]*data-testid="chat-snap-try-again"/);
    assert.ok(withRetry.includes(">Try again<"));
    assert.equal(/error|failed/i.test(withRetry), false);
    const bare = renderToStaticMarkup(createElement(ArkSnapMissed, {text: "Couldn’t film it this time. Try again in a bit.", tryAgain: "Try again", film: true}));
    assert.ok(bare.includes("Couldn’t film it this time. Try again in a bit."));
    assert.equal(bare.includes("<button"), false);
});

test("a retry's answer: a still from the last half hour, or a new one being taken; anything else is no retry", () => {
    assert.deepEqual(decodeArkSnapRetry({status: "fresh", snap_id: SNAP}), {kind: "snap", id: SNAP});
    assert.deepEqual(decodeArkSnapRetry({status: "fresh", request_id: REQ}), {kind: "request", id: REQ});
    assert.deepEqual(decodeArkSnapRetry({status: "queued", request_id: REQ}), {kind: "request", id: REQ});
    assert.equal(decodeArkSnapRetry({status: "queued"}), null);
    assert.equal(decodeArkSnapRetry({status: "fresh"}), null);
    for (const status of ["limited", "off", "not_aboard", "something_new"]) assert.equal(decodeArkSnapRetry({status, request_id: REQ}), null, status);
    assert.equal(decodeArkSnapRetry(null), null);
});

test("Try again asks ark_snap_request_v1 for the card, with no cooldown, and never throws", async () => {
    const calls: string[] = [];
    const rpc = async (id: string) => {
        calls.push(id);
        return {data: {status: "queued", request_id: REQ}, error: null};
    };
    assert.deepEqual(await retryArkSnap(rpc, CAPTURE.toUpperCase()), {kind: "request", id: REQ});
    assert.deepEqual(await retryArkSnap(rpc, CAPTURE), {kind: "request", id: REQ});
    assert.deepEqual(calls, [CAPTURE, CAPTURE]);
    assert.equal(await retryArkSnap(rpc, "not-a-card"), null);
    assert.equal(await retryArkSnap(async () => ({data: null, error: {message: "boom"}}), CAPTURE), null);
    assert.equal(await retryArkSnap(async () => {
        throw new Error("offline");
    }, CAPTURE), null);
});

test("what a picture shows besides the animal says so in its caption: its place, a portrait of its kind", () => {
    const words = {caption: "On the Ark · {age}", place: "Where I am · {age}", portrait: "A portrait of my kind", moment: "a moment ago"};
    const base = decodeArkSnap(row({taken_at: "2026-12-14T11:20:00Z"}), SNAP) as ArkSnap;
    assert.equal(base.shown, null);
    assert.equal(arkSnapCaptionFor(base, words, "en", NOW), "On the Ark · 40 minutes ago");
    // The way into its den, the water over it, its spot: where it is, not it.
    for (const shown of ["den", "water", "spot"]) {
        const place = decodeArkSnap(row({state: {activity: "asleep", sight: {shown}}}), SNAP) as ArkSnap;
        assert.equal(place.shown, shown);
        assert.equal(arkSnapShowsItsPlace(place), true, shown);
        assert.equal(arkSnapCaptionFor(place, words, "en", NOW), "Where I am · 40 minutes ago", shown);
    }
    // Down in its burrow is still a photo of it.
    const burrow = decodeArkSnap(row({state: {sight: {shown: "burrow"}}}), SNAP) as ArkSnap;
    assert.equal(burrow.shown, "burrow");
    assert.equal(arkSnapCaptionFor(burrow, words, "en", NOW), "On the Ark · 40 minutes ago");
    // A portrait of its kind is never "now": no age. A top-level `shown` and an unknown kind are read as the app does.
    const portrait = decodeArkSnap(row({state: {shown: "PORTRAIT"}}), SNAP) as ArkSnap;
    assert.equal(arkSnapIsPortrait(portrait), true);
    assert.equal(arkSnapCaptionFor(portrait, words, "id", NOW), "A portrait of my kind");
    assert.equal((decodeArkSnap(row({state: {sight: {shown: "hologram"}}}), SNAP) as ArkSnap).shown, null);
    // Under 45 s: "a moment ago".
    const fresh = {...base, takenAt: "2026-12-14T11:59:40Z"};
    assert.equal(arkSnapCaptionFor(fresh, words, "en", NOW), "On the Ark · a moment ago");
    // What a screen reader says (iOS ArkSnapCopy.spoken).
    assert.equal(arkSnapSpoken(base, "Luna", "On the Ark · 40 minutes ago", {}), "A real photo of Luna on the Ark. On the Ark · 40 minutes ago");
    assert.equal(arkSnapSpoken(base, null, "On the Ark · 40 minutes ago", {}), "A real photo of it on the Ark. On the Ark · 40 minutes ago");
    assert.equal(arkSnapSpoken(decodeArkSnap(row({state: {sight: {shown: "den"}}}), SNAP) as ArkSnap, "Luna", "Where I am · 40 minutes ago", {}), "A real photo of where Luna is on the Ark. Where I am · 40 minutes ago");
    assert.equal(arkSnapSpoken(portrait, "Luna", "A portrait of my kind", {}), "A portrait of my kind");
    assert.equal(arkSnapSpoken(base, "Luna", "x", {photoOf: "Foto asli {name} di Ark"}), "Foto asli Luna di Ark. x");
});

// MARK: - Photos from its own eyes (kind "pov") and clips (kind "clip")

const CLIP = "5e5e5e5e-5555-4555-8555-5e5e5e5e5e5e";

function clipRow(overrides: Record<string, unknown> = {}) {
    return {
        id: CLIP,
        kind: "clip",
        capture_id: CAPTURE,
        voyage_animal_id: ANIMAL,
        video_url: "https://example.supabase.co/storage/v1/object/public/ark-snaps/a/b.mp4",
        poster_url: "https://example.supabase.co/storage/v1/object/public/ark-snaps/a/b.jpg",
        image_url: "https://example.supabase.co/storage/v1/object/public/ark-snaps/a/b.jpg",
        seconds: 7,
        width: 1080,
        height: 1920,
        taken_at: "2026-12-14T11:20:00Z",
        state: {activity: "hunting"},
        ...overrides
    };
}

test("a request fence with a kind is still a request: pov is a photo, clip is a film, anything else is none", () => {
    // (4) pov: the same request, the extra key ignored by anything that does not read it, kept by this one.
    assert.deepEqual(decodeAskVisual("animaldex-snap", `{"request":"${REQ}","kind":"pov"}`), {kind: "snap", spec: {snap: null, request: REQ, kind: "pov", event: null}});
    assert.deepEqual(decodeAskVisual("animaldex-snap", `{"kind":"POV","request":"${REQ}"}`), {kind: "snap", spec: {snap: null, request: REQ, kind: "pov", event: null}});
    // (5) clip.
    assert.deepEqual(decodeAskVisual("animaldex-snap", `{"request":"${REQ}","kind":"clip"}`), {kind: "snap", spec: {snap: null, request: REQ, kind: "clip", event: null}});
    assert.deepEqual(decodeAskVisual("animaldex-snap", `{"request":"${REQ}","kind":" Clip "}`), {kind: "snap", spec: {snap: null, request: REQ, kind: "clip", event: null}});
    // A kind a newer server adds, or one that is not a word: a request all the same, with no kind.
    assert.deepEqual(decodeAskVisual("animaldex-snap", `{"request":"${REQ}","kind":"hologram"}`), {kind: "snap", spec: {snap: null, request: REQ, kind: null, event: null}});
    assert.deepEqual(decodeAskVisual("animaldex-snap", `{"request":"${REQ}","kind":7}`), {kind: "snap", spec: {snap: null, request: REQ, kind: null, event: null}});
    assert.deepEqual(decodeAskVisual("animaldex-snap", `{"request":"${REQ}","kind":null}`), {kind: "snap", spec: {snap: null, request: REQ, kind: null, event: null}});
    // The kind does not make a request out of nothing, nor a snap's kind its own (that comes with the snap).
    assert.equal(decodeAskVisual("animaldex-snap", '{"kind":"clip"}'), null);
    assert.equal(decodeAskVisual("animaldex-snap", `{"request":"nope","kind":"clip"}`), null);
    assert.deepEqual(decodeAskVisual("animaldex-snap", `{"snap":"${SNAP}","kind":"clip"}`), {kind: "snap", spec: {snap: SNAP, request: null, kind: null, event: null}});
    assert.equal(decodeSnapRequestKind({kind: "clip"}), "clip");
    assert.equal(decodeSnapRequestKind({}), null);
    // The reply lays out the same, and the block is keyed by its request whatever the kind.
    const reply = `Watch.\n\n\`\`\`animaldex-snap\n{"request":"${REQ}","kind":"clip"}\n\`\`\`\n\nHere.`;
    assert.deepEqual(askReplyPieces(reply, true).map((piece) => piece.kind), ["bubble", "visual", "bubble"]);
    const clip = decodeAskVisual("animaldex-snap", `{"request":"${REQ}","kind":"clip"}`);
    assert.ok(clip);
    assert.equal(askVisualIdentity(clip), `snap-request-${REQ}`);
    assert.equal(askCopyText(reply), "Watch.\n\nHere.");
});

test("a clip row carries its film, its poster and its length; a still of any other kind is a still", () => {
    const clip = decodeArkSnap(clipRow(), CLIP);
    assert.deepEqual(clip, {
        id: CLIP,
        captureId: CAPTURE,
        animalId: ANIMAL,
        imageUrl: "https://example.supabase.co/storage/v1/object/public/ark-snaps/a/b.jpg",
        width: 1080,
        height: 1920,
        takenAt: "2026-12-14T11:20:00Z",
        activity: "hunting",
        kind: "clip",
        shown: null,
        videoUrl: "https://example.supabase.co/storage/v1/object/public/ark-snaps/a/b.mp4",
        posterUrl: "https://example.supabase.co/storage/v1/object/public/ark-snaps/a/b.jpg",
        seconds: 7
    });
    // The poster stands in for a missing image_url, and image_url for a missing poster; 1080 x 1920 when no size is said.
    const posterOnly = decodeArkSnap(clipRow({image_url: undefined, width: undefined, height: undefined}), CLIP);
    assert.equal(posterOnly?.imageUrl, clip?.posterUrl);
    assert.equal(posterOnly?.height, 1920);
    assert.equal(decodeArkSnap(clipRow({poster_url: undefined}), CLIP)?.posterUrl, clip?.imageUrl);
    // No film to play (or one that is no http(s) address), or no picture at all: nothing.
    for (const bad of [undefined, null, "", "javascript:alert(1)", "data:video/mp4;base64,AAAA"]) assert.equal(decodeArkSnap(clipRow({video_url: bad}), CLIP), null, String(bad));
    assert.equal(decodeArkSnap(clipRow({image_url: undefined, poster_url: undefined}), CLIP), null);
    assert.equal(decodeArkSnap(clipRow({taken_at: null}), CLIP), null);
    // A silly length is not kept; a missing one is null.
    assert.equal(decodeArkSnap(clipRow({seconds: -2}), CLIP)?.seconds, null);
    assert.equal(decodeArkSnap(clipRow({seconds: 9_999}), CLIP)?.seconds, null);
    assert.equal(decodeArkSnap(clipRow({seconds: "7"}), CLIP)?.seconds, null);
    // A still's kinds: self and pov (and one a newer server adds) are all stills, with no film; a stray video_url on one is ignored.
    for (const kind of ["self", "pov", "hologram", undefined]) {
        const still = decodeArkSnap(row({kind, video_url: "https://example.supabase.co/a.mp4"}), SNAP);
        assert.equal(still?.kind, "still", String(kind));
        assert.equal(still?.videoUrl, null);
        assert.equal(still?.posterUrl, null);
    }
    // The poll's done answer carries the clip, and a done with a clip that has no film is a failure.
    const done = decodeArkSnapForRequest({status: "done", snap: clipRow()});
    assert.equal(done.state === "done" ? done.snap.kind : null, "clip");
    assert.deepEqual(decodeArkSnapForRequest({status: "done", snap: clipRow({video_url: null})}), {state: "failed"});
});

test("a clip is waited for up to 300 s, a photo (also from its own eyes) up to 240 s", async (t) => {
    fake(t).enable({apis: ["setTimeout", "Date"], now: NOW});
    assert.equal(ARK_SNAP_CLIP_POLL_MAX_MS, 300_000);
    const clipCalls: number[] = [];
    const clipReader = createArkSnapRequestReader(async () => {
        clipCalls.push(Date.now() - NOW);
        return {data: {status: "queued", snap: null}, error: null};
    });
    const clip = await drive(fake(t), clipReader.read(REQ, "clip"), 120);
    assert.equal(clip.result, null);
    assert.equal(clipCalls[0], 0);
    assert.equal(clipCalls[clipCalls.length - 1], ARK_SNAP_CLIP_POLL_MAX_MS);
    assert.equal(clipCalls.length, 101);

    for (const kind of [null, "pov"] as const) {
        const calls: number[] = [];
        const reader = createArkSnapRequestReader(async () => {
            calls.push(Date.now() - NOW);
            return {data: null, error: null};
        });
        const photo = await drive(fake(t), reader.read(REQ, kind), 120);
        assert.equal(photo.result, null);
        assert.equal(calls.length, 81, String(kind));
        assert.equal(calls[calls.length - 1] - calls[0], ARK_SNAP_POLL_MAX_MS);
    }

    // A clip that comes back in time is the clip, kept against its request.
    let asked = 0;
    const quick = createArkSnapRequestReader(async () => {
        asked += 1;
        return {data: asked < 12 ? {status: "queued"} : {status: "done", snap: clipRow()}, error: null};
    });
    const done = await drive(fake(t), quick.read(REQ, "clip"), 120);
    assert.equal(snapIdOf(done.result), CLIP);
    assert.equal(quick.peek(REQ)?.kind, "clip");
});

test("the placeholder says Filming… for a clip and Taking a photo… for any photo; the sound switch has its word", () => {
    assert.equal(ARK_SNAP_FILMING_EN, "Filming…");
    assert.equal(arkSnapFilming(null), "Filming…");
    assert.equal(arkSnapFilming("Sedang merekam…"), "Sedang merekam…");
    const words = {taking: "Sedang memotret…", filming: "Sedang merekam…"};
    assert.equal(arkSnapPendingLabel("clip", words), "Sedang merekam…");
    assert.equal(arkSnapPendingLabel("pov", words), "Sedang memotret…");
    assert.equal(arkSnapPendingLabel(null, words), "Sedang memotret…");
    assert.equal(arkSnapPendingLabel("clip", {}), "Filming…");
    assert.equal(arkSnapPendingLabel(null, {}), "Taking a photo…");
    assert.equal(ARK_SNAP_SOUND_EN, "Sound");
    assert.equal(arkSnapSoundLabel("Suara"), "Suara");
    assert.equal(arkSnapSoundLabel("  "), "Sound");
    // A live clip's slot is the photo's 4:5 (ARK-CLIPS); only a replay being made is the tall 9:16, and narrower.
    const live = renderToStaticMarkup(createElement(ArkSnapPending, {label: "Filming…", developing: "Still developing…", film: true}));
    assert.match(live, /aspect-ratio:0\.8/);
    assert.match(live, /max-width:360px/);
    assert.ok(live.includes(">Filming…<"));
    assert.match(live, /role="status"/);
    assert.match(live, /data-film="true"/);
    const replay = renderToStaticMarkup(createElement(ArkSnapPending, {label: "Filming…", developing: "Still developing…", film: true, tall: true}));
    assert.match(replay, /aspect-ratio:0\.5625/);
    assert.match(replay, /max-width:220px/);
    const photo = renderToStaticMarkup(createElement(ArkSnapPending, {label: "Taking a photo…", developing: "Still developing…"}));
    assert.match(photo, /aspect-ratio:0\.8/);
    // The call's small card gives every kind one width.
    assert.match(renderToStaticMarkup(createElement(ArkSnapPending, {label: "Taking a photo…", developing: "x", compactWidth: 168})), /max-width:168px/);
});

test("the film is drawn in the photo's own frame: poster first, muted looping inline film, a silent chip with its length, a tap opens it, the caption into the Ark", () => {
    const snap = decodeArkSnap(clipRow(), CLIP) as ArkSnap;
    const caption = arkSnapCaptionFor(snap, {}, "en", NOW);
    const html = renderToStaticMarkup(createElement(ArkSnapClipFrame, {
        snap,
        caption,
        label: arkSnapLabel("Luna", caption, null),
        href: arkSnapHref(snap),
        link: anchor,
        onOpen: () => undefined
    }));
    // The film and its poster, muted, looping, inline, nothing preloaded but its metadata, and never started by the markup.
    assert.match(html, /<video [^>]*src="https:\/\/example\.supabase\.co\/storage\/v1\/object\/public\/ark-snaps\/a\/b\.mp4"/);
    assert.match(html, /poster="https:\/\/example\.supabase\.co\/storage\/v1\/object\/public\/ark-snaps\/a\/b\.jpg"/);
    for (const attribute of [" muted", " loop", " playsinline", 'preload="metadata"']) assert.ok(html.toLowerCase().includes(attribute), attribute);
    assert.equal(html.toLowerCase().includes("autoplay"), false);
    // The row says 1080 x 1920: the tall frame, narrower than a still. (A live clip is 1080 x 1350: the photo's own 4:5.)
    assert.match(html, /aspect-ratio:0\.5625/);
    assert.match(html, /max-width:220px/);
    assert.equal(arkSnapDisplayAspect({kind: "clip", width: 1080, height: 1350}), 0.8);
    assert.equal(arkSnapIsTall({kind: "clip", width: 1080, height: 1920}), true);
    assert.equal(arkSnapIsTall({kind: "still", width: 1080, height: 1920}), false);
    // The film plays silent here: the chip says so, with its length; the whole of it is the button that opens it full screen.
    assert.match(html, /<button type="button" aria-label="[^"]*" class="[^"]*" style="[^"]*" data-testid="chat-snap-open"/);
    assert.match(html, /data-testid="chat-snap-silent"/);
    assert.ok(html.includes(">0:07<"));
    assert.equal(arkSnapFilmLength(7), "0:07");
    assert.equal(arkSnapFilmLength(75), "1:15");
    assert.equal(arkSnapFilmLength(null), null);
    assert.equal(arkSnapFilmLength(0), null);
    // The caption is the link into the Ark on the animal, as for a still.
    assert.match(html, /<a href="\/ark\?focus=0b3c9a52-7c1d-4f0e-9a42-1d6f5e8b7c20&(amp;)?follow=1"/);
    assert.ok(html.includes("On the Ark · 40 minutes ago"));
    assert.equal(html.includes("{"), false);
});

test("clip wiring: ArkSnapPhoto draws the film for a clip however it was named, says it missed if the film will not play, and the film opens full screen with sound", () => {
    const photo = readFileSync("src/components/ask-animaldex/ark-snap-photo.tsx", "utf8");
    assert.match(photo, /const isClip = snap\.kind === "clip" && Boolean\(snap\.videoUrl\);/);
    assert.match(photo, /onFail=\{\(\) => setBroken\(snap\.id\)\}/);
    assert.match(photo, /<ArkSnapClipViewer snap=\{snap\}[^>]*soundAllowed=\{soundAllowed\}/);
    const blocks = readFileSync("src/components/ask-animaldex/animal-chat-blocks.tsx", "utf8");
    assert.match(blocks, /const film = mode === "clip" \|\| mode === "replay";/);
    assert.match(blocks, /tall=\{mode === "replay"\}/);
    assert.match(blocks, /arkSnapRequestReader\.read\(requestId, mode\)/);
    const clip = readFileSync("src/components/ask-animaldex/ark-snap-clip.tsx", "utf8");
    assert.match(clip, /ARK_SNAP_CLIP_PLAY_RATIO = 0\.6/);
    assert.match(clip, /prefers-reduced-motion: reduce/);
    assert.match(clip, /element\.muted = true|videoRef\.current\.muted = true/);
    const viewer = readFileSync("src/components/ask-animaldex/ark-snap-viewer.tsx", "utf8");
    // Sound starts on (opening it is the ask to watch), the speaker switches it, a call keeps its own sound.
    assert.match(viewer, /const \[muted, setMuted\] = useState\(false\);/);
    assert.match(viewer, /const silent = muted \|\| !soundAllowed;/);
    assert.match(viewer, /\{soundAllowed \? \(/);
});

// MARK: - Replays of recorded events (kind "clip" with an "event"), and a request that is not last

const EVENT = "7f7f7f7f-7777-4777-8777-7f7f7f7f7f7f";

test("a clip request with an event is a replay: still a request, a clip, the event kept and nothing else asked of it", () => {
    const replay = {kind: "snap", spec: {snap: null, request: REQ, kind: "clip", event: EVENT}};
    assert.deepEqual(decodeAskVisual("animaldex-snap", `{"request":"${REQ}","kind":"clip","event":"${EVENT}"}`), replay);
    // The key order and the spacing do not matter; an event makes the kind a clip whatever the kind says (or does not say).
    assert.deepEqual(decodeAskVisual("animaldex-snap", `{"event":" ${EVENT} ","kind":"clip","request":"${REQ}"}`), replay);
    assert.deepEqual(decodeAskVisual("animaldex-snap", `{"request":"${REQ}","event":"${EVENT}"}`), replay);
    assert.deepEqual(decodeAskVisual("animaldex-snap", `{"request":"${REQ}","kind":"pov","event":"${EVENT}"}`), replay);
    // An event id may be a number or any short word the server writes; empty ones, objects and nulls are no event.
    assert.deepEqual(decodeAskVisual("animaldex-snap", `{"request":"${REQ}","kind":"clip","event":4812}`), {kind: "snap", spec: {snap: null, request: REQ, kind: "clip", event: "4812"}});
    for (const none of ['""', '"   "', "null", "{}", "[]", "true"]) {
        assert.deepEqual(decodeAskVisual("animaldex-snap", `{"request":"${REQ}","kind":"clip","event":${none}}`), {kind: "snap", spec: {snap: null, request: REQ, kind: "clip", event: null}}, none);
    }
    assert.equal(decodeSnapRequestEvent({event: EVENT}), EVENT);
    assert.equal(decodeSnapRequestEvent({}), null);
    // An event does not make a request out of nothing, and a finished snap does not take one.
    assert.equal(decodeAskVisual("animaldex-snap", `{"event":"${EVENT}"}`), null);
    assert.deepEqual(decodeAskVisual("animaldex-snap", `{"snap":"${SNAP}","event":"${EVENT}"}`), {kind: "snap", spec: {snap: SNAP, request: null, kind: null, event: null}});
    // Keyed by its request, as every request is.
    const decoded = decodeAskVisual("animaldex-snap", `{"request":"${REQ}","kind":"clip","event":"${EVENT}"}`);
    assert.ok(decoded);
    assert.equal(askVisualIdentity(decoded), `snap-request-${REQ}`);
});

test("a replay is waited for up to 300 s, a clip 300 s, a photo 240 s; its words are Filming…", async (t) => {
    fake(t).enable({apis: ["setTimeout", "Date"], now: NOW});
    assert.equal(ARK_SNAP_REPLAY_POLL_MAX_MS, 300_000);
    assert.equal(arkSnapRequestMode("clip", EVENT), "replay");
    assert.equal(arkSnapRequestMode(null, EVENT), "replay");
    assert.equal(arkSnapRequestMode("pov", EVENT), "replay");
    assert.equal(arkSnapRequestMode("clip", null), "clip");
    assert.equal(arkSnapRequestMode("pov", null), "pov");
    assert.equal(arkSnapRequestMode(null, null), null);
    assert.equal(arkSnapPollMax("replay"), 300_000);
    assert.equal(arkSnapPollMax("clip"), 300_000);
    assert.equal(arkSnapPollMax("pov"), 240_000);
    assert.equal(arkSnapPollMax(null), 240_000);
    const words = {taking: "Taking a photo…", filming: "Filming…"};
    assert.equal(arkSnapPendingLabel("replay", words), "Filming…");
    assert.equal(arkSnapPendingLabel("clip", words), "Filming…");
    assert.equal(arkSnapPendingLabel("pov", words), "Taking a photo…");

    const calls: number[] = [];
    const reader = createArkSnapRequestReader(async () => {
        calls.push(Date.now() - NOW);
        return {data: {status: "queued", snap: null}, error: null};
    });
    const replay = await drive(fake(t), reader.read(REQ, "replay"), 160);
    assert.equal(replay.result, null);
    assert.equal(calls[0], 0);
    assert.equal(calls[calls.length - 1], ARK_SNAP_REPLAY_POLL_MAX_MS);
    assert.equal(calls.length, 101);

    // A replay that comes back after a photo's 240 s is still drawn (as a clip, whose snap carries the event it replays).
    let asked = 0;
    const slow = createArkSnapRequestReader(async () => {
        asked += 1;
        return {data: asked < 90 ? {status: "queued"} : {status: "done", snap: clipRow({event_id: EVENT})}, error: null};
    });
    const late = await drive(fake(t), slow.read(REQ.replace("6b", "6c"), "replay"), 160);
    assert.equal(snapIdOf(late.result), CLIP);
    assert.ok((asked - 1) * ARK_SNAP_POLL_MS > ARK_SNAP_POLL_MAX_MS);
});

test("the done snap's event_id is ignored: it reads as the same clip", () => {
    const plain = decodeArkSnap(clipRow(), CLIP);
    const withEvent = decodeArkSnap(clipRow({event_id: EVENT}), CLIP);
    assert.ok(plain && withEvent);
    assert.deepEqual(withEvent, plain);
    assert.equal(Object.keys(withEvent).includes("event_id"), false);
    const done = decodeArkSnapForRequest({status: "done", snap: clipRow({event_id: EVENT})});
    assert.equal(done.state === "done" ? done.snap.kind : null, "clip");
});

test("a request fence draws wherever it stands in the reply: first, in the middle or last (the server puts it last, a client does not need it to)", () => {
    const request = `\`\`\`animaldex-snap\n{"request":"${REQ}","kind":"clip","event":"${EVENT}"}\n\`\`\``;
    const photo = `\`\`\`animaldex-snap\n{"request":"${REQ}"}\n\`\`\``;
    for (const block of [request, photo]) {
        const kinds = (raw: string, complete = true) => askReplyPieces(raw, complete).map((piece) => piece.kind);
        // Last, as the server sends it.
        assert.deepEqual(kinds(`Here is how I hunt.\n\n${block}`), ["bubble", "visual"]);
        // In the middle, with words after it.
        assert.deepEqual(kinds(`Here is how I hunt.\n\n${block}\n\nThat is the whole chase.`), ["bubble", "visual", "bubble"]);
        // First, with all the words after it.
        assert.deepEqual(kinds(`${block}\n\nThat is the whole chase.\n\nAnd then I rest.`), ["visual", "bubble", "bubble"]);
        // While the reply is still arriving: a finished fence with words typed after it already holds its place.
        assert.deepEqual(kinds(`Here is how I hunt.\n\n${block}\n\nThat is the whole`, false), ["bubble", "visual", "bubble"]);
        // The block is the same drawing wherever it stands: keyed by its request alone.
        const blocks = parseAskMarkdown(`Words.\n\n${block}\n\nMore words.`);
        assert.deepEqual(blocks.map((entry) => entry.kind), ["paragraph", "visual", "paragraph"]);
        const [visual] = blocks.filter((entry) => entry.kind === "visual");
        assert.equal(visual?.kind === "visual" ? askVisualIdentity(visual.visual) : null, `snap-request-${REQ}`);
        // Not spoken or copied, wherever it is.
        assert.equal(askCopyText(`Words.\n\n${block}\n\nMore words.`), "Words.\n\nMore words.");
    }
    // A ready still sits anywhere too, and beside a request.
    const ready = `\`\`\`animaldex-snap\n{"snap":"${SNAP}"}\n\`\`\``;
    assert.deepEqual(askReplyPieces(`${ready}\n\nWords.\n\n${request}`, true).map((piece) => piece.kind), ["visual", "bubble", "visual"]);
    // The placeholder is not tied to the last piece in the block: it is the thread's visual piece, drawn where it stands.
    const blocks = readFileSync("src/components/ask-animaldex/animal-chat-blocks.tsx", "utf8");
    assert.match(blocks, /const mode = retried \? null : arkSnapRequestMode\(spec\.kind, spec\.event\);/);
    assert.match(blocks, /const requestId = retried \? \(retried\.kind === "request" \? retried\.id : null\) : spec\.request;/);
});

// MARK: - Asking for a fresh still when the chat opens

test("ark_snap_request_v1 is read as its five statuses, and anything else is nothing", () => {
    assert.equal(ARK_SNAP_REQUEST_RPC, "ark_snap_request_v1");
    assert.deepEqual(decodeArkSnapRequestAnswer({status: "queued", request_id: REQ}), {status: "queued", requestId: REQ, snapId: null});
    assert.deepEqual(decodeArkSnapRequestAnswer({status: "fresh", snap_id: SNAP}), {status: "fresh", requestId: null, snapId: SNAP});
    for (const status of ["limited", "off", "not_aboard"]) assert.equal(decodeArkSnapRequestAnswer({status})?.status, status);
    assert.deepEqual(decodeArkSnapRequestAnswer([{status: "QUEUED", request_id: REQ.toUpperCase(), snap_id: "x"}]), {status: "queued", requestId: REQ, snapId: null});
    assert.equal(decodeArkSnapRequestAnswer({status: "something_new"}), null);
    assert.equal(decodeArkSnapRequestAnswer(null), null);
    assert.equal(decodeArkSnapRequestAnswer("queued"), null);
    assert.equal(isMissingArkSnapFunction({code: "PGRST202", message: "x"}), true);
    assert.equal(isMissingArkSnapFunction({code: "42883", message: "x"}), true);
    assert.equal(isMissingArkSnapFunction({message: "function public.ark_snap_request_v1(uuid) does not exist"}), true);
    assert.equal(isMissingArkSnapFunction({message: "JWT expired", code: "PGRST301"}), false);
    assert.equal(isMissingArkSnapFunction(null), false);
});

test("the chat open asks once per card for a fresh still, fire-and-forget; the server's off stops it for the page", async () => {
    let clock = NOW;
    const calls: Array<{id: string}> = [];
    const answers: unknown[] = [{status: "queued", request_id: REQ}];
    const requester = createArkSnapRequester(async (id) => {
        calls.push({id});
        return {data: answers[0], error: null};
    }, () => clock);
    // The card's id goes to the function, lower-cased; nothing is drawn from the answer (it is only returned).
    assert.equal((await requester.request(CAPTURE.toUpperCase()))?.status, "queued");
    assert.deepEqual(calls, [{id: CAPTURE}]);
    // The same open (a remount, a strict-mode double run) asks nothing more; a later open does.
    assert.equal(await requester.request(CAPTURE), null);
    assert.equal(calls.length, 1);
    clock += ARK_SNAP_REQUEST_COOLDOWN_MS + 1;
    assert.equal((await requester.request(CAPTURE))?.status, "queued");
    assert.equal(calls.length, 2);
    // Another card is its own open.
    assert.equal((await requester.request("11111111-1111-4111-8111-111111111111"))?.status, "queued");
    assert.equal(calls.length, 3);
    // Something that is no card id is never sent.
    assert.equal(await requester.request("my-animal"), null);
    assert.equal(calls.length, 3);
    // `limited` and `fresh` are answers like any other and stop nothing.
    answers[0] = {status: "limited"};
    clock += ARK_SNAP_REQUEST_COOLDOWN_MS + 1;
    assert.equal((await requester.request(CAPTURE))?.status, "limited");
    assert.equal(requester.stopped, false);
    // `off` (the switch is off and this person is not a tester): nothing more this page, whatever the card.
    answers[0] = {status: "off"};
    clock += ARK_SNAP_REQUEST_COOLDOWN_MS + 1;
    assert.equal((await requester.request(CAPTURE))?.status, "off");
    assert.equal(requester.stopped, true);
    const before = calls.length;
    clock += ARK_SNAP_REQUEST_COOLDOWN_MS + 1;
    assert.equal(await requester.request(CAPTURE), null);
    assert.equal(await requester.request("22222222-2222-4222-8222-222222222222"), null);
    assert.equal(calls.length, before);
});

test("a function that is not there yet stops the asks; a failed call or a thrown one is silent and asks again next open", async () => {
    let clock = NOW;
    let missingCalls = 0;
    const missing = createArkSnapRequester(async () => {
        missingCalls += 1;
        return {data: null, error: {code: "PGRST202", message: "Could not find the function public.ark_snap_request_v1"}};
    }, () => clock);
    assert.equal(await missing.request(CAPTURE), null);
    assert.equal(missing.stopped, true);
    clock += ARK_SNAP_REQUEST_COOLDOWN_MS + 1;
    assert.equal(await missing.request(CAPTURE), null);
    assert.equal(missingCalls, 1);

    let flaky = 0;
    const requester = createArkSnapRequester(async () => {
        flaky += 1;
        if (flaky === 1) throw new Error("offline");
        if (flaky === 2) return {data: null, error: {message: "502 bad gateway", code: "502"}};
        return {data: {status: "fresh", snap_id: SNAP}, error: null};
    }, () => clock);
    assert.equal(await requester.request(CAPTURE), null);
    clock += ARK_SNAP_REQUEST_COOLDOWN_MS + 1;
    assert.equal(await requester.request(CAPTURE), null);
    assert.equal(requester.stopped, false);
    clock += ARK_SNAP_REQUEST_COOLDOWN_MS + 1;
    assert.equal((await requester.request(CAPTURE))?.status, "fresh");
});

test("the own-animal chat asks once when it opens: signed in, alive on the Ark, through the public client", () => {
    const conversation = readFileSync("src/components/ask-animaldex/ask-conversation.tsx", "utf8");
    // `lifeCaptureId` is the owner's own card chat only (signed in, not a Trial thread); the animal must be alive.
    assert.match(conversation, /useArkSnapRequestOnOpen\(arkLife\?\.status === "alive" \? lifeCaptureId : null\);/);
    assert.match(conversation, /const lifeCaptureId = ownerChat \? resolvedSubject\.captureId \?\? null : null;/);
    assert.match(conversation, /snapTaking: words\.ark\.snap\?\.taking \?\? null, snapFilming/);
    const hook = readFileSync("src/components/ask-animaldex/use-ark-snap-request.ts", "utf8");
    assert.match(hook, /supabase\.rpc\(ARK_SNAP_REQUEST_RPC, \{p_capture: captureId\}\)/);
    assert.match(hook, /if \(captureId\) void requester\.request\(captureId\);/);
    const blocks = readFileSync("src/components/ask-animaldex/animal-chat-blocks.tsx", "utf8");
    assert.match(blocks, /supabase\.rpc\(ARK_SNAP_FOR_REQUEST_RPC, \{p_request: requestId\}\)/);
    assert.match(blocks, /<ArkSnapPhoto\s/);
    assert.match(blocks, /useArkSnapRequest\(requestId, mode, context\?\.readSnapRequest \?\? waitForPublicSnap\)/);
});

// MARK: - What a turn says it draws

test("only the owner's own card chat says snap: after loop and image, before next and rich; never a public chat, never a call", () => {
    const owner = {ownerVisuals: ["step", "card", "debate"], richColumns: 44};
    const drawn = askTurnVisuals({...owner, chatBlocks: true, snap: true, nextChip: true}).supported_visuals ?? [];
    assert.deepEqual(drawn, ["step", "card", "debate", "loop", "image", "snap", "next", "rich"]);
    assert.equal(drawn.filter((name) => name === "snap").length, 1);
    // Said once, even when the owner list already carried it.
    assert.equal((askTurnVisuals({ownerVisuals: ["snap"], richColumns: null, chatBlocks: true, snap: true}).supported_visuals ?? []).filter((name) => name === "snap").length, 1);
    // The chat that draws blocks but is not the owner's own card chat (a public chat) does not say it.
    assert.deepEqual(askTurnVisuals({ownerVisuals: null, richColumns: null, chatBlocks: true}).supported_visuals, ["step", "loop", "image"]);
    assert.deepEqual(askTurnVisuals({...owner, chatBlocks: true}).supported_visuals, ["step", "card", "debate", "loop", "image", "rich"]);
    // Without the blocks, or on a call, nothing.
    assert.equal((askTurnVisuals({...owner, snap: true}).supported_visuals ?? []).includes("snap"), false);
    // On a call it says "snap" too (SNAP-FIX 2026-12-19: the call screen draws the photo over the call), and only that of the chat's pictures.
    const onCall = askTurnVisuals({ownerVisuals: ["card"], richColumns: 44, chatBlocks: true, snap: true, call: true, nextChip: true}).supported_visuals ?? [];
    assert.deepEqual(onCall, ["card", "snap"]);
    // The thread hook sends it for the owner's chat only.
    const hook = readFileSync("src/components/ask-animaldex/use-ask-thread.ts", "utf8");
    assert.equal((hook.match(/snap: callbacks\.current\.chatBlocks && callbacks\.current\.ownerChat,/g) ?? []).length, 2);
});

// MARK: - The read, checked

test("ark_snap_v1's row is read as the contract writes it", () => {
    const snap = decodeArkSnap(row(), SNAP);
    assert.deepEqual(snap, {
        id: SNAP,
        captureId: "7d1c4a2e-1b2c-4d3e-8f90-a1b2c3d4e5f6",
        animalId: ANIMAL,
        imageUrl: "https://example.supabase.co/storage/v1/object/public/ark-snaps/a/b.jpg",
        width: 1080,
        height: 1350,
        takenAt: "2026-12-14T11:20:00Z",
        activity: "asleep",
        kind: "still",
        shown: null,
        videoUrl: null,
        posterUrl: null,
        seconds: null
    });
    // A function's single row can come back as a one-row list; the id may come back in capitals.
    assert.equal(decodeArkSnap([row({id: SNAP.toUpperCase()})], SNAP)?.id, SNAP);
});

test("a snap that is missing, another one, unpicturable or undated draws nothing", () => {
    // The server's null: no such snap.
    assert.equal(decodeArkSnap(null, SNAP), null);
    assert.equal(decodeArkSnap(undefined, SNAP), null);
    assert.equal(decodeArkSnap([], SNAP), null);
    assert.equal(decodeArkSnap("snap", SNAP), null);
    // Another snap than the one asked, or no id at all.
    assert.equal(decodeArkSnap(row({id: "11111111-1111-4111-8111-111111111111"}), SNAP), null);
    assert.equal(decodeArkSnap(row({id: undefined}), SNAP), null);
    // A picture that is not an http(s) address is never loaded.
    for (const bad of ["javascript:alert(1)", "data:image/svg+xml;base64,AAAA", "file:///etc/passwd", "ark-snaps/a/b.jpg", "", null, 7]) {
        assert.equal(decodeArkSnap(row({image_url: bad}), SNAP), null, String(bad));
    }
    // No honest age, no snap.
    assert.equal(decodeArkSnap(row({taken_at: null}), SNAP), null);
    assert.equal(decodeArkSnap(row({taken_at: "yesterday-ish"}), SNAP), null);
});

test("what the server leaves out falls back, and nothing odd is trusted", () => {
    const sparse = decodeArkSnap({id: SNAP, image_url: "https://x.test/a.jpg", taken_at: "2026-12-14T11:20:00Z"}, SNAP);
    assert.deepEqual(sparse, {id: SNAP, captureId: null, animalId: null, imageUrl: "https://x.test/a.jpg", width: 1080, height: 1350, takenAt: "2026-12-14T11:20:00Z", activity: null, kind: "still", shown: null, videoUrl: null, posterUrl: null, seconds: null});
    // Silly sizes and a capture id that is no uuid are dropped to the defaults.
    const odd = decodeArkSnap(row({width: -4, height: "tall", capture_id: "x", state: "asleep"}), SNAP);
    assert.equal(odd?.width, 1080);
    assert.equal(odd?.height, 1350);
    assert.equal(odd?.captureId, null);
    assert.equal(odd?.activity, null);
});

// MARK: - The honest age

test("the age is read from taken_at in the reader's language, as the app says it", () => {
    assert.equal(arkSnapAge("2026-12-14T11:20:00Z", "en", NOW), "40 minutes ago");
    assert.equal(arkSnapAge("2026-12-14T11:20:00Z", "id", NOW), "40 menit yang lalu");
    assert.equal(arkSnapAge("2026-12-14T11:58:50Z", "en", NOW), "1 minute ago");
    assert.equal(arkSnapAge("2026-12-14T09:00:00Z", "en", NOW), "3 hours ago");
    assert.equal(arkSnapAge("2026-12-13T09:00:00Z", "en", NOW), "yesterday");
    assert.equal(arkSnapAge("2026-12-11T12:00:00Z", "en", NOW), "3 days ago");
    // Under 45 s it is "a moment ago" (the reader's word when there is one); a clock a little ahead reads the same, never a negative age.
    assert.equal(ARK_SNAP_MOMENT_S, 45);
    assert.equal(arkSnapAge("2026-12-14T11:59:50Z", "en", NOW), "a moment ago");
    assert.equal(arkSnapAge("2026-12-14T11:59:50Z", "id", NOW, "baru saja"), "baru saja");
    assert.equal(arkSnapAge("2026-12-14T11:59:16Z", "en", NOW), "a moment ago");
    assert.equal(arkSnapAge("2026-12-14T11:59:14Z", "en", NOW), "1 minute ago");
    assert.equal(arkSnapAge("2026-12-14T12:05:00Z", "en", NOW), "a moment ago");
    // No time, or one that cannot be read: no age (and so no caption).
    assert.equal(arkSnapAge(null, "en", NOW), null);
    assert.equal(arkSnapAge(undefined, "en", NOW), null);
    assert.equal(arkSnapAge("soon", "en", NOW), null);
    // A language the runtime does not know reads English; none reads English.
    assert.equal(arkSnapAge("2026-12-14T11:20:00Z", "zz-not-a-locale", NOW), "40 minutes ago");
    assert.equal(arkSnapAge("2026-12-14T11:20:00Z", "", NOW), "40 minutes ago");
});

test("the caption is On the Ark, then the age, in the language's own words", () => {
    assert.equal(ARK_SNAP_CAPTION_EN, "On the Ark · {age}");
    assert.equal(arkSnapCaption(ARK_SNAP_CAPTION_EN, "40 minutes ago"), "On the Ark · 40 minutes ago");
    assert.equal(arkSnapCaption("Di Ark · {age}", "40 menit yang lalu"), "Di Ark · 40 menit yang lalu");
    // No words given, or words without a place for the age: the English ones.
    assert.equal(arkSnapCaption(null, "2 hr. ago"), "On the Ark · 2 hr. ago");
    assert.equal(arkSnapCaption("On the Ark", "2 hr. ago"), "On the Ark · 2 hr. ago");
    // No age, no caption: a made-up one is worse than none.
    assert.equal(arkSnapCaption(ARK_SNAP_CAPTION_EN, null), null);
    assert.equal(arkSnapLabel("Luna", "On the Ark · 40 minutes ago", "asleep"), "Luna. On the Ark · 40 minutes ago. asleep");
    assert.equal(arkSnapLabel(null, "On the Ark · 40 minutes ago", null), "On the Ark · 40 minutes ago");
});

test("every language has the caption, and English is the file's own", () => {
    const files = ["src/data/locales/en.json", "src/data/locales/id.json"];
    for (const name of readdirSync("src/data/locales/ark")) files.push(`src/data/locales/ark/${name}`);
    assert.equal(files.length, 45);
    for (const file of files) {
        const snap = JSON.parse(readFileSync(file, "utf8")).companions.ark.snap;
        assert.ok(typeof snap?.caption === "string" && snap.caption.includes("{age}") && snap.caption.trim().length > 8, `${file}: ${snap?.caption}`);
        assert.ok(typeof snap?.taking === "string" && snap.taking.trim().length >= 4 && snap.taking.endsWith("…"), `${file}: ${snap?.taking}`);
        assert.ok(typeof snap?.filming === "string" && snap.filming.trim().length >= 4 && snap.filming.endsWith("…"), `${file}: ${snap?.filming}`);
        assert.ok(typeof snap?.sound === "string" && snap.sound.trim().length >= 1, `${file}: ${snap?.sound}`);
    }
    assert.equal(JSON.parse(readFileSync("src/data/locales/en.json", "utf8")).companions.ark.snap.caption, COMPANION_WORDS_EN.ark.snap.caption);
    assert.equal(JSON.parse(readFileSync("src/data/locales/en.json", "utf8")).companions.ark.snap.taking, COMPANION_WORDS_EN.ark.snap.taking);
    assert.equal(COMPANION_WORDS_EN.ark.snap.caption, ARK_SNAP_CAPTION_EN);
    assert.equal(COMPANION_WORDS_EN.ark.snap.taking, ARK_SNAP_TAKING_EN);
    const enSnap = JSON.parse(readFileSync("src/data/locales/en.json", "utf8")).companions.ark.snap;
    assert.equal(enSnap.filming, ARK_SNAP_FILMING_EN);
    assert.equal(enSnap.sound, ARK_SNAP_SOUND_EN);
    assert.deepEqual(COMPANION_WORDS_EN.ark.snap, enSnap);
});

// MARK: - A tap

test("a tap opens the Ark on the animal and follows it; without an animal, the Ark", () => {
    assert.equal(arkSnapHref({animalId: ANIMAL}), `/ark?focus=${ANIMAL}&follow=1`);
    assert.equal(arkSnapHref({animalId: ANIMAL.toUpperCase()}), `/ark?focus=${ANIMAL}&follow=1`);
    assert.equal(arkSnapHref({animalId: null}), "/ark");
    // Not an animal id the Ark knows: never put in a link.
    assert.equal(arkSnapHref({animalId: "../../admin"}), "/ark");
});

// MARK: - The reader (the RPC is mocked: it is not in production yet)

test("the read goes to the public ark_snap_v1 with the snap's uuid, once, and a good answer is kept", async () => {
    assert.equal(ARK_SNAP_RPC, "ark_snap_v1");
    const calls: string[] = [];
    const reader = createArkSnapReader(async (id) => {
        calls.push(id);
        return {data: row(), error: null};
    });
    assert.equal(reader.peek(SNAP), undefined);
    // Two blocks for one snap share one call.
    const [a, b] = await Promise.all([reader.read(SNAP), reader.read(SNAP.toUpperCase())]);
    assert.equal(a?.id, SNAP);
    assert.equal(b?.id, SNAP);
    assert.deepEqual(calls, [SNAP]);
    // Later looks (a remount, the next render) ask nothing.
    assert.equal((await reader.read(SNAP))?.activity, "asleep");
    assert.equal(reader.peek(SNAP)?.id, SNAP);
    assert.equal(calls.length, 1);
});

test("a missing snap is nothing, remembered for a minute; an id that is no uuid is never asked", async () => {
    let clock = NOW;
    const calls: string[] = [];
    const reader = createArkSnapReader(async (id) => {
        calls.push(id);
        return {data: null, error: null};
    }, () => clock);
    assert.equal(await reader.read(SNAP), null);
    assert.equal(await reader.read(SNAP), null);
    assert.equal(calls.length, 1);
    assert.equal(reader.peek(SNAP), null);
    clock += ARK_SNAP_MISSING_MS + 1;
    assert.equal(reader.peek(SNAP), undefined);
    assert.equal(await reader.read(SNAP), null);
    assert.equal(calls.length, 2);
    // Nothing that is not a uuid is sent to the server.
    assert.equal(await reader.read("my-selfie"), null);
    assert.equal(await reader.read(""), null);
    assert.equal(calls.length, 2);
});

test("a failed read is nothing and is asked again next time; a snap for another id or a bad row is nothing", async () => {
    let fail = true;
    const calls: string[] = [];
    const reader = createArkSnapReader(async (id) => {
        calls.push(id);
        if (fail) return {data: null, error: {message: "function ark_snap_v1 does not exist"}};
        return {data: row(), error: null};
    });
    // The function is not in production yet: its error draws nothing, never throws.
    assert.equal(await reader.read(SNAP), null);
    assert.equal(reader.peek(SNAP), undefined);
    fail = false;
    assert.equal((await reader.read(SNAP))?.id, SNAP);
    assert.equal(calls.length, 2);

    // A thrown call (network down) is nothing too.
    const down = createArkSnapReader(async () => {
        throw new Error("offline");
    });
    assert.equal(await down.read(SNAP), null);

    // A row for a different snap, or one with a picture that is no address, is nothing and is not kept as a snap.
    const wrong = createArkSnapReader(async () => ({data: row({id: "11111111-1111-4111-8111-111111111111"}), error: null}));
    assert.equal(await wrong.read(SNAP), null);
    const bad = createArkSnapReader(async () => ({data: row({image_url: "javascript:alert(1)"}), error: null}));
    assert.equal(await bad.read(SNAP), null);
});

// MARK: - The block as drawn

function anchor(props: {href: string; "aria-label": string; className: string; style: React.CSSProperties; children: React.ReactNode}) {
    return createElement("a", {href: props.href, "aria-label": props["aria-label"], className: props.className, style: props.style, "data-testid": "chat-snap"}, props.children);
}

test("the frame draws the 4:5 still fading in over the sheen: a tap on the picture opens it, the caption under it opens the Ark", () => {
    const snap = decodeArkSnap(row(), SNAP) as ArkSnap;
    const caption = arkSnapCaptionFor(snap, {}, "en", NOW);
    assert.equal(caption, "On the Ark · 40 minutes ago");
    const html = renderToStaticMarkup(createElement(ArkSnapFrame, {
        snap,
        caption,
        label: arkSnapLabel("Luna", caption, snap.activity),
        href: arkSnapHref(snap),
        link: anchor,
        opensArk: "Opens the Ark",
        onOpen: () => undefined
    }));
    // The picture is its own button (full screen), named for a screen reader; the caption is the link into the Ark.
    assert.match(html, /<button type="button" aria-label="Luna\. On the Ark · 40 minutes ago\. asleep" class="[^"]*" style="[^"]*" data-testid="chat-snap-open"/);
    assert.match(html, /<a href="\/ark\?focus=0b3c9a52-7c1d-4f0e-9a42-1d6f5e8b7c20&(amp;)?follow=1" aria-label="On the Ark · 40 minutes ago"/);
    // The still itself, at 4:5, for its own address; no alt text of its own (the button's label speaks for it); shown over the sheen.
    assert.match(html, /aspect-ratio:0\.8/);
    assert.match(html, /max-width:360px/);
    assert.match(html, /src="https:\/\/example\.supabase\.co\/storage\/v1\/object\/public\/ark-snaps\/a\/b\.jpg"/);
    assert.match(html, /alt=""/);
    assert.match(html, /data-testid="chat-snap-sheen"/);
    // It starts transparent and fades in on load (nothing moves: the slot is the developing slot's own).
    assert.match(html, /opacity-0/);
    // The caption, in the language's words.
    assert.ok(html.includes(">On the Ark · 40 minutes ago<"));
    // No raw JSON, no id shown to the reader.
    assert.equal(html.includes("{"), false);
    // Without a way to open it the picture is an image, not a button; without the chat's Link the caption is plain words.
    const plain = renderToStaticMarkup(createElement(ArkSnapFrame, {snap, caption, label: "Luna"}));
    assert.equal(plain.includes("<button"), false);
    assert.match(plain, /role="img" aria-label="Luna"/);
    assert.equal(plain.includes("<a "), false);
});

test("the frame in another language, and a snap that has no age to caption", () => {
    const snap = decodeArkSnap(row(), SNAP) as ArkSnap;
    const caption = arkSnapCaptionFor(snap, {caption: "Di Ark · {age}"}, "id", NOW);
    const html = renderToStaticMarkup(createElement(ArkSnapFrame, {snap, caption, label: arkSnapLabel("Luna", caption, null), href: arkSnapHref(snap), link: anchor, onOpen: () => undefined}));
    assert.ok(html.includes(">Di Ark · 40 menit yang lalu<"));
    const bare = renderToStaticMarkup(createElement(ArkSnapFrame, {snap, caption: null, label: "Luna", href: "/ark", link: anchor, onOpen: () => undefined}));
    assert.equal(bare.includes("Ark ·"), false);
    assert.equal(bare.includes("<a "), false);
});

test("the chat wires the block in: the drawing view draws it, the conversation gives it the reader's words and language, the gallery shows it", () => {
    const view = readFileSync("src/components/ask-animaldex/ask-visual.tsx", "utf8");
    assert.match(view, /case "snap":\s*return <AnimalChatSnapBlock spec=\{visual\.spec\} \/>/);
    const conversation = readFileSync("src/components/ask-animaldex/ask-conversation.tsx", "utf8");
    // One value for the thread's blocks and the call screen's picture card (SNAP-FIX: a photo sent on a call shows over it).
    assert.match(conversation, /const blockContextValue: AnimalChatBlockContextValue = \{[^}]*captureId: lifeCaptureId[^}]*locale, snapCaption: words\.ark\.snap\?\.caption \?\? null, snapTaking: words\.ark\.snap\?\.taking \?\? null, snapFilming: words\.ark\.snap\?\.filming \?\? null, snapSound: words\.ark\.snap\?\.sound \?\? null[,}]/);
    assert.match(conversation, /<AnimalChatBlockContext\.Provider value=\{blockContextValue\}>/);
    assert.match(conversation, /snapContext=\{blockContextValue\}/);
    const blocks = readFileSync("src/components/ask-animaldex/animal-chat-blocks.tsx", "utf8");
    // The public read, through the public client, and nothing else.
    assert.match(blocks, /createSupabaseBrowserClient\(\)/);
    assert.match(blocks, /supabase\.rpc\(ARK_SNAP_RPC, \{p_snap: snapId\}\)/);
    const gallery = readFileSync("src/app/[locale]/(composited)/dev/speak-to-animal/gallery/blocks/blocks-client.tsx", "utf8");
    assert.match(gallery, /"chatsnap"/);
});
