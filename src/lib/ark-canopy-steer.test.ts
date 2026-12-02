// Lane ARBOREAL steering: up in a tree with its canopy range (the server's switch on), Space crosses to the next tree the
// way it is pushed (a siamang swings, a langur leaps, a sugar glider glides), and the live validator accepts the very same
// crossings, and only those: never faster than the crossing's time, never off its arc, never one its kind doesn't have.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {canopyRange, rangeCrossAt, rangeCrossesFrom, rangeCrossFit, rangeCrossTo, rangeGap, rangeHoldNear, STYLES, type CanopyMode, type CanopyRange, type CanopyWorld, type RangeHop} from "@/ark-scene/positions/canopy-range";
import {abilitiesOf} from "@/ark-control/species";
import {newMotion, validatePose, CROSS_START_M, type Motion, type ValidateContext} from "@/ark-control/validate";
import type {PoseMessage} from "@/ark-control/protocol";
import {NO_INPUT, type ControlInput} from "@/ark-control/movement";
import {PracticeRoom, type PracticeFrame} from "@/ark-practice/room";
import type {CanopyPoint} from "@/ark-practice/canopy-walk";
import {GridTerrain} from "@/lib/ark-control-fixtures";
import type {Terrain, TerrainCell} from "@/ark-control/terrain";

const DIR = "src/ark-scene/positions";
const graph = JSON.parse(readFileSync(`${DIR}/canopy-graph.json`, "utf8")) as {worlds: {v2: CanopyWorld & {ids: string[]}}};
const ways = JSON.parse(readFileSync(`${DIR}/canopy-ways.json`, "utf8")) as {modes: Record<string, CanopyMode & {radius: number}>; species: Record<string, [string, number, number]>};

/** Real homes of the real Ark's tree-dwellers on the v2 wild island (as `ark-canopy-range.test.ts`). */
const KINDS: Array<[string, number, number, number, string]> = [
    ["siamang", -160.4, 56.9, 0.89, "swing"],
    ["tufted-gray-langur", -101.9, 112.6, 0.6, "leap"],
    ["sugar-glider", 17.4, -4.4, 0.17, "glide"]
];

function build(slug: string, x: number, z: number, length: number): CanopyRange {
    const row = ways.species[slug];
    const mode = ways.modes[row[0]];
    const range = canopyRange(graph.worlds.v2, mode, row[0], row[1], length, {x, z}, mode.radius);
    assert.ok(range, slug);
    return range;
}

/** The range moved so its home is at (hx, hz) (inside the test terrain's square): the crossings don't change. */
function moved(range: CanopyRange, from: {x: number; z: number}, hx: number, hz: number): CanopyRange {
    return {...range, x: range.x.map((v) => v - from.x + hx), z: range.z.map((v) => v - from.z + hz)};
}

/** A node with a crossing of `style` (the longest such: the hardest to fake). */
function crossingOf(range: CanopyRange, style: string): RangeHop {
    let best: RangeHop | null = null;
    for (let a = 0; a < range.hold.length; a++) {
        for (const h of rangeCrossesFrom(range, a)) {
            if (h.style !== style) continue;
            if (!best || Math.hypot(range.x[h.b] - range.x[h.a], range.z[h.b] - range.z[h.a]) > Math.hypot(range.x[best.b] - range.x[best.a], range.z[best.b] - range.z[best.a])) best = h;
        }
    }
    assert.ok(best, `a ${style} crossing`);
    return best;
}

