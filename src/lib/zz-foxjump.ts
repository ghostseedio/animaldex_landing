import {startMover, stepMover, NO_INPUT} from "@/ark-control/movement";
import {abilitiesOf} from "@/ark-control/species";
import {jumpOf} from "@/ark-control/jump";
import {GridTerrain} from "@/lib/ark-control-fixtures";
class LogTerrain extends GridTerrain { ground(x: number, z: number): number { if (x >= -14 && x < -6 && z >= -27 && z < -26) return 0.95; return super.ground(x, z); } }
const terrain = new LogTerrain(); const a = abilitiesOf("red-fox");
console.log("fox", JSON.stringify({walk: a.walk, run: a.run, sprint: a.sprint}), JSON.stringify(jumpOf("red-fox", a)));
const ctx = {a, facts: {id: "00000000-0000-4000-8000-0000000000f0", slug: "red-fox", zone: "grassland", area: null, enclosure: null, pen: null}, terrain, sig: null} as never;
let s = startMover({x: -10, y: 0.5, z: -32, yaw: 0, mode: "ground"}, ctx); let was = false; let landed = false;
for (let i = 1; i <= 240; i++) {
  const jump = !was && !landed && s.z > -27.6 - Math.max(s.speed * 0.25, 0.3);
  const before = s.leaping;
  s = stepMover(s, {...NO_INPUT, dirZ: 1, amount: 1, run: true, jump}, 1 / 60, ctx);
  if (s.leaping && !before) console.log("jump at", i, "z", s.z.toFixed(2), "speed", s.speed.toFixed(2));
  if (s.leaping) was = true;
  if (was && !s.leaping && !landed) { landed = true; console.log("land at", i, "z", s.z.toFixed(2), "y", s.y.toFixed(2)); }
  if (i % 20 === 0) console.log(i, s.z.toFixed(2), s.y.toFixed(2), s.speed.toFixed(2), s.mode);
}
