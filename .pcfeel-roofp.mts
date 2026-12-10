import {townPlan} from "@/ark-scene/islands/town/plan";
import {islandSource} from "@/ark-control/islands";
import {LazyTerrain, type Terrain} from "@/ark-control/terrain";
import {CentredTerrain, practiceTownPens} from "@/ark-practice/terrain";
import {PracticeRoom} from "@/ark-practice/room";
import {townWorldSampler} from "@/ark-scene/islands/town/sampler";
import {townColliderSet} from "@/ark-scene/islands/town/colliders";
import {NO_INPUT} from "@/ark-control/movement";
import {ControlMover, ControlWorld} from "@/ark-scene/control/mover";
const plan = townPlan() as unknown as {buildings: Array<{id: string; kind: string; roof: string; at: {x: number; z: number; w: number; d: number; rot: number}; top: number}>};
const flat = plan.buildings.filter((b) => b.roof === "flat");
const open: string[] = [];
const only = process.argv[2];
const slug = process.env.SLUG ?? "jackdaw";
const live = new LazyTerrain(await islandSource("town", townWorldSampler(open, {x: 0, z: 0}, townColliderSet(open, {x: 0, z: 0})), {open}), 1 << 16);
const world = ControlWorld.of({town: {terrain: live}});
let n = 0;
type P = {x: number; y: number; z: number; mode: string; yaw: number; clip?: string};
for (const b of flat.filter((b) => !only || b.id === only)) {
  const centre = {x: 601.2, z: -249};
  const sampler = townWorldSampler(open, centre, townColliderSet(open, centre));
  const practice = new CentredTerrain("town", sampler.half ?? 300, sampler, centre, await practiceTownPens(sampler, open, centre));
  const c = Math.cos(b.at.rot), s = Math.sin(b.at.rot);
  const roofY = (live.cell(b.at.x, b.at.z) as unknown as {roof?: number}).roof!;
  for (const [tag, lx, lz] of [["mid", 0, 0], ["edge", b.at.w / 2 - 0.4, 0], ["corner", b.at.w / 2 - 0.4, b.at.d / 2 - 0.4]] as const) {
    const x = b.at.x + lx * c + lz * s, z = b.at.z - lx * s + lz * c;
    for (const side of ["live", "practice"] as const) {
      let step: (inp: typeof NO_INPUT) => P;
      let corr: () => number;
      const blocks = new Map<string, number>();
      if (side === "live") {
        let clock = 0;
        const m = new ControlMover(world, {id: `00000000-0000-4000-8000-0000000003${String(++n % 100).padStart(2, "0")}`, slug, zone: "urban_wildlife", area: null} as never, {x, z, yaw: Math.atan2(b.at.x - x, b.at.z - z) || 0, y: roofY + 2, mode: "air"} as never, {selfCheck: true, now: () => clock});
        step = (inp) => { clock += 1000 / 60; const p = m.step(inp, 1 / 60) as P; const st = (m as unknown as {s: {blocked?: string}}).s; if (st.blocked) blocks.set(st.blocked, (blocks.get(st.blocked) ?? 0) + 1); return p; };
        corr = () => (m as unknown as {corrections: number}).corrections;
      } else {
        let now = 0; let last = {corrections: 0};
        const room = new PracticeRoom({animal: {id: `p-${++n}`, slug, zone: "urban_wildlife", area: null} as never, start: {x: x + centre.x, z: z + centre.z, yaw: Math.atan2(b.at.x - x, b.at.z - z) || 0, y: roofY + 2}, terrain: practice as never, now: 0, colliders: practice.colliders as never, waterSurface: sampler.waterSurface ? (a: number, bb: number) => sampler.waterSurface!(a, bb) : undefined} as never);
        step = (inp) => { now += 1000 / 60; const f = room.step(inp, 1 / 60, now) as unknown as P & {corrections: number; notice?: string}; last = f; f.x -= centre.x; f.z -= centre.z; if (f.notice) blocks.set(f.notice, (blocks.get(f.notice) ?? 0) + 1); const bh = (f as unknown as {behaviour?: string | null}).behaviour; if (bh) blocks.set("bh:" + bh, (blocks.get("bh:" + bh) ?? 0) + 1); return f; };
        corr = () => last.corrections;
      }
      let p = step(NO_INPUT);
      const startMode = p.mode;
      // Down onto the roof.
      for (let i = 0; i < 240 && p.mode !== "ground"; i++) p = step({...NO_INPUT, vertical: -1});
      for (let i = 0; i < 30; i++) p = step(NO_INPUT);
      const landed = `${p.mode}@${(p.y - roofY).toFixed(2)}`;
      const moves: string[] = [];
      for (const [dx, dz] of [[-1, 0], [0, 1], [0, -1], [1, 0]]) {
        const a0 = p;
        for (let i = 0; i < 45; i++) p = step({...NO_INPUT, dirX: dx, dirZ: dz, amount: 0.5});
        moves.push(`${Math.hypot(p.x - a0.x, p.z - a0.z).toFixed(2)}/${p.yaw.toFixed(1)}/${p.mode}`);
      }
      if (side === "practice" && tag === "edge") { const pin = (globalThis as {__pcin?: string[]}).__pcin ?? []; console.log("IN", [...new Set(pin)].slice(0, 6).join(" ")); (globalThis as {__pcin?: string[]}).__pcin = []; }
      for (let i = 0; i < 60; i++) p = step({...NO_INPUT, takeoff: true, vertical: 1});
      console.log(b.id, tag, side, `start ${startMode} landed ${landed}`, moves.join(" "), `takeoff ${p.mode} +${(p.y - roofY).toFixed(1)}`, `corr ${corr()}`, JSON.stringify([...blocks]));
    }
  }
}
