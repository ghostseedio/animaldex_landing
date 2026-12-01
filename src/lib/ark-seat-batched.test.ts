/**
 * A batched mesh read as drawn (`src/ark-scene/seat/batched.ts`, lane CONTACT): the zoo's rockwork is one three
 * `BatchedMesh`, each boulder an instance of a unit shape with its own matrix. The seat pass's solids, the audit's probe
 * and the census scan meet each boulder where it is drawn (against three's own raycast of the batch), a boulder hidden
 * with its chunk is met nowhere, and a batch whose instances all stand where they were built (the town's chunk batches)
 * is still read as one mesh.
 */

import assert from "node:assert/strict";
import test from "node:test";
import {BatchedMesh, BoxGeometry, DoubleSide, Matrix4, MeshBasicMaterial, Quaternion, Raycaster, Scene, SphereGeometry, Vector3} from "three";
import {ColliderSet, type Collider} from "@/ark-scene/collide/colliders";
import {scanSolids} from "@/ark-scene/contact-census";
import {batchSlices} from "@/ark-scene/seat/batched";
import {ALL, DrawnSolids, type SolidHit} from "@/ark-scene/seat/solids";

function rockwork() {
    const scene = new Scene();
    const box = new BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    const lump = new SphereGeometry(0.5, 10, 7).translate(0, 0.5, 0);
    const mesh = new BatchedMesh(8, 2000, 4000, new MeshBasicMaterial({side: DoubleSide}));
    mesh.name = "zoo:rocks";
    const boxId = mesh.addGeometry(box);
    const lumpId = mesh.addGeometry(lump);
    const at = (geometry: number, x: number, z: number, s: number, turn: number) => {
        const id = mesh.addInstance(geometry);
        mesh.setMatrixAt(id, new Matrix4().compose(new Vector3(x, 0, z), new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), turn), new Vector3(s, s * 0.8, s)));
        return id;
    };
    const ids = [at(boxId, 20, -10, 3, 0.4), at(lumpId, -15, 8, 4, 1.1), at(boxId, 5, 25, 2, 0), at(lumpId, 30, 30, 2.5, 0)];
    scene.add(mesh);
    scene.updateMatrixWorld(true);
    return {scene, mesh, ids};
}

test("batched rocks: the seat's solids meet each boulder where it is drawn (against three's raycast)", () => {
    const {scene, mesh} = rockwork();
    const solids = new DrawnSolids(scene);
    solids.force = true;
    solids.begin(1);
    const ray = new Raycaster();
    let met = 0;
    for (const [x, z] of [
        [20.13, -10.07],
        [20.8, -9.5],
        [-15.11, 8.06],
        [-14, 9.3],
        [5.17, 25.09],
        [30.12, 29.93],
        [0.1, 0.1],
        [12, 12]
    ]) {
        const hits: SolidHit[] = [];
        assert.ok(solids.cast(x, 10, z, 0, -12, 0, ALL, hits));
        ray.set(new Vector3(x, 10, z), new Vector3(0, -1, 0));
        ray.far = 12;
        const theirs = ray.intersectObject(mesh).map((hit) => hit.point.y).sort((a, b) => a - b);
        const mine = hits.map((hit) => hit.y).sort((a, b) => a - b);
        assert.equal(mine.length, theirs.length, `at ${x}, ${z}: ${mine} against ${theirs}`);
        mine.forEach((y, k) => assert.ok(Math.abs(y - theirs[k]) < 1e-3, `${y} against ${theirs[k]}`));
        met += mine.length;
    }
    assert.ok(met >= 10, `only ${met} faces met`);
    // (Nothing at the batch's origin, where its unit shapes' arrays are.)
    const origin: SolidHit[] = [];
    solids.cast(0, 10, 0, 0, -12, 0, ALL, origin);
    assert.equal(origin.length, 0);
});

test("batched rocks: a boulder hidden with its chunk is met nowhere, shown again it is", () => {
    const {scene, mesh, ids} = rockwork();
    const solids = new DrawnSolids(scene);
    solids.force = true;
    solids.begin(1);
    const at = () => {
        const hits: SolidHit[] = [];
        solids.cast(5, 10, 25, 0, -12, 0, ALL, hits);
        return hits.length;
    };
    assert.ok(at() > 0);
    mesh.setVisibleAt(ids[2], false);
    solids.begin(2);
    assert.equal(at(), 0);
    mesh.setVisibleAt(ids[2], true);
    solids.begin(3);
    assert.ok(at() > 0);
});

test("batched rocks: the census scan finds them drawn under their collider; a chunk batch is read as one mesh", () => {
    const {scene, mesh} = rockwork();
    const collider: Collider = {shape: "box", kind: "rock", id: "pile", cx: 20, cz: -10, cos: Math.cos(0.4), sin: -Math.sin(0.4), hx0: -1.5, hx1: 1.5, hz0: -1.5, hz1: 1.5, y0: -0.2, y1: 2.4, reach: 2.2, gap: 0};
    const out = scanSolids(scene, new ColliderSet([collider], "t"), () => 0, 20, -10, 6, 0.25);
    assert.ok(out.drawnSolid > 20, `drawn: ${out.drawnSolid}`);
    assert.ok(!out.cases.some((c) => c.what === "collider-no-drawn" && c.area > 0.5), JSON.stringify(out.cases));
    assert.ok(batchSlices(mesh, 1)?.length === 2);
    // A chunk batch: one instance per geometry, each where it was built.
    const chunks = new BatchedMesh(2, 200, 400, new MeshBasicMaterial());
    chunks.addInstance(chunks.addGeometry(new BoxGeometry(1, 1, 1)));
    assert.equal(batchSlices(chunks, 1), null);
});
