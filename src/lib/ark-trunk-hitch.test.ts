/**
 * PC-FEEL #9 (coordinator 70: "woodpecker/treecreeper hitch up, nuthatch head-first down ... each with its wild version"):
 * `trunk-hitch.ts`. Who hitches and who hops; the wild one's way along its climb in hitches (still between hops, never past
 * its end); the steered one's drawn height in hops behind its mover's, settling where its mover stops; woodpeckers back
 * down tail first, nuthatches come down head first.
 */

import assert from "node:assert/strict";
import test from "node:test";
import {descendsHeadFirst} from "@/ark-scene/tree-climb";
import {FORAGE_BODY_S, HOP_S, hitchAlong, hopShare, strideOf, STRIDE_BODY, trunkGaitOf, TrunkHitch, trunkWorkAt, WORK_SLOT_S} from "@/ark-scene/trunk-hitch";

test("woodpeckers and treecreepers hitch, nuthatches hop, the rest climb as before", () => {
    for (const slug of ["downy-woodpecker", "pileated-woodpecker", "acorn-woodpecker", "red-bellied-woodpecker", "northern-flicker", "eurasian-treecreeper"]) assert.equal(trunkGaitOf(slug), "hitch", slug);
    assert.equal(trunkGaitOf("red-breasted-nuthatch"), "hop");
    for (const slug of ["woodpecker-finch", "wallcreeper", "eurasian-red-squirrel", "red-legged-honeycreeper"]) assert.equal(trunkGaitOf(slug), null, slug);
    // (Down a trunk: the tail-propped climbers back down; a nuthatch walks down head first; the woodpecker finch is a finch.)
    for (const slug of ["downy-woodpecker", "northern-flicker", "eurasian-treecreeper"]) assert.equal(descendsHeadFirst(slug, null), false, slug);
    assert.equal(descendsHeadFirst("red-breasted-nuthatch", null), true);
    assert.equal(descendsHeadFirst("woodpecker-finch", null), true);
});

test("the wild one's way along its climb: a hop through each stride, then still", () => {
    const L = 0.16;
    const stride = strideOf(L);
    assert.ok(Math.abs(stride - STRIDE_BODY * L) < 1e-12);
    // (Foraging at a treecreeper's 0.1 m/s: 1.5 strides a second, a hop of HOP_S each.)
    const share = hopShare(0.1, 0.066);
    assert.ok(Math.abs(share - (HOP_S * 0.1) / 0.066) < 1e-12);
    const total = 2;
    let last = 0;
    let still = 0;
    let n = 0;
    for (let s = 0; s <= total + 1e-9; s += 0.001) {
        const at = hitchAlong(s, total, stride, 0.3);
        assert.ok(at >= last - 1e-12, "never back");
        assert.ok(at <= total + 1e-12 && at >= 0);
        // (Never more than a stride from where an even pace would be.)
        assert.ok(Math.abs(at - s) <= stride + 1e-9);
        if (Math.abs(at - last) < 1e-12) still++;
        last = at;
        n++;
    }
    // (Still for about the rest of each stride's time: 70% here.)
    assert.ok(still / n > 0.6 && still / n < 0.8, String(still / n));
    assert.equal(hitchAlong(0, total, stride, 0.3), 0);
    assert.equal(hitchAlong(total, total, stride, 0.3), total);
    // (A climber that hops all the time goes evenly.)
    assert.ok(Math.abs(hitchAlong(0.5, total, stride, 1) - 0.5) < stride);
});

