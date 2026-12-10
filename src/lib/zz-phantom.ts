import "@/lib/ark-world-v3-first";
import {townPlan} from "@/ark-scene/islands/town/plan";
import {townTrees, townZooTrees} from "@/ark-scene/islands/town/trees";
import {zooLayout, launchEnclosures} from "@/ark-scene/islands/town/areas";
import {townObstacles} from "@/ark-scene/islands/town/obstacles";
const plan = townPlan(); const open = launchEnclosures();
const all = [...townTrees(plan), ...townZooTrees(zooLayout(open, plan), plan)];
const byPlace = new Map(all.filter((t) => !t.low).map((t) => [`${t.x},${t.z}`, t]));
const low = new Map(all.filter((t) => t.low).map((t) => [`${t.x},${t.z}`, t]));
let n = 0; const why: Record<string, number> = {}; const ex: string[] = [];
for (const o of townObstacles(plan, open)) {
    if (o.kind !== "tree" || o.soft) continue;
    if (byPlace.has(`${o.x},${o.z}`)) continue;
    n++;
    const k = `${o.x},${o.z}`;
    let near = Infinity; let nt: any = null;
    for (const t of all) { const d = Math.hypot(t.x - o.x, t.z - o.z); if (d < near) { near = d; nt = t; } }
    const r = low.has(k) ? "low tree drawn here" : near < 0.5 ? `drawn tree ${near.toFixed(2)} m away` : near < 3 ? "drawn tree within 3 m" : "no drawn tree within 3 m";
    why[r] = (why[r] ?? 0) + 1;
    if (ex.length < 8) ex.push(`${o.id} @${o.x.toFixed(1)},${o.z.toFixed(1)} r${o.r} nearest ${near.toFixed(2)} ${nt?.asset} low=${nt?.low}`);
}
console.log("phantom", n, why); console.log(ex.join("\n"));
