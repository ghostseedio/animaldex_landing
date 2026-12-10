import {NO_INPUT} from "@/ark-control/movement";
import {PracticeRoom} from "@/ark-practice/room";
import {GridTerrain} from "@/lib/ark-control-fixtures";

(globalThis as any).__dbg = true;
for (const slug of ["grey-heron"]) {
  const r = new PracticeRoom({animal: {id: "00000000-0000-4000-8000-0000000000b7", slug, zone: "grassland", area: null}, start: {x: -8, z: 0, yaw: Math.PI / 2}, terrain: new GridTerrain(), now: 0});
  r.setClips((name) => ["idle", "walk", "run", "eat", "peck", "land", "takeoff", "flap", "glide", "pounce"].includes(name));
  const mover = () => (r as any).mover;
  let t = 0;
  const step = (input = NO_INPUT) => r.step(input, 1 / 60, (t += 1000 / 60));
  step({...NO_INPUT, takeoff: true, flap: true});
  for (let i = 0; i < 60 * 2; i++) step({...NO_INPUT, flap: true, vertical: 1});
  const y0 = mover().y;
  const at = {x: 6, z: 0};
  r.setPrey({id: "p-1", name: "Field Vole", length: 0.12, flight: 3}, () => at);
  let caught: any = null;
  r.onCaught = (id) => { caught = {t: t/1000, y: mover().y, mode: mover().mode}; r.eatCatch(id, 30, t, {x: at.x - 0.25, z: at.z, yaw: Math.PI/2}, {mantle: slug !== "grey-heron"}); };
  const press = r.press({kind: "hunt"}, t);
  const lines = new Set<string>();
  for (let i = 0; i < 60 * 25 && !(r.eating !== null && r.eating > 0.05); i++) { step(); if (r.huntLine) lines.add(r.huntLine); if (i % 20 === 0) { const m = mover(); console.log((t/1000).toFixed(2), m.mode, m.x.toFixed(2), m.y.toFixed(2), m.speed.toFixed(2), m.vy?.toFixed(2), r.huntLine); } }
  console.log(slug, press.kind, "from", y0.toFixed(1), "caught", JSON.stringify(caught), "eating", r.eating?.toFixed(2), mover().mode, mover().x.toFixed(2), [...lines].join(" | "));
}
