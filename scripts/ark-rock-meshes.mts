#!/usr/bin/env -S npx tsx
/**
 * The asset rocks', the fallen logs' and WORLD-ART's landforms' drawn triangles (lane SURFACES, the owner 2026-12-03: "rocks need better collision ... it should be
 * able to stick to all its sides and roundedness"): each rock asset's near level of detail
 * (`public/ark/assets/v1/rocks/<id>.lod0.glb`, what is drawn close by) as the renderer takes it (`asset-rocks.ts` load:
 * the file's first mesh's geometry, its own numbers), its corners made one where they are the very same point, written
 * to `src/ark-scene/collide/rock-meshes.json` with each file's hash (`ark-rock-surfaces.test.ts` checks them: run this
 * again when a rock asset changes). The walkers' rocks (`ark-control/rock-surfaces.ts`) stand a body on these.
 *
 *   npx tsx scripts/ark-rock-meshes.mts
 */
import {createHash} from "node:crypto";
import {readFileSync, writeFileSync} from "node:fs";
import path from "node:path";
import type {BufferGeometry, Mesh} from "three";
import {GLTFLoader} from "three/examples/jsm/loaders/GLTFLoader.js";
import {MeshoptDecoder} from "three/examples/jsm/libs/meshopt_decoder.module.js";
import {ROCK_ASSET_IDS, rockAssetInfo} from "../src/ark-scene/rock-assets";
import {FLOOR_LOG_IDS, floorAssetInfo} from "../src/ark-scene/floor-assets";
import {DRAWN_LANDFORMS, landformMeshKey} from "../src/ark-scene/islands/wild/art/landform-meshes";
import {TOWN_DRAWN_LANDMARKS, townLandmarkMeshKey} from "../src/ark-scene/islands/town/landmark-meshes";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const assets = path.join(root, "public/ark/assets/v1");
await MeshoptDecoder.ready;
const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);

const out: Record<string, {file: string; sha: string; positions: string; index: string}> = {};
// (And the forest floor's fallen logs, `floor-assets.ts`: the same, from their own manifest entries.)
// (And WORLD-ART's landforms drawn from their files, `landforms.ts`: `rocks/<asset>.lod0.glb`, as `landform/<asset>`.)
// (And the town's v3 landmarks drawn from their Tripo files, `town/render/landmarks.ts`: `town/<asset>`, in their own file.)
const landforms = [...DRAWN_LANDFORMS.map(landformMeshKey), ...TOWN_DRAWN_LANDMARKS.map(townLandmarkMeshKey)];
for (const id of [...ROCK_ASSET_IDS, ...FLOOR_LOG_IDS, ...landforms]) {
    const file = landforms.includes(id) ? `rocks/${id.slice(id.indexOf("/") + 1)}.lod0.glb` : (ROCK_ASSET_IDS.includes(id) ? rockAssetInfo(id) : floorAssetInfo(id)).lods.find((l) => l.level === "lod0")?.file;
    if (!file || file.startsWith("gen:")) continue;
    const bytes = readFileSync(path.join(assets, file));
    const gltf = await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer, "");
    // (As the renderer: the first mesh's geometry, nothing of its node's transform.)
    let geometry: BufferGeometry | null = null;
    gltf.scene.traverse((o) => {
        if (!geometry && (o as Mesh).isMesh) geometry = (o as Mesh).geometry as BufferGeometry;
    });
    if (!geometry) throw new Error(`${id}: no mesh`);
    const g = geometry as BufferGeometry;
    const p = g.getAttribute("position");
    if (!(p.array instanceof Float32Array) || p.normalized) throw new Error(`${id}: positions not plain float32 (${p.array.constructor.name})`);
    const source = g.getIndex();
    const count = source ? source.count : p.count;
    const seen = new Map<string, number>();
    const positions: number[] = [];
    const index: number[] = [];
    for (let k = 0; k < count; k++) {
        const v = source ? source.getX(k) : k;
        const x = p.getX(v), y = p.getY(v), z = p.getZ(v);
        const key = `${x},${y},${z}`;
        let i = seen.get(key);
        if (i === undefined) {
            i = positions.length / 3;
            seen.set(key, i);
            positions.push(x, y, z);
        }
        index.push(i);
    }
    if (positions.length / 3 > 65535) throw new Error(`${id}: too many corners for 16-bit`);
    const f32 = Float32Array.from(positions);
    const u16 = Uint16Array.from(index);
    out[id] = {file, sha: createHash("sha256").update(bytes).digest("hex").slice(0, 16), positions: Buffer.from(f32.buffer).toString("base64"), index: Buffer.from(u16.buffer).toString("base64")};
    console.log(id, `${index.length / 3} triangles, ${positions.length / 3} corners`);
}
// (The town's landmarks in their own file, `islands/town/landmark-meshes.json`: the town's roofs read them, not the wild's rocks.)
const town = Object.fromEntries(Object.entries(out).filter(([id]) => id.startsWith("town/")));
for (const id of Object.keys(town)) delete out[id];
writeFileSync(path.join(root, "src/ark-scene/collide/rock-meshes.json"), JSON.stringify(out) + "\n");
writeFileSync(path.join(root, "src/ark-scene/islands/town/landmark-meshes.json"), JSON.stringify(town) + "\n");
console.log("wrote src/ark-scene/collide/rock-meshes.json and src/ark-scene/islands/town/landmark-meshes.json");
