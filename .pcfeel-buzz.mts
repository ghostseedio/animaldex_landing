import {NO_INPUT} from "@/ark-control/movement";
import {PracticeRoom} from "@/ark-practice/room";
import {GridTerrain} from "@/lib/ark-control-fixtures";
const r = new PracticeRoom({animal: {id: "00000000-0000-4000-8000-0000000000b7", slug: "common-buzzard", zone: "grassland", area: null}, start: {x: -8, z: 0, yaw: Math.PI / 2}, terrain: new GridTerrain(), now: 0});
r.setClips((name) => ["idle", "walk", "run", "eat", "peck", "land", "takeoff", "flap", "glide", "pounce"].includes(name));
const mover = () => (r as any).mover;
let t = 0;
const step = (input = NO_INPUT) => r.step(input, 1 / 60, (t += 1000 / 60));
step({...NO_INPUT, takeoff: true, flap: true});
for (let i = 0; i < 60 * 3; i++) step({...NO_INPUT, flap: true, vertical: 1});
const at = {x: 6, z: 0};
r.setPrey({id: "vole-1", name: "Field Vole", length: 0.12, flight: 3}, () => at);
let caught = false;
r.onCaught = () => { caught = true; };
console.log(r.press({kind: "hunt"}, t));
for (let i = 0; i < 60 * 30 && !caught; i++) {
  const f = step();
  if (i % 30 === 0) { const m = mover(); console.log((t/1000).toFixed(1), m.mode, m.x.toFixed(1), m.y.toFixed(1), m.z.toFixed(1), m.speed.toFixed(1), r.huntLine, f.clips?.[0]); }
}
console.log("caught", caught, mover().y);
