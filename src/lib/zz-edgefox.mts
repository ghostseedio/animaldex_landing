import "@/lib/ark-control-world-v2";
import {LazyTerrain} from "@/ark-control/terrain";
import {openIsland} from "@/ark-control/islands";
import {edgeCases} from "@/lib/ark-control-agreement";
import {launchEnclosures} from "@/ark-scene/islands/town/areas";
import {abilitiesOf} from "@/ark-control/species";
import {newMotion, validatePose} from "@/ark-control/validate";
import {NO_INPUT, onWire, startMover, stepMover, wireUnit, type MoverState} from "@/ark-control/movement";
import {decodeBinary, encodePose} from "@/ark-control/protocol";
const FRAMES_S = [1 / 60, 1 / 60, 1 / 48, 1 / 72, 1 / 60, 1 / 30, 1 / 60, 1 / 90, 1 / 55, 1 / 66, 0.1, 1 / 60, 1 / 60, 0.1, 0.1, 1 / 45, 0.25, 1 / 60];
const SENDS_S = [0.1, 0.1, 0.14, 0.06, 0.1, 0.17, 0.05, 0.1, 0.12, 0.08];
const source = await openIsland("town", {code: "test", open: launchEnclosures().sort()});
const terrain = new LazyTerrain(source, 1 << 20);
const c = edgeCases("town", terrain).find((x) => x.name.includes(process.argv[2] ?? "fox leans on a tree"))!;
console.log(c.name, JSON.stringify({from: c.from, toward: c.toward, slant: c.slant, seconds: c.seconds, run: c.run}));
const a = abilitiesOf(c.slug); const ctx = {a, facts: c.facts, terrain, sig: null};
console.log("run", a.run, "walk", a.walk, "sprint", a.sprint);
const unit = wireUnit(terrain); const heading = Math.atan2(c.toward.x - c.from.x, c.toward.z - c.from.z);
let s: MoverState = {...startMover({x: c.from.x, y: c.from.y, z: c.from.z, yaw: heading, mode: c.mode}, ctx), paddled: 0};
const t0 = 1_000_000; const m = newMotion({x: s.x, y: s.y, z: s.z, yaw: s.yaw, pitch: 0, roll: 0, mode: s.mode, clip: s.clip, speed: 0}, t0);
let t = 0, since = 0, seq = 0; let lx = s.x, lz = s.z;
for (let k = 0; t < c.seconds; k++) {
  const dt = FRAMES_S[k % FRAMES_S.length]; t += dt;
  const yaw = heading + c.slant * Math.cos(t * 0.8);
  const run = c.run && k % 50 < 32;
  const px = s.x, pz = s.z;
  s = stepMover(s, {...NO_INPUT, dirX: Math.sin(yaw), dirZ: Math.cos(yaw), amount: 1, run, sprint: false}, dt, ctx);
  if (t > 2.2 && t < 3.45) console.log("  frame", t.toFixed(3), "dt", dt.toFixed(3), "run", run, "step", Math.hypot(s.x - px, s.z - pz).toFixed(3), "v", s.speed.toFixed(2), s.clip, s.blocked ? "BLOCKED" : "");
  since += dt; if (since < SENDS_S[seq % SENDS_S.length]) continue; since = 0; seq = (seq + 1) & 0xffff;
  const clientMs = t0 + Math.round(t * 1000);
  const sent = decodeBinary(encodePose({...s, seq, t: clientMs, flags: 0}, unit), unit)!;
  const v = validatePose(m, {...(sent as {pose: never}).pose, t: clientMs}, clientMs + 40, {...ctx});
  if (t > 2.2 && t < 3.45) console.log("SEND", t.toFixed(3), "d", Math.hypot(s.x - lx, s.z - lz).toFixed(3), v.kind === "reject" ? "REJECT " + v.reason : "");
  lx = s.x; lz = s.z;
  if (v.kind === "reject") { const kept = onWire(m.last, unit); s = {...s, x: kept.x, y: kept.y, z: kept.z, yaw: m.last.yaw, mode: m.last.mode, speed: 0}; }
}
