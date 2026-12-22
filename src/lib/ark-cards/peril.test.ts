import assert from "node:assert/strict";
import test from "node:test";
import {decodeArkCard} from "@/lib/ark-cards/decode";
import {attachPerilCards, parsePerilCards, perilCardsLive, perilMinutesLeft, readPerilCards, supportPeril} from "@/lib/ark-cards/peril";
import {decodeArkPerilFocus, arkPerilFocusIcon} from "@/lib/ark-peril-focus";
import {decodeTrips} from "@/lib/ark-around-me";

// ARK-PERIL on the web (CONTRACT-PERIL.md 10.1, 12; lane PERIL-2): the warning card's decode, its place under its own message,
// "You've got this", the countdown, the focus panel's "Danger and home", and the radar's trips.

const MSG = "8c7d2f0e-1a2b-4c3d-9e8f-0a1b2c3d4e5f";
const CAP = "11111111-2222-4333-8444-555555555555";

function card(seq: number, state: "live" | "passed", extra: Record<string, unknown> = {}) {
    return {
        v: 1, id: `warning:${CAP}:peril-960`, variant: "warning", placement: "thread", seq, state, tone: state === "live" ? "alert" : "neutral",
        label: "Danger", title: "A predator is close", lines: ["Help! I think a predator is near: Stoat. I'm going to hide."],
        animal: {capture_id: CAP, name: "Luna", kind: "bank-vole"}, message_id: MSG,
        actions: state === "live" ? [
            {type: "send_message", label: "Hide", text: "hide"},
            {type: "send_message", label: "Run away", text: "run away"},
            {type: "send_message", label: "Stay still", text: "stay still"},
            {type: "support", label: "You've got this", peril_k: 960},
            {type: "open_ark", label: "Guide it live", capture_id: CAP, guide: true},
            {type: "let_decide", label: "Let it decide"}
        ] : [],
        peril: {type: "predator", k: 960, decide_by: "2026-12-19T10:00:00Z", plan: {act: "hide"}, self: 78, hunter: "Stoat", supported: false, outcome: null},
        ...extra
    };
}

test("a peril warning decodes with all six buttons, its danger and its message", () => {
    const decoded = decodeArkCard(card(1, "live"));
    assert.ok(decoded && decoded.variant === "warning");
    assert.equal(decoded.actions.length, 6);
    assert.deepEqual(decoded.actions.map((a) => a.type), ["send_message", "send_message", "send_message", "support", "open_ark", "let_decide"]);
    assert.equal(decoded.actions[3].perilK, 960);
    assert.equal(decoded.actions[4].guide, true);
    assert.equal(decoded.peril?.type, "predator");
    assert.equal(decoded.peril?.decideBy, Date.parse("2026-12-19T10:00:00Z"));
    assert.equal(decoded.messageId, MSG);
});

test("a support with no peril is no button; an unknown danger type reads as other; a plain warning keeps 3 buttons", () => {
    const decoded = decodeArkCard(card(1, "live", {actions: [{type: "support", label: "You've got this"}], peril: {type: "meteor"}}));
    assert.ok(decoded && decoded.variant === "warning");
    assert.equal(decoded.actions.length, 0);
    assert.equal(decoded.peril?.type, "other");
    const plain = decodeArkCard({...card(1, "live"), peril: undefined});
    assert.ok(plain && plain.variant === "warning");
    assert.equal(plain.actions.length, 3);
    assert.equal(plain.peril, undefined);
});

test("each card joins its own message; a newer copy replaces the older; nothing changes for a stranger's message", () => {
    const thread: Array<{id: string; animalMessageId: string; arkCards?: unknown[]}> = [{id: "a", animalMessageId: "other"}, {id: "b", animalMessageId: MSG.toUpperCase()}];
    const once = attachPerilCards([card(1, "live")], thread);
    assert.ok(once);
    assert.equal(once[1].arkCards?.length, 1);
    assert.equal(once[0].arkCards, undefined);
    assert.equal(attachPerilCards([card(1, "live")], once), null, "the same copy again changes nothing");
    const passed = attachPerilCards([card(5, "passed")], once);
    assert.ok(passed);
    assert.equal((passed[1].arkCards?.[0] as {seq: number}).seq, 5);
    assert.equal(attachPerilCards([card(1, "live")], passed), null, "an older copy never replaces a newer one");
    assert.equal(attachPerilCards([card(1, "live", {message_id: "nope"})], thread), null);
});

