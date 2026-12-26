/**
 * Orders, lane orders-scene: what every viewer's page draws for an order session from its beat alone (`scene-watch.ts`
 * orderDrawn, orderWords, remoteLine): the same clips, lean and card words on every page at the same shared moment,
 * never a name, and the herd's bunch asked only while an alarm call is fresh.
 */

import assert from "node:assert/strict";
import test from "node:test";
import {applyRemoteWords, orderDrawn, orderWords, remoteLine, REMOTE_WORDS, withOrderLean} from "@/ark-scene/control/scene-watch";
import type {OrderWire} from "@/ark-control/order-wire";
import type {Drawn} from "@/ark-control/interp";
import {BUNCH_S} from "@/ark-control/order-plans";
import {BLOCKS} from "@/ark-scene/behaviour-blocks";

const pose = (over: Partial<Drawn> = {}): Drawn => ({x: 0, y: 0.5, z: 0, yaw: 0, pitch: 0, roll: 0, mode: "ground", clip: "walk", speed: 0.1, flags: 0, ...over}) as Drawn;
const AT = 1_765_000_000_000;
const w = (over: Partial<OrderWire>): OrderWire => ({id: "812", kind: "routine", act: "spin", beat: "spin", at: AT, ...over});

test("orders watch: the card says the beat in words and never a name", () => {
    assert.equal(remoteLine(pose(), "@alice", null, w({beat: "spin"})), "Spinning round · Walking");
    assert.equal(remoteLine(pose({speed: 0, clip: "idle"}), null, null, w({beat: "dizzy"})), "Dizzy · Standing");
    assert.equal(orderWords(w({beat: "acts", act: "groom"})), "Groom");
    assert.equal(orderWords(w({beat: "acts", act: "rest", a: "cache_food"})), "Cache food", "an own-way hold's act");
    assert.equal(orderWords(w({beat: "alarm_call", kind: "alarm", act: "warn_group"})), "Raising the alarm");
    assert.equal(orderWords(w({beat: "refuse", kind: "none"})), "Not doing that");
    // (A steered card is unchanged.)
    assert.equal(remoteLine(pose(), "@fern"), "Being guided by @fern · Walking");
});

test("orders watch: the reader's words replace the English per beat; a bad one is ignored", () => {
    const before = {...REMOTE_WORDS.orders};
    try {
        applyRemoteWords({orders: {spin: "Dando vueltas", acts: "no act here", dance: "x", dizzy: " "}});
        assert.equal(REMOTE_WORDS.orders.spin, "Dando vueltas");
        assert.equal(REMOTE_WORDS.orders.acts, before.acts, "acts needs its {act}");
        assert.equal(REMOTE_WORDS.orders.dizzy, before.dizzy);
        assert.ok(!("dance" in REMOTE_WORDS.orders));
    } finally {
        Object.assign(REMOTE_WORDS.orders, before);
    }
});

test("orders watch: told to roll over, it is turned over once it lies, and back before it gets up", () => {
    // (Its rig's clip only pedals the legs: without this it lay down and got up again, seen in a film of 26 Dec 2026.)
    const over = (act: string, slug: string, s: number, n = 1) => orderDrawn(w({beat: "acts", act, n}), slug, AT + s * 1000).lean.over;
    assert.deepEqual(over("roll", "common-raccoon", 1), {k: 0, t: 0}, "still lying down");
    assert.equal(over("roll", "common-raccoon", 2.4)!.k, 1, "over");
    assert.ok(over("roll", "common-raccoon", 3.98)!.k < 0.02, "back on its belly");
    assert.equal(over("roll", "common-raccoon", 4.1), undefined, "then it gets up");
    assert.equal(over("roll", "common-raccoon", 5.2, 3)!.k, 1, "three times: it goes on without lying flat in between");
    // (A dog's own act: a roll, a shake, a rest. Only the roll turns it.)
    assert.equal(over("roll", "domestic-dog", 3)!.k, 1);
    assert.equal(over("roll", "domestic-dog", 5), undefined);
    assert.equal(over("groom", "domestic-cat", 1), undefined);
    // (The scene turns it by the wild one's numbers: on its back, legs up, at the height of the rocking.)
    const {roll = 0, rollWave = 0} = BLOCKS.roll;
    assert.ok(roll + rollWave > 2.2 && roll + rollWave < Math.PI, "belly up");
    const lying = {x: 0, z: 0, yaw: 0, moving: false};
    assert.deepEqual((withOrderLean(lying, orderDrawn(w({beat: "acts", act: "roll"}), "common-raccoon", AT + 2_400).lean, 0.6) as {over?: {k: number}}).over?.k, 1, "handed to the scene");
});

