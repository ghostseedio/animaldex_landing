/**
 * PERF 12-04 round 3 (coordinator 70): the shadow pass on a desktop's medium tier. A species none of whose animals is in
 * the sun's camera's box is left out of the pass (its draw puts nothing in the map), and the map is drawn every other
 * frame while its box stands still, as on a phone.
 */
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import path from "node:path";

async function setup() {
    const three = await import("three");
    const {anyInShadowBox} = await import("@/ark-scene/animal-material");
    const camera = new three.OrthographicCamera(-50, 50, 50, -50, 1, 800);
    // (The sun as `lighting.ts` fitShadow puts it: 400 m up its rays from the box's middle, looking at it.)
    camera.position.set(120, 380, 60).normalize().multiplyScalar(400);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    const geometry = new three.BoxGeometry(2, 1, 1);
    const mesh = new three.InstancedMesh(geometry, new three.MeshBasicMaterial(), 16);
    mesh.updateMatrixWorld();
    const place = (points: Array<[number, number, number, number?]>) => {
        const m = new three.Matrix4();
        points.forEach(([x, y, z, s], i) => mesh.setMatrixAt(i, m.compose(new three.Vector3(x, y, z), new three.Quaternion(), new three.Vector3(s ?? 1, s ?? 1, s ?? 1))));
        mesh.count = points.length;
    };
    return {three, anyInShadowBox, camera, mesh, place};
}

test("an animal in the sun's box keeps its species in the shadow pass; a species wholly out of it is left out", async () => {
    const {anyInShadowBox, camera, mesh, place} = await setup();
    place([[0, 0, 0]]);
    assert.equal(anyInShadowBox(mesh, camera), true);
    place([[400, 0, 400], [-300, 2, 250]]);
    assert.equal(anyInShadowBox(mesh, camera), false);
    // (One of many in it is enough.)
    place([[400, 0, 400], [-300, 2, 250], [10, 0, -20]]);
    assert.equal(anyInShadowBox(mesh, camera), true);
    // (No instance: nothing to say; the empty draw is skipped elsewhere, `runtime/empty-draws.ts`.)
    mesh.count = 0;
    assert.equal(anyInShadowBox(mesh, camera), false);
});

test("never left out while any part of an animal could reach the box: its body's reach at its scale counts", async () => {
    const {three, anyInShadowBox, camera, mesh, place} = await setup();
    // Every animal whose bounding sphere, projected by the sun's camera itself, touches the box is kept, at random.
    const radius = mesh.geometry.boundingSphere?.radius ?? (mesh.geometry.computeBoundingSphere(), mesh.geometry.boundingSphere!.radius);
    let seed = 7;
    const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    let kept = 0;
    let out = 0;
    for (let k = 0; k < 2000; k++) {
        const x = (random() - 0.5) * 260, z = (random() - 0.5) * 260, y = random() * 20, s = 0.2 + random() * 6;
        place([[x, y, z, s]]);
        const local = new three.Vector3(x, y, z).applyMatrix4(camera.matrixWorldInverse);
        const touches = Math.abs(local.x) <= 50 + radius * s && Math.abs(local.y) <= 50 + radius * s;
        const answer = anyInShadowBox(mesh, camera);
        if (touches) assert.equal(answer, true, `kept at ${x.toFixed(1)}, ${y.toFixed(1)}, ${z.toFixed(1)} x${s.toFixed(2)}`);
        if (answer) kept++;
        else out++;
    }
    assert.ok(kept > 200 && out > 200, `both cases met (${kept} kept, ${out} left out)`);
});

test("a camera that is not the sun's orthographic one never leaves anything out", async () => {
    const {three, anyInShadowBox, mesh, place} = await setup();
    place([[4000, 0, 4000]]);
    assert.equal(anyInShadowBox(mesh, new three.PerspectiveCamera() as never), true);
});

test("the map every other frame: phones, and a desktop on the medium tier; the high tier and a recording every frame", () => {
    const source = readFileSync(path.join(process.cwd(), "src/ark-scene/index.ts"), "utf8");
    const from = source.indexOf("const stepShadowMap = () => {");
    const body = source.slice(from, source.indexOf("\n    };\n", from));
    assert.ok(from > 0);
    assert.match(body, /if \(!pacer && \(tier !== "medium" \|\| options\.recording\)\) \{\s+map\.autoUpdate = true;\s+return;/);
    assert.match(body, /if \(moved \|\| shadowFrames % 2 === 0\)/);
    const material = readFileSync(path.join(process.cwd(), "src/ark-scene/animal-material.ts"), "utf8");
    assert.match(material, /mesh\.onAfterShadow = \(\) => \{\s+if \(held\) \(mesh as InstancedMesh\)\.count = held;/, "the count is given back after the pass");
});
