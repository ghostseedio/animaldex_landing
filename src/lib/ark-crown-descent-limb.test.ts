import assert from "node:assert/strict";
import test from "node:test";
import {TreeIndex, type TreePlace} from "@/ark-control/trees";
import {CELL, WATER_KIND, cellAtPoint, type Terrain, type TerrainCell} from "@/ark-control/terrain";
import {SolidIndex} from "@/ark-control/solids";
import {abilitiesOf} from "@/ark-control/species";
import {NO_INPUT} from "@/ark-control/movement";
import {CLIMB_LEAP_DROP_M, trunkJumpOf} from "@/ark-control/crown-descent";
import {newMotion, validatePose, type ValidateContext} from "@/ark-control/validate";
import {ControlMover, ControlWorld} from "@/ark-scene/control/mover";
import {setSeaLevelSource} from "@/ark-control/sea-level";

// (The sea at its mean, as these fixtures were made for: at the wall clock's high water (+0.2 to +0.35 m) the tree's foot at 0 m stands
// in the sea and the squirrel and the macaque come down into it, paddling,
// on main some hours of the day. PC-FEEL for coordinator 70, 12-06; the tide's own cases: ark-sea-tide, ark-tide-shore.)
setSeaLevelSource(() => 0);

/**
 * The way down from a branch (the owner, 2026-12-05, S or Down on a branch: "walk back along the branch to the trunk,
 * then down; jump the last 1–2 m near the ground"). A limb rising outward from its trunk (the drawn wild limbs rise 0.54
 * m per metre out, median, `limb-rise.ts`): before, a climber crawled to the trunk straight across at its height, in the
 * air over the limb, and climbed down the bark all the way to its foot. Now: in along the limb at its slope, down the
 * bark, and off with a jump from a metre or two up; every pose through the server's own check (the mover's self check).
 */

/**
 * A trunk at the origin, 0.3 m in radius, 10 m tall; a limb out east from it at 4 m, rising 0.5 m per metre, its drawn
 * places only out at its end (as on most drawn wild limbs: 85 % of their places have no chain of the tree's places back
 * to the bark within a crawl's reach, so the walk on the wood ends out there).
 */
const RISE = 0.5;
const limbY = (x: number) => 4 + RISE * (x - 0.4);
function fixture(): Terrain {
    const n = Math.hypot(-RISE, 1);
    const places: Omit<TreePlace, "id">[] = [2.2, 2.6].map((x) => ({host: "decor1", x, y: limbY(x), z: 0, nx: -RISE / n, ny: 1 / n, nz: 0, r: 0.15, blade: false, tag: "branch" as const}));
    const trees = new TreeIndex(places).canonical();
    const solids = new SolidIndex([{kind: "trunk", id: "trunk:decor1", y0: 0, y1: 10, gap: 0, shape: "circle", x: 0, z: 0, r: 0.3}]);
    const cell = (x: number, z: number): TerrainCell => {
        const climb = Math.hypot(x, z) < 4;
        const base = {height: 0, slope: 0, depth: 0, water: WATER_KIND.NONE, flags: CELL.WALK | (climb ? CELL.CLIMB : 0), climbTop: climb ? 9.5 : 0, zone: "woodland", area: null, pen: null, surface: 0, floor: 0, canopy: -Infinity} as unknown as TerrainCell;
        return cellAtPoint(solids, base, x, z, null, trees);
    };
    return {island: "wild", half: 60, solids, trees, height: () => 0, cell} as unknown as Terrain;
}

