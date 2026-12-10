import "@/lib/ark-world-v3-first";
import test from "node:test";
import {LazyTerrain, standingCell} from "@/ark-control/terrain";
import {islandSource} from "@/ark-control/islands";
import {CentredTerrain, practiceTownPens} from "@/ark-practice/terrain";
import {launchEnclosures} from "@/ark-scene/islands/town/areas";
import {townWorldSampler} from "@/ark-scene/islands/town/sampler";
import {townColliderSet} from "@/ark-scene/islands/town/colliders";
import {townDrawnHeight} from "@/ark-scene/islands/town/drawn-ground";
import {townSurfacesFor} from "@/ark-scene/islands/town/validate-animals";
import {canalBridges, canalCulverts, archAt} from "@/ark-scene/islands/town/canal-bridges";
import {CANAL} from "@/ark-scene/islands/town/plan";
import {NO_INPUT, startMover, stepMover} from "@/ark-control/movement";
import {newMotion, validatePose} from "@/ark-control/validate";
import {surfaceY} from "@/ark-control/rules";
import {abilitiesOf} from "@/ark-control/species";
import {arkWorld} from "@/ark-scene/world";
const OPEN = launchEnclosures();
function walk(terrain: any, slug: string, from: {x: number; z: number}, to: {x: number; z: number}, mode: any, off = {x: 0, z: 0}) {
  const a = abilitiesOf(slug); const facts: any = {id: "w", slug, zone: "grassland", area: null, enclosure: null, pen: null};
  const yaw = Math.atan2(to.x - from.x, to.z - from.z); const ctx: any = {a, facts, terrain, sig: null, smooth: true, wire: !off.x};
  const st = standingCell(terrain, from.x + off.x, from.z + off.z, mode, mode === "ground" ? undefined : undefined);
  const c0 = terrain.cell(from.x + off.x, from.z + off.z); const y0 = mode === "paddle" && c0 ? surfaceY(c0) : st.ground;
  let s; try { s = startMover({x: from.x + off.x, y: y0, z: from.z + off.z, yaw, mode}, ctx); } catch (e) { return {err: String(e).slice(0, 60)}; }
  const s0x = from.x, s0z = from.z;
  const m = newMotion({x: s.x, y: s.y, z: s.z, yaw: s.yaw, pitch: 0, roll: 0, mode: s.mode, clip: "idle", speed: 0} as any, 0);
  const L = Math.hypot(to.x - from.x, to.z - from.z); let rejects: string[] = []; let maxOff = 0; let i = 0;
  for (i = 1; i <= 60 * 60; i++) {
    const dx = to.x + off.x - s.x, dz = to.z + off.z - s.z; const d = Math.hypot(dx, dz); if (d < 0.3) break;
    s = stepMover(s, {...NO_INPUT, dirX: dx / d, dirZ: dz / d, amount: 1}, 1 / 60, ctx);
    if (process.env.FINE && slug === 'red-fox' && i % 10 === 0 && i < 400) console.log(`   f${i} ${off.x ? 'P' : 'L'} ${(s.x - off.x).toFixed(4)},${(s.z - off.z).toFixed(4)} y${s.y.toFixed(3)} sp${s.speed.toFixed(2)} ${s.blocked} carry ${JSON.stringify(s.carry)}`);
    if (process.env.TRACE && i % 60 === 0) console.log(`   t${i / 60} ${slug} ${(s.x - off.x).toFixed(2)},${(s.z - off.z).toFixed(2)} y${s.y.toFixed(2)} ${s.mode}/${s.clip} sp${s.speed.toFixed(2)} blocked ${s.blocked}`);
    if (i % 6) continue;
    const now = Math.round((i / 60) * 1000);
    const v: any = validatePose(m, {seq: (m.last.seq + 1) & 0xffff, t: now, x: s.x, y: s.y, z: s.z, yaw: s.yaw, pitch: s.pitch, roll: s.roll, mode: s.mode, clip: s.clip, speed: s.speed, flags: 0} as any, now, ctx);
    if (v.kind === "reject") { rejects.push(`${v.reason}[${m.last.mode}>${s.mode}/${s.clip}]@${(s.x - off.x).toFixed(1)},${(s.z - off.z).toFixed(1)},y${s.y.toFixed(2)}`); const b = m.last; s = {...s, x: b.x, y: b.y, z: b.z, mode: b.mode, speed: 0, trail: undefined, carry: null} as any; }
  }
  const left = Math.hypot(to.x + off.x - s.x, to.z + off.z - s.z);
  return {start: `${s0x.toFixed(1)},${s0z.toFixed(1)} y${y0.toFixed(2)} d${c0?.depth.toFixed(2)}`, done: left < 0.5, left: left.toFixed(1), mode: s.mode, rejects: rejects.length, first: rejects.slice(0, 2).join(" ")};
}
test("bridges", async () => {
  console.log("world", arkWorld());
  const source = await islandSource("town", townWorldSampler(OPEN, {x: 0, z: 0}, townColliderSet(OPEN, {x: 0, z: 0})), {open: OPEN, code: "test"});
  const live = new LazyTerrain(source, 1 << 21);
  const centre = {x: 686.4, z: -284.3};
  const sampler = townWorldSampler(OPEN, centre, townColliderSet(OPEN, centre));
  const practice = new CentredTerrain("town", source.half, sampler, centre, await practiceTownPens(sampler, OPEN, centre));
  const own = townSurfacesFor([...OPEN].sort(), []);
  if (process.env.WALK) {
    for (const w of process.env.WALK.split(";")) {
      const [x0, z0, x1, z1] = w.split(",").map(Number);
      for (const slug of (process.env.SLUGS ?? "red-fox").split(",")) console.log(`WALK ${w} ${slug} live ${JSON.stringify(walk(live, slug, {x: x0, z: z0}, {x: x1, z: z1}, "ground"))} practice ${JSON.stringify(walk(practice, slug, {x: x0, z: z0}, {x: x1, z: z1}, "ground", centre))}`);
    }
    return;
  }
  for (const b of canalBridges().filter((b) => process.env.B !== 'none' && (!process.env.B || b.street === process.env.B))) {
    const at = (v: number, u: number) => ({x: b.x + b.dx * v - b.dz * u, z: b.z + b.dz * v + b.dx * u});
    // deck heights: server ground vs drawn, across band, along v
    let worst = 0, n = 0;
    for (let v = -b.reach; v <= b.reach; v += 0.5) for (let u = -b.band + 0.1; u <= b.band - 0.1; u += 0.5) { const p = at(v, u); const drawn = townDrawnHeight(p.x, p.z, own); const st = standingCell(live, p.x, p.z, "ground", drawn + 0.05); worst = Math.max(worst, Math.abs(st.ground - drawn)); n++; }
    const lines = [["centre", 0], ["pavement", b.band - 0.6]] as const;
    const out: string[] = [];
    if (!process.env.SWIM) for (const [name, u] of lines) for (const slug of ["red-fox", "house-mouse"]) {
      const A = at(-b.reach - 3, u), B = at(b.reach + 3, u);
      out.push(`${name}/${slug} live ${JSON.stringify(walk(live, slug, A, B, "ground"))} practice ${JSON.stringify(walk(practice, slug, A, B, "ground", centre))}`);
    }
    // under the arch: along the canal's own line, 12 m either side of the crossing
    let best = 0, bd = Infinity; for (let i = 1; i < CANAL.length; i++) { const A = CANAL[i - 1], B = CANAL[i]; const vx = B.x - A.x, vz = B.z - A.z; const t = Math.min(Math.max(((b.x - A.x) * vx + (b.z - A.z) * vz) / (vx * vx + vz * vz), 0), 1); const d = Math.hypot(A.x + vx * t - b.x, A.z + vz * t - b.z); if (d < bd) { bd = d; best = i; } }
    const A = CANAL[best - 1], B = CANAL[best]; const l = Math.hypot(B.x - A.x, B.z - A.z); const ux = (B.x - A.x) / l, uz = (B.z - A.z) / l;
    const U = {x: b.x - ux * 12, z: b.z - uz * 12}, D = {x: b.x + ux * 12, z: b.z + uz * 12};
    out.push(`swim mallard live ${JSON.stringify(walk(live, "mallard", U, D, "paddle"))} practice ${JSON.stringify(walk(practice, "mallard", U, D, "paddle", centre))}`);
    out.push(`swim otter live ${JSON.stringify(walk(live, "european-otter", U, D, "paddle"))} practice ${JSON.stringify(walk(practice, "european-otter", U, D, "paddle", centre))}`);
    const hp = at(-b.reach - 3, b.band - 0.6); const c0 = live.cell(hp.x, hp.z); out.push(`pave start ${hp.x.toFixed(1)},${hp.z.toFixed(1)} cell ${c0 ? JSON.stringify({d: c0.depth, f: c0.flags, pen: c0.pen}) : null}`);
    console.log(`BRIDGE ${b.street} foot=${b.foot} band ${b.band.toFixed(1)} deck worst ${worst.toFixed(3)} (n ${n}) crown soffit ${archAt(b, 0)?.toFixed(2)}\n  ` + out.join("\n  "));
  }
  if (process.env.LOCK) {
    const {lockGatePairs} = await import("@/ark-scene/islands/town/render/scenery");
    const {townPlan, CANAL_WIDTH} = await import("@/ark-scene/islands/town/plan") as any;
    for (const g of lockGatePairs(townPlan())) {
      const W = CANAL_WIDTH / 2;
      const P = (k: number, back = 0) => ({x: g.cx + g.nx * k - g.dir.x * g.end * back, z: g.cz + g.nz * k - g.dir.z * g.end * back});
      console.log("gate", JSON.stringify({end: g.end, cx: g.cx, cz: g.cz, nx: g.nx, nz: g.nz, W}));
      const legs: Array<[any, any]> = [[P(-W - 1.5, 0), P(-W + 0.3, 0.1)], [P(-W + 0.3, 0.1), P(0, 0.6)], [P(0, 0.6), P(W - 0.3, 0.1)], [P(W - 0.3, 0.1), P(W + 1.5, 0)]];
      for (const t of [["live", live, {x: 0, z: 0}], ["practice", practice, centre]] as const) {
        const outs = legs.map(([a, b]) => JSON.stringify(walk(t[1], "red-fox", a, b, "ground", t[2])).replace(/"start":"[^"]*",/, ""));
        console.log(`  gate ${t[0]} ${outs.join(" | ")}`);
      }
      for (let k = -W - 1; k <= W + 1; k += 0.5) { const p = P(k, k > -W && k < W ? 0.6 * (1 - Math.abs(k) / W) : 0); const c = live.cell(p.x, p.z); console.log(`   k${k.toFixed(1)} h ${live.height(p.x, p.z).toFixed(2)} cell d${c?.depth.toFixed(2)} f${c?.flags} deck ${c?.deck}`); }
    }
    return;
  }
  console.log("culverts", canalCulverts().map((c) => c.street).join(","));
  for (const c of canalCulverts()) {
    console.log("culvert", JSON.stringify({x: c.x, z: c.z, dx: c.dx, dz: c.dz, band: c.band, heads: c.heads.length}));
    for (const u of [0, c.band - 0.6, -(c.band - 0.6)]) {
      const A = {x: c.x - c.dx * 12 - c.dz * u, z: c.z - c.dz * 12 + c.dx * u}, B = {x: c.x + c.dx * 12 - c.dz * u, z: c.z + c.dz * 12 + c.dx * u};
      for (const slug of ["red-fox"]) console.log(`  culvert u${u.toFixed(1)} ${slug} live ${JSON.stringify(walk(live, slug, A, B, "ground"))} practice ${JSON.stringify(walk(practice, slug, A, B, "ground", centre))}`);
      for (const [p, q] of [[A, B], [B, A]]) console.log(`  culvert u${u.toFixed(1)} back ${JSON.stringify(walk(live, "red-fox", q, p, "ground"))}`);
    }
  }
});
