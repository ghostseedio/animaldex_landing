import "@/lib/ark-world-v3-first";
import {openIsland} from "@/ark-control/islands";
import {LazyTerrain, CELL} from "@/ark-control/terrain";
import {limbRise} from "@/ark-control/limb-rise";
import {limbLinesOf} from "@/ark-control/limb-lines";
async function main() {
const island = await openIsland("wild", {code: "test"});
const t = new LazyTerrain(island, 1 << 21);
const list = t.trees!.list;
const q = (a: number[], f: number) => { const s = a.slice().sort((x, y) => x - y); return s.length ? +s[Math.floor(f * (s.length - 1))].toFixed(2) : NaN; };
const axis = (s: any, h: number) => { const c = s.cone; return {x: c ? s.x + c.lx * (h - c.y) : s.x, z: c ? s.z + c.lz * (h - c.y) : s.z, r: Math.max(c ? s.r + c.taper * (h - c.y) : s.r, 0.02)}; };
const topAt = (x: number, z: number) => { const c = t.cell(x, z); if (!c) return -Infinity; const g = t.height(x, z); if (c.flags & CELL.CLIMB) return g + Math.max(c.climbTop, 0) + 0.2; return c.flags & CELL.WALK ? g + 0.4 : -Infinity; };
let n = 0, over = 0; const excess: number[] = [], under: number[] = [];
const trunks = new Map<string, any>();
for (const p of list) {
  if (p.tag !== "branch") continue;
  let tr = trunks.get(p.host);
  if (tr === undefined) { tr = t.solids!.near(p.x, p.z, 12).find((s) => s.id === `trunk:${p.host}`) ?? null; trunks.set(p.host, tr); }
  if (!tr) continue;
  const a = axis(tr, Math.min(p.y, tr.y1));
  const l = Math.hypot(p.x - a.x, p.z - a.z); const out = l - a.r;
  if (out < 1) continue;
  const ox = (p.x - a.x) / l, oz = (p.z - a.z) / l;
  const rise = limbRise(p, ox, oz);
  const to = Math.min(Math.max(p.y - rise * out, tr.y0 + 0.4), tr.y1 - 0.05, p.y);
  n++;
  let worst = -Infinity;
  for (let k = 0.05; k <= 1; k += 0.05) {
    const x = a.x + ox * (a.r + out * (1 - k)), z = a.z + oz * (a.r + out * (1 - k));
    const y = p.y + (to - p.y) * k;
    worst = Math.max(worst, y - topAt(x, z));
  }
  if (worst > 0.05) { over++; excess.push(worst);
    if (over <= 2) { const LL = limbLinesOf(t.trees!, t.solids!); console.log("limb", p.id, "count", LL.count, "out", out.toFixed(2), "y", p.y.toFixed(2), "to", to.toFixed(2));
      for (let k = 0.05; k <= 1; k += 0.15) { const x = a.x + ox * (a.r + out * (1 - k)), z = a.z + oz * (a.r + out * (1 - k)); const c = t.cell(x, z)!; console.log(k.toFixed(2), "line", (p.y + (to - p.y) * k).toFixed(2), "top", topAt(x, z).toFixed(2), "ground", t.height(x, z).toFixed(2), "flags", c.flags, "climbTop", c.climbTop.toFixed(2), "depth", c.depth, "limbTop", LL.top(x, z, t.trees!).toFixed(2)); } } }
  under.push(worst);
}
console.log({limbs: n, over, share: +(over / n).toFixed(3), excessP50: q(excess, .5), excessP90: q(excess, .9), worstP50: q(under, .5)});
}
void main();