test("orders watch: the same beat at the same shared moment draws the same on every page", () => {
    const dizzy = w({beat: "dizzy", s: 3.2});
    const a = orderDrawn(dizzy, "plains-zebra", AT + 1_000);
    const b = orderDrawn(JSON.parse(JSON.stringify(dizzy)) as OrderWire, "plains-zebra", AT + 1_000);
    assert.deepEqual(a, b);
    assert.deepEqual(a.clips, ["stagger", "wobble"]);
    assert.ok(Math.abs(a.lean.roll) > 0, "it sways");
    assert.equal(orderDrawn(w({beat: "spin"}), "sea-otter", AT + 500).clips, null, "a spin plays its gait from the pose");
    // (Before the beat began on this page's clock (a little skew): age 0, never negative.)
    assert.deepEqual(orderDrawn(dizzy, "plains-zebra", AT - 300).clips, ["stagger", "wobble"]);
});

test("orders watch: the herd's bunch is asked only while an alarm call is fresh", () => {
    const call = w({kind: "alarm", act: "warn_group", beat: "alarm_call", s: 3});
    assert.equal(orderDrawn(call, "plains-zebra", AT + 500).bunch, true);
    assert.equal(orderDrawn(call, "plains-zebra", AT + (BUNCH_S + 1) * 1000).bunch, false, "a page that comes late does not start it");
    assert.equal(orderDrawn(w({beat: "alert", kind: "alarm", act: "warn_group"}), "plains-zebra", AT + 500).bunch, false);
});

test("orders watch (polish): the lean goes on the puppet's pose the same on every page: roll, pitch, a sway to its side, its head", () => {
    const base = {x: 5, z: -2, yaw: 0.7, moving: false};
    // (Nothing to draw: the very same pose.)
    assert.equal(withOrderLean(base, orderDrawn(w({beat: "walk"}), "plains-zebra", AT + 500).lean, 2.1), base);
    // (A dizzy lurch: rolled, swayed to its side by up to ~0.07 of its length, square to its heading, its head low.)
    const lurch = orderDrawn(w({beat: "dizzy", s: 5.6}), "plains-zebra", AT + 1_000).lean;
    const p = withOrderLean(base, lurch, 2.1);
    const moved = Math.hypot(p.x - base.x, p.z - base.z);
    assert.ok(moved > 0.05 && moved <= 0.07 * 2.1 + 1e-9, `swayed ${moved.toFixed(3)} m`);
    assert.ok(Math.abs((p.x - base.x) * Math.sin(base.yaw) + (p.z - base.z) * Math.cos(base.yaw)) < 1e-9, "sideways, not forward");
    assert.equal((p as {roll?: number}).roll, lurch.roll);
    assert.deepEqual((p as {head?: unknown}).head, lurch.head);
    assert.deepEqual(withOrderLean(base, lurch, 2.1), withOrderLean(JSON.parse(JSON.stringify(base)), orderDrawn(JSON.parse(JSON.stringify(w({beat: "dizzy", s: 5.6}))) as OrderWire, "plains-zebra", AT + 1_000).lean, 2.1), "the same on every page");
    // (A refusal's look at you: the page's own camera, the one per-viewer part.)
    const face = withOrderLean(base, orderDrawn(w({beat: "face", kind: "none", act: "fight", s: 1.3, n: 1}), "bornean-orangutan", AT + 700).lean, 1.3) as {head?: {camera?: boolean}};
    assert.equal(face.head?.camera, true);
    assert.equal(orderWords(w({beat: "face", kind: "none"})), "Not doing that");
    assert.equal(orderWords(w({beat: "wander_off"})), "Bored of it");
});
