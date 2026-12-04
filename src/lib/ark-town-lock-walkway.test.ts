/**
 * Lane SURFACES, coordinator 70's canal item (12-05): "lock walkways standable in practice and live". The lock's gate
 * walkways were drawn but not stood on: a fox stepping onto one fell into the lock and paddled, and a paddler went
 * through the gates. Each leaf is now a solid from under the water to its walkway's top, as drawn (`lock-gates.ts`,
 * `islands.ts` townMasonry): a body on its feet crosses the canal on the walkways, a swimmer stops at the gates.
 */
import "@/lib/ark-world-v3-first";
import assert from "node:assert/strict";
import test from "node:test";

import {islandSource} from "@/ark-control/islands";
import {NO_INPUT, startMover, stepMover} from "@/ark-control/movement";
import {surfaceY} from "@/ark-control/rules";
import {abilitiesOf} from "@/ark-control/species";
import {LazyTerrain, type Terrain} from "@/ark-control/terrain";
import {newMotion, validatePose} from "@/ark-control/validate";
import {CentredTerrain, practiceTownPens} from "@/ark-practice/terrain";
import {launchEnclosures} from "@/ark-scene/islands/town/areas";
import {townColliderSet} from "@/ark-scene/islands/town/colliders";
import {lockGateLeaves, WALKWAY_TOP} from "@/ark-scene/islands/town/lock-gates";
import {townPlan} from "@/ark-scene/islands/town/plan";
import {townWorldSampler} from "@/ark-scene/islands/town/sampler";

const OPEN = launchEnclosures();
const CENTRE = {x: 686.4, z: -284.3};
type P = {x: number; z: number};

/** A steered walk from `from` to `to` (the town's own frame), every pose the server's; its refusals and how far it got. */
function walk(terrain: Terrain, slug: string, from: P, to: P | P[], mode: "ground" | "paddle", off: P = {x: 0, z: 0}) {
    const way = Array.isArray(to) ? [...to] : [to];
    let goal = way.shift()!;
    const a = abilitiesOf(slug);
    const facts = {id: "w", slug, zone: "grassland", area: null, enclosure: null, pen: null};
    const ctx = {a, facts, terrain, sig: null, smooth: true, wire: !off.x} as never;
    const c0 = terrain.cell(from.x + off.x, from.z + off.z)!;
    const y0 = mode === "paddle" ? surfaceY(c0) : terrain.height(from.x + off.x, from.z + off.z);
    let s = startMover({x: from.x + off.x, y: y0, z: from.z + off.z, yaw: Math.atan2(goal.x - from.x, goal.z - from.z), mode} as never, ctx);
    const m = newMotion({x: s.x, y: s.y, z: s.z, yaw: s.yaw, pitch: 0, roll: 0, mode: s.mode, clip: "idle", speed: 0} as never, 0);
    const refused: string[] = [];
    let lowest = Infinity;
    for (let i = 1; i <= 60 * 60; i++) {
        const dx = goal.x + off.x - s.x;
        const dz = goal.z + off.z - s.z;
        const d = Math.hypot(dx, dz);
        if (d < 0.3) {
            if (!way.length) break;
            goal = way.shift()!;
            lowest = Math.min(lowest, s.y);
            continue;
        }
        if (way.length < (Array.isArray(to) ? to.length : 1)) lowest = Math.min(lowest, s.y);
        s = stepMover(s, {...NO_INPUT, dirX: dx / d, dirZ: dz / d, amount: 1}, 1 / 60, ctx);
        if (i % 6) continue;
        const now = Math.round((i / 60) * 1000);
        const v = validatePose(m, {seq: (m.last.seq + 1) & 0xffff, t: now, x: s.x, y: s.y, z: s.z, yaw: s.yaw, pitch: s.pitch, roll: s.roll, mode: s.mode, clip: s.clip, speed: s.speed, flags: 0} as never, now, ctx) as {kind: string; reason?: string};
        if (v.kind === "reject") {
            refused.push(`${v.reason}@${(s.x - off.x).toFixed(1)},${(s.z - off.z).toFixed(1)}`);
            const b = m.last;
            s = {...s, x: b.x, y: b.y, z: b.z, mode: b.mode, speed: 0, trail: undefined, carry: null} as typeof s;
        }
    }
    return {left: way.length ? Infinity : Math.hypot(goal.x + off.x - s.x, goal.z + off.z - s.z), refused, mode: s.mode as string, y: s.y, lowest};
}

