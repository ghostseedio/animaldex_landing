import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {TreeIndex, type TreePlace} from "@/ark-control/trees";
import {CELL, WATER_KIND, cellAtPoint, type Terrain, type TerrainCell} from "@/ark-control/terrain";
import {SolidIndex} from "@/ark-control/solids";
import {abilitiesOf} from "@/ark-control/species";
import {NO_INPUT} from "@/ark-control/movement";
import {hopReach, hopTo} from "@/ark-control/branch-hop";
import {liveCanopyWay, type CanopyWays} from "@/ark-control/canopy-live";
import {canopyRange, type CanopyWorld} from "@/ark-scene/positions/canopy-range";
import {ControlMover, ControlWorld} from "@/ark-scene/control/mover";

/**
 * Tree descent stage 2 (the owner via coordinator 70, 2026-12-05): "the marmoset leaps branch to branch in the same
 * tree, up, down, across, within the kind's leap reach; and to the trunk; 'no tree near enough' only when truly no
 * branch is in reach". A crossing went only to another tree: at a limb's end with its own tree's next limb 1.5 m
 * off, a marmoset said "No tree near enough to leap to" and stopped. Now it hops there, every pose through the server's
 * own check (the mover's self check).
 */

const ways = JSON.parse(readFileSync("src/ark-scene/positions/canopy-ways.json", "utf8")) as CanopyWays;
const rangeFor = (slug: string, far = false) => {
    const way = liveCanopyWay(ways, slug)!;
    // (Its tree and one 5.7 m off, past a marmoset's 2.5 m gap: reached on the ground only, never crossed to. `far`: its
    // range's holds are two other trees' only, none within a crossing's start of its limbs.)
    const world: CanopyWorld = far
        ? {trees: [[-4, -4, 0.3, 10, 0], [-4, 4, 0.3, 10, 0]], holds: [[0, -4.4, 5, -4, 12], [0, -3.6, 5, -4, 12], [1, -4.4, 5, 4, 12], [1, -3.6, 5, 4, 12]], ground: [[[1, 0]], [[0, 0]]], walks: [[-4, -4, -4, 4]]}
        : {trees: [[0, 0, 0.3, 10, 0], [-4, -4, 0.3, 10, 0]], holds: [[0, 0.4, 5, 0, 12], [0, 1.2, 5, 0, 12], [1, -4.4, 5, -4, 12], [1, -3.6, 5, -4, 12]], ground: [[[1, 0]], [[0, 0]]], walks: [[0, 0, -4, -4]]};
    return canopyRange(world, way.mode, way.name, way.share, abilitiesOf(slug).D, {x: far ? -4 : 0, z: 0}, way.mode.radius)!;
};

test("its reach in a tree: its way's body lengths (a marmoset 1.6 m, a red squirrel 1.1 m, a grey squirrel 2.1 m), none for a sloth's or an orangutan's way", () => {
    const r = (slug: string) => {
        const way = liveCanopyWay(ways, slug);
        return way ? hopReach({mode: way.name, way: way.mode, length: abilitiesOf(slug).D}) : 0;
    };
    assert.ok(Math.abs(r("common-marmoset") - 1.62) < 0.05, `marmoset ${r("common-marmoset")}`);
    assert.ok(Math.abs(r("american-red-squirrel") - 1.08) < 0.05, `red squirrel ${r("american-red-squirrel")}`);
    assert.ok(Math.abs(r("eastern-gray-squirrel") - 2.07) < 0.05, `grey squirrel ${r("eastern-gray-squirrel")}`);
    assert.equal(r("brown-throated-sloth"), 0);
    assert.equal(r("bornean-orangutan"), 0);
});

/** A trunk at the origin; limb A out east at 5 m (places to 1.3 m out), limb B north of it at 4.6 m, 1.5 m off A's end (past the 1.2 m its walk on the wood crawls over). */
function fixture(withB: boolean): Terrain {
    const places: Omit<TreePlace, "id">[] = [0.9, 1.3].map((x) => ({host: "decor1", x, y: 5, z: 0, nx: 0, ny: 1, nz: 0, r: 0.15, blade: false, tag: "branch" as const}));
    if (withB) for (const x of [1.1, 1.4]) places.push({host: "decor1", x, y: 4.6, z: 1.5, nx: 0, ny: 1, nz: 0, r: 0.15, blade: false, tag: "branch"});
    const trees = new TreeIndex(places).canonical();
    const solids = new SolidIndex([{kind: "trunk", id: "trunk:decor1", y0: 0, y1: 10, gap: 0, shape: "circle", x: 0, z: 0, r: 0.3}]);
    const cell = (x: number, z: number): TerrainCell => {
        const base = {height: 0, slope: 0, depth: 0, water: WATER_KIND.NONE, flags: CELL.WALK, climbTop: 0, zone: "rainforest", area: null, pen: null, surface: 0, floor: 0, canopy: -Infinity} as unknown as TerrainCell;
        return cellAtPoint(solids, base, x, z, null, trees);
    };
    return {island: "wild", half: 60, solids, trees, height: () => 0, cell} as unknown as Terrain;
}

