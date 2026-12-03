/**
 * PC-FEEL item 6, live tree crossings (coordinator 70 for the owner: "a monkey, a squirrel and a sloth crossing live with
 * 0 corrections"). The page's live mover and ark-control build the same canopy range round the session's start
 * (`canopy-live.ts`); up in its tree, the arrows alone (no Space) take it to the next tree on its kind's own crossing,
 * and every pose at 10 Hz passes the server's own check (`validatePose` with that range). The drawn places are the
 * range's holds (lane SURFACES' trees in the atlas carry the same lod0 attach points).
 */

import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {liveCanopyRange, liveCanopyWay, sessionRanges, type CanopyRangeSource} from "@/ark-control/canopy-live";
import {rangeCrossesFrom, rangeHoldNear, type CanopyRange, type RangeHop} from "@/ark-scene/positions/canopy-range";
import {TreeIndex, type TreePlace} from "@/ark-control/trees";
import {CELL, WATER_KIND, cellAtPoint, type Terrain, type TerrainCell} from "@/ark-control/terrain";
import {abilitiesOf} from "@/ark-control/species";
import {NO_INPUT, type MoverState} from "@/ark-control/movement";
import {ControlMover, ControlWorld} from "@/ark-scene/control/mover";
import {newMotion, validatePose, type ValidateContext} from "@/ark-control/validate";
import {LiveCrossing} from "@/ark-scene/control/crossing";

const DIR = "src/ark-scene/positions";
const ways = JSON.parse(readFileSync(`${DIR}/canopy-ways.json`, "utf8"));
const source = (key: "v2" | "v3"): CanopyRangeSource => ({world: JSON.parse(readFileSync(`${DIR}/${key === "v3" ? "canopy-graph-v3.json" : "canopy-graph.json"}`, "utf8")).worlds[key], ways});

const base: TerrainCell = {height: 0, slope: 0, depth: 0, water: WATER_KIND.NONE, flags: CELL.WALK, climbTop: 0, zone: "rainforest", area: null, pen: null, surface: 0, floor: 0, canopy: -Infinity} as unknown as TerrainCell;

/** A crossing to another tree over a real gap (1.5 m or more across: not one its walk on the wood would make anyway). */
const gapOf = (r: CanopyRange, h: RangeHop) => r.tree[h.b] !== r.tree[h.a] && Math.hypot(r.x[h.b] - r.x[h.a], r.z[h.b] - r.z[h.a]) >= 1.5;

/** A hold of a range with a crossing on to another tree, from a sweep of the island's woods (the first that has one). */
function startFor(src: CanopyRangeSource, slug: string, onward = false): {range: CanopyRange; hop: RangeHop} | null {
    const D = abilitiesOf(slug).D;
    for (let x = -240; x <= 240; x += 20) {
        for (let z = -240; z <= 240; z += 20) {
            const seed = liveCanopyRange(src, slug, D, {x, z});
            if (!seed) continue;
            for (let a = 0; a < seed.hold.length; a++) {
                if (!rangeCrossesFrom(seed, a).some((h) => gapOf(seed, h))) continue;
                // (The session's own range: built round where it starts, as both sides build it.)
                const range = liveCanopyRange(src, slug, D, {x: seed.x[a], z: seed.z[a]});
                if (!range) continue;
                const at = rangeHoldNear(range, seed.x[a], seed.y[a], seed.z[a], 0.01);
                // (`onward`: one with a crossing on from where it ends, so it is never stranded there.)
                const hop = at >= 0 ? rangeCrossesFrom(range, at).find((h) => gapOf(range, h) && (!onward || onwardFrom(range, h.b, range.tree[at]))) : undefined;
                if (hop) return {range, hop};
            }
        }
    }
    return null;
}

/** A crossing on from hold `b` that does not strand it (to `home`'s tree, or to a hold it can cross on from). */
function onwardFrom(r: CanopyRange, b: number, home: number): RangeHop | undefined {
    return rangeCrossesFrom(r, b).find((h) => r.tree[h.b] === home || rangeCrossesFrom(r, h.b).length > 0);
}