test("the steered one's drawn height: hops behind its mover's, settles where it stops, knows which way it went", () => {
    const stride = 0.08;
    const h = new TrunkHitch(stride);
    let t = 0;
    let y = 5;
    assert.equal(h.step(y, t).y, 5);
    // Up at 0.3 m/s for 2 s at 60 frames a second.
    const drawn: number[] = [];
    let hopping = 0;
    for (let i = 0; i < 120; i++) {
        t += 1 / 60;
        y += 0.3 / 60;
        const r = h.step(y, t);
        drawn.push(r.y);
        if (r.hopping) hopping++;
        assert.ok(y - r.y <= stride + 0.3 * HOP_S + 1e-6, "never more than a stride and a hop behind");
        assert.ok(r.y <= y + 1e-9, "never ahead");
        assert.equal(r.down, false);
    }
    // (Still between hops: a good share of frames do not move it.)
    let still = 0;
    for (let i = 1; i < drawn.length; i++) if (Math.abs(drawn[i] - drawn[i - 1]) < 1e-9) still++;
    assert.ok(still > 20 && hopping > 20, `${still} still, ${hopping} hopping`);
    // Stopped: it hops up to where its mover is and stays there.
    for (let i = 0; i < 60; i++) {
        t += 1 / 60;
        h.step(y, t);
    }
    assert.ok(Math.abs(h.step(y, t).y - y) < 1e-9);
    // Down: its hops go down.
    for (let i = 0; i < 30; i++) {
        t += 1 / 60;
        y -= 0.3 / 60;
        h.step(y, t);
    }
    assert.equal(h.step(y, t).down, true);
    // (Set far away: drawn there at once.)
    assert.equal(h.step(y + 3, t + 0.01).y, y + 3);
});

test("a smooth climber (no stride) is drawn where it is, heading the way it last went", () => {
    const h = new TrunkHitch(0);
    assert.equal(h.step(2, 0).y, 2);
    assert.equal(h.step(2.1, 0.1).down, false);
    assert.equal(h.step(1.9, 0.2).y, 1.9);
    assert.equal(h.step(1.9, 0.3).down, true);
});

test("the wild one at its bark: a woodpecker hitches up and backs down, a nuthatch goes down head first and back up", () => {
    const room = {up: 3, down: 3};
    for (const [gait, sign] of [["hitch", 1], ["hop", -1]] as const) {
        const L = gait === "hitch" ? 0.17 : 0.115;
        let bouts = 0;
        let headDown = 0;
        let still = 0;
        let moving = 0;
        let last: {dy: number; heading: number} | null = null;
        for (let e = 1_000_000; e < 1_000_000 + 20 * WORK_SLOT_S; e += 0.02) {
            const w = trunkWorkAt("bird-1", e, gait, L, room);
            if (!w) {
                if (last) assert.ok(Math.abs(last.dy) < 1e-9, "back at its spot when a bout ends");
                last = null;
                continue;
            }
            if (!last) {
                bouts++;
                assert.ok(Math.abs(w.dy) < 0.02, "starts at its spot");
            }
            // (A woodpecker never below its spot nor head down; a nuthatch never above it.)
            assert.ok(sign * w.dy >= -1e-9 && Math.abs(w.dy) <= 1 + 1e-9);
            if (gait === "hitch") assert.equal(w.heading, 0);
            if (w.heading > 3) headDown++;
            // (Never faster than its hops: a stride in a hop's time.)
            if (last) assert.ok(Math.abs(w.dy - last.dy) <= (strideOf(L) / HOP_S) * 0.02 * 1.6 + 1e-9);
            if (w.moving) {
                moving++;
                if (last && Math.abs(w.dy - last.dy) < 1e-12) still++;
            }
            last = w;
        }
        assert.ok(bouts >= 10, `${gait}: ${bouts} bouts in 20 slots`);
        if (gait === "hop") assert.ok(headDown > 0);
        // (Hitching: still for most of its moving time, its feeding pace on average.)
        assert.ok(still / moving > 0.6, `${gait}: still ${still / moving}`);
    }
    // (Where the trunk gives no room, it stays at its spot; the same on every machine.)
    assert.equal(trunkWorkAt("bird-1", 1_000_010, "hitch", 0.17, {up: 0.1, down: 3}), null);
    assert.deepEqual(trunkWorkAt("bird-2", 1_234_567.5, "hop", 0.115, room), trunkWorkAt("bird-2", 1_234_567.5, "hop", 0.115, room));
    assert.ok(FORAGE_BODY_S > 0.79 && FORAGE_BODY_S < 0.81);
});
