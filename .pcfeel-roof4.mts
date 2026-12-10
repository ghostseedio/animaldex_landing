import {townPlan} from "@/ark-scene/islands/town/plan";
import {CentredTerrain, practiceTownPens} from "@/ark-practice/terrain";
import {PracticeRoom} from "@/ark-practice/room";
import {townWorldSampler} from "@/ark-scene/islands/town/sampler";
import {townColliderSet} from "@/ark-scene/islands/town/colliders";
import {NO_INPUT} from "@/ark-control/movement";
const plan = townPlan() as unknown as {buildings: Array<{id: string; roof: string; at: {x: number; z: number; w: number; d: number; rot: number}}>};
const open: string[] = [];
const centre = {x: 601.2, z: -249};
const sampler = townWorldSampler(open, centre, townColliderSet(open, centre));
const practice = new CentredTerrain("town", sampler.half ?? 300, sampler, centre, await practiceTownPens(sampler, open, centre));
const b = plan.buildings.find((q) => q.id === (process.argv[2] ?? "flats-2"))!;
const c = Math.cos(b.at.rot), s = Math.sin(b.at.rot);
const lx = b.at.w / 2 - 0.4, lz = 0;
const x = b.at.x + lx * c + lz * s + centre.x, z = b.at.z - lx * s + lz * c + centre.z;
const roof = (practice.cell(x, z) as unknown as {roof: number}).roof;
const logs: string[] = [];
const room = new PracticeRoom({animal: {id: "p-1", slug: "jackdaw", zone: "urban_wildlife", area: null} as never, start: {x, z, yaw: 0, y: roof + 2}, terrain: practice as never, now: 0, colliders: practice.colliders as never, log: (t: string) => logs.push(t)} as never);
let now = 0;
for (let i = 0; i < 150; i++) {
  now += 1000 / 60;
  const f = room.step({...NO_INPUT, vertical: -1}, 1 / 60, now) as unknown as {x: number; y: number; z: number; mode: string; notice?: string};
  if (i % 6 === 0 || i < 3) console.log(i, f.mode, (f.y - roof).toFixed(2), (f.x - x).toFixed(2), (f.z - z).toFixed(2), f.notice ?? "");
}
console.log(logs.slice(0, 5));
