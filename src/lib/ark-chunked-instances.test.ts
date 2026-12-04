/**
 * PERF audit 12-04 (`streaming/instances.ts`): a chunked mesh's rewrite asks each chunk once, writes and uploads from
 * the first slot that changed (nothing when none did) and folds its bounds from kept steps. What the GPU ends up with,
 * the count and the bounding sphere are exactly what a whole rewrite and three's own `computeBoundingSphere` give.
 */
import {test} from "node:test";
import assert from "node:assert/strict";
import {BufferAttribute, InstancedBufferAttribute, InstancedMesh, Matrix4, MeshBasicMaterial, Quaternion, Sphere, SphereGeometry, Vector3} from "three";
import {ChunkedInstances} from "@/ark-scene/streaming/instances";
import {chunkCount, chunkGridFor, chunkOf} from "@/ark-scene/streaming/chunks";
import {GROUND_SEGMENTS} from "@/ark-scene/terrain";
import {TERRAIN_HALF} from "@/ark-scene/world";

const grid = chunkGridFor(TERRAIN_HALF, GROUND_SEGMENTS);

/** A seeded random, so a failure repeats. */
function seeded(seed: number) {
    let s = seed >>> 0;
    return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
}

/** What the GPU holds: the buffer's ranges as three uploads them (all of it with none given), then cleared. */
function gpuOf(attribute: BufferAttribute) {
    const held = new Float32Array(attribute.array.length).fill(Number.NaN);
    let version = -1;
    return {
        held,
        render() {
            if (attribute.version === version) return;
            version = attribute.version;
            const ranges = attribute.updateRanges;
            const array = attribute.array as Float32Array;
            if (ranges.length === 0) held.set(array);
            else for (const r of ranges) held.set(array.subarray(r.start, r.start + r.count), r.start);
            attribute.clearUpdateRanges();
        }
    };
}

