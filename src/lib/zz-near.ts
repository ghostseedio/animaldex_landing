import "@/lib/ark-world-v3-first";
import {townPlan} from "@/ark-scene/islands/town/plan";
const plan: any = townPlan();
const P = [[-128, 215], [-44.1, -68.6], [26.4, -129.5], [-84.8, -49], [-164.5, -290.8]];
const seen = new Set<any>();
function walk(o: any, path: string, depth: number) {
    if (!o || typeof o !== "object" || depth > 4 || seen.has(o)) return; seen.add(o);
    if (typeof o.x === "number" && typeof o.z === "number") for (const [px, pz] of P) { const d = Math.hypot(o.x - px, o.z - pz); if (d < 6) console.log(`(${px},${pz}) ${d.toFixed(1)} m: ${path} ${JSON.stringify(o).slice(0, 160)}`); }
    for (const k of Object.keys(o)) walk(o[k], `${path}.${k}`, depth + 1);
}
walk(plan, "plan", 0);
