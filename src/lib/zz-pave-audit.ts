import {pavementGraph, KEEP_LEFT} from "@/ark-scene/humans/pavements";
import {townSolids, solidDistance} from "@/ark-scene/islands/town/solids";
import {townPlan} from "@/ark-scene/islands/town/plan";
const plan = townPlan();
const solids = townSolids([], plan);
const kinds = new Map<string, number>(); for (const s of solids) kinds.set(s.kind, (kinds.get(s.kind) ?? 0) + 1);
console.log("solids", solids.length, JSON.stringify(Object.fromEntries(kinds)));
const ids = new Map<string, number>(); for (const s of solids) { const p = s.id.split(/[:\/-]/)[0]; ids.set(p, (ids.get(p) ?? 0) + 1); } console.log("id prefixes", JSON.stringify(Object.fromEntries([...ids].sort((a, b) => b[1] - a[1]).slice(0, 30))));
const g = pavementGraph(plan);
const BODY = 0.22;
const hit = new Map<string, {kind: string; edgeKinds: Set<string>; d: number}>();
let samples = 0;
for (const e of g.edges) {
  for (let i = 1; i < e.line.length; i++) {
    const p = e.line[i - 1], q = e.line[i]; const L = Math.hypot(q.x - p.x, q.z - p.z) || 1e-9; const n = Math.max(1, Math.ceil(L / 0.2));
    for (let k = 0; k <= n; k++) {
      const u = k / n; const x = p.x + (q.x - p.x) * u, z = p.z + (q.z - p.z) * u; const dx = (q.x - p.x) / L, dz = (q.z - p.z) / L;
      const sides = e.kind === "pavement" || e.kind === "path" ? [KEEP_LEFT, -KEEP_LEFT] : [0];
      for (const side of sides) {
        samples++;
        const px = x + dz * side, pz = z - dx * side;
        for (const s of solids) {
          if (s.kind === "pond" || s.kind === "bed" || s.kind === "bush" || s.kind === "deck") continue;
          const d = solidDistance(s, px, pz);
          if (d < BODY) { const h = hit.get(s.id) ?? {kind: s.kind, edgeKinds: new Set(), d}; h.edgeKinds.add(e.kind); h.d = Math.min(h.d, d); hit.set(s.id, h); }
        }
      }
    }
  }
}
console.log("edges", g.edges.length, "samples", samples, "solids walked through (within a 0.22 m body):", hit.size);
const by = new Map<string, number>(); for (const [id, h] of hit) { const k = h.kind + " " + id.split(/[:\/]/)[0]; by.set(k, (by.get(k) ?? 0) + 1); }
console.log(JSON.stringify(Object.fromEntries(by)));
for (const [id, h] of [...hit].slice(0, 12)) console.log(" ", id, h.kind, [...h.edgeKinds].join(","), h.d.toFixed(2));