test("a chunked mesh's rewrites leave the GPU, the count and the bounds exactly as a whole rewrite would", () => {
    const random = seeded(1204);
    const n = 1500;
    const mesh = new InstancedMesh(new SphereGeometry(0.7, 6, 4), new MeshBasicMaterial(), n);
    const tint = new Float32Array(n * 3);
    const m = new Matrix4();
    const q = new Quaternion();
    for (let i = 0; i < n; i++) {
        q.setFromAxisAngle(new Vector3(0, 1, 0), random() * 6.28);
        const s = 0.3 + random() * 3;
        m.compose(new Vector3((random() * 2 - 1) * TERRAIN_HALF * 0.9, random() * 20, (random() * 2 - 1) * TERRAIN_HALF * 0.9), q, new Vector3(s, s * (0.5 + random()), s));
        mesh.setMatrixAt(i, m);
        tint[i * 3] = i;
        tint[i * 3 + 1] = random();
    }
    mesh.geometry.setAttribute("arkTint", new InstancedBufferAttribute(tint, 3));
    const built = (mesh.instanceMatrix.array as Float32Array).slice();
    const builtTint = tint.slice();
    const chunked = new ChunkedInstances(mesh, grid, n, n, ["arkTint"]);
    // (Each instance's chunk, from its position, as the class works it out.)
    const chunkFor = new Int32Array(n);
    for (let i = 0; i < n; i++) chunkFor[i] = chunkOf(grid, built[i * 16 + 12], built[i * 16 + 14]);
    const chunkOfInstance = (i: number) => chunkFor[i];
    const gpuMatrix = gpuOf(mesh.instanceMatrix);
    const gpuTint = gpuOf(mesh.geometry.getAttribute("arkTint") as BufferAttribute);
    gpuMatrix.held.set(built);
    gpuTint.held.set(builtTint);
    const chunks = chunkCount(grid);
    let limit = n;
    let zones: Float32Array | null = null;
    let gpuZone: ReturnType<typeof gpuOf> | null = null;
    const ours = new Sphere();
    for (let round = 0; round < 400; round++) {
        const roll = random();
        if (roll < 0.08) {
            limit = Math.floor(random() * n);
            chunked.setLimit(limit);
        } else if (roll < 0.12) chunked.setDrawn(null);
        else if (roll < 0.14 && !zones) {
            zones = new Float32Array(n).map((_, i) => i * 0.5);
            const attribute = new InstancedBufferAttribute(new Float32Array(n), 1);
            mesh.geometry.setAttribute("arkGrassZone", attribute);
            gpuZone = gpuOf(attribute);
            chunked.keep(attribute, zones);
        } else {
            // A window of chunks in view (as the camera's), or a scatter, or nearly all.
            const kind = random();
            const lo = Math.floor(random() * chunks);
            const span = Math.floor(random() * chunks * 0.6);
            const keep = new Uint8Array(chunks).map((_, c) => (kind < 0.5 ? c >= lo && c < lo + span : kind < 0.8 ? random() < 0.5 : random() < 0.97) ? 1 : 0);
            chunked.setDrawn((c) => keep[c] === 1);
        }
        // Sometimes two writes before a frame draws (the ranges must cover both).
        if (random() < 0.7) {
            gpuMatrix.render();
            gpuTint.render();
            gpuZone?.render();
        }
        // What a whole rewrite would hold: the drawn among the first `limit`, in the built order.
        const drawnNow = (chunked as unknown as {drawn: ((c: number) => boolean) | null}).drawn;
        const all = !drawnNow || Array.from({length: limit}, (_, i) => i).every((i) => drawnNow(chunkOfInstance(i)));
        const expect = all ? Array.from({length: n}, (_, i) => i) : Array.from({length: limit}, (_, i) => i).filter((i) => drawnNow!(chunkOfInstance(i)));
        assert.equal(mesh.count, all ? limit : expect.length, `count, round ${round}`);
        gpuMatrix.render();
        gpuTint.render();
        gpuZone?.render();
        const shown = all ? n : expect.length;
        for (let k = 0; k < shown; k++) {
            const i = expect[k];
            for (let e = 0; e < 16; e++) assert.equal(gpuMatrix.held[k * 16 + e], built[i * 16 + e], `matrix slot ${k}, round ${round}`);
            assert.equal(gpuTint.held[k * 3], builtTint[i * 3], `tint slot ${k}, round ${round}`);
            assert.equal(gpuTint.held[k * 3 + 1], builtTint[i * 3 + 1]);
            if (zones && gpuZone) assert.equal(gpuZone.held[k], zones[i], `zone slot ${k}, round ${round}`);
        }
        // The bounds: three's own fold over the same slots, to the bit.
        if (mesh.boundingSphere && shown > 0) {
            ours.copy(mesh.boundingSphere);
            const count = mesh.count;
            mesh.count = shown;
            mesh.computeBoundingSphere();
            mesh.count = count;
            assert.equal(ours.radius, mesh.boundingSphere.radius, `radius, round ${round}`);
            assert.ok(ours.center.equals(mesh.boundingSphere.center), `centre, round ${round}`);
        }
    }
});

