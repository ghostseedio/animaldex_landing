import {townPlan} from "@/ark-scene/islands/town/plan";
import {islandSource} from "@/ark-control/islands";
import {LazyTerrain, standingCell, type Terrain} from "@/ark-control/terrain";
import {CentredTerrain, practiceTownPens} from "@/ark-practice/terrain";
import {PracticeRoom} from "@/ark-practice/room";
import {townWorldSampler} from "@/ark-scene/islands/town/sampler";
import {townColliderSet} from "@/ark-scene/islands/town/colliders";
import {NO_INPUT} from "@/ark-control/movement";
import {ControlMover, ControlWorld} from "@/ark-scene/control/mover";
const plan = townPlan() as unknown as {buildings: Array<{id: string; kind: string; roof: string; at: {x: number; z: number; w: number; d: number; rot: number}; top: number}>};
const flat = plan.buildings.filter((b) => b.roof === "flat");
const open: string[] = [];
const live = new LazyTerrain(await islandSource("town", townWorldSampler(open, {x: 0, z: 0}, townColliderSet(open, {x: 0, z: 0})), {open}), 1 << 16);
const only = process.argv[2];
const world = ControlWorld.of({town: {terrain: live}});
let n = 0;
for (const b of flat.filter((b) => !only || b.id === only)) {
  const {x, z} = b.at;
  const rt = (live.cell(x, z) as unknown as {roof?: number}).roof ?? NaN; const sc = standingCell(live as unknown as Terrain, x, z, "ground", rt);
  let clock = 0;
  const m = new ControlMover(world, {id: `00000000-0000-4000-8000-0000000002${String(++n).padStart(2, "0")}`, slug: process.env.SLUG ?? "jackdaw", zone: sc.cell?.zone ?? "urban_wildlife", area: null} as never, {x, z, yaw: 0, y: sc.ground, mode: "ground"} as never, {selfCheck: process.env.NOCHECK ? false : true, now: () => clock});
  const p0 = m.pose();
  const blocks = new Map<string, number>(); const step = (inp: typeof NO_INPUT, k: number) => { let p = m.pose(); for (let i = 0; i < k; i++) { clock += 1000 / 60; p = m.step(inp, 1 / 60); const st = (m as unknown as {s: {blocked?: string; mode: string; clip: string}}).s; const key = `${st.blocked ?? "-"}/${st.clip}`; blocks.set(key, (blocks.get(key) ?? 0) + 1); } return p; };
  const res: string[] = [];
  for (const [dx, dz] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) {
    const a = m.pose();
    const p = step({...NO_INPUT, dirX: dx, dirZ: dz, amount: 0.6}, 60);
    res.push(`${dx},${dz}:${Math.hypot(p.x - a.x, p.z - a.z).toFixed(2)}m yaw${p.yaw.toFixed(2)} ${p.mode}`);
  }
  const up = step({...NO_INPUT, takeoff: true, vertical: 1}, 60);
  console.log(b.id, b.kind, `roof ${rt.toFixed(2)} stand ${sc.ground.toFixed(2)} onRoof ${Boolean(sc.cell?.onRoof)} top ${b.top.toFixed(2)} start ${p0.mode} y${p0.y.toFixed(2)}`, res.join(" | "), `takeoff ${up.mode} y${up.y.toFixed(2)}`, `corr ${(m as unknown as {corrections: number}).corrections}`, JSON.stringify([...blocks]));
}
