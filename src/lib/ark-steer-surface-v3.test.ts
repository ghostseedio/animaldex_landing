import "@/lib/ark-world-v3-first";
import assert from "node:assert/strict";
import test, {before} from "node:test";
import {LazyTerrain, standingCell, type CellSource} from "@/ark-control/terrain";
import {openIsland} from "@/ark-control/islands";
import {abilitiesOf} from "@/ark-control/species";
import {NO_INPUT, startMover, stepMover, type ControlInput, type MoverState} from "@/ark-control/movement";
import {newMotion, validatePose} from "@/ark-control/validate";
import {solidDistance, type Solid} from "@/ark-control/solids";
import type {AnimalFacts} from "@/ark-control/rules";
import type {ArkZone} from "@/ark-scene/types";
import {worldSampler, type ArkWorldSampler} from "@/ark-scene/world-sampler";

/**
 * The precise surface (the owner, 2026-12-02: "we need better rock collision and angled ground / e.g. banks or slopes, i
 * need accurate as much as possible so i can walk on the very edge"), on the v3 wild island's real cells and solids, by
 * the core the page and the live server share (the mover, every pose through the server's validator at 10 Hz):
 * - a rock is its solid as drawn: a small animal climbs onto a shore boulder, walks its top to the very edge, and steps
 *   off; a fox is stopped by a boulder taller than its step at the boulder's own outline, not a metre short of it;
 * - the water's edge is where the ground meets the water, not the edge of a 1 m cell: a stone centipede (no swimmer,
 *   wading 1 cm) walks down a bank to the drawn waterline.
 * `EDGE` lines print the numbers (before/after notes).
 */

let source: CellSource;
let terrain: LazyTerrain;
let sampler: ArkWorldSampler;

before(async () => {
    source = await openIsland("wild", {code: "test"});
    terrain = new LazyTerrain(source, 1 << 20);
    sampler = worldSampler();
});

type Drive = {s: MoverState; rejected: string[]; trace: MoverState[]};

/** The core mover driven at 60 Hz with `input(t)`, every sixth pose checked by the server's validator (as the page). */
function drive(slug: string, zone: ArkZone, at: {x: number; y: number; z: number}, seconds: number, input: (t: number, s: MoverState) => ControlInput): Drive {
    const a = abilitiesOf(slug);
    const facts: AnimalFacts = {id: slug, slug, zone, area: null, enclosure: null};
    const ctx = {a, facts, terrain, sig: null};
    let s = startMover({x: at.x, y: at.y, z: at.z, yaw: 0, mode: "ground"}, ctx);
    const m = newMotion({x: at.x, y: at.y, z: at.z, yaw: 0, pitch: 0, roll: 0, mode: "ground", clip: "idle", speed: 0}, 1e6);
    const rejected: string[] = [];
    const trace: MoverState[] = [];
    for (let i = 1; i <= seconds * 60; i++) {
        const t = i / 60;
        s = stepMover(s, input(t, s), 1 / 60, ctx);
        trace.push(s);
        if (i % 6 !== 0) continue;
        const now = 1e6 + Math.round(t * 1000);
        const v = validatePose(m, {seq: (m.last.seq + 1) & 0xffff, t: now, x: s.x, y: s.y, z: s.z, yaw: s.yaw, pitch: s.pitch, roll: s.roll, mode: s.mode, clip: s.clip, speed: s.speed, flags: 0}, now, ctx);
        if (v.kind === "reject") {
            rejected.push(`${t.toFixed(1)} ${v.reason}`);
            s = {...s, x: m.last.x, y: m.last.y, z: m.last.z, mode: m.last.mode, speed: 0};
        }
    }
    return {s, rejected, trace};
}

const toward = (dx: number, dz: number) => (): ControlInput => ({...NO_INPUT, dirX: dx, dirZ: dz, amount: 1});

/** A shore boulder: a rock part standing 0.4–1.4 m out of its ground, open dry ground 1.5 m off its west side, water near. */
type Circle = Extract<Solid, {shape: "circle"}>;
function shoreBoulder(): {rock: Circle; ground: {x: number; z: number}} {
    for (const rock of source.solids!) {
        if (rock.kind !== "rock" || rock.shape !== "circle" || !rock.id.startsWith("rock:decor") || rock.r < 0.4) continue;
        // (Standing 0.6–1.4 m over the ground on its west side, where the walks come from.)
        const g = terrain.height(rock.x - rock.r - 0.2, rock.z);
        if (rock.y1 - g < 0.6 || rock.y1 - g > 1.4) continue;
        const wet = [[3, 0], [-3, 0], [0, 3], [0, -3]].some(([dx, dz]) => (terrain.cell(rock.x + dx, rock.z + dz)?.depth ?? 0) > 0);
        const start = {x: rock.x - rock.r - 1.5, z: rock.z};
        const c = terrain.cell(start.x, start.z);
        if (!wet || !c || c.depth > 0 || source.solids!.some((o) => o !== rock && solidDistance(o, start.x, start.z) < 1.6 && o.y1 > terrain.height(start.x, start.z) + 0.05)) continue;
        return {rock, ground: start};
    }
    throw new Error("no shore boulder");
}

