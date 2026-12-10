import {pavementGraph, KEEP_LEFT} from "@/ark-scene/humans/pavements";
import {townStreetPosts} from "@/ark-scene/islands/town/render/scenery";
import {townPlan} from "@/ark-scene/islands/town/plan";
const plan = townPlan(); const t0 = Date.now(); const g = pavementGraph(plan); console.log("graph ms", Date.now() - t0, "nodes", g.nodes?.length ?? "?", "edges", g.edges.length, "main", g.main?.length);
const posts = townStreetPosts(plan);
const BODY = 0.22; const hit = new Map<number, any>();
for (const e of g.edges) for (let i = 1; i < e.line.length; i++) {
  const p = e.line[i - 1], q = e.line[i]; const L = Math.hypot(q.x - p.x, q.z - p.z) || 1e-9; const n = Math.max(1, Math.ceil(L / 0.2));
  for (let k = 0; k <= n; k++) { const u = k / n; const x = p.x + (q.x - p.x) * u, z = p.z + (q.z - p.z) * u; const dx = (q.x - p.x) / L, dz = (q.z - p.z) / L;
    const kk = e.keep[i - 1] + (e.keep[i] - e.keep[i - 1]) * u; for (const side of e.kind === "pavement" || e.kind === "path" ? [KEEP_LEFT * kk, -KEEP_LEFT * kk] : [0]) { const px = x + dz * side, pz = z - dx * side;
      posts.forEach((t, j) => { if (Math.abs(px - t.x) > 3 || Math.abs(pz - t.z) > 3) return; const d = Math.hypot(px - t.x, pz - t.z) - t.r; if (d < BODY && d < (hit.get(j)?.d ?? 9)) hit.set(j, {d, kind: e.kind, len: L}); }); } }
}
const by: Record<string, number> = {}; for (const j of hit.keys()) by[posts[j].kind] = (by[posts[j].kind] ?? 0) + 1;
console.log("posts within a walker's body of a walked line:", hit.size, JSON.stringify(by));
for (const [j, h] of [...hit]) console.log(" ", posts[j].kind, posts[j].x.toFixed(1), posts[j].z.toFixed(1), "gap", h.d.toFixed(2), h.kind, h.len.toFixed(1));
const thr: Record<string, number> = {}; let n = 0; for (const [j, h] of hit) if (h.d < 0) { n++; thr[posts[j].kind] = (thr[posts[j].kind] ?? 0) + 1; } console.log("THROUGH (body overlaps the post)", n, JSON.stringify(thr));
