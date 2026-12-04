/**
 * Lane SURFACES, coordinator 70's canal item (12-05): "canal–pond outfall with headwall or wing walls, continuous
 * water, and a natural pond shoreline with reeds". The canal's walled channel stopped 2–3 m short of the millpond, the
 * pond's bank over its end: a strip of grass between the two waters, and a paddler stopped at it. Now its walls turn out
 * as wing walls down the bank (`outfall.ts`), the mouth between them is water (the ground, the server's cells, the
 * drawn sheet edge to edge with the pond's), and the pond's shore runs in coves and points (`plan.ts` millpondShore).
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
import {townHeight} from "@/ark-scene/islands/town/ground";
import {canalOutfall, outfallMouth} from "@/ark-scene/islands/town/outfall";
import {CANAL, CANAL_LEVEL, MILLPOND, millpondNorm, townPlan} from "@/ark-scene/islands/town/plan";
import {outfallWater, outfallWings} from "@/ark-scene/islands/town/render/scenery";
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
    for (let i = 1; i <= 60 * 60; i++) {
        const dx = goal.x + off.x - s.x;
        const dz = goal.z + off.z - s.z;
        const d = Math.hypot(dx, dz);
        if (d < 0.3) {
            if (!way.length) break;
            goal = way.shift()!;
            continue;
        }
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
    return {left: way.length ? Infinity : Math.hypot(goal.x + off.x - s.x, goal.z + off.z - s.z), refused};
}

async function terrains() {
    const source = await islandSource("town", townWorldSampler(OPEN, {x: 0, z: 0}, townColliderSet(OPEN, {x: 0, z: 0})), {open: OPEN, code: "test"});
    const live = new LazyTerrain(source, 1 << 21);
    const sampler = townWorldSampler(OPEN, CENTRE, townColliderSet(OPEN, CENTRE));
    const practice = new CentredTerrain("town", source.half, sampler, CENTRE, await practiceTownPens(sampler, OPEN, CENTRE));
    return {live, practice};
}

test("the outfall: wing walls from the canal's walls into the pond's water, the mouth between them water, its sheet the pond's edge to edge", () => {
    const o = canalOutfall();
    assert.ok(o, "the canal starts beside the millpond");
    assert.equal(o.wings.length, 2);
    for (const w of o.wings) {
        assert.ok(millpondNorm(w.bx, w.bz) < 1, `wing ${w.side}: its end stands in the pond's water`);
        assert.ok(Math.hypot(w.bx - w.ax, w.bz - w.az) < 10, `wing ${w.side}: a wing, not a quay`);
    }
    // Along the canal's line out of its end into the pond: water all the way, the ground under it.
    for (let s = -3; s <= o.reach + 3; s += 0.25) {
        const x = o.x + o.dx * s;
        const z = o.z + o.dz * s;
        assert.ok(townHeight(x, z) < CANAL_LEVEL - 0.2, `${s.toFixed(2)} m past the canal's end: under water (${townHeight(x, z).toFixed(2)})`);
    }
    assert.ok(outfallMouth(o.x + o.dx * 1, o.z + o.dz * 1) !== null);
    // Its drawn sheet: from the canal's end's corners to the pond's sheet's own corners, never over it.
    const pond = townPlan().waters.find((w) => w.kind === "millpond")!;
    const mouth = outfallWater(pond.poly);
    assert.ok(mouth && mouth.length >= 5);
    const corners = new Set(pond.poly.map((p) => `${p.x},${p.z}`));
    assert.ok(mouth.slice(3, -1).every((p) => corners.has(`${p.x},${p.z}`)), "the pond's own corners between the hits");
    // The wing walls' coping is walked on, down the bank: from the canal's coping's height to over the water.
    for (const w of outfallWings()) {
        const tops = w.line.map((p) => p.top);
        assert.ok(tops[0] > 2.7 && tops[tops.length - 1] > CANAL_LEVEL + 0.25 && tops[tops.length - 1] < 2, tops.join(" "));
        assert.ok(w.coping.length > 0 && w.coping.length % 9 === 0);
    }
});

test("the millpond's shore runs in coves and points, its sheet on it, the bank just over its water there", () => {
    const pond = townPlan().waters.find((w) => w.kind === "millpond")!;
    const radii = pond.poly.map((p) => Math.hypot((p.x - MILLPOND.x) / MILLPOND.rx, (p.z - MILLPOND.z) / MILLPOND.rz));
    assert.ok(Math.max(...radii) - Math.min(...radii) > 0.08, "not an ellipse");
    for (const p of pond.poly) {
        assert.ok(Math.abs(millpondNorm(p.x, p.z) - 1) < 1e-9);
        // (Where the outfall's mouth meets it, dug: one water.)
        if (outfallMouth(p.x, p.z) !== null) continue;
        const h = townHeight(p.x, p.z);
        assert.ok(h > CANAL_LEVEL - 0.05 && h < CANAL_LEVEL + 0.3, `the bank at the water's edge ${h.toFixed(2)}`);
    }
});

test("a mallard paddles out of the canal through the outfall into the middle of the millpond, live and in practice, never refused", async () => {
    const {live, practice} = await terrains();
    const from = CANAL[4];
    for (const [name, t, off] of [["live", live, {x: 0, z: 0}], ["practice", practice, CENTRE]] as const) {
        const o = canalOutfall()!;
        const w = walk(t, "mallard", from, [{x: o.x - o.dx * 2, z: o.z - o.dz * 2}, {x: o.x + o.dx * o.reach * 0.6, z: o.z + o.dz * o.reach * 0.6}, {x: MILLPOND.x, z: MILLPOND.z}], "paddle", off);
        assert.deepEqual(w.refused, [], name);
        assert.ok(w.left < 0.5, `${name}: in the millpond's middle (${w.left.toFixed(1)} m left)`);
    }
});
