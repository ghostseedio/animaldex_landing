import assert from "node:assert/strict";
import test from "node:test";
import {BatchedMesh, BufferAttribute, BufferGeometry, MeshBasicMaterial, PerspectiveCamera} from "three";
import {FAR_MIN_PX, FAR_PIECE_SIZES, FarPieces, farTriangles, orderBySize, pieceSizes, type SizedGeo} from "@/ark-scene/islands/town/render/far-pieces";
import {Geo} from "@/ark-scene/islands/town/render/kit";

/** A box of `size` m at (x, 0, z), its colour carrying its id (so a triangle's piece can be told after the reorder). */
function box(geo: Geo, x: number, z: number, size: number, id: number) {
    const h = size / 2;
    const p = (dx: number, dy: number, dz: number): [number, number, number] => [x + dx * h, dy * h, z + dz * h];
    const c: [number, number, number] = [id / 255, 0, 0];
    const corners = [p(-1, -1, -1), p(1, -1, -1), p(1, 1, -1), p(-1, 1, -1), p(-1, -1, 1), p(1, -1, 1), p(1, 1, 1), p(-1, 1, 1)];
    const faces = [[0, 1, 2, 3], [5, 4, 7, 6], [4, 0, 3, 7], [1, 5, 6, 2], [3, 2, 6, 7], [4, 5, 1, 0]];
    for (const [a, b, cc, d] of faces) geo.quad(corners[a], corners[b], corners[cc], corners[d], c);
}

test("ARK-SLOW-3: a solid is put in order of its pieces' size, biggest first and stable, with the counts and its sheets renumbered", () => {
    const geo = new Geo();
    geo.sheets = [];
    box(geo, 0, 0, 0.12, 1); // 12 triangles each
    box(geo, 5, 0, 3, 2);
    const sheetFrom = geo.triangles;
    box(geo, 10, 0, 0.6, 3);
    geo.sheets.push(sheetFrom, geo.triangles);
    box(geo, 15, 0, 3, 4);
    const before = new Map<string, number>();
    const key = (g: SizedGeo, t: number) => Array.from({length: 9}, (_, k) => g.pos[t * 9 + k].toFixed(4)).join(",") + "|" + g.col[t * 9].toFixed(4);
    for (let t = 0; t < geo.triangles; t++) before.set(key(geo, t), (before.get(key(geo, t)) ?? 0) + 1);
    orderBySize(geo);
    // The same triangles (with their normals, colours and tags), in a new order.
    assert.equal(geo.triangles, 48);
    const after = new Map<string, number>();
    for (let t = 0; t < geo.triangles; t++) after.set(key(geo, t), (after.get(key(geo, t)) ?? 0) + 1);
    assert.deepEqual(after, before);
    const ids = Array.from({length: geo.triangles}, (_, t) => Math.round(geo.col[t * 9] * 255));
    // (The two 3 m boxes first, in their own order, then the 0.6 m, then the 0.12 m.)
    assert.deepEqual([...new Set(ids)], [2, 4, 3, 1]);
    const sizes = pieceSizes(geo.pos);
    for (let t = 1; t < geo.triangles; t++) assert.ok(sizes[t] <= sizes[t - 1] + 1e-6);
    // The counts: pieces at least each size big lead.
    assert.deepEqual(geo.farSizes, FAR_PIECE_SIZES.map((s) => (s <= 0.12 ? 48 : s <= 0.6 ? 36 : 24)));
    // The sheet (the 0.6 m box) is still that box's triangles.
    assert.deepEqual(geo.sheets, [24, 36]);
    for (let t = 24; t < 36; t++) assert.equal(ids[t], 3);
    // Once only.
    const counts = geo.farSizes;
    orderBySize(geo);
    assert.equal(geo.farSizes, counts);
});

test("ARK-SLOW-3: a chunk drawn from far keeps the pieces at least FAR_MIN_PX across at its distance, all of them near", () => {
    const sizes = FAR_PIECE_SIZES.map((_, i) => 1000 - i * 50);
    const k = 900 / (2 * Math.tan((38 * Math.PI) / 360));
    assert.equal(farTriangles(sizes, 1000, 10, k), 1000, "near: every triangle");
    // At 700 m a metre is ~1.9 px: pieces under FAR_MIN_PX px (~0.42 m) go, the 0.4 m step's count.
    const smallest = (FAR_MIN_PX * 700) / k;
    const step = FAR_PIECE_SIZES.filter((s) => s <= smallest).length - 1;
    assert.equal(farTriangles(sizes, 1000, 700, k), sizes[step]);
    assert.ok(farTriangles(sizes, 1000, 3000, k) <= farTriangles(sizes, 1000, 700, k), "fewer further");
});

