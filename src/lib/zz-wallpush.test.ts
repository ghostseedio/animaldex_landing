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
            refused.push(`${v.reason}@${(s.x - off.x).toFixed(1)},${(s.z - off.z).toFixed(1)}`); if (process.env.TRACEP) { const {standingCell} = require("@/ark-control/terrain"); const st = standingCell(terrain, s.x, s.z, s.mode, s.y); const lt = standingCell(terrain, m.last.x, m.last.z, m.last.mode, m.last.y); console.log("REF", JSON.stringify({x: s.x, z: s.z, y: s.y, mode: s.mode, clip: s.clip, ground: st.ground, depth: st.cell?.depth, surf: st.cell && surfaceY(st.cell), last: {x: m.last.x, z: m.last.z, y: m.last.y, mode: m.last.mode, g: lt.ground, surf: lt.cell && surfaceY(lt.cell), depth: lt.cell?.depth}})); }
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

test("push", async () => {
    const {live} = await terrains();
    const o = canalOutfall()!;
    const cases: Array<[string, P, P]> = [];
    // Ordinary canal walls: from mid-canal straight into the left wall and the right wall at a few places.
    for (const k of [10, 20, 30]) {
        const p = CANAL[k], q = CANAL[k + 1];
        const l = Math.hypot(q.x - p.x, q.z - p.z); const nx = -(q.z - p.z) / l, nz = (q.x - p.x) / l;
        cases.push([`wall${k}+`, p, {x: p.x + nx * 6, z: p.z + nz * 6}], [`wall${k}-`, p, {x: p.x - nx * 6, z: p.z - nz * 6}]);
    }
    // Into each wing wall from the mouth.
    const m = {x: o.x + o.dx * 2, z: o.z + o.dz * 2};
    for (const w of o.wings) cases.push([`wing${w.side}`, m, {x: (w.ax + w.bx) / 2 + (w.ax + w.bx) / 2 - m.x, z: (w.az + w.bz) / 2 + (w.az + w.bz) / 2 - m.z}]);
    // Diagonal as the failing route did.
    cases.push(["diag", CANAL[4], {x: MILLPOND.x, z: MILLPOND.z}]);
    for (const [name, from, to] of cases.filter((c) => !process.env.ONLY || c[0] === process.env.ONLY)) { const w = walk(live, "mallard", from, to, "paddle"); console.log(name, w.refused.length, w.refused.slice(0, 3).join(" ")); }
});