function crossLive(key: "v2" | "v3", slug: string, bare = false) {
    const src = source(key);
    const found = startFor(src, slug, bare);
    assert.ok(found, `${key} ${slug}: a hold with a crossing somewhere on the island`);
    const {range, hop} = found;
    // (`bare`: the next tree has no drawn place in reach (the page's v2 jungle trees, crowns drawn far over the graph's
    // holds): it holds on at the range's hold there.)
    const places: Omit<TreePlace, "id">[] = range.hold.flatMap((_, i) => (bare && range.tree[i] !== range.tree[hop.a] ? [] : [i])).map((i) => ({host: `tree${range.tree[i]}`, x: range.x[i], y: range.y[i], z: range.z[i], nx: 0, ny: 1, nz: 0, r: 0.2, blade: false, tag: "branch" as const}));
    const trees = new TreeIndex(places).canonical();
    const terrain = {island: "wild", half: 400, solids: null, trees, height: () => 0, cell: (x: number, z: number) => cellAtPoint(null, base, x, z, null, trees)} as unknown as Terrain;
    let clock = 0;
    const start = {x: range.x[hop.a], y: range.y[hop.a] + 0.01, z: range.z[hop.a]};
    const m = new ControlMover(ControlWorld.of({wild: {terrain}}), {id: "00000000-0000-4000-8000-0000000000c3", slug, zone: "rainforest", area: null}, {...start, yaw: 0, mode: "climb"}, {selfCheck: true, now: () => clock});
    // (The page's range: round its start, `rangeAt`; the server's the same from `sessionRanges`.)
    const server = sessionRanges(src, true)!({id: "s1", slug, a: abilitiesOf(slug), rangeAt: {x: start.x, z: start.z}});
    const mine = liveCanopyRange(src, slug, abilitiesOf(slug).D, {x: start.x, z: start.z});
    assert.deepEqual(server, mine, "the server builds the very range the page does");
    m.setRange(mine);
    const dx = range.x[hop.b] - range.x[hop.a];
    const dz = range.z[hop.b] - range.z[hop.a];
    const l = Math.hypot(dx, dz) || 1;
    const poses: {x: number; y: number; z: number; mode: string}[] = [];
    let crossed = false;
    let restEnd = Infinity;
    let on: [number, number] = [0, 0];
    for (let i = 0; i < Math.round((hop.seconds + 3) * 60); i++) {
        clock += 1000 / 60;
        // (Bare: pushed till the crossing is over, then let go: it holds on there.)
        const push = !(bare && crossed);
        // (Bare: Space crosses at once, the arrows' way (the arrows alone are the tests above; a long branch walks first).)
        const p = m.step(push ? {...NO_INPUT, dirX: dx / l, dirZ: dz / l, amount: 1, jump: bare && i === 1} : NO_INPUT, 1 / 60);
        if ((p.clip === "idle" || p.clip === "hang") && Math.hypot(p.x - start.x, p.z - start.z) >= l * 0.8) crossed = true;
        poses.push(p);
    }
    // (Bare: still holding on 3 s later, then on across on the arrows.)
    if (bare) {
        for (let i = 0; i < 180; i++) {
            clock += 1000 / 60;
            poses.push(m.step(NO_INPUT, 1 / 60));
        }
        restEnd = poses.length;
        // (On from there on the arrows: the way of a crossing from the hold it holds on at.)
        const next = onwardFrom(range, hop.b, range.tree[hop.a]);
        assert.ok(next, `${key} ${slug}: a crossing on from where it holds on`);
        const ol = Math.hypot(range.x[next.b] - range.x[hop.b], range.z[next.b] - range.z[hop.b]) || 1;
        on = [(range.x[next.b] - range.x[hop.b]) / ol, (range.z[next.b] - range.z[hop.b]) / ol];
        for (let i = 0; i < Math.round((hop.seconds + 3) * 60); i++) {
            clock += 1000 / 60;
            poses.push(m.step({...NO_INPUT, dirX: on[0], dirZ: on[1], amount: 1}, 1 / 60));
        }
    }
    const treesVisited = new Set(poses.map((p) => rangeHoldNear(range, p.x, p.y, p.z, 1.5)).filter((n) => n >= 0).map((n) => range.tree[n]));
    // (Bare: after holding on, it crossed on, off the tree it held on in.)
    const back = poses.slice(restEnd).some((p) => { const n = rangeHoldNear(range, p.x, p.y, p.z, 1.5); return n >= 0 && range.tree[n] !== range.tree[hop.b]; });
    return {poses, treesVisited, corrections: m.corrections, style: hop.style, way: liveCanopyWay(ways, slug)?.name, back};
}

// (The v2 island's sloth range has no gap of 1.5 m or more: its trees touch there, and it crawls across on the wood.)
for (const [label, slug, worlds] of [["a monkey", "tufted-capuchin", ["v3", "v2"]], ["a squirrel", "red-squirrel", ["v3", "v2"]], ["a sloth", "brown-throated-sloth", ["v3"]]] as const) {
    test(`PC-FEEL item 6 live: ${label} (${slug}) crosses to the next tree on the arrows alone, every pose accepted by ark-control's check`, () => {
        for (const key of worlds) {
            const r = crossLive(key, slug);
            assert.ok(r.treesVisited.size >= 2, `${key}: reached another tree (${r.way}, ${r.style})`);
            assert.ok(r.poses.every((p) => p.mode === "climb"), `${key}: never dropped`);
            for (let i = 1; i < r.poses.length; i++) assert.ok(Math.hypot(r.poses[i].x - r.poses[i - 1].x, r.poses[i].z - r.poses[i - 1].z) < 1.2, `${key}: no jump between frames`);
            assert.equal(r.corrections, 0, `${key}: 0 corrections`);
        }
    });
}

