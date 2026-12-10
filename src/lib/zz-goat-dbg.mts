import {abilitiesOf} from "@/ark-control/species";
import {NO_INPUT, startMover, stepMover, type ControlInput, type MoveContext} from "@/ark-control/movement";
import {ledgeAhead} from "@/ark-control/ledge-jump";
import {GridTerrain} from "@/lib/ark-control-fixtures";
class LedgeTerrain extends GridTerrain {
    ground(x: number, z: number): number {
        if (z > 12 && z < 18 && x > -25 && x < 25) { let y = 0.5; for (const f of [-8, -4, 0, 4]) y += 0.45 * Math.min(Math.max((x - f) / 0.12, 0), 1); return y; }
        return super.ground(x, z);
    }
}
const slug = process.argv[2] ?? "alpine-ibex";
const terrain = new LedgeTerrain(); const a = abilitiesOf(slug);
const c: MoveContext = {a, facts: {id: "t", slug, zone: "mountains", area: null, enclosure: null, pen: null}, terrain, sig: null, smooth: true};
let s = startMover({x: -11, y: 0.5, z: 15, yaw: Math.PI / 2, mode: "ground"}, c);
for (let i = 1; i <= 720; i++) {
  const steer: ControlInput = {...NO_INPUT, dirX: 1, amount: 1};
  const probe = stepMover(s, steer, 1/60, c);
  const call = ledgeAhead(s, steer, c);
  s = stepMover(s, call.input, 1 / 60, c);
  if (i % 20 === 0 || call.say) console.log(i, s.x.toFixed(2), s.y.toFixed(2), s.clip, s.blocked, "probe", probe.blocked, probe.oneWayDrop, call.say, s.leapReady);
}
{
  let t = s; const steer: ControlInput = {...NO_INPUT, dirX: 1, amount: 1};
  for (let i = 0; i < 240; i++) {
    const next = stepMover(t, i === 0 ? {...steer, jump: true} : steer, 1/60, c);
    if (i < 3 || i % 5 === 0 || !next.leaping) console.log("try", i, next.leaping, next.x.toFixed(2), next.y.toFixed(2), next.vy?.toFixed(2), next.speed.toFixed(2), next.blocked, next.clip);
    t = next; if (!t.leaping && i > 0) break; if (i===0 && !next.leaping) break;
  }
}