async function terrains() {
    const source = await islandSource("town", townWorldSampler(OPEN, {x: 0, z: 0}, townColliderSet(OPEN, {x: 0, z: 0})), {open: OPEN, code: "test"});
    const live = new LazyTerrain(source, 1 << 21);
    const sampler = townWorldSampler(OPEN, CENTRE, townColliderSet(OPEN, CENTRE));
    const practice = new CentredTerrain("town", source.half, sampler, CENTRE, await practiceTownPens(sampler, OPEN, CENTRE));
    return {live, practice};
}

test("a fox crosses the lock on its gates' walkways, live and in practice, on its feet at the walkway's top, never refused", async () => {
    const {live, practice} = await terrains();
    const leaves = lockGateLeaves(townPlan());
    assert.ok(leaves.length >= 2, "the upper pair is drawn");
    const pair = leaves[0].pair;
    const a = leaves.find((l) => l.pair === pair && l.side === -1)!;
    const b = leaves.find((l) => l.pair === pair && l.side === 1)!;
    // From the towpath out along one leaf to the mitre, then along the other to the far towpath, in one walk.
    const out = (l: typeof a, k: number) => ({x: l.hx + (l.hx - l.mx) * k, z: l.hz + (l.hz - l.mz) * k});
    for (const [name, t, off] of [["live", live, {x: 0, z: 0}], ["practice", practice, CENTRE]] as const) {
        for (const [from, ...rest] of [[out(a, 0.4), {x: a.mx, z: a.mz}, out(b, 0.4)], [out(b, 0.4), {x: b.mx, z: b.mz}, out(a, 0.4)]]) {
            const w = walk(t, "red-fox", from, rest, "ground", off);
            assert.deepEqual(w.refused, [], name);
            assert.ok(w.left < 0.5, `${name}: crossed the lock (${w.left.toFixed(1)} m left)`);
            assert.equal(w.mode, "ground", `${name}: on its feet, not in the lock`);
            // Never down in the lock on the way: at the walkway's top over the water.
            assert.ok(w.lowest > WALKWAY_TOP - 0.25, `${name}: lowest ${w.lowest.toFixed(2)} (walkway ${WALKWAY_TOP.toFixed(2)})`);
        }
        // At the mitre, over the middle of the lock: on the walkway.
        const mid = walk(t, "red-fox", out(a, 0.4), {x: a.mx, z: a.mz}, "ground", off);
        assert.ok(Math.abs(mid.y - WALKWAY_TOP) < 0.05, `${name}: at the walkway's top (${mid.y.toFixed(2)} vs ${WALKWAY_TOP.toFixed(2)})`);
    }
});

test("a mallard paddling up the lock stops at the gates, never through them, never refused", async () => {
    const {live, practice} = await terrains();
    const {pair} = lockGateLeaves(townPlan())[0];
    const along = (k: number) => ({x: pair.cx + pair.dir.x * pair.end * k, z: pair.cz + pair.dir.z * pair.end * k});
    for (const [name, t, off] of [["live", live, {x: 0, z: 0}], ["practice", practice, CENTRE]] as const) {
        // From inside the chamber (towards its middle) out through the gates and 6 m on.
        const from = along(2.5);
        const to = along(-6);
        const w = walk(t, "mallard", from, to, "paddle", off);
        assert.deepEqual(w.refused, [], name);
        assert.ok(w.left > 4, `${name}: stopped at the gates (${w.left.toFixed(1)} m left of ${Math.hypot(to.x - from.x, to.z - from.z).toFixed(1)})`);
    }
});
