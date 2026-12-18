import assert from "node:assert/strict";
import {readFileSync, readdirSync} from "node:fs";
import path from "node:path";
import test from "node:test";
import {decodeAction, decodeArkCard, decodeArkCards, decodeArkCardsResponse, safeUrl, storedArkCards} from "@/lib/ark-cards/decode";
import {orderPollDelay, orderRetryDelay} from "@/lib/ark-cards/order-poll";
import {clock, markedMoments, orderIsRefusal, orderIsStillOnIt, orderStatusLine, orderStep, outcomeLine} from "@/lib/ark-cards/order-text";
import {ARK_CARD_WORDS_EN} from "@/lib/ark-cards/words";
import type {ArkOrderCard} from "@/lib/ark-cards/types";

// The server's golden cards (CONTRACT-CARDS.md v1.1, `cards-fixtures/`, copied to `__fixtures__/`): every variant and state
// must decode, the envelope reads decode their cards, and anything this build does not know decodes to nothing.

const DIR = path.join(process.cwd(), "src/lib/ark-cards/__fixtures__");
const fixture = (name: string): any => JSON.parse(readFileSync(path.join(DIR, `${name}.json`), "utf8"));
const order = (name: string): ArkOrderCard => {
    const card = decodeArkCard(fixture(name));
    assert.ok(card && card.variant === "order", `${name} is an order card`);
    return card;
};

test("every card fixture decodes to its variant", () => {
    const expected: Record<string, string> = {
        order_sent: "order", order_on_it: "order", order_still_on_it: "order", order_waiting_engine: "order",
        order_done_replay_ready: "order", order_done_no_replay: "order", order_replay_expired: "order", order_interrupted_replay_pending: "order",
        order_partly_dizzy: "order", order_refused_dangerous: "order", order_refused_cannot: "order", order_refused_not_believing: "order", order_own_way: "order",
        replay_standalone: "replay", recap: "recap", legend: "legend", friend: "friend", warning_live: "warning", warning_passed: "warning",
        circle_full: "circle", circle_empty: "circle", circle_link: "circle_link", needs_full: "needs", needs_no_trust: "needs", return_stack: "return_stack"
    };
    for (const [name, variant] of Object.entries(expected)) {
        const card = decodeArkCard(fixture(name));
        assert.equal(card?.variant, variant, name);
    }
    // Every fixture file is either one of these, an envelope, or a string table: nothing is left unchecked.
    const known = new Set([...Object.keys(expected), "done_event_with_cards", "rpc_order_cards_response", "rpc_order_cards_settled", "rpc_needs", "rpc_circle", "rpc_return_stack", "rpc_return_stack_none", "rpc_switches", "rpc_off", "rpc_not_yours", "rpc_not_aboard", "rpc_replay_by_token", "_strings-en"]);
    const files = readdirSync(DIR).filter((file) => file.endsWith(".json")).map((file) => file.replace(/\.json$/, ""));
    assert.deepEqual(files.filter((file) => !known.has(file)), [], "a fixture this test does not know");
});

test("an order card: track, status, result, replay", () => {
    const sent = order("order_sent");
    assert.equal(sent.state, "sent");
    assert.deepEqual(sent.track?.map((step) => `${step.key}:${step.state}`), ["sent:current", "on_it:todo", "done:todo"]);
    assert.equal(orderStep(sent), 1);
    assert.equal(sent.order.orderId, "48213");
    assert.equal(sent.animal.name, "Luna");
    assert.ok(sent.animal.iconUrl?.startsWith("https://"));

    const onIt = order("order_on_it");
    assert.equal(orderStep(onIt), 2);
    assert.equal(onIt.trackA11y, "Order: Going to the water. Step 2 of 3: On it.");
    assert.equal(onIt.actions[0]?.type, "open_ark");

    const waiting = order("order_waiting_engine");
    assert.equal(waiting.state, "waiting");
    assert.equal(orderStep(waiting), 1);
    assert.equal(waiting.order.layer, "engine");

    const done = order("order_done_replay_ready");
    assert.equal(done.result?.outcome, "done");
    assert.equal(outcomeLine(done), "Done");
    assert.equal(done.result?.replay?.state, "ready");
    assert.equal(done.result?.replay?.durationMs, 14200);
    assert.deepEqual(done.result?.replay?.markers.map((marker) => marker.kind), ["warning", "escape"]);
    assert.deepEqual(markedMoments(done.result!.replay!.markers).map((marker) => clock(marker.tMs)), ["0:04", "0:09"]);
    assert.ok(done.result?.actions.some((action) => action.type === "share_replay"));

    const partly = order("order_partly_dizzy");
    assert.equal(outcomeLine(partly), "Partly done · dizzy");
    assert.equal(partly.result?.hint?.action?.type, "send_message");
    assert.equal(partly.result?.hint?.action?.text, "spin 2 times");

    const pending = order("order_interrupted_replay_pending");
    assert.equal(pending.result?.replay?.state, "pending");
    assert.equal(pending.result?.replay?.label, "Getting the replay…");
    assert.equal(outcomeLine(pending), "Interrupted · a predator came");

    assert.equal(order("order_replay_expired").result?.replay?.state, "expired");
    assert.equal(order("order_done_no_replay").result?.replay?.label, "No replay for this one");
});

