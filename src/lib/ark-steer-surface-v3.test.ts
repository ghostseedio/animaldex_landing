import "@/lib/ark-world-v3-first";
import assert from "node:assert/strict";
import test, {before} from "node:test";
import {LazyTerrain, standingCell, type CellSource} from "@/ark-control/terrain";
import {openIsland} from "@/ark-control/islands";
import {abilitiesOf} from "@/ark-control/species";
import {NO_INPUT, startMover, stepMover, type ControlInput, type MoverState} from "@/ark-control/movement";
import {newMotion, validatePose} from "@/ark-control/validate";
import {solidDistance, type Solid} from "@/ark-control/solids";
import {rockStepUp, type AnimalFacts} from "@/ark-control/rules";
import type {ArkZone} from "@/ark-scene/types";
import {worldSampler, type ArkWorldSampler} from "@/ark-scene/world-sampler";
import {setSeaLevelSource} from "@/ark-control/sea-level";

// (The sea at its mean, as the drawn waterline here is measured at: at the wall clock's high water (+0.2 to +0.35 m) the centipede
// stops short of the moved waterline ("1.32 m short, 0.000 m deep"), on main some hours of the day. PC-FEEL for coordinator 70, 12-06;
// the tide's own cases: ark-sea-tide, ark-tide-shore.)
setSeaLevelSource(() => 0);

/**
 * The precise surface (the owner, 2026-12-02: "we need better rock collision and angled ground / e.g. banks or slopes, i
 * need accurate as much as possible so i can walk on the very edge"), on the v3 wild island's real cells and solids, by
 * the core the page and the live server share (the mover, every pose through the server's validator at 10 Hz):
 * - a rock is its drawn triangles (`source.rocks`): a small animal climbs onto a shore boulder, walks its top to the very edge, and steps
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

/**
 * A shore boulder as drawn (lane SURFACES, c673b023: the wild's rocks are their drawn triangles, `source.rocks`, and a
 * rock's circle is no longer its surface): along a line from open dry ground west of it, where its drawn top starts
 * (`x0`), how high it is just past there (`rise`, over the ground) and at its highest (`peak`), and where it ends (`x1`).
 */
type Circle = Extract<Solid, {shape: "circle"}>;
type Boulder = {rock: Circle; ground: {x: number; z: number}; x0: number; x1: number; rise: number; peak: number};
function boulders(): Boulder[] {
    const rocks = source.rocks!;
    const out: Boulder[] = [];
    for (const rock of source.solids!) {
        if (rock.kind !== "rock" || rock.shape !== "circle" || !rock.id.startsWith("rock:decor") || rock.r < 0.4) continue;
        if (!rocks.top(rock.x, rock.z)) continue;
        const wet = [[3, 0], [-3, 0], [0, 3], [0, -3]].some(([dx, dz]) => (terrain.cell(rock.x + dx, rock.z + dz)?.depth ?? 0) > 0);
        const start = {x: rock.x - rock.r - 1.5, z: rock.z};
        // (Well inside the island: at its edge a walk is clamped, not stopped by the rock.)
        if (Math.max(Math.abs(start.x), Math.abs(start.z), Math.abs(rock.x + 10)) > source.half - 5) continue;
        const c = terrain.cell(start.x, start.z);
        if (!wet || !c || c.depth > 0 || rocks.top(start.x, start.z)) continue;
        if (source.solids!.some((o) => o !== rock && solidDistance(o, start.x, start.z) < 1.6 && o.y1 > terrain.height(start.x, start.z) + 0.05)) continue;
        const on = (x: number) => (rocks.top(x, start.z)?.y ?? -Infinity) > terrain.height(x, start.z) + 0.02;
        let x0 = NaN;
        for (let x = start.x; x < rock.x + rock.r; x += 0.01) {
            if (on(x)) {
                x0 = x;
                break;
            }
        }
        if (!Number.isFinite(x0)) continue;
        // (A gentle approach: ground no steeper than 1 in 4 up to it, so a walk is stopped by the rock, not the slope.)
        let gentle = true;
        for (let x = start.x; x < x0 - 0.1 && gentle; x += 0.1) gentle = Math.abs(terrain.height(x + 0.1, start.z) - terrain.height(x, start.z)) < 0.025;
        if (!gentle) continue;
        let x1 = x0;
        let peak = 0;
        for (let x = x0; on(x) && x < x0 + 8; x += 0.01) {
            x1 = x;
            peak = Math.max(peak, rocks.top(x, start.z)!.y - terrain.height(x, start.z));
        }
        // (Open dry ground past its far side, where the walk steps off.)
        const past = terrain.cell(x1 + 0.5, start.z);
        if (x1 >= x0 + 7.9 || !past || past.depth > 0) continue;
        const rise = rocks.top(x0 + 0.05, start.z)!.y - terrain.height(x0, start.z);
        out.push({rock, ground: start, x0, x1, rise, peak});
    }
    return out;
}