test("a mangrove crab climbs onto a shore boulder, walks its top to the very edge and steps off; never corrected", () => {
    const {rock, ground} = shoreBoulder();
    const a = abilitiesOf("mangrove-crab");
    const up = drive("mangrove-crab", "seashore", {...ground, y: terrain.height(ground.x, ground.z)}, 40, toward(1, 0));
    const top = up.trace.filter((s) => Math.abs(s.y - rock.y1) < 0.02);
    // Its last pose on the top before it stepped off the far side: how near the rock's drawn outline its middle got.
    const edge = top.length ? Math.min(...top.map((s) => -solidDistance(rock, s.x, s.z))) : NaN;
    const near = Math.min(...up.trace.map((s) => solidDistance(rock, s.x, s.z)));
    console.log(`EDGE crab at a ${(rock.y1 - terrain.height(ground.x, ground.z)).toFixed(2)} m shore boulder: ${top.length ? `on its top, its middle ${(edge * 100).toFixed(1)} cm from the outline at the closest` : `never on its top; its middle ${(near * 100).toFixed(1)} cm outside the outline at the closest`} (body radius ${(a.radius * 100).toFixed(1)} cm; ${up.rejected.length} corrections)`);
    assert.deepEqual(up.rejected, [], "the server's validator corrects none of it");
    assert.ok(top.length > 0, `onto the boulder's top (${rock.id}, top ${rock.y1.toFixed(2)}; it ended at y ${up.s.y.toFixed(2)})`);
    assert.ok(edge < 0.03, `walked to the very edge: ${edge.toFixed(3)} m`);
    assert.ok(up.s.y < rock.y1 - 0.2 && up.s.x > rock.x + rock.r, "and stepped off its far side");
});

test("a roe deer is stopped by a boulder taller than its step at the boulder's outline", () => {
    const {rock, ground} = shoreBoulder();
    const fox = abilitiesOf("roe-deer");
    const r = drive("roe-deer", "seashore", {...ground, y: terrain.height(ground.x, ground.z)}, 6, toward(1, 0));
    const gap = solidDistance(rock, r.s.x, r.s.z) - fox.radius;
    console.log(`EDGE roe deer at a ${(rock.y1 - terrain.height(ground.x, ground.z)).toFixed(2)} m boulder: its body ${(gap * 100).toFixed(1)} cm from the outline (${r.rejected.length} corrections)`);
    assert.deepEqual(r.rejected, [], "the server's validator corrects none of it");
    if (rock.y1 - r.s.y > 0.5 * fox.height + 0.05) assert.ok(gap < 0.1 && gap > -0.01, `stopped at the outline: ${gap.toFixed(3)} m`);
});

test("a stone centipede walks down a bank to the drawn waterline", () => {
    // From the island's middle out along rays to the first water: the last dry point and the first wet one, by the sampler.
    let done = 0;
    const gaps: number[] = [];
    const depths: number[] = [];
    let corrections = 0;
    for (let k = 0; k < 64 && done < 6; k++) {
        const th = (k / 64) * Math.PI * 2;
        const dx = Math.cos(th);
        const dz = Math.sin(th);
        let edge: number | null = null;
        for (let d = 60; d < source.half - 2; d += 0.02) {
            if ((sampler.waterDepth?.(dx * d, dz * d) ?? 0) > 0) {
                edge = d;
                break;
            }
        }
        if (edge === null) continue;
        const sx = dx * (edge - 3);
        const sz = dz * (edge - 3);
        // (Open ground: no solid within 4 m of the line, a gentle bank.)
        if (source.solids!.some((o) => solidDistance(o, sx + dx * 2, sz + dz * 2) < 2.5)) continue;
        if (Math.abs(terrain.height(sx, sz) - terrain.height(dx * edge, dz * edge)) > 1) continue;
        const r = drive("stone-centipede", "seashore", {x: sx, y: terrain.height(sx, sz), z: sz}, 140, toward(dx, dz));
        corrections += r.rejected.length;
        const reached = (r.s.x - sx) * dx + (r.s.z - sz) * dz + edge - 3;
        gaps.push(edge - reached);
        depths.push(Math.max(sampler.waterDepth?.(r.s.x, r.s.z) ?? 0, 0));
        done++;
    }
    assert.ok(done >= 3, `banks tried: ${done}`);
    console.log(`EDGE centipede (wades ${(abilitiesOf("stone-centipede").wadeDepth * 100).toFixed(1)} cm) at the water (${corrections} corrections): stopped ${gaps.map((g, k) => `${(g * 100).toFixed(0)} cm short of the drawn waterline (drawn water ${(depths[k] * 100).toFixed(1)} cm deep there)`).join("; ")}`);
    assert.equal(corrections, 0, "the server's validator corrects none of it");
    // At the line, or in the drawn shallows no deeper than it wades (a few centimetres of the 1 m grid's ground).
    for (let k = 0; k < gaps.length; k++) assert.ok(gaps[k] < 0.3 && depths[k] < 0.04, `stop ${k}: ${gaps[k].toFixed(2)} m short, ${depths[k].toFixed(3)} m deep`);
});

test("on a rock's top a body stands at its height; beside it, the ground", () => {
    const {rock} = shoreBoulder();
    const g = terrain.height(rock.x, rock.z);
    assert.equal(standingCell(terrain, rock.x, rock.z, "ground", rock.y1).cell?.onRock, true);
    assert.equal(standingCell(terrain, rock.x, rock.z, "ground", rock.y1).ground, rock.y1);
    assert.equal(standingCell(terrain, rock.x, rock.z, "ground", g).cell?.onRock, undefined, "at the ground's height it is beside it, not on it");
});
