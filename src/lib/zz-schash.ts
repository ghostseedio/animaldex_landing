import "@/lib/ark-world-v3-first";
import {createHash} from "node:crypto";
import {buildScenery} from "@/ark-scene/islands/town/render/scenery";
const sc: any = buildScenery(); const h = createHash("sha256");
[...sc.chunks.keys()].sort((a: number, b: number) => a - b).forEach((k: number) => { const c = sc.chunks.get(k); for (const g of ["decal", "solid", "glass", "net", "foliage"]) { const p = c[g]?.pos; if (p) h.update(Float32Array.from(p)); const col = c[g]?.col; if (col) h.update(Float32Array.from(col)); } });
console.log("scenery", h.digest("hex").slice(0, 16));
