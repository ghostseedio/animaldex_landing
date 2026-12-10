import {townPlan} from "@/ark-scene/islands/town/plan";
import {islandSource} from "@/ark-control/islands";
import {LazyTerrain, standingCell, type Terrain} from "@/ark-control/terrain";
import {CentredTerrain, practiceTownPens} from "@/ark-practice/terrain";
import {townWorldSampler} from "@/ark-scene/islands/town/sampler";
import {townColliderSet} from "@/ark-scene/islands/town/colliders";
const plan = townPlan() as unknown as {buildings: Array<{id: string; roof: string; at: {x: number; z: number; w: number; d: number; rot: number}}>};
const open: string[] = [];
const live = new LazyTerrain(await islandSource("town", townWorldSampler(open, {x: 0, z: 0}, townColliderSet(open, {x: 0, z: 0})), {open}), 1 << 16);
const centre = {x: 601.2, z: -249};
const sampler = townWorldSampler(open, centre, townColliderSet(open, centre));
const practice = new CentredTerrain("town", sampler.half ?? 300, sampler, centre, await practiceTownPens(sampler, open, centre));
for (const id of ["flats-2", "flats-3", "flats-1"]) {
  const b = plan.buildings.find((q) => q.id === id)!;
  const c = Math.cos(b.at.rot), s = Math.sin(b.at.rot);
  const out: string[] = [];
  for (const [lx, lz] of [[0, 0], [b.at.w / 2 - 0.4, 0], [b.at.w / 2 - 0.4, b.at.d / 2 - 0.4], [0, b.at.d / 2 - 0.4], [-(b.at.w / 2 - 0.4), 0]]) {
    const x = b.at.x + lx * c + lz * s, z = b.at.z - lx * s + lz * c;
    const lr = (live.cell(x, z) as unknown as {roof?: number}).roof;
    const pr = (practice.cell(x + centre.x, z + centre.z) as unknown as {roof?: number} | null)?.roof;
    const ps = standingCell(practice as unknown as Terrain, x + centre.x, z + centre.z, "ground", lr ?? 0);
    out.push(`(${lx.toFixed(1)},${lz.toFixed(1)}) live ${lr?.toFixed(2)} prac ${pr?.toFixed(2)} pstand ${ps.ground.toFixed(2)}/${Boolean(ps.cell?.onRoof)}`);
  }
  console.log(id, b.at.rot.toFixed(2), out.join("  "));
}
