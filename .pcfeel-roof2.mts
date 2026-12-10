import {townPlan} from "@/ark-scene/islands/town/plan";
import {islandSource} from "@/ark-control/islands";
import {LazyTerrain} from "@/ark-control/terrain";
import {townWorldSampler} from "@/ark-scene/islands/town/sampler";
import {townColliderSet} from "@/ark-scene/islands/town/colliders";
const plan = townPlan() as unknown as {buildings: Array<{id: string; kind: string; roof: string; eaves: number; top: number; at: {x: number; z: number; w: number; d: number; rot: number}}>};
const b = plan.buildings.find((b) => b.id === (process.argv[2] ?? "flats-1"))!;
const open: string[] = [];
const live = new LazyTerrain(await islandSource("town", townWorldSampler(open, {x: 0, z: 0}, townColliderSet(open, {x: 0, z: 0})), {open}), 1 << 16);
const c = Math.cos(b.at.rot), s = Math.sin(b.at.rot);
console.log(b.id, "w", b.at.w.toFixed(1), "d", b.at.d, "eaves", b.eaves, "top", b.top, "ground", live.height(b.at.x, b.at.z).toFixed(2));
for (const lz of [0, b.at.d / 2 - 0.3]) {
  const row: string[] = [];
  for (let lx = -b.at.w / 2 - 0.5; lx <= b.at.w / 2 + 0.5; lx += 1) {
    const x = b.at.x + lx * c + lz * s, z = b.at.z - lx * s + lz * c;
    const cell = live.cell(x, z) as unknown as {roof?: number; flags: number};
    row.push(`${lx.toFixed(1)}:${cell.roof?.toFixed(2) ?? "-"}`);
  }
  console.log("lz", lz.toFixed(1), row.join(" "));
}
const solids = (live as unknown as {solids: {touching: (x: number, z: number, y: number, b: {radius: number; height: number}) => Array<{id: string; kind: string; y0: number; y1: number}>}}).solids;
const r = live.cell(b.at.x, b.at.z) as unknown as {roof?: number};
console.log("touching at centre on roof:", JSON.stringify(solids.touching(b.at.x, b.at.z, r.roof!, {radius: 0.15, height: 0.3}).map((o) => ({id: o.id, kind: o.kind, y0: +o.y0.toFixed(2), y1: +o.y1.toFixed(2)}))));
console.log("touching 2m off centre:", JSON.stringify(solids.touching(b.at.x + 2 * c, b.at.z - 2 * s, r.roof!, {radius: 0.15, height: 0.3}).map((o) => ({id: o.id, kind: o.kind, y0: +o.y0.toFixed(2), y1: +o.y1.toFixed(2)}))));
