import {readFileSync} from "node:fs";
import {GLTFLoader} from "three/examples/jsm/loaders/GLTFLoader.js";
import {MeshoptDecoder} from "three/examples/jsm/libs/meshopt_decoder.module.js";
import manifest from "../ark-scene/assets-manifest.json" with {type: "json"};
import {assetTrunkFit} from "../ark-scene/tree-climb";
import {townTrees} from "../ark-scene/islands/town/trees";
import {townPlan} from "../ark-scene/islands/town/plan";
await MeshoptDecoder.ready;
const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
const A: any = (manifest as any).assets ?? manifest;
const counts: Record<string, number> = {}; for (const t of townTrees(townPlan())) if (!t.low) counts[t.asset] = (counts[t.asset] ?? 0) + 1;
for (const asset of Object.keys(counts)) {
    const info = A[asset]; const fit = assetTrunkFit(asset); if (!info || !fit) { console.log(asset, "no info/fit"); continue; }
    const b = readFileSync(`public/ark/assets/v1/${info.lods[0].file}`);
    const g: any = await loader.parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer, "");
    let geo: any = null; g.scene.traverse((o: any) => { if (!geo && o.isMesh) geo = o.geometry; });
    const p = geo.attributes.position; const idx = geo.index; const wood = info.wood_tris?.[0] ?? 0;
    let foot = Infinity; for (let i = 0; i < p.count; i++) foot = Math.min(foot, p.getY(i));
    const out: string[] = [];
    for (const h of [0.15, 0.5]) {
        const y = foot + h; const pts: Array<[number, number]> = [];
        for (let t = 0; t < wood; t++) {
            const v = [0, 1, 2].map((k) => idx.getX(t * 3 + k)).map((i: number) => [p.getX(i), p.getY(i), p.getZ(i)]);
            for (let e = 0; e < 3; e++) { const a = v[e], c = v[(e + 1) % 3]; if ((a[1] - y) * (c[1] - y) < 0) { const f = (y - a[1]) / (c[1] - a[1]); pts.push([a[0] + (c[0] - a[0]) * f, a[2] + (c[2] - a[2]) * f]); } }
        }
        const cx = fit.cx + fit.lx * h, cz = fit.cz + fit.lz * h; const rf = fit.r0 + fit.taper * h;
        const near = pts.map(([x, z]) => Math.hypot(x - cx, z - cz)).filter((d) => d < 3).sort((a, b) => a - b);
        out.push(`h${h}: fit r ${rf.toFixed(2)} drawn wood r p50 ${near.length ? near[Math.floor(near.length / 2)].toFixed(2) : "none"} max ${near.length ? near.at(-1)!.toFixed(2) : "-"} (${near.length} pts)`);
    }
    console.log(asset, `x${counts[asset]}`, out.join(" | "));
}