test("ARBOREAL steering: pushed toward the next tree, Space takes its kind's own crossing that way, within its gap, on the shared arc", () => {
    for (const [slug, x, z, length, style] of KINDS) {
        const range = build(slug, x, z, length);
        const mode = ways.modes[ways.species[slug][0]];
        const gap = rangeGap(mode, length);
        let crossings = 0;
        for (let a = 0; a < range.hold.length; a++) {
            for (const h of rangeCrossesFrom(range, a)) {
                assert.notEqual(range.tree[h.b], range.tree[h.a], "to another tree");
                assert.ok(h.style !== "ground" && h.style !== "climb");
                const flat = Math.hypot(range.x[h.b] - range.x[h.a], range.z[h.b] - range.z[h.a]);
                if (h.style !== "glide") assert.ok(flat <= gap + 0.01, `${slug}: ${flat.toFixed(2)} m within its gap ${gap}`);
                // Pushed straight at it: a crossing that way (this one, or one as well along and nearer).
                if (flat < 0.3) continue;
                const got = rangeCrossTo(range, a, range.x[h.b] - range.x[h.a], range.z[h.b] - range.z[h.a]);
                assert.ok(got, `${slug}: pushed at a tree it can cross to`);
                const cos = ((range.x[got.b] - range.x[a]) * (range.x[h.b] - range.x[a]) + (range.z[got.b] - range.z[a]) * (range.z[h.b] - range.z[a])) / (Math.hypot(range.x[got.b] - range.x[a], range.z[got.b] - range.z[a]) * flat);
                assert.ok(cos >= 0.5, "never more than 60° off the push");
                // The arc: from where it set off to the hold it lands on.
                const from = [range.x[a] + 0.4, range.y[a] - 0.2, range.z[a] - 0.3];
                assert.deepEqual(rangeCrossAt(range, got, 0, from).map((v) => +v.toFixed(6)), from.map((v) => +v.toFixed(6)));
                const end = rangeCrossAt(range, got, 1, from);
                assert.ok(Math.abs(end[0] - range.x[got.b]) < 1e-9 && Math.abs(end[2] - range.z[got.b]) < 1e-9);
                crossings++;
            }
        }
        assert.ok(crossings > 5, `${slug}: crossings to steer (${crossings})`);
        assert.ok(crossingOf(range, style), `${slug} ${style}s`);
        // Pushed away from every tree it has: no crossing (Space lets go, as before).
        const a = range.roost;
        const away = rangeCrossesFrom(range, a);
        if (away.length) {
            const mx = away.reduce((s, h) => s + range.x[h.b] - range.x[a], 0);
            const mz = away.reduce((s, h) => s + range.z[h.b] - range.z[a], 0);
            const back = rangeCrossTo(range, a, -mx, -mz);
            if (back) assert.ok((range.x[back.b] - range.x[a]) * -mx + (range.z[back.b] - range.z[a]) * -mz > 0);
        }
    }
    assert.deepEqual(STYLES.slice(0, 3), ["swing", "leap", "cling"]);
});

const T0 = 1_000_000;

function ctx(slug: string, range: CanopyRange): ValidateContext {
    return {a: abilitiesOf(slug), facts: {id: "a", slug, zone: "rainforest", area: null, enclosure: null}, terrain: new OpenTerrain(), sig: null, range};
}

/** Open ground everywhere (the test square's grassland, repeated): the validator's and the room's cells under the trees. */
class OpenTerrain implements Terrain {
    readonly island = "wild" as const;
    readonly half = 10_000;
    private readonly grid = new GridTerrain();
    cell(x: number, z: number): TerrainCell | null {
        return this.grid.cell(-10 + (((x % 10) + 10) % 10), -30 + (((z % 10) + 10) % 10));
    }
    height(): number {
        return 0.5;
    }
}

/** The crossing as the room sends it: a climb pose with its clip every 100 ms along the arc at `pace` × its time. */
function sendCrossing(m: Motion, c: ValidateContext, range: CanopyRange, h: RangeHop, pace: number, offset: number[] = [0, 0, 0]): string[] {
    const from = [m.last.x, m.last.y, m.last.z];
    const clip = PracticeRoom.crossClip(h.style);
    const out: string[] = [];
    let t = m.last.t;
    let seq = m.last.seq;
    for (let u = 0; u < 1; ) {
        t += 100;
        u = Math.min(1, u + (0.1 / h.seconds) * pace);
        const p = rangeCrossAt(range, h, u, from);
        seq = (seq + 1) & 0xffff;
        const msg: PoseMessage = {seq, t, x: p[0] + offset[0], y: p[1] + offset[1], z: p[2] + offset[2], yaw: 0, pitch: 0, roll: 0, mode: "climb", clip, speed: 0, flags: 0};
        out.push(validatePose(m, msg, t, c).kind);
        if (out[out.length - 1] !== "accept") break;
    }
    return out;
}

