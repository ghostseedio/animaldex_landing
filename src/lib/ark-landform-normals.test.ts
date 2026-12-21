import assert from "node:assert/strict";
import test from "node:test";
import {BufferAttribute, BufferGeometry} from "three";
import {smoothNormals} from "@/ark-scene/islands/wild/art/landforms";

test("ARK-SLOW 12-21: a thin leaf drawn as two sheets back to back gets unit normals, never the zero vector (the palm's NaN pixel)", () => {
    // Two coincident triangles facing opposite ways (the faces at each point sum to zero), and a degenerate one.
    const p = [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 5, 5, 5, 5, 5, 5, 5, 5, 5];
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(new Float32Array(p), 3));
    smoothNormals(geometry);
    const n = geometry.getAttribute("normal");
    for (let v = 0; v < n.count; v++) {
        const l = Math.hypot(n.getX(v), n.getY(v), n.getZ(v));
        assert.ok(Number.isFinite(l) && Math.abs(l - 1) < 1e-5, `corner ${v}: |n| = ${l}`);
    }
    // (Each sheet's corner keeps its own face's side: the front +z, the back -z.)
    assert.ok(n.getZ(0) > 0.99 && n.getZ(3) < -0.99);
});
