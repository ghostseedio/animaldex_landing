import {NO_INPUT} from "@/ark-control/movement";
import {PracticeRoom} from "@/ark-practice/room";
import {GridTerrain} from "@/lib/ark-control-fixtures";
// From the ground, a prey 9 m off that moves away at a walk a little.
for (const slug of ["common-buzzard"]) for (const run of [0]) {
  const r = new PracticeRoom({animal: {id: "00000000-0000-4000-8000-0000000000b7", slug, zone: "grassland", area: null}, start: {x: -3, z: 0, yaw: Math.PI / 2}, terrain: new GridTerrain(), now: 0});
  r.setClips((name) => ["idle", "walk", "run", "eat", "peck", "land", "takeoff", "flap", "glide", "pounce"].includes(name));
  const mover = () => (r as any).mover;
  let t = 0;
  const step = (input = NO_INPUT) => r.step(input, 1 / 60, (t += 1000 / 60));
  for (let i = 0; i < 30; i++) step();
  const at = {x: 6, z: 0};
  r.setPrey({id: "p-1", name: "Rabbit", length: 0.4, flight: 6}, () => at);
  let caught: any = null;
  r.onCaught = (id) => { caught = {t: +(t/1000).toFixed(1), y: +mover().y.toFixed(2), mode: mover().mode}; r.eatCatch(id, 30, t, {x: at.x - 0.3, z: at.z, yaw: Math.PI/2}, {mantle: true}); };
  r.press({kind: "hunt"}, t);
  const lines = new Set<string>(); let maxY = 0;
  for (let i = 0; i < 60 * 25 && !(r.eating !== null && r.eating > 0.02); i++) { step(); if (!caught) at.x += run / 60; maxY = Math.max(maxY, mover().y); if (r.huntLine) lines.add(r.huntLine); if (i % 15 === 0) { const m = mover(); console.log((t/1000).toFixed(2), m.mode, m.x.toFixed(2), m.y.toFixed(2), m.z.toFixed(2), m.speed.toFixed(2), m.clip, r.huntLine); } }
  console.log(slug, run, "caught", JSON.stringify(caught), "maxY", maxY.toFixed(1), "eating", r.eating?.toFixed(2), mover().mode, [...lines].join(" | ").slice(0, 160));
}
