#!/usr/bin/env -S npx tsx
/**
 * The asset rocks' solid columns for their colliders (lane CONTACT, 2026-12-01): each rock asset's near level of detail
 * (`public/ark/assets/v1/rocks/<id>.lod0.glb`, what is drawn close by) read as triangles, its surface's lowest and
 * highest over a grid of its own x, z (`src/ark-scene/collide/footprint.ts` columnsOf), written
 * to `src/ark-scene/collide/rock-footprints.json` with each file's hash (`ark-rock-footprints.test.ts` checks them: run
 * this again when a rock asset changes).
 *
 *   npx tsx scripts/ark-rock-footprints.mts
 */
import {createHash} from "node:crypto";
import {readFileSync, writeFileSync} from "node:fs";
import path from "node:path";
import {Matrix4, Vector3, type BufferGeometry, type Mesh, type Object3D} from "three";
import {GLTFLoader} from "three/examples/jsm/loaders/GLTFLoader.js";
import {MeshoptDecoder} from "three/examples/jsm/libs/meshopt_decoder.module.js";
import {columnsOf, packColumns} from "../src/ark-scene/collide/footprint";
import {ROCK_ASSET_IDS, rockAssetInfo} from "../src/ark-scene/rock-assets";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const assets = path.join(root, "public/ark/assets/v1");
await MeshoptDecoder.ready;
const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);

/** Every triangle of a loaded scene in its own frame (each mesh's transform applied). */
function triangles(scene: Object3D): {positions: Float32Array; index: Uint32Array} {
    const points: number[] = [];
    const index: number[] = [];
    const v = new Vector3();
    scene.updateMatrixWorld(true);
    scene.traverse((o) => {
        const mesh = o as Mesh;
        if (!mesh.isMesh) return;
        const g = mesh.geometry as BufferGeometry;
        const p = g.getAttribute("position");
        const base = points.length / 3;
        const m = new Matrix4().copy(mesh.matrixWorld);
        for (let i = 0; i < p.count; i++) {
            v.fromBufferAttribute(p, i).applyMatrix4(m);
            points.push(v.x, v.y, v.z);
        }
        const ix = g.getIndex();
        if (ix) for (let i = 0; i < ix.count; i++) index.push(base + ix.getX(i));
        else for (let i = 0; i < p.count; i++) index.push(base + i);
    });
    return {positions: Float32Array.from(points), index: Uint32Array.from(index)};
}

const out: Record<string, unknown> = {};
for (const id of ROCK_ASSET_IDS) {
    const info = rockAssetInfo(id);
    const file = info.lods.find((l) => l.level === "lod0")?.file;
    if (!file) continue;
    const bytes = readFileSync(path.join(assets, file));
    const gltf = await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer, "");
    const {positions, index} = triangles(gltf.scene);
    const cols = columnsOf(positions, index);
    out[id] = {file, sha: createHash("sha256").update(bytes).digest("hex").slice(0, 16), ...packColumns(cols)};
    console.log(id, `${index.length / 3} triangles`, `${cols.cols.filter((_, i) => i % 2 && cols.cols[i - 1] <= cols.cols[i]).length} columns`);
}
writeFileSync(path.join(root, "src/ark-scene/collide/rock-footprints.json"), JSON.stringify(out) + "\n");
console.log("wrote src/ark-scene/collide/rock-footprints.json");
