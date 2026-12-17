/**
 * Orders, lane orders-scene: what every viewer's page draws for an order session from its beat alone (`scene-watch.ts`
 * orderDrawn, orderWords, remoteLine): the same clips, lean and card words on every page at the same shared moment,
 * never a name, and the herd's bunch asked only while an alarm call is fresh.
 */

import assert from "node:assert/strict";
import test from "node:test";
import {applyRemoteWords, orderDrawn, orderWords, remoteLine, REMOTE_WORDS} from "@/ark-scene/control/scene-watch";
import type {OrderWire} from "@/ark-control/order-wire";
import type {Drawn} from "@/ark-control/interp";
import {BUNCH_S} from "@/ark-control/order-plans";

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
    assert.equal(remoteLine(pose(), "@fern"), "Steered by @fern · Walking");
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