test("a refusal has no track and no button unless the server sent one", () => {
    for (const name of ["order_refused_dangerous", "order_refused_cannot", "order_refused_not_believing"]) {
        const card = order(name);
        assert.equal(card.track, null, name);
        assert.equal(orderIsRefusal(card), true, name);
        assert.equal(card.result?.account, null, name);
        assert.equal(card.result?.hint?.action ?? null, null, name);
        assert.ok(card.title.startsWith("\u201C"), "the person's own words in quotation marks");
    }
});

test("the status line: the server's, the client's own 'Still on it' when ten minutes have passed", () => {
    const onIt = order("order_on_it");
    const started = Date.parse(onIt.order.startedAt!);
    assert.equal(orderIsStillOnIt(onIt, started + 60_000), false);
    assert.equal(orderIsStillOnIt(onIt, started + 10 * 60_000), true);
    assert.equal(orderStatusLine(onIt, ARK_CARD_WORDS_EN, started + 60_000), "Started");
    assert.equal(orderStatusLine(onIt, ARK_CARD_WORDS_EN, started + 11 * 60_000), "Still on it");
    // A result is never "still on it"; a waiting engine order keeps the server's words.
    assert.equal(orderIsStillOnIt(order("order_done_replay_ready"), started + 99 * 60_000), false);
    const waiting = order("order_waiting_engine");
    assert.equal(orderStatusLine(waiting, ARK_CARD_WORDS_EN, Date.parse(waiting.order.createdAt!) + 60 * 60_000), "Luna will do it on the Ark's next turn");
});

test("the Circle: bands in order, strength as shape and word, trust never a number, since is a time", () => {
    const circle = decodeArkCard(fixture("circle_full"));
    assert.equal(circle?.variant, "circle");
    if (circle?.variant !== "circle") return;
    assert.deepEqual(circle.bands.map((band) => band.key), ["friends", "rivals", "feared", "owes", "missed"]);
    const crow = circle.bands[0]!.entries[0]!;
    assert.equal(crow.other.name, "Crow");
    assert.equal(crow.other.ownerLabel, "@sam_b");
    assert.equal(crow.strength?.glyph, "heart");
    assert.equal(crow.strength?.pips, 3);
    assert.equal(crow.since, "2026-12-06T10:00:00Z");
    assert.equal(circle.bands[1]!.entries[0]!.strength?.glyph, "diamond");
    assert.equal(circle.bands[2]!.entries[0]!.strength?.glyph, "claw");
    assert.equal(circle.bands[3]!.entries[0]!.strength, null);
    assert.deepEqual(circle.bands[4]!.entries[0]!.actions, [], "a missed friend has no tap");
    const empty = decodeArkCard(fixture("circle_empty"));
    assert.equal(empty?.variant === "circle" && empty.empty, true);
    assert.equal(empty?.variant === "circle" && empty.bands.length, 0);
    const link = decodeArkCard(fixture("circle_link"));
    assert.equal(link?.variant === "circle_link" && link.faces.length, 2);
    assert.equal(link?.variant === "circle_link" && link.actions[0]?.type, "open_circle");
});

