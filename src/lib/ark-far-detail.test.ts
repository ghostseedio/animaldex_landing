import assert from "node:assert/strict";
import test from "node:test";
import {Box3, Object3D, PerspectiveCamera, Vector3} from "three";
import {FAR_BAND, farChunks} from "@/ark-scene/far-level";
import {FarSwitch} from "@/ark-scene/far-switch";
import {shrubFar} from "@/ark-scene/vegetation";

test("ARK-SLOW 12-21: the shrub's far shape is a fifth of the near one or less", async () => {
    const far = shrubFar();
    const triangles = far.getAttribute("position").count / 3;
    assert.ok(triangles <= 64, `far shrub ${triangles} triangles`);
    for (const name of ["position", "normal", "uv", "color", "arkLeaf", "arkCard"]) assert.ok(far.getAttribute(name), `far shrub has ${name} (the foliage material's)`);
});

test("ARK-SLOW 12-21: every chunk holding a plant within the band's far edge is in the near level, every one past its near edge in the far level", () => {
    const grid = {originX: -300, originZ: -300, size: 52.8, columns: 12, rows: 12, segments: 48};
    const n = grid.columns * grid.rows;
    const near = new Uint8Array(n);
    const far = new Uint8Array(n);
    const band = FAR_BAND.value;
    for (const eye of [new Vector3(0, 3, 0), new Vector3(120, 40, -80), new Vector3(-200, 400, 250)]) {
        farChunks(grid, eye.x, eye.y, eye.z, near, far);
        // Plants on a fine lattice over the grid at ground height 0..10: each one's level must hold its chunk.
        for (let x = grid.originX + 1; x < grid.originX + grid.size * grid.columns; x += 7.3) {
            for (let z = grid.originZ + 1; z < grid.originZ + grid.size * grid.rows; z += 7.3) {
                for (const y of [0, 10]) {
                    const d = Math.hypot(x - eye.x, y - eye.y, z - eye.z);
                    const key = Math.floor((z - grid.originZ) / grid.size) * grid.columns + Math.floor((x - grid.originX) / grid.size);
                    if (d < band.y) assert.equal(near[key], 1, `near level misses a plant at ${d.toFixed(1)} m`);
                    if (d > band.x) assert.equal(far[key], 1, `far level misses a plant at ${d.toFixed(1)} m`);
                }
            }
        }
        // And it is a saving: from high above nothing is near.
        if (eye.y > 300) assert.equal(near.reduce((a, b) => a + b, 0), 0);
    }
});

test("ARK-SLOW 12-21: a far switch turns far past its hide distance and near only inside its show distance (no flicker at the edge)", () => {
    const parent = new Object3D();
    const calls: boolean[] = [];
    const sw = new FarSwitch(new Box3(new Vector3(-10, 0, -10), new Vector3(10, 5, 10)), 320, 300, (far) => calls.push(far));
    parent.add(sw);
    parent.updateMatrixWorld(true);
    const camera = new PerspectiveCamera();
    const at = (x: number) => {
        camera.position.set(x, 0, 0);
        camera.updateMatrixWorld(true);
        sw.update(camera);
    };
    at(100);
    assert.deepEqual(calls, []);
    // (The box reaches x = 10: the camera at x is x - 10 m from it.)
    at(335);
    assert.deepEqual(calls, [true], "past 320 m from the box: far");
    at(325);
    at(320);
    assert.deepEqual(calls, [true], "inside the hysteresis band it stays far");
    at(305);
    assert.deepEqual(calls, [true, false], "inside 300 m of the box: near again");
    at(335);
    assert.deepEqual(calls, [true, false, true]);
    assert.equal((sw as unknown as {isLOD: boolean}).isLOD, true, "three's projection updates it");
});