test("ARBOREAL steering: the live validator accepts a swing, a leap and a glide on its kind's own crossing, and refuses a faster one, one off the arc and one its kind doesn't have", () => {
    for (const [slug, x, z, length, style] of KINDS) {
        const range = build(slug, x, z, length);
        const c = ctx(slug, range);
        const h = crossingOf(range, style);
        const dip = style === "swing" ? range.reach : 0;
        const at = {x: range.x[h.a] + 0.3, y: range.y[h.a] - dip, z: range.z[h.a] - 0.2, yaw: 0, pitch: 0, roll: 0, mode: "climb" as const, clip: "idle" as const, speed: 0};
        // At its own time: every pose accepted, and it ends at the far tree's hold.
        const m = newMotion(at, T0);
        const ok = sendCrossing(m, c, range, h, 1);
        assert.ok(ok.length > 3 && ok.every((k) => k === "accept"), `${slug} ${style}: ${ok.join(",")}`);
        assert.ok(Math.hypot(m.last.x - range.x[h.b], m.last.z - range.z[h.b]) < 0.01, "landed on its hold");
        // Then it takes hold of the tree's drawn place there (the room's canopy walk), a hand's reach away.
        const land = validatePose(m, {seq: m.last.seq + 1, t: m.last.t + 100, x: m.last.x + 0.3, y: m.last.y + 0.2, z: m.last.z, yaw: 0, pitch: 0, roll: 0, mode: "climb", clip: "idle", speed: 0, flags: 0}, m.last.t + 100, c);
        assert.equal(land.kind, "accept", `${slug}: takes hold where it landed`);
        // Twice as fast as its crossing: refused.
        assert.ok(sendCrossing(newMotion(at, T0), c, range, h, 2.2).includes("reject"), `${slug}: too fast`);
        // A metre off its arc: refused.
        assert.deepEqual(sendCrossing(newMotion(at, T0), c, range, h, 1, [0, 1.2, 0]).slice(-1), ["reject"], `${slug}: off the arc`);
        // From nowhere near one of its holds (out on a limb 3 m off): refused.
        const far = {...at, x: at.x + CROSS_START_M + 1.5};
        assert.deepEqual(sendCrossing(newMotion(far, T0), c, range, h, 1).slice(-1), ["reject"], `${slug}: not from a hold`);
        // Without the switch (no range), a crossing's clip up a tree is the usual climb check: a 5 m swing in 0.1 s is refused.
        const off = {...c, range: null};
        const mo = newMotion(at, T0);
        const far5 = rangeCrossAt(range, h, 0.5, [at.x, at.y, at.z]);
        if (Math.hypot(far5[0] - at.x, far5[2] - at.z) > 1.5) assert.equal(validatePose(mo, {seq: 1, t: T0 + 100, x: far5[0], y: far5[1], z: far5[2], yaw: 0, pitch: 0, roll: 0, mode: "climb", clip: PracticeRoom.crossClip(style), speed: 0, flags: 0}, T0 + 100, off).kind, "reject");
    }
    // A crossing the siamang's kind doesn't have: a leap to a tree 15 m off (beyond its 8 m gap) fits none of its arcs.
    const range = build("siamang", -160.4, 56.9, 0.89);
    const a = range.roost;
    const fake: RangeHop = {a, b: a, style: "leap", start: 0, seconds: 2, rise: 1, walk: -1, back: false};
    const fx = {...range, x: [...range.x, range.x[a] + 15], y: [...range.y, range.y[a]], z: [...range.z, range.z[a]]};
    const to = fx.x.length - 1;
    const m = newMotion({x: range.x[a], y: range.y[a] - range.reach, z: range.z[a], yaw: 0, pitch: 0, roll: 0, mode: "climb", clip: "idle", speed: 0}, T0);
    const kinds = sendCrossing(m, ctx("siamang", range), fx, {...fake, b: to}, 1);
    assert.equal(kinds[kinds.length - 1], "reject", "no such crossing");
    assert.equal(rangeHoldNear(range, range.x[a], range.y[a] - range.reach, range.z[a], 0.01), a, "a swinger's body hangs below its hold");
    assert.equal(rangeCrossFit(range, crossingOf(range, "swing"), 1e6, 0, 0, 1), -1);
});

