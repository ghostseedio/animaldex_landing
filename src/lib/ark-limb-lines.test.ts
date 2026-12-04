import "@/lib/ark-world-v3-first";
import assert from "node:assert/strict";
import test, {before} from "node:test";
import {openIsland} from "@/ark-control/islands";
import {CELL, LazyTerrain} from "@/ark-control/terrain";
import {SolidIndex, type Solid} from "@/ark-control/solids";
import {TreeIndex, type TreePlace} from "@/ark-control/trees";
import {limbRise} from "@/ark-control/limb-rise";
import {LimbLines} from "@/ark-control/limb-lines";

/**
 * A climber in along a limb to its trunk is where the server lets a climber be (the owner, 2026-12-05: "walk back along
 * the branch to the trunk, then down"). The cells' climb ceiling knew a tree's drawn places, each within 0.9 m of it,
 * and its trunk's own climb: of the v3 wild island's 6,117 drawn branch places a metre or more out from their trunk,
 * 2,773 had their limb's way in over that ceiling somewhere (3.5 m, median), and a climber coming down from a branch
 * dropped straight down through the air first. Now (`limb-lines.ts`) the ceiling follows each limb in to its trunk.
 */

let t: LazyTerrain;
before(async () => {
    t = new LazyTerrain(await openIsland("wild", {code: "test"}), 1 << 21);
});

type Trunk = Extract<Solid, {shape: "circle"}>;
const axis = (s: Trunk, h: number) => {
    const c = s.cone;
    return {x: c ? s.x + c.lx * (h - c.y) : s.x, z: c ? s.z + c.lz * (h - c.y) : s.z, r: Math.max(c ? s.r + c.taper * (h - c.y) : s.r, 0.02)};
};

test("on the wild island, a drawn limb's way in to its trunk is under the cells' climb ceiling", () => {
    const topAt = (x: number, z: number) => {
        const c = t.cell(x, z);
        if (!c) return -Infinity;
        const g = t.height(x, z);
        return c.flags & CELL.CLIMB ? g + Math.max(c.climbTop, 0) + 0.2 : c.flags & CELL.WALK ? g + 0.4 : -Infinity;
    };
    const trunks = new Map<string, Trunk>();
    for (const s of t.solids!.list) if (s.kind === "trunk" && s.shape === "circle") trunks.set(s.id, s);
    let limbs = 0;
    let over = 0;
    for (const p of t.trees!.list) {
        const tr = p.tag === "branch" ? trunks.get(`trunk:${p.host}`) : undefined;
        if (!tr) continue;
        const a = axis(tr, Math.min(p.y, tr.y1));
        const l = Math.hypot(p.x - a.x, p.z - a.z);
        const out = l - a.r;
        if (out < 1) continue;
        const ox = (p.x - a.x) / l;
        const oz = (p.z - a.z) / l;
        const to = Math.min(Math.max(p.y - limbRise(p, ox, oz) * out, tr.y0 + 0.4), tr.y1 - 0.05, p.y);
        limbs++;
        for (let k = 0.05; k <= 1.0001; k += 0.05) {
            const x = a.x + ox * (a.r + out * (1 - k));
            const z = a.z + oz * (a.r + out * (1 - k));
            if (p.y + (to - p.y) * k - topAt(x, z) > 0.05) {
                over++;
                break;
            }
        }
    }
    assert.ok(limbs > 5000, `${limbs} limbs`);
    // (Measured now: 103 of 6,123 (its trunk read to its drawn top), 0.16 m over at the median, where the line in from the place leans off the drawn axis's.)
    assert.ok(over / limbs < 0.03, `${over} of ${limbs} limbs over the ceiling on their way in`);
});

test("a felled tree's limbs go with its places", () => {
    const n = Math.hypot(-0.5, 1);
    const places: Omit<TreePlace, "id">[] = [{host: "decor9", x: 3, y: 6, z: 0, nx: -0.5 / n, ny: 1 / n, nz: 0, r: 0.15, blade: false, tag: "branch"}];
    const trees = new TreeIndex(places).canonical();
    const solids = new SolidIndex([{kind: "trunk", id: "trunk:decor9", y0: 0, y1: 10, gap: 0, shape: "circle", x: 0, z: 0, r: 0.3}]);
    const lines = new LimbLines(trees, solids);
    // Half way in: the limb's line, 0.5 m down per metre in from the place.
    const mid = lines.top(1.65, 0.1, trees);
    assert.ok(Math.abs(mid - (6 - 0.5 * 1.35)) < 0.01, `half way in at ${mid.toFixed(3)}`);
    assert.equal(lines.top(1.65, 0.5, trees), -Infinity, "off the limb's reach across");
    trees.setForest(new Set(["decor9"]), null, []);
    assert.equal(lines.top(1.65, 0.1, trees), -Infinity, "felled");
});
