import "@/lib/ark-world-v3-first";
import {openIsland} from "@/ark-control/islands";
import {LazyTerrain} from "@/ark-control/terrain";
async function main() {
const island = await openIsland("wild", {code: "test"});
const t = new LazyTerrain(island, 1 << 21);
const list = t.trees!.list;
const byHost = new Map<string, typeof list[number][]>();
for (const p of list) if (p.tag !== "leaf") (byHost.get(p.host) ?? byHost.set(p.host, []).get(p.host)!).push(p);
const q = (a: number[], f: number) => { const s = a.slice().sort((x, y) => x - y); return s.length ? +s[Math.floor(f * (s.length - 1))].toFixed(2) : NaN; };
const axis = (s: any, h: number) => { const c = s.cone; return {x: c ? s.x + c.lx * (h - c.y) : s.x, z: c ? s.z + c.lz * (h - c.y) : s.z, r: Math.max(c ? s.r + c.taper * (h - c.y) : s.r, 0.02)}; };
const out = (s: any, p: {x: number; y: number; z: number}) => { const a = axis(s, Math.min(p.y, s.y1 - 0.05)); return Math.hypot(p.x - a.x, p.z - a.z) - a.r; };
const rules: number[] = [], junc: number[] = [], cmp: number[] = []; let flat = 0;
let tried = 0, reached = 0, noTrunk = 0;
const gaps: number[] = [], steps: number[] = [], rise: number[] = [], straightFloat: number[] = [], startOut: number[] = [], lastOut: number[] = [];
for (const [host, ps] of byHost) {
  const trunk = t.solids!.near(ps[0].x, ps[0].z, 12).find((s) => s.id === `trunk:${host}`);
  if (!trunk) { noTrunk++; continue; }
  for (const p0 of ps) {
    if (p0.tag !== "branch") continue;
    const o0 = out(trunk, p0);
    if (o0 < 1) continue;
    tried++; startOut.push(o0);
    let p = p0, n = 0, low = p0.y, high = p0.y;
    while (out(trunk, p) > 0.45 && n < 40) {
      const here = out(trunk, p);
      let best: any = null, bs = Infinity;
      for (const c of ps) {
        const d = Math.hypot(c.x - p.x, c.y - p.y, c.z - p.z);
        if (d > 1.2 || d < 0.05) continue;
        const gain = here - out(trunk, c);
        if (gain < 0.1) continue;
        const score = d - 2 * gain + Math.abs(c.y - p.y);
        if (score < bs) { bs = score; best = c; }
      }
      if (!best) break;
      gaps.push(Math.hypot(best.x - p.x, best.y - p.y, best.z - p.z));
      p = best; n++; low = Math.min(low, p.y); high = Math.max(high, p.y);
    }
    lastOut.push(out(trunk, p));
    { const a = axis(trunk, p0.y); const l = Math.hypot(p0.x - a.x, p0.z - a.z) || 1; const ox = (p0.x - a.x) / l, oz = (p0.z - a.z) / l;
      const lean = p0.ny > 0.2 ? -(p0.nx * ox + p0.nz * oz) / p0.ny : 0; const r = Math.min(Math.max(lean, 0), 1.2);
      rules.push(r); if (p0.ny <= 0.2) flat++;
      const hj = Math.max(p0.y - r * o0, trunk.y0 + 0.4); junc.push(p0.y - hj);
      if (out(trunk, p) <= 0.45) cmp.push((p.y - p0.y) - (hj - p0.y) * (o0 - out(trunk, p)) / o0); }
    if (out(trunk, p) <= 0.45) { reached++; steps.push(n); rise.push(p.y - p0.y); }
    straightFloat.push(p0.y - low);
  }
}
console.log({tried, reached, share: +(reached / tried).toFixed(3), noTrunk});
console.log("start out p50/p90", q(startOut, .5), q(startOut, .9), "last out of failures p50", q(lastOut.filter((x) => x > 0.45), .5));
console.log("steps p50/p90", q(steps, .5), q(steps, .9), "gap p50/p90/max", q(gaps, .5), q(gaps, .9), q(gaps, 1));
console.log("path end minus start y (reached) p10/p50/p90", q(rise, .1), q(rise, .5), q(rise, .9));
console.log("rise per m p10/50/90", q(rules,.1), q(rules,.5), q(rules,.9), "ny<=0.2", flat, "drop to junction p50/p90", q(junc,.5), q(junc,.9), "chain y minus rule y at chain end p10/50/90", q(cmp,.1), q(cmp,.5), q(cmp,.9));
}
void main();