test("ARBOREAL steering in practice: a siamang up in its tree swings to the next one on Space, on the validator's arc, with no corrections, and holds on there", () => {
    const real = build("siamang", -160.4, 56.9, 0.89);
    const range = moved(real, {x: -160.4, z: 56.9}, -20, 0);
    const h = crossingOf(range, "swing");
    // (The tree's drawn places: a branch at each of its holds, where the hand takes hold.)
    const pts: CanopyPoint[] = range.hold.map((_, i) => ({id: `branch:tree${range.tree[i]}:${i}`, host: `tree${range.tree[i]}`, x: range.x[i], y: range.y[i], z: range.z[i], nx: 0, ny: 1, nz: 0, r: 0.2, blade: false}));
    const SIAMANG = {id: "00000000-0000-4000-8000-0000000000c1", slug: "siamang", zone: "rainforest" as const, area: null};
    const lines: string[] = [];
    const room = new PracticeRoom({
        animal: SIAMANG,
        start: {x: range.x[h.a], z: range.z[h.a], yaw: 0, y: range.y[h.a] + 0.01},
        terrain: new OpenTerrain(),
        now: 0,
        log: (l) => lines.push(l),
        canopy: (x, z, r) => pts.filter((p) => Math.hypot(p.x - x, p.z - z) <= r),
        range
    });
    let t = 0;
    const run = (input: ControlInput, s: number) => {
        const out: PracticeFrame[] = [];
        for (let i = 0; i < Math.round(s * 60); i++) out.push(room.step(input, 1 / 60, (t += 1000 / 60)));
        return out;
    };
    const first = run(NO_INPUT, 0.1);
    assert.equal(first[first.length - 1].mode, "climb", "up in its tree");
    const dir = {dirX: range.x[h.b] - range.x[h.a], dirZ: range.z[h.b] - range.z[h.a]};
    const go = run({...NO_INPUT, ...dir, amount: 1, jump: true}, 1 / 60);
    const frames = [...go, ...run(NO_INPUT, h.seconds + 0.5)];
    assert.ok(lines.some((l) => l.includes("swing to the next tree")), lines.join("\n"));
    assert.equal(frames[1].clip, "hang", "a swinger hangs from its arms");
    const end = frames[frames.length - 1];
    assert.equal(end.mode, "climb", "holds on in the next tree");
    const landed = rangeHoldNear(range, end.x, end.y, end.z, 1.5);
    assert.ok(landed >= 0 && range.tree[landed] !== range.tree[h.a], "on another tree");
    for (let i = 1; i < frames.length; i++) assert.ok(Math.hypot(frames[i].x - frames[i - 1].x, frames[i].z - frames[i - 1].z) < 1.2, "no jumps between frames");
    assert.equal(end.corrections, 0, "the validator accepted every pose of it");
    // Pushed away from every tree with Space: no crossing that way; Space lets go (as before the switch).
    const off = new PracticeRoom({animal: SIAMANG, start: {x: range.x[h.a], z: range.z[h.a], yaw: 0, y: range.y[h.a] + 0.01}, terrain: new OpenTerrain(), now: 0, canopy: (x, z, r) => pts.filter((p) => Math.hypot(p.x - x, p.z - z) <= r), range: null});
    off.step(NO_INPUT, 1 / 60, 16);
    assert.notEqual(off.step({...NO_INPUT, ...dir, amount: 1, jump: true}, 1 / 60, 32).clip, "hang", "switch off: no swing");
});

test("PC-FEEL item 4: up in its tree, the arrows alone take a siamang tree to tree (no Space), on the validator's arc, with no corrections", () => {
    const real = build("siamang", -160.4, 56.9, 0.89);
    const range = moved(real, {x: -160.4, z: 56.9}, -20, 0);
    const h = crossingOf(range, "swing");
    const pts: CanopyPoint[] = range.hold.map((_, i) => ({id: `branch:tree${range.tree[i]}:${i}`, host: `tree${range.tree[i]}`, x: range.x[i], y: range.y[i], z: range.z[i], nx: 0, ny: 1, nz: 0, r: 0.2, blade: false}));
    const lines: string[] = [];
    const room = new PracticeRoom({
        animal: {id: "00000000-0000-4000-8000-0000000000c2", slug: "siamang", zone: "rainforest", area: null},
        start: {x: range.x[h.a], z: range.z[h.a], yaw: 0, y: range.y[h.a] + 0.01},
        terrain: new OpenTerrain(),
        now: 0,
        log: (l) => lines.push(l),
        canopy: (x, z, r) => pts.filter((p) => Math.hypot(p.x - x, p.z - z) <= r),
        range
    });
    let t = 0;
    const frames: PracticeFrame[] = [];
    const dir = {dirX: range.x[h.b] - range.x[h.a], dirZ: range.z[h.b] - range.z[h.a]};
    const l = Math.hypot(dir.dirX, dir.dirZ);
    for (let i = 0; i < Math.round((h.seconds + 2) * 60); i++) frames.push(room.step({...NO_INPUT, dirX: dir.dirX / l, dirZ: dir.dirZ / l, amount: 1}, 1 / 60, (t += 1000 / 60)));
    assert.ok(lines.some((x) => x.includes("swing to the next tree")), lines.join("\n"));
    const trees = new Set(frames.map((f) => rangeHoldNear(range, f.x, f.y, f.z, 1.5)).filter((n) => n >= 0).map((n) => range.tree[n]));
    assert.ok(trees.size >= 2, "reached another tree");
    assert.ok(frames.every((f) => f.mode === "climb"), "never dropped");
    for (let i = 1; i < frames.length; i++) assert.ok(Math.hypot(frames[i].x - frames[i - 1].x, frames[i].z - frames[i - 1].z) < 1.2, "no jumps between frames");
    assert.equal(frames[frames.length - 1].corrections, 0, "the validator accepted every pose of it");
});