test("needs: four icons, trust only when present and never with pips", () => {
    const full = decodeArkCard(fixture("needs_full"));
    assert.equal(full?.variant, "needs");
    if (full?.variant !== "needs") return;
    assert.deepEqual(full.items.map((item) => item.key), ["hunger", "fear", "energy", "trust"]);
    assert.equal(full.items[3]!.pips, null);
    assert.equal(full.items[0]!.pips, 1);
    assert.equal(full.items[0]!.detail?.at, "2026-12-18T05:40:00Z");
    const without = decodeArkCard(fixture("needs_no_trust"));
    assert.equal(without?.variant === "needs" && without.items.some((item) => item.key === "trust"), false);
    // A payload that gives trust pips anyway is read as words only (U3).
    const raw = fixture("needs_full");
    raw.items[3].pips = 2;
    raw.items[3].of = 3;
    const forced = decodeArkCard(raw);
    assert.equal(forced?.variant === "needs" && forced.items[3]!.pips, null);
});

test("the return stack and the generic cards", () => {
    const stack = decodeArkCard(fixture("return_stack"));
    assert.equal(stack?.variant, "return_stack");
    if (stack?.variant !== "return_stack") return;
    assert.equal(stack.items.length, 4);
    assert.equal(stack.items[3]!.replay?.state, "ready");
    assert.equal(stack.last.text, "That's everything.");
    assert.equal(stack.skipLabel, "Skip");
    const live = decodeArkCard(fixture("warning_live"));
    assert.equal(live?.variant === "warning" && live.state, "live");
    assert.deepEqual(live?.variant === "warning" && live.actions.map((action) => action.type), ["send_message", "send_message", "let_decide"]);
    const passed = decodeArkCard(fixture("warning_passed"));
    assert.equal(passed?.variant === "warning" && passed.actions.length, 0, "a passed warning has no buttons");
    const legend = decodeArkCard(fixture("legend"));
    assert.equal(legend?.variant === "legend" && legend.replay?.state, "ready");
    assert.equal(decodeArkCard(fixture("replay_standalone"))?.variant, "replay");
});

test("the RPC envelopes", () => {
    const polled = decodeArkCardsResponse(fixture("rpc_order_cards_response"));
    assert.equal(polled.ok, true);
    assert.equal(polled.cards.length, 1);
    assert.equal(polled.nextMs, 3000);
    const settled = decodeArkCardsResponse(fixture("rpc_order_cards_settled"));
    assert.equal(settled.nextMs, null, "no more reads");
    assert.equal(settled.cards[0]?.variant, "order");
    assert.equal(decodeArkCardsResponse(fixture("rpc_needs")).cards[0]?.variant, "needs");
    assert.equal(decodeArkCardsResponse(fixture("rpc_circle")).cards[0]?.variant, "circle");
    assert.equal(decodeArkCardsResponse(fixture("rpc_return_stack")).cards[0]?.variant, "return_stack");
    const none = decodeArkCardsResponse(fixture("rpc_return_stack_none"));
    assert.equal(none.ok, true);
    assert.deepEqual(none.cards, []);
    for (const [name, code] of [["rpc_off", "off"], ["rpc_not_yours", "not_yours"], ["rpc_not_aboard", "not_aboard"]] as const) {
        const answer = decodeArkCardsResponse(fixture(name));
        assert.equal(answer.ok, false, name);
        assert.equal(answer.code, code, name);
        assert.deepEqual(answer.cards, [], name);
    }
    assert.equal(decodeArkCardsResponse(null).ok, false);
    assert.equal(decodeArkCardsResponse("nonsense").ok, false);
    const done = decodeArkCards(fixture("done_event_with_cards").cards);
    assert.equal(done.length, 1);
    assert.equal(done[0]?.variant, "order");
});