// (Found on the page, 2026-12-03: a capuchin's leap ended at a hold with no drawn place; holding on there with "idle",
// the server's check took it for an ordinary climb pose after 1 s and dropped it to the ground.)
for (const [label, slug, key] of [["a monkey", "tufted-capuchin", "v2"], ["a squirrel", "red-squirrel", "v2"], ["a sloth", "brown-throated-sloth", "v3"]] as const) {
    test(`PC-FEEL item 6 live: ${label} (${slug}) holds on where a crossing ends with no drawn place, then crosses on, all accepted`, () => {
        const r = crossLive(key, slug, true);
        assert.ok(r.treesVisited.size >= 2, `${key}: reached another tree (${r.way}, ${r.style})`);
        assert.ok(r.back, `${key}: crossed on from where it held on`);
        assert.ok(r.poses.every((p) => p.mode === "climb"), `${key}: never dropped`);
        assert.equal(r.corrections, 0, `${key}: 0 corrections`);
    });
}

test("PC-FEEL item 6 live: a crossing that would strand it (no drawn wood where it ends, no crossing on) is never taken", () => {
    let tried = 0;
    for (const [key, slug] of [["v2", "tufted-capuchin"], ["v2", "red-squirrel"], ["v3", "brown-throated-sloth"]] as const) {
        const src = source(key);
        const found = startFor(src, slug);
        assert.ok(found);
        const r = found.range;
        const dead = (b: number) => rangeCrossesFrom(r, b).length === 0;
        // (No drawn wood anywhere: every hold with no crossing on strands it.)
        const c = new LiveCrossing(r, () => false);
        for (let a = 0; a < r.hold.length; a++) {
            for (const h of rangeCrossesFrom(r, a)) {
                if (!dead(h.b)) continue;
                tried++;
                c.reset();
                const dx = r.x[h.b] - r.x[a];
                const dz = r.z[h.b] - r.z[a];
                const s = {x: r.x[a], y: r.y[a], z: r.z[a], yaw: 0, pitch: 0, roll: 0, mode: "climb", clip: "hang", speed: 0, t: 1, vy: 0, switchUntil: 0, sprintTokens: 0, paddled: 0, blocked: null, oneWayDrop: false} as MoverState;
                if (c.fromWood(s, {...NO_INPUT, dirX: dx, dirZ: dz, amount: 1, jump: true}, 0, false, 1 / 60, 1)) assert.ok(!dead(c.hop()!.b), `${key} ${slug}: hold ${a} crossed to ${c.hop()!.b}, a dead end`);
            }
        }
    }
    assert.ok(tried > 0, "some crossings end at a dead end");
});

