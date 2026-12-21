import assert from "node:assert/strict";
import test from "node:test";
import {PerspectiveCamera, type BufferGeometry} from "three";
import {Geo} from "@/ark-scene/islands/town/render/kit";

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