function down(slug: string) {
    const terrain = fixture();
    let clock = 0;
    const start = {x: 2.6, y: limbY(2.6) + 0.01, z: 0};
    const m = new ControlMover(ControlWorld.of({wild: {terrain}}), {id: "00000000-0000-4000-8000-0000000000d1", slug, zone: "woodland", area: null}, {...start, yaw: Math.PI / 2, mode: "climb"}, {selfCheck: true, now: () => clock});
    const poses: Array<{x: number; y: number; z: number; mode: string; clip: string}> = [];
    let p = m.pose();
    for (let i = 0; i < 60 * 60 && !(p.mode === "ground" && p.clip !== "leap" && i > 30); i++) {
        clock += 1000 / 60;
        // (Back: west, against the way it faces out along the limb.)
        p = m.step({...NO_INPUT, dirX: -1, amount: 1}, 1 / 60);
        poses.push(p);
    }
    return {poses, last: p, corrections: m.corrections};
}

for (const slug of ["eastern-gray-squirrel", "northern-pig-tailed-macaque"]) {
    test(`${slug}: back on a rising limb goes in along it to the trunk (never in the air over it), down the bark, and jumps the last of it`, () => {
        const r = down(slug);
        // In along the limb: over its top, within a hand of it, while it is out over the limb.
        const along = r.poses.filter((p) => p.mode === "climb" && p.x > 0.8 && p.x < 2.55);
        assert.ok(along.length > 10, `${along.length} poses on the way in`);
        const worst = Math.max(...along.map((p) => Math.abs(p.y - limbY(p.x))));
        assert.ok(worst < 0.15, `off the limb by up to ${worst.toFixed(2)} m`);
        // Down the bark, then a leap from a metre or two up, out from the trunk.
        const first = r.poses.findIndex((p) => p.clip === "leap");
        assert.ok(first > 0, "it jumps the last of the trunk");
        const from = r.poses[first - 1];
        assert.equal(from.mode, "climb");
        const jump = trunkJumpOf(abilitiesOf(slug))!;
        assert.ok(from.y > 0.3 && from.y <= jump.drop + 0.05, `jumps from ${from.y.toFixed(2)} m`);
        assert.ok(Math.hypot(from.x, from.z) < 0.3 + 0.5, "from the bark");
        assert.equal(r.last.mode, "ground");
        assert.ok(Math.abs(r.last.y) < 0.02, `down on the ground (${r.last.y.toFixed(3)})`);
        assert.ok(Math.hypot(r.last.x, r.last.z) > Math.hypot(from.x, from.z), "landed out from the trunk");
        assert.equal(r.corrections, 0);
    });
}

test("who jumps the last of a trunk, from how high: 1–2 m by its size; a sloth and a kind with no jump climb down to the foot", () => {
    assert.deepEqual(trunkJumpOf(abilitiesOf("eastern-gray-squirrel")), {drop: 1, push: 1.2});
    assert.equal(trunkJumpOf(abilitiesOf("american-black-bear"))!.drop, 2);
    assert.equal(trunkJumpOf(abilitiesOf("brown-throated-sloth")), null);
    assert.equal(trunkJumpOf(abilitiesOf("green-tree-python")), null);
});

test("the server takes a leap from a hold on a trunk only within the drop of the ground", () => {
    const terrain = fixture();
    const slug = "eastern-gray-squirrel";
    const a = abilitiesOf(slug);
    const ctx: ValidateContext = {a, facts: {id: "a", slug, zone: "woodland", area: null, enclosure: null}, terrain, sig: null};
    const at = (y: number) => {
        const m = newMotion({x: 0.45, y, z: 0, yaw: Math.PI / 2, pitch: 0, roll: 0, mode: "climb", clip: "climb", speed: 0}, 0);
        return validatePose(m, {seq: 1, t: 100, x: 0.47, y, z: 0, yaw: Math.PI / 2, pitch: 0, roll: 0, mode: "ground", clip: "leap", speed: 0.2, flags: 0}, 100, ctx).kind;
    };
    assert.equal(at(1), "accept");
    assert.equal(at(CLIMB_LEAP_DROP_M), "accept");
    assert.equal(at(CLIMB_LEAP_DROP_M + 1), "reject", "never a leap from high up a trunk");
});