// (Found live, 2026-12-03: the arrows held, a crossing that ended at a hold with no drawn wood went straight on into the
// next; the landing was one frame, the server's poses (10 Hz) missed it and took the next leap as off the first's arc.)
test("PC-FEEL item 6 live: crossings one after another on held arrows, as the server sees them at 10 Hz: none refused", () => {
    let chained = 0;
    for (const [key, slug] of [["v2", "tufted-capuchin"], ["v2", "red-squirrel"], ["v3", "brown-throated-sloth"]] as const) for (let phase = 0; phase < 6; phase++) {
        const src = source(key);
        const found = startFor(src, slug, true);
        assert.ok(found);
        const {range, hop} = found;
        // (Drawn wood only on the first tree: every crossing after it ends at a hold.)
        const places: Omit<TreePlace, "id">[] = range.hold.flatMap((_, i) => (range.tree[i] !== range.tree[hop.a] ? [] : [i])).map((i) => ({host: `tree${range.tree[i]}`, x: range.x[i], y: range.y[i], z: range.z[i], nx: 0, ny: 1, nz: 0, r: 0.2, blade: false, tag: "branch" as const}));
        const trees = new TreeIndex(places).canonical();
        const terrain = {island: "wild", half: 400, solids: null, trees, height: () => 0, cell: (x: number, z: number) => cellAtPoint(null, base, x, z, null, trees)} as unknown as Terrain;
        let clock = 0;
        const start = {x: range.x[hop.a], y: range.y[hop.a] + 0.01, z: range.z[hop.a]};
        const a = abilitiesOf(slug);
        const m = new ControlMover(ControlWorld.of({wild: {terrain}}), {id: "00000000-0000-4000-8000-0000000000c4", slug, zone: "rainforest", area: null}, {...start, yaw: 0, mode: "climb"}, {now: () => clock});
        m.setRange(liveCanopyRange(src, slug, a.D, {x: start.x, z: start.z}));
        const server = newMotion({x: start.x, y: start.y, z: start.z, yaw: 0, pitch: 0, roll: 0, mode: "climb", clip: "idle", speed: 0}, 0);
        const ctx: ValidateContext = {a, facts: {id: "a", slug, zone: "rainforest", area: null, enclosure: null}, terrain, sig: null, range};
        const dx = range.x[hop.b] - range.x[hop.a];
        const dz = range.z[hop.b] - range.z[hop.a];
        const l = Math.hypot(dx, dz) || 1;
        const rejected: string[] = [];
        let crossings = 0;
        let was = "";
        let dir = [dx / l, dz / l];
        let last = m.step(NO_INPUT, 1 / 60);
        for (let i = 0; i < 20 * 60; i++) {
            clock += 1000 / 60;
            // (Held toward a crossing on from the hold it is at, as a player would steer.)
            if (last.clip === "idle" || last.clip === "hang") {
                const n = rangeHoldNear(range, last.x, last.y, last.z, 0.6);
                const on = n >= 0 ? rangeCrossesFrom(range, n).find((h) => rangeCrossesFrom(range, h.b).length > 0) : undefined;
                if (on) {
                    const ol = Math.hypot(range.x[on.b] - range.x[n], range.z[on.b] - range.z[n]) || 1;
                    dir = [(range.x[on.b] - range.x[n]) / ol, (range.z[on.b] - range.z[n]) / ol];
                }
            }
            const p = m.step({...NO_INPUT, dirX: dir[0], dirZ: dir[1], amount: 1, jump: i % 30 === 1}, 1 / 60);
            last = p;
            if (p.clip !== was && (p.clip === "leap" || p.clip === "glide")) crossings++;
            was = p.clip;
            if (i % 6 === phase) {
                const v = validatePose(server, {seq: (i / 6 + 1) & 0xffff, t: clock, x: p.x, y: p.y, z: p.z, yaw: p.yaw, pitch: 0, roll: 0, mode: p.mode, clip: p.clip, speed: p.speed, flags: 0}, clock, ctx);
                if (v.kind === "reject") rejected.push(`${i}:${v.reason}`);
            }
        }
        if (crossings >= 2) chained++;
        assert.deepEqual(rejected, [], `${key} ${slug} (poses from frame ${phase}): ${crossings} crossings`);
    }
    assert.ok(chained >= 1, "some kind crossed on from where a crossing ended");
});

test("PC-FEEL item 6 live (owner 12-03): pushed on at the wood's end where no tree is in reach that way, no crossing and a miss for the HUD's word", () => {
    const src = source("v2");
    const found = startFor(src, "tufted-capuchin");
    assert.ok(found);
    const r = found.range;
    let tried = 0;
    for (let a = 0; a < r.hold.length && tried < 20; a++) {
        const hops = rangeCrossesFrom(r, a);
        // (Pushed straight away from every crossing it has: none is within 60 degrees that way.)
        let dx = 0;
        let dz = 0;
        for (const h of hops) {
            const l = Math.hypot(r.x[h.b] - r.x[a], r.z[h.b] - r.z[a]) || 1;
            dx -= (r.x[h.b] - r.x[a]) / l;
            dz -= (r.z[h.b] - r.z[a]) / l;
        }
        if (!hops.length || Math.hypot(dx, dz) < 0.5) continue;
        const ok = hops.every((h) => ((r.x[h.b] - r.x[a]) * dx + (r.z[h.b] - r.z[a]) * dz) / (Math.hypot(r.x[h.b] - r.x[a], r.z[h.b] - r.z[a]) * Math.hypot(dx, dz) || 1) < 0.5);
        if (!ok) continue;
        tried++;
        const c = new LiveCrossing(r);
        const s = {x: r.x[a], y: r.y[a], z: r.z[a], yaw: 0, pitch: 0, roll: 0, mode: "climb", clip: "hang", speed: 0, t: 5, vy: 0, switchUntil: 0, sprintTokens: 0, paddled: 0, blocked: null, oneWayDrop: false} as MoverState;
        assert.equal(c.fromWood(s, {...NO_INPUT, dirX: dx, dirZ: dz, amount: 1}, 0, true, 1 / 60, 1), false);
        assert.ok(c.takeMiss(), "a miss to say");
        assert.ok(!c.takeMiss(), "said once");
    }
    assert.ok(tried > 0);
});