test("a rock set's level rewrites leave the GPU, the counts and the bounds exactly as writing every level whole would", async () => {
    const {AssetInstances} = await import("@/ark-scene/asset-rocks");
    const {rockAssetInfo} = await import("@/ark-scene/rock-assets");
    const {MeshStandardMaterial} = await import("three");
    const random = seeded(412);
    const material = new MeshStandardMaterial();
    const ids = ["gen-boulder-3", "gen-boulder-1"];
    const placements = Array.from({length: 900}, (_, i) => ({id: ids[i % 2], x: (random() * 2 - 1) * 300, y: random() * 8, z: (random() * 2 - 1) * 300, yaw: random() * 6.28, scale: 0.4 + random() * 2.5}));
    const set = new AssetInstances(placements, (id) => rockAssetInfo(id), {front: material, double: material}, "http://localhost/none", "test-rock");
    for (let i = 0; i < 100 && !set.ready; i++) await new Promise((r) => setTimeout(r, 10));
    assert.ok(set.ready, "the generated rocks are built");
    type Entry = {instances: Array<{x: number; y: number; z: number; matrix: Matrix4; tint: {r: number; g: number; b: number}}>; meshes: Partial<Record<"lod0" | "lod1" | "lod2", InstancedMesh>>; distances: number[]; levels?: Int8Array};
    const byAsset = (set as unknown as {byAsset: Map<string, Entry>}).byAsset;
    const LEVELS = ["lod0", "lod1", "lod2"] as const;
    const gpus = new Map<InstancedMesh, {matrix: ReturnType<typeof gpuOf>; colour: ReturnType<typeof gpuOf> | null}>();
    const render = () => {
        byAsset.forEach((entry) => {
            for (const level of LEVELS) {
                const mesh = entry.meshes[level];
                if (!mesh) continue;
                let gpu = gpus.get(mesh);
                if (!gpu) gpus.set(mesh, (gpu = {matrix: gpuOf(mesh.instanceMatrix), colour: null}));
                if (!gpu.colour && mesh.instanceColor) gpu.colour = gpuOf(mesh.instanceColor);
                gpu.matrix.render();
                gpu.colour?.render();
            }
        });
    };
    let drawn: ((x: number, z: number) => boolean) | null = null;
    const ours = new Sphere();
    const f32 = new Float32Array(16);
    let camera = {x: 0, y: 10, z: 0};
    for (let round = 0; round < 160; round++) {
        const roll = random();
        if (roll < 0.15) {
            const cx = (random() * 2 - 1) * 300;
            const cz = (random() * 2 - 1) * 300;
            const r = 60 + random() * 200;
            drawn = random() < 0.2 ? null : (x, z) => Math.hypot(x - cx, z - cz) < r;
            set.setDrawn(drawn);
        } else if (roll < 0.25) camera = {x: (random() * 2 - 1) * 300, y: 2 + random() * 40, z: (random() * 2 - 1) * 300};
        else camera = {x: camera.x + (random() * 2 - 1) * 12, y: camera.y, z: camera.z + (random() * 2 - 1) * 12};
        set.update(new Vector3(camera.x, camera.y, camera.z));
        if (random() < 0.6) render();
        render();
        byAsset.forEach((entry) => {
            const levels = entry.levels!;
            // The levels from the distances alone (the kept distances never change them).
            entry.instances.forEach((instance, i) => {
                const on = !drawn || drawn(instance.x, instance.z);
                const d = Math.hypot(instance.x - camera.x, instance.y - camera.y, instance.z - camera.z);
                let index = d < entry.distances[0] ? 0 : d < entry.distances[1] ? 1 : 2;
                while (index < 2 && !entry.meshes[LEVELS[index]]) index++;
                while (index > 0 && !entry.meshes[LEVELS[index]]) index--;
                assert.equal(levels[i], on ? index : -1, `level of ${i}, round ${round}`);
            });
            for (let index = 0; index < LEVELS.length; index++) {
                const level = LEVELS[index];
                const mesh = entry.meshes[level];
                if (!mesh) continue;
                const list = entry.instances.map((_, i) => i).filter((i) => levels[i] === index);
                assert.equal(mesh.count, list.length, `${level} count, round ${round}`);
                const gpu = gpus.get(mesh)!;
                list.forEach((i, k) => {
                    f32.set(entry.instances[i].matrix.elements);
                    for (let e = 0; e < 16; e++) assert.equal(gpu.matrix.held[k * 16 + e], f32[e], `${level} slot ${k}, round ${round}`);
                    assert.equal(gpu.colour!.held[k * 3], Math.fround(entry.instances[i].tint.r), `${level} colour ${k}, round ${round}`);
                });
                if (list.length && mesh.boundingSphere) {
                    ours.copy(mesh.boundingSphere);
                    mesh.computeBoundingSphere();
                    assert.equal(ours.radius, mesh.boundingSphere.radius, `${level} radius, round ${round}`);
                    assert.ok(ours.center.equals(mesh.boundingSphere.center), `${level} centre, round ${round}`);
                }
            }
        });
    }
});