function push(slug: string, withB: boolean, dir: [number, number], seconds = 4) {
    const terrain = fixture(withB);
    let clock = 0;
    const m = new ControlMover(ControlWorld.of({wild: {terrain}}), {id: "00000000-0000-4000-8000-0000000000e1", slug, zone: "rainforest", area: null}, {x: 1.3, y: 5.01, z: 0, yaw: Math.PI / 2, mode: "climb"}, {selfCheck: true, now: () => clock});
    m.setRange(rangeFor(slug));
    let pose = m.pose();
    let hopped = false;
    let highest = -Infinity;
    const words = new Set<string>();
    for (let i = 0; i < seconds * 60; i++) {
        clock += 1000 / 60;
        pose = m.step({...NO_INPUT, dirX: dir[0], dirZ: dir[1], amount: 1}, 1 / 60);
        if (pose.clip === "leap") {
            hopped = true;
            highest = Math.max(highest, pose.y);
        }
        if (m.hurdleWord) words.add(m.hurdleWord);
        if (hopped && pose.clip !== "leap") break;
    }
    return {pose, hopped, highest, words: Array.from(words), corrections: m.corrections};
}

test("a marmoset at a limb's end pushed toward its tree's next limb, 1.5 m off and lower: it hops onto it, accepted all the way", () => {
    const r = push("common-marmoset", true, [0, 1]);
    assert.ok(r.hopped, `hopped (${JSON.stringify(r.words)})`);
    assert.equal(r.pose.mode, "climb");
    assert.ok(Math.abs(r.pose.z - 1.5) < 0.3 && Math.abs(r.pose.y - 4.6) < 0.1, `on limb B: ${r.pose.x.toFixed(2)}, ${r.pose.y.toFixed(2)}, ${r.pose.z.toFixed(2)}`);
    assert.ok(r.highest < 5.4, `a low arc (top ${r.highest.toFixed(2)})`);
    assert.equal(r.corrections, 0);
});

test("no branch of its tree in reach that way, and no tree: it stops and says so", () => {
    const r = push("common-marmoset", false, [0, 1], 2);
    assert.equal(r.hopped, false);
    assert.ok(r.words.some((w) => /No tree near enough/.test(w)), JSON.stringify(r.words));
    assert.equal(r.corrections, 0);
});

test("the hop's choice: along the way it is pushed, never through its own trunk, nothing past its reach", () => {
    const way = {mode: "run", way: {style: "run", gap: 5, gapPerLength: 7, speed: 2.4}, length: 0.23};
    const places = [{host: "t", x: 1, y: 5, z: 0}, {host: "t", x: -1, y: 5, z: 0}, {host: "t", x: 1, y: 5, z: 2.5}];
    // (West of it, across its trunk: the way through the trunk is not clear.)
    const blocked = (a: number[], b: number[]) => !(a[0] > 0 && b[0] < 0);
    assert.equal(hopTo(way, places, 1, 5, 0.01, -1, 0, 0, blocked), null, "never through its trunk");
    assert.equal(hopTo(way, places, 1, 5, 0.01, 0, 1), null, "2.5 m: past a marmoset's 1.6 m");
    assert.equal(hopTo(way, [...places, {host: "other", x: 1, y: 5, z: 1}], 1, 5, 0.01, 0, 1), null, "another tree's place is a crossing's, not a hop's");
});

for (const far of [false, true]) test(`practice: the same hop from the same limb's end onto its tree's next limb, no refusal${far ? " (no hold of its range near: the page's case, a range built round another tree)" : ""}`, async () => {
    const {PracticeRoom} = await import("@/ark-practice/room");
    const terrain = fixture(true);
    const trees = (terrain as unknown as {trees: TreeIndex}).trees;
    const range = rangeFor("common-marmoset", far);
    assert.ok(range, "a range");
    const room = new PracticeRoom({animal: {id: "00000000-0000-4000-8000-0000000000e2", slug: "common-marmoset", zone: "rainforest", area: null}, start: {x: 1.3, z: 0, yaw: Math.PI / 2, y: 5.01}, terrain, now: 0, canopy: (x, z, r) => trees.near(x, z, r).slice(), range});
    let t = 0;
    let f = room.step(NO_INPUT, 1 / 60, (t += 1000 / 60));
    assert.equal(f.mode, "climb", "on limb A");
    let hopped = false;
    for (let i = 0; i < 60 * 4; i++) {
        f = room.step({...NO_INPUT, dirZ: 1, amount: 1}, 1 / 60, (t += 1000 / 60));
        if (f.clip === "leap") hopped = true;
        if (hopped && f.clip !== "leap") break;
    }
    assert.ok(hopped, "hopped");
    assert.ok(Math.abs(f.z - 1.5) < 0.3 && Math.abs(f.y - 4.6) < 0.1, `on limb B: ${f.x.toFixed(2)}, ${f.y.toFixed(2)}, ${f.z.toFixed(2)}`);
    assert.equal(f.corrections, 0);
});
