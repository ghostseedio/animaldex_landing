import test from "node:test";
import assert from "node:assert/strict";
import {litterLeaf} from "@/ark-scene/litter-leaf";

// LOOK 12-06 (coordinator 70): the litter's leaves on the node build are leaves (an oak's lobes, a beech's oval), thin,
// curled and soft-shaded, not faceted chips; cheap enough for near-detail's 3,600.
const edgeWidths = (shape: "oak" | "beech") => {
    const g = litterLeaf(shape, 0.09, 0.066);
    const p = g.getAttribute("position");
    const rows = (p.count - 4) / 3 - 1;
    return Array.from({length: rows + 1}, (_, i) => Math.abs(p.getX(2 * (rows + 1) + i)));
};
const peaks = (w: number[]) => w.filter((v, i) => i > 0 && i < w.length - 1 && v > w[i - 1] && v >= w[i + 1]).length;

test("an oak leaf has four lobes a side; a beech is one oval", () => {
    assert.equal(peaks(edgeWidths("oak")), 4);
    assert.equal(peaks(edgeWidths("beech").filter((_, i) => i % 2 === 0)), 1);
});

test("thin and curled, soft normals facing up, within near-detail's budget", () => {
    for (const shape of ["oak", "beech"] as const) {
        const g = litterLeaf(shape, 0.09, 0.066);
        g.computeBoundingBox();
        const box = g.boundingBox!;
        const height = box.max.y - box.min.y;
        assert.ok(height > 0.006 && height < 0.2 * 0.09, `${shape} height ${height}`);
        assert.ok(Math.abs(box.min.y) < 1e-6, `${shape} rests on y = 0`);
        assert.ok(g.getIndex()!.count / 3 <= 70, `${shape} triangles`);
        // Shared, smooth normals: the vertices are indexed (no facets), every normal up-facing and unit.
        assert.ok(g.getIndex()!.count > g.getAttribute("position").count);
        const n = g.getAttribute("normal");
        const ys = Array.from({length: n.count}, (_, i) => n.getY(i));
        assert.ok(Math.min(...ys) > 0.85, `${shape} normals up`);
        assert.ok(new Set(ys.map((y) => y.toFixed(3))).size > 8, `${shape} normals vary smoothly`);
    }
});
