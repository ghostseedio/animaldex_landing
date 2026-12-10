import {pavementGraph, KEEP_LEFT} from "@/ark-scene/humans/pavements";
import {townTrees} from "@/ark-scene/islands/town/trees";
import {townPlan} from "@/ark-scene/islands/town/plan";
const plan = townPlan(); const g = pavementGraph(plan);
const trees = townTrees(plan).filter((t) => !t.low);
console.log("trees", trees.length, "street pits", plan.treePits?.length);
const BODY = 0.22; const hit = new Map<number, {d: number; kinds: Set<string>}>();
for (const e of g.edges) for (let i = 1; i < e.line.length; i++) {
  const p = e.line[i - 1], q = e.line[i]; const L = Math.hypot(q.x - p.x, q.z - p.z) || 1e-9; const n = Math.max(1, Math.ceil(L / 0.2));
  for (let k = 0; k <= n; k++) { const u = k / n; const x = p.x + (q.x - p.x) * u, z = p.z + (q.z - p.z) * u; const dx = (q.x - p.x) / L, dz = (q.z - p.z) / L;
    for (const side of e.kind === "pavement" || e.kind === "path" ? [KEEP_LEFT, -KEEP_LEFT] : [0]) { const px = x + dz * side, pz = z - dx * side;
      trees.forEach((t, j) => { const d = Math.hypot(px - t.x, pz - t.z) - Math.max(t.trunk, 0.12); if (d < BODY) { const h = hit.get(j) ?? {d, kinds: new Set()}; h.d = Math.min(h.d, d); h.kinds.add(e.kind); hit.set(j, h); } }); } }
}
console.log("trunks within a walker's body of a walked line:", hit.size);
for (const [j, h] of [...hit].slice(0, 10)) console.log(" ", trees[j].x.toFixed(1), trees[j].z.toFixed(1), "trunk", trees[j].trunk.toFixed(2), "gap", h.d.toFixed(2), [...h.kinds].join(","));
