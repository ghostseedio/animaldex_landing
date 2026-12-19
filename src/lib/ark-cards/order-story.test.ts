import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import path from "node:path";
import test from "node:test";
import {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {OrderCardView} from "@/components/ask-animaldex/order-card";
import {replayHostStep} from "@/components/ask-animaldex/order-replay";
import {decodeArkCard} from "@/lib/ark-cards/decode";
import {
    agreeDeal,
    DEAL_MAX_AGE_MS,
    dealStatus,
    finishDeal,
    firstStepDone,
    followUpFor,
    loadDeals,
    type DealMap
} from "@/lib/ark-cards/order-deals";
import {orderPollDelay, PHOTO_POLL_MS, PHOTO_POLL_WINDOW_MS} from "@/lib/ark-cards/order-poll";
import {
    etaIsDue,
    etaMinutes,
    etaText,
    minutesText,
    momentStartMs,
    notifyIsOn,
    orderOpenSummary,
    outcomeRatio,
    replayStoryMessage
} from "@/lib/ark-cards/order-text";
import {CARD_RPC, setOrderNotify, type CardRpc} from "@/lib/ark-cards/reads";
import type {ArkCard, ArkOrderCard} from "@/lib/ark-cards/types";

// The order story (ORDER-EXPERIENCE) and the order's time (ORDER-ETA) on the web, as iOS draws them: the server's new optional
// fields decode, the countdown and the polling follow them, a deal is agreed and followed up, the replay is handed its story,
// and the card draws every part (and nothing when the fields are absent). Cards are the golden fixtures with the new fields laid on.

const DIR = path.join(process.cwd(), "src/lib/ark-cards/__fixtures__");
const fixture = (name: string): any => JSON.parse(readFileSync(path.join(DIR, `${name}.json`), "utf8"));
const CAPTURE = "5c0b3f2e-7d41-4f0a-9a52-1d3c8e7a9b10";
const noop = () => undefined;
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();

function order(raw: any): ArkOrderCard {
    const card = decodeArkCard(raw);
    assert.ok(card && card.variant === "order", "an order card");
    return card;
}

const STAKES = {title: "Right now", items: [{key: "danger", icon: "claw", text: "Lion nearby"}, {key: "tired", icon: "energy", text: "I'm tired today"}, {key: "kin", icon: "herd", text: "3 of my kind nearby"}, {key: "extra", icon: "hunger", text: "dropped: only three fit"}]};
const ETA = {at: "2026-12-18T09:46:00Z", in: "In about {1}", due: "Any moment now"};
const NOTIFY = {on: true, set: false, label: "Notify me", hint: "You'll get a notification when it's done."};

function openCard(extra: Record<string, unknown> = {}, state: "on_it" | "waiting" = "on_it"): any {
    const base = fixture(state === "on_it" ? "order_on_it" : "order_waiting_engine");
    return {...base, ...extra, order: {...base.order, ...(extra.order as object | undefined)}};
}

function settledCard(result: Record<string, unknown> = {}, name = "order_done_no_replay"): any {
    const base = fixture(name);
    return {...base, result: {...base.result, ...result}};
}

// MARK: - Decoding

test("an open card reads its stakes, its live beat, its time, its bell and its distance; at most three chips", () => {
    const card = order(openCard({order: {stakes: STAKES, live: {kind: "spin", text: "Spinning! Watch this!", at: "2026-12-18T09:40:05Z", n: 2}, eta: ETA, notify: NOTIFY, away_m: 119.6}}));
    assert.equal(card.order.stakes?.title, "Right now");
    assert.deepEqual(card.order.stakes?.items.map((item) => item.icon), ["claw", "energy", "herd"], "three at most, in order");
    assert.deepEqual(card.order.live, {kind: "spin", text: "Spinning! Watch this!", atMs: Date.parse("2026-12-18T09:40:05Z"), count: 2});
    assert.deepEqual(card.order.eta, {atMs: Date.parse("2026-12-18T09:46:00Z"), inTemplate: "In about {1}", due: "Any moment now"});
    assert.deepEqual(card.order.notify, {on: true, chosen: false, label: "Notify me", hint: "You'll get a notification when it's done."});
    assert.equal(card.order.awayM, 120);
});

test("the live beat is for a card that is on it; the time and the bell for an open one; a settled card has none of them", () => {
    const fields = {stakes: STAKES, live: {text: "On my way. Easy."}, eta: ETA, notify: NOTIFY, away_m: 80};
    const waiting = order(openCard({order: fields}, "waiting"));
    assert.equal(waiting.order.live, null, "no beat for an engine order waiting for the Ark's turn");
    assert.ok(waiting.order.eta && waiting.order.notify && waiting.order.stakes);
    const settled = order(settledCard({}, "order_done_no_replay"));
    assert.deepEqual([settled.order.stakes ?? null, settled.order.live ?? null, settled.order.eta ?? null, settled.order.notify ?? null, settled.order.awayM ?? null], [null, null, null, null, null]);
    const stale = fixture("order_done_no_replay");
    stale.order = {...stale.order, ...fields};
    const kept = order(stale);
    assert.equal(kept.order.eta, null, "a result never carries the open card's time");
    assert.equal(kept.order.awayM, null);
});

test("a time without its slot, a bell without its label, a distance that is not a distance: nothing", () => {
    assert.equal(order(openCard({order: {eta: {...ETA, in: "In about"}}})).order.eta, null, "the template must hold {1}");
    assert.equal(order(openCard({order: {eta: {...ETA, due: ""}}})).order.eta, null);
    assert.equal(order(openCard({order: {eta: {...ETA, at: "soon"}}})).order.eta, null);
    assert.equal(order(openCard({order: {notify: {on: true, set: false}}})).order.notify, null);
    for (const away of [0, -5, "far", null, 2_000_000, Number.NaN]) assert.equal(order(openCard({order: {away_m: away}})).order.awayM, null, String(away));
    assert.equal(order(openCard({order: {stakes: {title: "Right now", items: []}}})).order.stakes, null);
    assert.equal(order(openCard({order: {stakes: {items: [{text: "x"}]}}})).order.stakes, null, "a row with no title is no row");
});

test("a result reads what changed, the moment, the deal, the photo and the count; old cards have none", () => {
    const changed = {title: "What changed", items: [{key: "friend", icon: "heart", text: "New friend: Mallard"}, {key: "first", icon: "star", text: "Our first adventure"}]};
    const moment = {t_ms: 6000, kind: "dizzy", text: "Whoa… so dizzy…", title: "The moment"};
    const deal = {text: "I'm too hungry right now. Let me eat first, then I'll do it.", label: "OK, deal", first: "Go and eat something first", then: "spin 10 times", then_label: "Now: “spin 10 times”"};
    const card = order(settledCard({changed, moment, deal, refusal_kind: "cannot"}));
    assert.equal(card.result?.changed?.items.length, 2);
    assert.deepEqual(card.result?.moment, {tMs: 6000, kind: "dizzy", text: "Whoa… so dizzy…", title: "The moment"});
    assert.deepEqual(card.result?.deal, {text: deal.text, label: "OK, deal", first: "Go and eat something first", then: "spin 10 times", thenLabel: "Now: “spin 10 times”"});
    assert.equal(card.result?.refusalKind, "cannot");
    const plain = order(settledCard());
    assert.deepEqual([plain.result?.changed ?? null, plain.result?.moment ?? null, plain.result?.deal ?? null], [null, null, null]);
    // A moment with no title is titled by its words; a deal with no second step's label offers the words themselves.
    assert.equal(order(settledCard({moment: {t_ms: 1000, text: "Whoa"}})).result?.moment?.title, "Whoa");
    assert.equal(order(settledCard({deal: {...deal, then_label: undefined}})).result?.deal?.thenLabel, "spin 10 times");
    // A deal missing a part is no deal.
    assert.equal(order(settledCard({deal: {...deal, first: ""}})).result?.deal, null);
});

test("the outcome photo: being taken, ready with its still, or nothing (a ready photo with no usable still is nothing)", () => {
    const snap = {id: "9ab44d56-200a-40d9-bc03-e0932beb1883", kind: "self", width: 1080, height: 1350, taken_at: "2026-12-18T09:39:13.095407+00:00", state: {activity: "eating", sight: {shown: "spot"}}, image_url: "https://example.supabase.co/storage/v1/object/public/ark-snaps/2026-12-19/a.jpg"};
    const pending = order(settledCard({photo: {state: "pending", snap: null}}));
    assert.deepEqual(pending.result?.photo, {state: "pending", snap: null});
    const ready = order(settledCard({photo: {state: "ready", snap}}));
    assert.equal(ready.result?.photo?.state, "ready");
    assert.equal(ready.result?.photo?.snap?.imageUrl, snap.image_url);
    assert.equal(ready.result?.photo?.snap?.activity, "eating");
    assert.equal(order(settledCard({photo: {state: "ready", snap: {id: "x"}}})).result?.photo?.state, "none");
    assert.equal(order(settledCard({photo: {state: "none", snap: null}})).result?.photo?.state, "none");
    assert.equal(order(settledCard({photo: "later"})).result?.photo ?? null, null);
});

test("the partly-done count: numbers only, and only when it fell short", () => {
    const partly = order(fixture("order_partly_dizzy"));
    assert.equal(outcomeRatio(partly.result!), "2 / 10");
    assert.equal(outcomeRatio({outcome: "partly", did: 10, planned: 10}), null);
    assert.equal(outcomeRatio({outcome: "partly", did: 0, planned: 1}), null, "one of one is no count");
    assert.equal(outcomeRatio({outcome: "done", did: 2, planned: 10}), null);
    assert.equal(outcomeRatio({outcome: "partly", did: null, planned: 10}), null);
});

test("a return-stack item for what a friend sent it to later reads like any other", () => {
    const stack = fixture("return_stack");
    stack.items = [{
        id: "stack:later:9912", kind: "friend_warned", kind_label: "A friend", text: "Mallard, the friend you sent me to meet, warned me: Red Fox nearby! I got away.", at: "2026-12-18T16:20:00Z",
        animal: stack.items[0].animal, media: null, actions: [], a11y: "A friend. Mallard, the friend you sent me to meet, warned me: Red Fox nearby! I got away."
    }, ...stack.items];
    const card = decodeArkCard(stack) as ArkCard;
    assert.equal(card.variant, "return_stack");
    if (card.variant !== "return_stack") return;
    assert.equal(card.items[0]?.id, "stack:later:9912");
    assert.equal(card.items[0]?.kind, "friend_warned");
    assert.match(card.items[0]!.text, /warned me: Red Fox nearby!/);
});

// MARK: - The time to done

test("the countdown: whole minutes rounded up, 'Any moment now' inside 20 s and after", () => {
    const eta = {atMs: 1_000_000_000, inTemplate: "In about {1}", due: "Any moment now"};
    assert.equal(etaText(eta, eta.atMs - 6 * 60_000 + 10_000, "en"), "In about 6 min");
    assert.equal(etaText(eta, eta.atMs - 61_000, "en"), "In about 2 min");
    assert.equal(etaText(eta, eta.atMs - 40_000, "en"), "In about 1 min");
    assert.equal(etaText(eta, eta.atMs - 15_000, "en"), "Any moment now");
    assert.equal(etaText(eta, eta.atMs + 90_000, "en"), "Any moment now");
    assert.equal(etaIsDue(eta, eta.atMs - 20_000), true);
    assert.equal(etaIsDue(eta, eta.atMs - 20_001), false);
    assert.equal(etaMinutes(eta, eta.atMs - 1), 1, "never under a minute while it counts");
});

test("the minutes are the reader's own; the template is the server's and only needs its slot", () => {
    assert.match(minutesText(6, "en"), /^6\s?min/);
    assert.notEqual(minutesText(6, "de"), "", "any locale reads");
    assert.match(minutesText(6, "not a locale!!"), /6/, "a bad locale falls back, never throws");
    const eta = {atMs: 1_000_000_000, inTemplate: "In etwa {1}", due: "Gleich so weit"};
    assert.match(etaText(eta, eta.atMs - 5 * 60_000, "de"), /^In etwa 5\s?Min/);
    assert.equal(etaText({...eta, inTemplate: "{1} left, {1}"}, eta.atMs - 60_000 * 2, "en").split("2 min").length, 3, "every slot is filled");
});

test("the bell is the person's own tap until the server's card says the same", () => {
    const card = order(openCard({order: {notify: NOTIFY}}));
    assert.equal(notifyIsOn(card, undefined), true, "the card's own");
    assert.equal(notifyIsOn(card, false), false, "their tap, drawn at once");
    assert.equal(notifyIsOn(order(openCard()), undefined), false, "no bell: not on");
});

test("the bell's tap is stored with the order's number, and a failure is a false", async () => {
    const seen: Array<[string, Record<string, unknown> | undefined]> = [];
    const answering = (data: unknown, error: unknown = null): CardRpc => async (name, args) => {
        seen.push([name, args]);
        return {data, error};
    };
    assert.equal(await setOrderNotify(answering({ok: true, on: true}), "48213", true), true);
    assert.deepEqual(seen[0], [CARD_RPC.orderNotify, {p_order: 48213, p_on: true}]);
    assert.equal(await setOrderNotify(answering([{ok: true, on: false}]), "48213", false), true, "a one-row answer is its row");
    assert.equal(await setOrderNotify(answering({ok: false, code: "off"}), "48213", true), false);
    assert.equal(await setOrderNotify(answering(null, {message: "x"}), "48213", true), false);
    assert.equal(await setOrderNotify(async () => {
        throw new Error("offline");
    }, "48213", true), false);
    const before = seen.length;
    assert.equal(await setOrderNotify(answering({ok: true}), "not-a-number", true), false);
    assert.equal(seen.length, before, "no call for an id that is not an order's");
});

// MARK: - Polling

test("while it shows a live beat the card is read every 3 s, however old the order; a photo being taken every 5 s, then it is left", () => {
    const open = {sinceOrderMs: 5 * 60_000, settled: false, replay: null, sinceSettledMs: 0};
    assert.equal(orderPollDelay(open, 3_000), 30_000, "no beat: the slow beat after 90 s");
    assert.equal(orderPollDelay({...open, live: true}, 3_000), 3_000);
    assert.equal(orderPollDelay({...open, live: true}), 3_000);
    assert.equal(orderPollDelay({...open, live: true}, null), 3_000);
    assert.equal(orderPollDelay({...open, live: false}, null), 30_000);

    const photo = {sinceOrderMs: 60_000, settled: true, replay: "none" as const, photo: "pending" as const, sinceSettledMs: 10_000};
    assert.equal(orderPollDelay(photo), PHOTO_POLL_MS);
    assert.equal(orderPollDelay(photo, 8_000), 8_000, "the server may ask for longer, never for faster");
    assert.equal(orderPollDelay({...photo, sinceSettledMs: PHOTO_POLL_WINDOW_MS}), null);
    assert.equal(orderPollDelay({...photo, photo: "ready"}), null, "a ready photo is final");
    assert.equal(orderPollDelay({...photo, photo: "none"}), null);
    assert.equal(orderPollDelay({...photo, replay: "pending"}), 3_000, "a replay being made is read at its own pace first");
});

// MARK: - Deals

const agreedAt = Date.parse("2026-12-18T10:00:00Z");
const hungry = order(settledCard({outcome: "refused", outcome_label: "Not doing that", account: null}, "order_done_no_replay"));
const eaten = (created: string, outcome = "done", capture: string | null = CAPTURE, id = "order:7"): ArkOrderCard => {
    const base = order(settledCard({outcome, outcome_label: "Done"}));
    return {...base, id, order: {...base.order, orderId: id.split(":")[1]!, createdAt: created}, animal: {...base.animal, captureId: capture}};
};

test("a deal: offered, agreed, waiting for the first step, then the second step; and over", () => {
    const deal = {then: "spin 10 times", thenLabel: "Now: “spin 10 times”"};
    let deals: DealMap = {};
    assert.equal(dealStatus(deals, hungry.id, []), "offer");
    deals = agreeDeal(deals, hungry.id, deal, CAPTURE, agreedAt);
    assert.equal(dealStatus(deals, hungry.id, []), "agreed", "agreed, the first step not settled yet");
    // The first step: an order of the same animal made after the tap that settled well.
    const first = eaten("2026-12-18T10:01:00Z");
    assert.equal(dealStatus(deals, hungry.id, [first]), "then");
    assert.equal(firstStepDone(deals, hungry.id, [first]), true);
    assert.equal(followUpFor(deals, first)?.cardId, hungry.id, "its own card offers the second step too");
    assert.equal(followUpFor(deals, first)?.deal.then, "spin 10 times");
    deals = finishDeal(deals, hungry.id);
    assert.equal(dealStatus(deals, hungry.id, [first]), "done");
    assert.equal(followUpFor(deals, first), null, "taken once");
});

test("the first step is only an order of the same animal, made after the tap, that went well", () => {
    const deals = agreeDeal({}, hungry.id, {then: "x", thenLabel: "y"}, CAPTURE, agreedAt);
    assert.equal(firstStepDone(deals, hungry.id, [eaten("2026-12-18T09:00:00Z")]), false, "made before the tap");
    assert.equal(firstStepDone(deals, hungry.id, [eaten("2026-12-18T09:59:55Z")]), true, "a few seconds before still counts (the tap sends it)");
    assert.equal(firstStepDone(deals, hungry.id, [eaten("2026-12-18T10:01:00Z", "done", "11111111-2222-4333-8444-555555555555")]), false, "another animal");
    assert.equal(firstStepDone(deals, hungry.id, [eaten("2026-12-18T10:01:00Z", "interrupted")]), false, "interrupted is not the first step done");
    assert.equal(firstStepDone(deals, hungry.id, [eaten("2026-12-18T10:01:00Z", "refused")]), false);
    assert.equal(firstStepDone(deals, hungry.id, [eaten("2026-12-18T10:01:00Z", "partly")]), true);
    assert.equal(firstStepDone(deals, hungry.id, [eaten("2026-12-18T10:01:00Z", "own_way")]), true);
    assert.equal(firstStepDone(deals, hungry.id, [{...hungry, id: hungry.id}]), false, "the deal's own card is not its first step");
    // The follow-up on the first step's own card is for the first order made in ten minutes of the tap.
    assert.equal(followUpFor(deals, eaten("2026-12-18T10:09:00Z"))?.cardId, hungry.id);
    assert.equal(followUpFor(deals, eaten("2026-12-18T10:11:00Z")), null, "ten minutes later it is another order");
    // Two open deals: the latest agreed.
    const two = agreeDeal(deals, "order:9", {then: "later", thenLabel: "later"}, CAPTURE, agreedAt + 120_000);
    assert.equal(followUpFor(two, eaten("2026-12-18T10:03:00Z"))?.cardId, "order:9");
});

test("deals are kept on the device for a day, read leniently", () => {
    const now = agreedAt + 3_600_000;
    const kept = JSON.stringify(agreeDeal(agreeDeal({}, "order:1", {then: "a", thenLabel: "A"}, CAPTURE, agreedAt), "order:2", {then: "b", thenLabel: "B"}, null, agreedAt - DEAL_MAX_AGE_MS));
    const loaded = loadDeals(kept, now);
    assert.deepEqual(Object.keys(loaded), ["order:1"], "a day old is forgotten");
    assert.equal(loaded["order:1"]?.thenLabel, "A");
    for (const odd of [null, "", "not json", "[]", "5", JSON.stringify({"order:3": 4}), JSON.stringify({"order:3": {then: "", agreedAt}}), JSON.stringify({"order:3": {then: "x", agreedAt: "now"}})]) {
        assert.deepEqual(loadDeals(odd, now), {}, String(odd));
    }
});

// MARK: - The replay's story

test("the replay page is handed the beats in the animal's voice (not the engine's end) and the moment", () => {
    const card = order(settledCard({
        beats: [{t_ms: 0, kind: "spin", text: "Spinning round… 5 times!"}, {t_ms: 6000, kind: "dizzy", text: "Whoa… so dizzy…"}, {t_ms: 9000, kind: "end", text: "Finished"}],
        moment: {t_ms: 6000, kind: "dizzy", text: "Whoa… so dizzy…", title: "The moment"}
    }));
    const story = replayStoryMessage(card.result!.beats, card.result!.moment);
    assert.deepEqual(story, {
        type: "replay:story",
        lines: [{t_ms: 0, kind: "spin", text: "Spinning round… 5 times!"}, {t_ms: 6000, kind: "dizzy", text: "Whoa… so dizzy…"}],
        moment: {t_ms: 6000, kind: "dizzy", text: "Whoa… so dizzy…"}
    });
    assert.equal(replayStoryMessage([], null), null, "nothing to hand over");
    assert.deepEqual(replayStoryMessage([], card.result!.moment), {type: "replay:story", lines: [], moment: {t_ms: 6000, kind: "dizzy", text: "Whoa… so dizzy…"}});
    assert.equal(momentStartMs({tMs: 6000}), 3500, "2.5 s before it, so the build-up is seen");
    assert.equal(momentStartMs({tMs: 1000}), 0);
});

test("the host hands the page its story first, then (once) where to start; the poster returns when it ends and goes when it plays", () => {
    const story = {type: "replay:story", lines: [{t_ms: 0, kind: "spin", text: "Spinning round… 5 times!"}], moment: {t_ms: 6000, kind: "dizzy", text: "Whoa… so dizzy…"}};
    const ready = {type: "ready", mode: "3d", late: false} as const;
    assert.deepEqual(replayHostStep(ready, {firstReady: true, story, startMs: 3500}), {
        state: "playing", ended: null, send: [story, {type: "replay:seek", ms: 3500}, {type: "replay:play"}]
    }, "the story, then the moment's lead-in");
    assert.deepEqual(replayHostStep(ready, {firstReady: true, story, startMs: 0}).send, [story], "from the start: no seek");
    assert.deepEqual(replayHostStep(ready, {firstReady: true, story, startMs: 0, reduceMotion: true}).send, [story, {type: "replay:play"}], "calm motion never auto-plays: the tap that opened it is the play");
    assert.deepEqual(replayHostStep({...ready, late: true}, {firstReady: false, story, startMs: 3500}).send, [story], "a late ready: the story again, never a second seek");
    assert.deepEqual(replayHostStep(ready, {firstReady: true, story: null, startMs: 0}), {state: "playing", ended: null, send: []}, "no story: the page plays as it always did");
    assert.equal(replayHostStep({type: "ended"}, {firstReady: false, story, startMs: 0}).ended, true);
    assert.equal(replayHostStep({type: "state", playing: true}, {firstReady: false, story, startMs: 0}).ended, false);
    assert.equal(replayHostStep({type: "state", playing: false}, {firstReady: false, story, startMs: 0}).ended, null, "pausing is not playing again");
    assert.equal(replayHostStep({type: "failed", code: "bad_hash"}, {firstReady: false, story, startMs: 0}).state, "text");
});

// MARK: - What the card draws

const view = (card: ArkOrderCard, extra: Record<string, unknown> = {}) => renderToStaticMarkup(createElement(OrderCardView, {card, now: Date.parse("2026-12-18T09:41:00Z"), ...extra}));

test("an open card draws the live beat, the chips, the countdown, the distance and the bell, each as shape and word", () => {
    const card = order(openCard({order: {stakes: STAKES, live: {kind: "spin", text: "Spinning! Watch this!", n: 1}, eta: ETA, notify: NOTIFY, away_m: 120}}));
    const html = view(card, {onNotify: noop});
    assert.match(html, /data-testid="order-live"[^>]*role="status"|role="status"[^>]*data-testid="order-live"/);
    assert.match(text(html), /“Spinning! Watch this!”/);
    assert.match(html, /data-testid="order-story-chips"/);
    assert.match(text(html), /Right now Lion nearby I'm tired today 3 of my kind nearby/);
    assert.equal(html.includes("dropped: only three fit"), false);
    assert.match(html, /data-testid="order-eta"[^>]*data-due="false"/);
    assert.match(text(html), /In about 5 min/);
    assert.match(text(html), /≈120 m away/);
    assert.match(html, /<button[^>]*role="switch"[^>]*aria-checked="true"[^>]*aria-label="Notify me"/);
    assert.match(html, /aria-describedby="[^"]+"/);
    assert.match(text(html), /You'll get a notification when it's done\./);
    // The whole card says its stakes for a screen reader.
    assert.equal(orderOpenSummary(card), `${card.a11y} Right now: Lion nearby, I'm tired today, 3 of my kind nearby.`);
    assert.match(html, /aria-label="Going to the water\. Started\. Right now: Lion nearby/);
    // Shapes first: every chip and the bell carry an icon that is not read.
    assert.match(html, /data-icon="claw"/);
});

test("due reads 'Any moment now'; no bell handler: the bell shows how it stands and does nothing; the person's own tap wins", () => {
    const card = order(openCard({order: {eta: {...ETA, at: "2026-12-18T09:41:10Z"}, notify: NOTIFY}}));
    const html = view(card);
    assert.match(html, /data-due="true"/);
    assert.match(text(html), /Any moment now/);
    assert.match(html, /<button[^>]*disabled/);
    assert.match(view(card, {onNotify: noop, notifyChoice: false}), /aria-checked="false"/);
    assert.match(view(card, {onNotify: noop, notifyWorking: true}), /aria-busy="true"[^>]*disabled|disabled[^>]*aria-busy="true"/);
});

test("an open card with none of the new fields is exactly what it was", () => {
    const html = view(order(fixture("order_on_it")));
    for (const part of ["order-live", "order-story-chips", "order-eta", "order-away", "order-notify", "order-eta-row"]) assert.equal(html.includes(`data-testid="${part}"`), false, part);
    assert.match(text(html), /Going to the water · started/);
});

test("the around slot sits under the chips and above the time row", () => {
    const card = order(openCard({order: {stakes: STAKES, eta: ETA}}));
    const html = view(card, {aroundSlot: createElement("p", {"data-testid": "around"}, "Who's around")});
    assert.ok(html.indexOf("order-story-chips") < html.indexOf('data-testid="around"'), "after the chips");
    assert.ok(html.indexOf('data-testid="around"') < html.indexOf("order-eta-row"), "before the time row");
});

test("a result draws what changed, the account, the ratio and a still that has no replay is the photo's", () => {
    const changed = {title: "What changed", items: [{key: "friend", icon: "heart", text: "New friend: Mallard"}]};
    const card = order(settledCard({changed, account: "Mallard said yes! We're friends now.", outcome: "partly", outcome_label: "Partly done", reason: {code: "tired", label: "tired"}, did: 2, planned: 10}));
    const html = view(card);
    assert.match(text(html), /Partly done · tired · 2 \/ 10/);
    assert.match(text(html), /Mallard said yes! We're friends now\./);
    assert.match(html, /data-testid="order-changed"/);
    assert.match(text(html), /What changed New friend: Mallard/);
    assert.ok(html.indexOf("order-account") < html.indexOf("order-changed"), "under the account");
});

test("the outcome photo: the developing slot while it is taken, the photo when it is ready, nothing when none came", () => {
    const snap = {id: "9ab44d56-200a-40d9-bc03-e0932beb1883", kind: "self", width: 1080, height: 1350, taken_at: "2026-12-18T09:39:13Z", state: {activity: "eating"}, image_url: "https://example.supabase.co/storage/v1/object/public/ark-snaps/a.jpg"};
    const pending = view(order(settledCard({photo: {state: "pending", snap: null}})));
    assert.match(pending, /data-testid="order-photo"[^>]*data-state="pending"/);
    assert.match(pending, /data-testid="chat-snap-pending"/);
    assert.match(text(pending), /Taking a photo…/);
    const ready = view(order(settledCard({photo: {state: "ready", snap}})), {now: Date.parse("2026-12-18T09:40:00Z")});
    assert.match(ready, /data-state="ready"/);
    assert.match(ready, /https:\/\/example\.supabase\.co\/storage\/v1\/object\/public\/ark-snaps\/a\.jpg/);
    assert.match(text(ready), /On the Ark · /);
    assert.equal(ready.includes('data-testid="chat-snap-caption"'), false, "the caption is words here: no link, as on iOS");
    const none = view(order(settledCard({photo: {state: "none", snap: null}})));
    assert.equal(none.includes("order-photo"), false);
    // The photo is the picture of a settled order with no replay to play; the plain still is only the fallback.
    const still = order(settledCard({photo: {state: "ready", snap}, still: {url: "https://example.supabase.co/still.jpg"}}));
    const both = view(still);
    assert.equal(both.includes("order-still"), false);
    assert.match(both, /data-testid="order-photo"/);
});

test("a replay with a moment teases it on the poster and its chip comes first and starts it before; end card words are the server's", () => {
    const base = fixture("order_done_replay_ready");
    const changed = {title: "What changed", items: [{key: "first", icon: "star", text: "Our first adventure"}]};
    const moment = {t_ms: 6000, kind: "dizzy", text: "Whoa… so dizzy…", title: "The moment"};
    const card = order({...base, result: {...base.result, changed, moment, account: "I did it 4 times. Did you see?"}});
    const jumps: number[] = [];
    const html = view(card, {replaysOn: true, onOpenReplay: (ms?: number) => void jumps.push(ms ?? 0)});
    assert.match(html, /data-testid="order-moment-teaser"/);
    assert.match(text(html), /The moment Whoa… so dizzy…/);
    assert.match(html, /aria-label="Play the replay \(0:14\)\. The moment: Whoa… so dizzy…"/);
    assert.match(html, /data-testid="order-moment-chip"/);
    assert.match(html, /aria-label="The moment at 0:06"/);
    assert.ok(html.indexOf("order-moment-chip") < html.indexOf('aria-label="warning at 0:04"'), "the moment comes first");
    // Replays off: no player, so no teaser and no chip (the account and the beats say it).
    const off = view(card, {replaysOn: false});
    assert.equal(off.includes("order-moment-teaser"), false);
    assert.equal(off.includes("order-moment-chip"), false);
    assert.match(text(off), /What changed Our first adventure/);
});

test("a refusal or a tired partial proposes a deal: the words, 'OK, deal' once there is a way to send; the second step after", () => {
    const deal = {text: "I'm too hungry right now. Let me eat first, then I'll do it.", label: "OK, deal", first: "Go and eat something first", then: "spin 10 times", then_label: "Now: “spin 10 times”"};
    const refused = order(settledCard({outcome: "refused", outcome_label: "Not doing that", reason: {code: "hungry", label: "too hungry"}, account: null, deal}));
    const html = view(refused, {onSend: noop, onDealAgree: noop});
    assert.match(text(html), /I'm too hungry right now\. Let me eat first, then I'll do it\./);
    assert.match(html, /data-testid="order-deal-agree"[^>]*>OK, deal</);
    assert.equal(view(refused, {onSend: null}).includes("order-deal-agree"), false, "words alone where nothing can be sent");
    assert.match(view(refused, {onSend: noop, onDealAgree: noop, dealStatus: "agreed"}), /data-testid="order-deal-agreed"/);
    assert.equal(view(refused, {onSend: noop, onDealAgree: noop, dealStatus: "agreed"}).includes("order-deal-agree\""), false);
    const then = view(refused, {onSend: noop, onDealThen: noop, dealStatus: "then"});
    assert.match(then, /data-testid="order-deal-then"[^>]*>Now: “spin 10 times”</);
    const done = view(refused, {onSend: noop, dealStatus: "done"});
    assert.equal(done.includes("order-deal-then"), false);
    assert.equal(done.includes("order-deal-agree\""), false);
    // A refusal that cannot is the cannot shape; no raw code anywhere.
    assert.equal(html.includes("hungry\""), false);
    // The first step's own card offers the second step.
    const first = order(settledCard({}));
    assert.match(view(first, {onSend: noop, followUp: {label: "Now: “spin 10 times”"}, onFollowUp: noop}), /data-testid="order-deal-followup"[^>]*>Now: “spin 10 times”</);
    assert.equal(view(first, {onSend: null, followUp: {label: "x"}, onFollowUp: noop}).includes("order-deal-followup"), false);
    // A tired partial carries it under its hint.
    const partly = order(settledCard({outcome: "partly", outcome_label: "Partly done", deal}, "order_partly_dizzy"));
    assert.match(view(partly, {onSend: noop, onDealAgree: noop}), /data-testid="order-hint"[\s\S]*data-testid="order-deal-agree"/);
});
