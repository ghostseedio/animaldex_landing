/**
 * Lane PC-FEEL (coordinator 70, 12-04: "every movement for wild animals too"): a wild walker jumps the low logs and rocks
 * its kind can clear (`wild-hurdles.ts`), on the real island's colliders; a tortoise walks round.
 */
import assert from "node:assert/strict";
import test from "node:test";
import {worldSampler} from "@/ark-scene/world-sampler";
import {scheduleWorld} from "@/ark-scene/behaviour-schedule";
import {hopAt, leapOver, type Hop} from "@/ark-scene/wild-hurdles";
import {abilitiesOf} from "@/ark-control/species";
import {jumpOf} from "@/ark-control/jump";
import type {Collider} from "@/ark-scene/collide/colliders";

const len = (p: Array<{x: number; z: number}>) => p.slice(1).reduce((d, q, i) => d + Math.hypot(q.x - p[i].x, q.z - p[i].z), 0);

test("wild hurdles: a gray wolf's way across a real low log is cut short with a jump over it; a tortoise's goes round", () => {
    const world = scheduleWorld(worldSampler());
    const nav = world.nav;
    const solid = nav.colliders;
    assert.ok(solid, "the island's colliders");
    const h = (x: number, z: number) => world.sampler.heightAt(x, z);
    const wolf = jumpOf(abilitiesOf("gray-wolf"))!;
    const tortoise = jumpOf(abilitiesOf("leopard-tortoise"));
    assert.equal(tortoise, null);
    const bodyR = 0.3;
    const logs = solid.list.filter((c: Collider) => c.kind === "log" && c.y1 - h(c.cx, c.cz) <= wolf.height * 0.8 && c.y1 - h(c.cx, c.cz) > 0.1);
    assert.ok(logs.length > 0, "low logs on the island");
    let jumped = 0;
    let tried = 0;
    for (const c of logs) {
        if (tried >= 60 || jumped >= 3) break;
        // Across it: from 1.5 m one side to 1.5 m the other, square to its length.
        const ax = c.shape === "segment" ? (c.bx ?? 0) - (c.ax ?? 0) : 1;
        const az = c.shape === "segment" ? (c.bz ?? 0) - (c.az ?? 0) : 0;
        const l = Math.hypot(ax, az) || 1;
        const nx = -az / l;
        const nz = ax / l;
        const p = {x: c.cx - nx * 1.5, z: c.cz - nz * 1.5};
        const q = {x: c.cx + nx * 1.5, z: c.cz + nz * 1.5};
        if (!nav.fits(p.x, p.z, bodyR) || !nav.fits(q.x, q.z, bodyR)) continue;
        tried++;
        const path = nav.path(p, q, "walk", 0.5, 900, 0.9, bodyR);
        const end = path[path.length - 1];
        if (Math.hypot(end.x - q.x, end.z - q.z) > 0.05 || path.length < 3) continue;
        const round = leapOver(nav, h, path, null, bodyR, 0.9);
        assert.equal(round.hops, null, "no jump: the way round, as it was");
        const r = leapOver(nav, h, path, wolf, bodyR, 0.9);
        if (!r.hops) continue;
        jumped++;
        assert.ok(len(r.path) < len(path) - 0.8, `shorter: ${len(r.path).toFixed(2)} m against ${len(path).toFixed(2)} m round`);
        const top = c.y1 - h(c.cx, c.cz);
        for (const hop of r.hops) {
            assert.ok(hop.h >= Math.min(top + 0.1, wolf.height) && hop.h <= wolf.height, `its arc over the ${top.toFixed(2)} m log: ${hop.h.toFixed(2)} m`);
            assert.ok(hop.b - hop.a <= wolf.length + 1e-9, "within its jump's length");
        }
        // The same for every viewer: no randomness.
        assert.deepEqual(leapOver(nav, h, path, wolf, bodyR, 0.9), r);
    }
    assert.ok(jumped >= 1, `jumped at least one real log (${jumped} of ${tried} tried)`);
});

test("wild hurdles: along its leg it walks at an even pace, crosses each hop in its arc's own time and lands where it took off for", () => {
    const hops: Hop[] = [{a: 4, b: 5.5, h: 0.5}];
    const total = 10;
    const seconds = 10;
    let last = -1;
    let peak = 0;
    for (let i = 0; i <= 1000; i++) {
        const {d, lift} = hopAt(hops, total, seconds, i / 1000);
        assert.ok(d >= last - 1e-9, "never back");
        last = d;
        peak = Math.max(peak, lift);
        if (d < 4 || d > 5.5) assert.equal(lift, 0);
    }
    assert.equal(hopAt(hops, total, seconds, 0).d, 0);
    assert.ok(Math.abs(hopAt(hops, total, seconds, 1).d - total) < 1e-9);
    assert.ok(Math.abs(peak - 0.5) < 0.01, `its arc's top ${peak}`);
    // The arc takes 2√(2h/g) = 0.64 s, not the 1.5 s of walking 1.5 m.
    const inAir = Array.from({length: 1001}, (_, i) => hopAt(hops, total, seconds, i / 1000).lift > 0).filter(Boolean).length;
    assert.ok(Math.abs(inAir / 100 - 0.64) < 0.05, `in the air ${(inAir / 100).toFixed(2)} s`);
});
