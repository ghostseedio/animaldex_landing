/** MATING ACTS: the pair-overlap gate's inside test on closed boxes. */

import assert from "node:assert/strict";
import test from "node:test";
import {insideShare, pairOverlap, type Body} from "@/ark-scene/pair-overlap";

/** A closed box's 8 corners and 12 triangles, plus a grid of points through it (its "vertices" for the share). */
function box(cx: number, cy: number, cz: number, h: number): Body {
    const xyz: number[] = [];
    for (const [x, y, z] of [[-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1], [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]]) xyz.push(cx + x * h, cy + y * h, cz + z * h);
    const index = [0, 1, 2, 0, 2, 3, 4, 6, 5, 4, 7, 6, 0, 4, 5, 0, 5, 1, 3, 2, 6, 3, 6, 7, 0, 3, 7, 0, 7, 4, 1, 5, 6, 1, 6, 2];
    return {xyz, index};
}
/** Points spread through a cube (for the share), with no triangles of their own. */
function cloud(cx: number, cy: number, cz: number, h: number): Body {
    const xyz: number[] = [];
    for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) for (let k = 0; k < 5; k++) xyz.push(cx + (i / 4 - 0.5) * 1.8 * h, cy + (j / 4 - 0.5) * 1.8 * h, cz + (k / 4 - 0.5) * 1.8 * h);
    return {xyz, index: null};
}

test("a point cloud wholly in a box is all inside; one apart, none; half over, about half", () => {
    assert.equal(insideShare(cloud(0, 0, 0, 1), box(0, 0, 0, 1)), 1);
    assert.equal(insideShare(cloud(5, 0, 0, 1), box(0, 0, 0, 1)), 0);
    const half = insideShare(cloud(0.9, 0, 0, 1), box(0, 0, 0, 1));
    assert.ok(half > 0.3 && half < 0.7, `${half}`);
});

test("the verdict: two boxes touching pass, one inside the other fails", () => {
    const a = box(0, 0, 0, 1);
    assert.ok(pairOverlap(a, box(2.01, 0, 0, 1)).ok);
    assert.ok(!pairOverlap(a, box(0.2, 0, 0, 1)).ok);
});