test("what this build does not know is dropped, never drawn", () => {
    assert.equal(decodeArkCard({v: 1, id: "x:1", variant: "hologram", seq: 1}), null);
    assert.equal(decodeArkCard(null), null);
    assert.equal(decodeArkCard("order"), null);
    assert.equal(decodeAction({type: "launch_missiles", label: "Go"}), null);
    assert.equal(decodeAction({type: "send_message", label: "Go"}), null, "a send with nothing to send");
    assert.equal(decodeAction({type: "open_url", label: "History", url: "javascript:alert(1)"}), null);
    // A result card whose result cannot be read says nothing.
    const broken = fixture("order_done_replay_ready");
    broken.result = {outcome: "teleported"};
    assert.equal(decodeArkCard(broken), null);
    // A broken card among good ones costs only itself.
    const mixed = decodeArkCards([fixture("order_sent"), {variant: "order"}, fixture("needs_full")]);
    assert.deepEqual(mixed.map((card) => card.variant), ["order", "needs"]);
    assert.equal(decodeArkCards(new Array(9).fill(fixture("order_sent"))).length, 4, "at most 4");
});

test("urls: http(s) and same-site paths only", () => {
    assert.equal(safeUrl("https://animaldex.app/ark/history"), "https://animaldex.app/ark/history");
    assert.equal(safeUrl("/ark?focus=1"), "/ark?focus=1");
    assert.equal(safeUrl("//evil.example/x"), null);
    assert.equal(safeUrl("javascript:alert(1)"), null);
    assert.equal(safeUrl("data:text/html,<script>"), null);
    assert.equal(safeUrl(42), null);
    const hostile = fixture("order_done_replay_ready");
    hostile.result.replay.viewer_url = "javascript:alert(1)";
    hostile.animal.icon.url = "data:image/svg+xml,<svg onload=alert(1)>";
    const card = decodeArkCard(hostile);
    assert.equal(card?.variant === "order" && card.result?.replay?.viewerUrl, null);
    assert.equal(card?.variant === "order" && card.animal.iconUrl, null);
});

test("stored cards keep what decodes, at most 4, each small", () => {
    const stored = storedArkCards([fixture("order_sent"), {variant: "nope"}, fixture("needs_full")]);
    assert.equal(stored.length, 2);
    const huge = fixture("order_sent");
    huge.title = "x".repeat(20_000);
    assert.equal(storedArkCards([huge]).length, 0);
});

test("the poll: 3 s then 30 s, the server may only slow it, a pending replay is read again, a settled order stops", () => {
    const open = {settled: false, replay: null, sinceSettledMs: 0} as const;
    assert.equal(orderPollDelay({...open, sinceOrderMs: 10_000}), 3000);
    assert.equal(orderPollDelay({...open, sinceOrderMs: 100_000}), 30_000);
    assert.equal(orderPollDelay({...open, sinceOrderMs: 10_000}, 1000), 3000, "never faster than 3 s");
    assert.equal(orderPollDelay({...open, sinceOrderMs: 10_000}, 30_000), 30_000);
    assert.equal(orderPollDelay({...open, sinceOrderMs: 100_000}, 3000), 30_000, "after 90 s the beat is 30 s whatever the server says");
    assert.equal(orderPollDelay({...open, sinceOrderMs: 100_000}, null), 30_000, "an open order is always read again");
    assert.equal(orderPollDelay({...open, sinceOrderMs: 25 * 3_600_000}), null, "a day old is left");
    assert.equal(orderPollDelay({sinceOrderMs: 20_000, settled: true, replay: "ready", sinceSettledMs: 1000}), null);
    assert.equal(orderPollDelay({sinceOrderMs: 20_000, settled: true, replay: "none", sinceSettledMs: 1000}), null);
    assert.equal(orderPollDelay({sinceOrderMs: 20_000, settled: true, replay: "pending", sinceSettledMs: 1000}), 3000);
    assert.equal(orderPollDelay({sinceOrderMs: 20_000, settled: true, replay: "pending", sinceSettledMs: 130_000}), null, "a replay that never lands is left after 2 minutes");
    assert.deepEqual([1, 2, 3, 4, 5, 9].map(orderRetryDelay), [3000, 6000, 12_000, 24_000, 30_000, 30_000]);
});

test("the clock", () => {
    assert.equal(clock(0), "0:00");
    assert.equal(clock(4000), "0:04");
    assert.equal(clock(65_000), "1:05");
    assert.equal(clock(-5), "0:00");
});
