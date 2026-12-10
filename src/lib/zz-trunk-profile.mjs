import {readFileSync} from "node:fs";
import path from "node:path";
import {pathToFileURL} from "node:url";
const root = process.cwd();
const nm = path.join(root, "node_modules");
const {GLTFLoader} = await import(pathToFileURL(path.join(nm, "three/examples/jsm/loaders/GLTFLoader.js")).href);
const {MeshoptDecoder} = await import(pathToFileURL(path.join(nm, "three/examples/jsm/libs/meshopt_decoder.module.js")).href);
const manifest = JSON.parse(readFileSync(path.join(root, "src/ark-scene/assets-manifest.json"), "utf8"));
const base = path.join(root, "public", manifest.base);
const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);
const S = 16;
for (const id of process.argv.slice(2)) {
    const lod = manifest.assets[id].lods.find((l) => l.level === "lod0");
    const buf = readFileSync(path.join(base, lod.file));
    const gltf = await new Promise((res, rej) => loader.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), "", res, rej));
    let g = null;
    gltf.scene.traverse((o) => { if (!g && o.isMesh) { g = o.geometry; o.updateMatrixWorld(true); g = g.clone().applyMatrix4(o.matrixWorld); } });
    const P = g.getAttribute("position"), W = g.getAttribute("color_1"), I = g.index;
    // wood vertices
    const pts = [];
    for (let t = 0; t < I.count; t++) { const i = I.getX(t); if (W.getZ(i) > 0.002 || W.getW(i) > 0.002) continue; pts.push([P.getX(i), P.getY(i), P.getZ(i)]); }
    const minY = Math.min(...pts.map((p) => p[1]));
    const info = manifest.assets[id];
    const rows = [];
    for (const h of [0, 0.25, 0.5, 0.75, 1, 1.5, 2, 2.5, 3, 4, 5, 6]) {
        const r = new Array(S).fill(0);
        for (const [x, y, z] of pts) { if (Math.abs(y - minY - h) > 0.12) continue; const d = Math.hypot(x, z); if (d > 8) continue; const s = Math.floor(((Math.atan2(z, x) + Math.PI) / (2 * Math.PI)) * S) % S; r[s] = Math.max(r[s], d); }
        rows.push(`h${h.toFixed(2).padStart(5)} max ${Math.max(...r).toFixed(2)} min ${Math.min(...r).toFixed(2)} | ${r.map((v) => v.toFixed(1)).join(" ")}`);
    }
    console.log(id, "trunk_radius", info.trunk_radius, "height", info.height, "minY", minY.toFixed(2), "\n" + rows.join("\n"));
}