test("the read: off is nothing; live cards are read again at the server's pace (at least 15 s)", async () => {
    assert.deepEqual(parsePerilCards({ok: false, code: "off"}), {cards: [], nextMs: null});
    const parsed = parsePerilCards({ok: true, cards: [card(1, "live"), {variant: "friend", id: "x"}], poll: {next_ms: 1000}});
    assert.equal(parsed.cards.length, 1);
    assert.equal(parsed.nextMs, 15_000);
    assert.equal(perilCardsLive(parsed.cards), true);
    assert.equal(perilCardsLive([card(5, "passed")]), false);
    const calls: Array<[string, unknown]> = [];
    const rpc = async (name: string, args?: Record<string, unknown>) => {
        calls.push([name, args]);
        return name === "ark_peril_support_v1" ? {data: {ok: true, card: card(2, "live")}, error: null} : {data: {ok: true, cards: [card(1, "live")]}, error: null};
    };
    assert.equal((await readPerilCards(rpc, CAP.toUpperCase(), "fr")).cards.length, 1);
    const supported = await supportPeril(rpc, CAP, 960);
    assert.equal(supported?.card.seq, 2);
    assert.deepEqual(calls, [["ark_peril_cards_v1", {p_capture: CAP, p_locale: "fr"}], ["ark_peril_support_v1", {p_capture: CAP, p_k: 960}]]);
    assert.equal(await supportPeril(async () => ({data: null, error: "boom"}), CAP, 1), null);
});

test("the countdown: whole minutes up, at least 1, none once it is time", () => {
    const now = Date.parse("2026-12-19T09:00:00Z");
    assert.equal(perilMinutesLeft(now + 41.2 * 60_000, now), 42);
    assert.equal(perilMinutesLeft(now + 5_000, now), 1);
    assert.equal(perilMinutesLeft(now - 1, now), null);
    assert.equal(perilMinutesLeft(null, now), null);
});

test("Danger and home: the server's words, its meter clamped, rows drawn generically", () => {
    assert.equal(decodeArkPerilFocus({ok: false, code: "off"}), null);
    const focus = decodeArkPerilFocus({
        ok: true, title: "Danger and home", meter: {label: "Handles danger alone: 78%", value: 140, hint: "Lesson practice makes it surer."},
        rows: [
            {symbol: "exclamationmark.triangle.fill", text: "In danger now: a predator is near (Stoat)", tone: "alert"},
            {symbol: "leaf.fill", text: "Food here: getting thin", tone: "neutral"},
            {symbol: "drop.fill", text: "The river is rising", tone: "alert"},
            {symbol: "x", text: "  "}
        ]
    });
    assert.ok(focus);
    assert.equal(focus.meter.value, 100);
    assert.deepEqual(focus.rows.map((r) => r.icon), ["warn", "leaf", "drop"]);
    assert.equal(arkPerilFocusIcon("house.fill"), "house");
    assert.equal(arkPerilFocusIcon("flame.fill"), "flame");
    assert.equal(arkPerilFocusIcon("sun.max.fill"), "sun");
    assert.equal(arkPerilFocusIcon("pawprint.fill"), "paw");
    assert.equal(arkPerilFocusIcon("something.new"), "flag");
});

test("the radar's trips: at most 5, a broken end left out", () => {
    const trips = decodeTrips([
        {reason: "fled", from: {distance_m: 120, bearing_deg: 270}, to: {distance_m: 0, bearing_deg: 0}, at: "2026-12-19T08:00:00Z"},
        {reason: "flood", from: {distance_m: 40}, to: {distance_m: 0, bearing_deg: 0}}
    ]);
    assert.equal(trips.length, 1);
    assert.deepEqual(trips[0].from, {distanceM: 120, bearingDeg: 270});
    assert.equal(trips[0].reason, "fled");
    assert.deepEqual(decodeTrips(null), []);
});
