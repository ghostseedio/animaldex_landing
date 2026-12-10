// Probe helper (never commit): WORLD-ART's GLB landforms (not the columns) as landforms.ts draws them, from their lod0 GLBs.
import {readFileSync} from "node:fs";
import path from "node:path";
import {Matrix4, Quaternion, Vector3, type BufferGeometry, type Mesh} from "three";
import {GLTFLoader} from "three/examples/jsm/loaders/GLTFLoader.js";
import {MeshoptDecoder} from "three/examples/jsm/libs/meshopt_decoder.module.js";
import {COLUMN_KINDS, landformPieces} from "@/ark-scene/islands/wild/art/landforms";
import {RockSurfaces, type RockShape} from "@/ark-control/rock-surfaces";
export const SKIP = new Set(["travellers-palm-a"]);
export function lfPlaces() {
    const m = new Matrix4(), q = new Quaternion(), up = new Vector3(0, 1, 0), lieTurn = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), Math.PI / 2);
    const out: Array<{id: string; shape: string; m: number[]; r: number; asset: string; lie: boolean}> = [];
    landformPieces().forEach((p, n) => {
        if (p.asset in COLUMN_KINDS || p.float || SKIP.has(p.asset)) return;
        q.setFromAxisAngle(up, p.yaw);
        if (p.lie) q.multiply(lieTurn);
        m.compose(new Vector3(p.x, p.y, p.z), q, p.lie ? new Vector3(p.scale, p.scale, p.scale) : new Vector3(p.scale, p.scale * p.stretch, p.scale));
        out.push({id: `landform:${p.asset}:${n}`, shape: p.asset, m: Array.from(m.elements), r: p.radius, asset: p.asset, lie: p.lie});
    });
    return out;
}
export async function lfSurfaces(): Promise<RockSurfaces> {
    await MeshoptDecoder.ready;
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
    const shapes = new Map<string, RockShape>();
    for (const p of lfPlaces()) {
        if (shapes.has(p.shape)) continue;
        const bytes = readFileSync(path.join(process.cwd(), "public/ark/assets/v1/rocks", `${p.shape}.lod0.glb`));
        const gltf = await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer, "");
        let g: BufferGeometry | null = null;
        gltf.scene.traverse((o) => { if (!g && (o as Mesh).isMesh) g = (o as Mesh).geometry as BufferGeometry; });
        const geo = g as unknown as BufferGeometry;
        const pos = geo.getAttribute("position");
        const positions = new Float32Array(pos.count * 3);
        for (let i = 0; i < pos.count; i++) { positions[i * 3] = pos.getX(i); positions[i * 3 + 1] = pos.getY(i); positions[i * 3 + 2] = pos.getZ(i); }
        const idx = geo.getIndex();
        const index = idx ? Uint32Array.from(idx.array) : Uint32Array.from({length: pos.count}, (_, i) => i);
        shapes.set(p.shape, {positions, index});
    }
    return new RockSurfaces(shapes, lfPlaces());
}