test("a mangrove crab climbs onto a shore boulder, walks its drawn top to the very edge and steps off; never corrected", () => {
    const a = abilitiesOf("mangrove-crab");
    // (A boulder standing 0.4–1.4 m out of its ground: a crab climbs onto it, `rockStepUp`.)
    const b = boulders().find((o) => o.peak > 0.4 && o.peak < 1.4);
    assert.ok(b, "a shore boulder");
    const rocks = source.rocks!;
    // (At its measured pace, `climb-speeds.json` and lane PC-FEEL's arthropod paces: about 5 cm a second on the flat and
    // a face's few centimetres a step up it, so the walk is given two minutes.)
    const up = drive("mangrove-crab", "seashore", {...b.ground, y: terrain.height(b.ground.x, b.ground.z)}, 120, toward(1, 0));
    const onTop = (s: MoverState) => {
        const t = rocks.top(s.x, s.z, s.y + 0.02, s.y - 0.02);
        return t !== null && t.y > terrain.height(s.x, s.z) + 0.02;
    };
    const top = up.trace.filter(onTop);
    // Its last pose on the drawn top before it stepped off the far side: how far short of the top's end its middle was.
    const edge = top.length ? b.x1 - Math.max(...top.map((s) => s.x)) : NaN;
    console.log(`EDGE crab at a ${b.peak.toFixed(2)} m shore boulder (${b.rock.id}): ${top.length ? `on its drawn top, its middle ${(edge * 100).toFixed(1)} cm from the top's end at the closest` : "never on its top"} (body radius ${(a.radius * 100).toFixed(1)} cm; ${up.rejected.length} corrections)`);
    assert.deepEqual(up.rejected, [], "the server's validator corrects none of it");
    assert.ok(top.length > 0, `onto the boulder's drawn top (${b.rock.id}; it ended at y ${up.s.y.toFixed(2)})`);
    assert.ok(Math.abs(edge) < 0.03, `walked to the very edge: ${edge.toFixed(3)} m`);
    assert.ok(up.s.x > b.x1 && Math.abs(up.s.y - terrain.height(up.s.x, up.s.z)) < 0.02, `and stepped off its far side onto the ground (at x ${up.s.x.toFixed(2)}, y ${up.s.y.toFixed(2)})`);
});

test("a roe deer is stopped by a boulder whose drawn side is taller than its step, at the drawn rock", () => {
    const deer = abilitiesOf("roe-deer");
    // (A side rising more than its step (`rockStepUp`: half its height) at once.)
    const b = boulders().find((o) => o.rise > 0.5 * deer.height + 0.1);
    assert.ok(b, "a steep boulder");
    const r = drive("roe-deer", "seashore", {...b.ground, y: terrain.height(b.ground.x, b.ground.z)}, 6, toward(1, 0));
    // (Its body's gap to the nearest drawn rock it can't step onto, round it, every centimetre: a rock's skirt no higher than
    // its step under its feet is its floor, `pathVerdict`, the rest a wall.)
    const step = rockStepUp(deer);
    let gap = Infinity;
    for (let dx = -1; dx <= 1; dx += 0.01)
        for (let dz = -1; dz <= 1; dz += 0.01) {
            const x = r.s.x + dx;
            const z = r.s.z + dz;
            let hit = false;
            source.rocks!.spans(x, z, (_id, lo, hi) => (hit ||= hi > r.s.y + step && lo < r.s.y + deer.height), terrain.height(x, z));
            if (hit) gap = Math.min(gap, Math.hypot(dx, dz) - deer.radius);
        }
    console.log(`EDGE roe deer at a boulder rising ${b.rise.toFixed(2)} m at its side (${b.rock.id}): its body ${(gap * 100).toFixed(1)} cm from the drawn rock (${r.rejected.length} corrections)`);
    assert.deepEqual(r.rejected, [], "the server's validator corrects none of it");
    assert.ok(r.s.x < b.x0 && gap < 0.1 && gap > -0.01, `stopped at the drawn rock: ${gap.toFixed(3)} m, at x ${r.s.x.toFixed(2)} (its side at ${b.x0.toFixed(2)})`);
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

test("on a rock's top a body stands at its drawn height; beside it, the ground", () => {
    const {rock} = boulders()[0];
    const g = terrain.height(rock.x, rock.z);
    const top = source.rocks!.top(rock.x, rock.z)!.y;
    assert.ok(top > g + 0.2, `a boulder's top over the ground: ${top} vs ${g}`);
    assert.equal(standingCell(terrain, rock.x, rock.z, "ground", top).cell?.onRock, true);
    assert.equal(standingCell(terrain, rock.x, rock.z, "ground", top).ground, top);
    assert.equal(standingCell(terrain, rock.x, rock.z, "ground", g).cell?.onRock, undefined, "at the ground's height it is beside it, not on it");
});
