import "@/lib/ark-world-v3-first";
import {townPlan} from "@/ark-scene/islands/town/plan";
import {buildingSolid} from "@/ark-scene/islands/town/roof-perch";
const b = townPlan().buildings.find((q) => q.id === "lighthouse")!;
console.log(JSON.stringify(b.at), b.top);
const p = buildingSolid(b);
let y0 = Infinity, y1 = -Infinity, x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
for (let k = 0; k < p.length; k += 3) { x0 = Math.min(x0, p[k]); x1 = Math.max(x1, p[k]); y0 = Math.min(y0, p[k + 1]); y1 = Math.max(y1, p[k + 1]); z0 = Math.min(z0, p[k + 2]); z1 = Math.max(z1, p[k + 2]); }
console.log(p.length / 9, {x0, x1, y0, y1, z0, z1});