test("ARK-SLOW-3: the far pieces end a far chunk's draw range, and give it back near or switched off", () => {
    const geo = new Geo();
    box(geo, 0, 0, 3, 1);
    box(geo, 0.2, 2, 0.1, 2);
    orderBySize(geo);
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(new Float32Array(geo.pos), 3));
    const mesh = new BatchedMesh(1, geometry.getAttribute("position").count, 0, new MeshBasicMaterial());
    const id = mesh.addGeometry(geometry);
    mesh.addInstance(id);
    mesh.computeBoundingSphere();
    mesh.updateMatrixWorld();
    let far = true;
    const pieces = new FarPieces(() => [{mesh, farSizes: [geo.farSizes!]}], () => far, () => 900);
    const camera = new PerspectiveCamera(38, 1.6, 0.4, 9000);
    camera.position.set(0, 0, 800);
    camera.updateMatrixWorld();
    pieces.update(camera);
    const info = (mesh as unknown as {_geometryInfo: Array<{count: number; vertexCount: number}>})._geometryInfo[0];
    assert.equal(info.count, 36, "the 0.1 m box left out at 800 m");
    assert.equal(pieces.short, 1);
    camera.position.set(0, 0, 250);
    camera.updateMatrixWorld();
    pieces.update(camera);
    assert.equal(info.count, info.vertexCount, "whole within FAR_PIECES_FROM");
    camera.position.set(0, 0, 800);
    camera.updateMatrixWorld();
    pieces.update(camera);
    assert.equal(info.count, 36);
    far = false;
    pieces.update(camera);
    assert.equal(info.count, info.vertexCount, "whole again once switched off");
});

test("ARK-SLOW-3: leaf far cards in one batch: each cell's cards drawn exactly while its level of detail shows its far level", async () => {
    const {batchLeafFars, leafLods, leafMaterial} = await import("@/ark-scene/islands/town/render/nature");
    const near = new Geo();
    const far = new Geo();
    for (const [x, z] of [[0, 0], [100, 0]]) {
        near.tri([x, 0, z], [x + 1, 0, z], [x, 1, z], [0.2, 0.5, 0.2]);
        far.tri([x, 0, z], [x + 2, 0, z], [x, 2, z], [0.2, 0.5, 0.2]);
    }
    const material = leafMaterial(false);
    const lods = leafLods(near, far, material, 20, "zoo:leaves");
    assert.equal(lods.length, 2);
    const farBefore = lods.map((lod) => {
        const mesh = lod.levels[1].object as unknown as {geometry: BufferGeometry};
        const p = mesh.geometry.getAttribute("position");
        return [p.getX(0) + lod.position.x, p.getY(0) + lod.position.y, p.getZ(0) + lod.position.z];
    });
    const batch = batchLeafFars(lods, material, "zoo:leaves")!;
    assert.ok(batch, "a batch");
    assert.equal(batch.mesh.name, "zoo:leaves:far-batch");
    for (const lod of lods) assert.ok(!(lod.levels[1].object as unknown as {isMesh?: boolean}).isMesh, "the far level is a stand-in now");
    // The cards where they were, in the levels' parent's frame.
    const position = batch.mesh.geometry.getAttribute("position");
    assert.deepEqual([position.getX(0), position.getY(0), position.getZ(0)].map((v) => +v.toFixed(5)), farBefore[0].map((v) => +v.toFixed(5)));
    // Camera near the first cell, far from the second: the first draws its near level, the second its cards.
    const camera = new PerspectiveCamera(38, 1, 0.4, 9000);
    camera.position.set(0, 2, 5);
    camera.updateMatrixWorld();
    for (const lod of lods) {
        lod.updateMatrixWorld();
        lod.update(camera);
    }
    batch.mesh.onBeforeRender({} as never, {} as never, camera, batch.mesh.geometry, batch.mesh.material as never, null as never);
    assert.equal(batch.mesh.getVisibleAt(0), false);
    assert.equal(batch.mesh.getVisibleAt(1), true);
    // A level of detail the streamer hides draws no cards.
    lods[1].visible = false;
    batch.mesh.onBeforeRender({} as never, {} as never, camera, batch.mesh.geometry, batch.mesh.material as never, null as never);
    assert.equal(batch.mesh.getVisibleAt(1), false);
});
