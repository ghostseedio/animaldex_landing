import assert from "node:assert/strict";
import test from "node:test";
import {abilitiesOf} from "@/ark-control/species";
import {hurdleAhead, tryLeap} from "@/ark-control/hurdle";
import {NO_INPUT, startMover, stepMover, type ControlInput, type MoveContext} from "@/ark-control/movement";
import {SolidIndex, type Solid} from "@/ark-control/solids";
import {newMotion, validatePose} from "@/ark-control/validate";
import type {Terrain} from "@/ark-control/terrain";
import {GridTerrain} from "@/lib/ark-control-fixtures";
const T0 = 1_000_000;
function withSolid(solid: Solid): Terrain { const grid = new GridTerrain(); return {island: grid.island, half: grid.half, cell: (x, z) => grid.cell(x, z), height: (x, z) => grid.height(x, z), solids: new SolidIndex([solid])}; }
const slug = process.argv[2] ?? "domestic-cat"; const top = Number(process.argv[3] ?? 0.4);
const log: Solid = process.env.BOULDER ? {kind: "rock", id: "rock:test", y0: 0.3, y1: 0.5 + 0.4, gap: 0, shape: "circle", x: -10 + 0.35, z: -30, r: 0.35} : {kind: "log", id: "log:test", y0: 0.3, y1: 0.5 + top, gap: 0, shape: "segment", ax: -10, az: -33, bx: -10, bz: -27, r: 0.25};
const terrain = withSolid(log); const a = abilitiesOf(slug);
console.log(slug, "walk", a.walk.toFixed(2), "run", a.run.toFixed(2), "sprint", a.sprint.toFixed(2));
const c: MoveContext = {a, facts: {id: `t-${slug}`, slug, zone: "grassland", area: null, enclosure: null, pen: null}, terrain, sig: null, smooth: true};
let s = startMover({x: -10 - 2.5 - a.radius + Number(process.env.SHIFT ?? 0), y: 0.5, z: -30, yaw: Math.PI / 2, mode: "ground"}, c);
const m = newMotion(s, T0);
for (let i = 1; i <= 2 * 60; i++) {
  const call = hurdleAhead(s, {...NO_INPUT, dirX: 1, amount: 1, run: true}, c);
  if (process.env.TRY && i < 30) for (const past of [0.9, 1.3, 1.6]) {} 
  if (process.env.TRY && i < 60) console.log("  f", i, "x", s.x.toFixed(3), "v", s.speed.toFixed(2), "try(past to far face+r)", tryLeap(s, {...NO_INPUT, dirX: 1, amount: 1, run: true}, c, 1, 0, -9.3 - s.x + a.radius), call.say ?? "", call.input.jump ? "J" : "");
  if (call.input.jump) console.log("JUMPED");
  s = stepMover(s, call.input, 1 / 60, c);
  if (i % 6 !== 0) continue;
  const now = T0 + Math.round((i / 60) * 1000);
  const v = validatePose(m, {seq: (m.last.seq + 1) & 0xffff, t: now, x: s.x, y: s.y, z: s.z, yaw: s.yaw, pitch: s.pitch, roll: s.roll, mode: s.mode, clip: s.clip, speed: s.speed, flags: 0}, now, c);
  if (process.env.QUIET) {} else console.log((i / 60).toFixed(2), "z", s.z.toFixed(2), call.say ?? "", s.mode, s.clip, "x", s.x.toFixed(2), "y", s.y.toFixed(2), "v", s.speed.toFixed(2), call.input.jump ? "JUMP" : "", v.kind === "reject" ? "REJECT " + v.reason : "");
  if (v.kind === "reject") s = {...s, x: m.last.x, y: m.last.y, z: m.last.z, mode: m.last.mode, speed: 0};
}
