import "@/lib/ark-world-v3-first";
import {openIsland} from "@/ark-control/islands";
import {LazyTerrain} from "@/ark-control/terrain";
import {LimbLines} from "@/ark-control/limb-lines";
async function main() {
  const island = await openIsland("wild", {code: "test"});
  const t = new LazyTerrain(island, 1 << 21);
  let t0 = performance.now();
  const L = new LimbLines(t.trees!, t.solids!);
  console.log("build ms", (performance.now() - t0).toFixed(1), "limbs", L.count);
  const pts: number[] = [];
  for (let i = 0; i < 200000; i++) { const p = t.trees!.list[i % t.trees!.list.length]; pts.push(p.x + Math.sin(i) * 3, p.z + Math.cos(i) * 3); }
  for (const [label, f] of [["limb top", (x: number, z: number) => L.top(x, z, t.trees!)], ["place top", (x: number, z: number) => t.trees!.top(x, z)], ["cell", (x: number, z: number) => t.cell(x, z)]] as const) {
    t0 = performance.now(); let s = 0;
    for (let i = 0; i < pts.length; i += 2) { const v = (f as any)(pts[i], pts[i + 1]); s += typeof v === "number" && Number.isFinite(v) ? 1 : 0; }
    console.log(label, "us/call", ((performance.now() - t0) * 1000 / (pts.length / 2)).toFixed(2), s);
  }
}
void main();
