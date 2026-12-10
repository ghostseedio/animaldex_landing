import "@/lib/ark-world-v3-first";
import test from "node:test";
import {LazyTerrain} from "@/ark-control/terrain";
import {openIsland} from "@/ark-control/islands";
import {NO_INPUT, startMover, stepMover} from "@/ark-control/movement";
import {newMotion, validatePose} from "@/ark-control/validate";
import {abilitiesOf} from "@/ark-control/species";
import {pathVerdict, drawnRockWall} from "@/ark-control/rules";
import {practiceWildSource} from "@/ark-practice/terrain";
import {worldSampler} from "@/ark-scene/world-sampler";
test("frog face 2", async () => {
  const island = await openIsland("wild", {code: "test"});
  const terrain = new LazyTerrain(practiceWildSource(island.half, worldSampler()), 1 << 16);
  const a = abilitiesOf("common-frog"); const facts: any = {id: "f", slug: "common-frog", zone: "wetland", area: null, enclosure: null, pen: null};
  const yaw = 3.6; const ctx: any = {a, facts, terrain, sig: null, smooth: true, wire: false};
  let s = startMover({x: -102.07, y: 14.66, z: -33.37, yaw, mode: "ground"}, ctx);
  const m = newMotion({x: s.x, y: s.y, z: s.z, yaw: s.yaw, pitch: 0, roll: 0, mode: s.mode, clip: "idle", speed: 0} as any, 0);
  let bad = 0;
  for (let i = 1; i <= 600; i++) {
    s = stepMover(s, {...NO_INPUT, dirX: Math.sin(yaw), dirZ: Math.cos(yaw), amount: 1}, 1 / 60, ctx);
    if (i % 6) continue;
    const now = Math.round((i / 60) * 1000); const last = {...m.last};
    const p: any = {seq: (m.last.seq + 1) & 0xffff, t: now, x: s.x, y: s.y, z: s.z, yaw: s.yaw, pitch: s.pitch, roll: s.roll, mode: s.mode, clip: s.clip, speed: s.speed, flags: 0};
    const v: any = validatePose(m, p, now, ctx);
    if (v.kind !== "accept" || Math.hypot(m.last.x - p.x, m.last.z - p.z) > 1e-6) { if (bad < 4) console.log(`#${i} ${v.kind} ${v.reason ?? ""} kept ${m.last.x.toFixed(4)},${m.last.z.toFixed(4)} sent ${p.x.toFixed(4)},${p.z.toFixed(4)} inTrail=${(s.trail ?? []).some((q: any) => Math.hypot(q.x - last.x, q.z - last.z) < 1e-6)}`); }
    if (v.kind === "reject" && bad++ < 4) {
      console.log(`#${i} reject ${v.reason} from ${last.x.toFixed(3)},${last.y.toFixed(3)},${last.z.toFixed(3)} to ${p.x.toFixed(3)},${p.y.toFixed(3)},${p.z.toFixed(3)} pv0=${pathVerdict(a, facts, terrain, last as any, p, 0)} pvPad=${pathVerdict(a, facts, terrain, last as any, p, 0.02)} trail=${(s.trail ?? []).length} blocked=${s.blocked}`);
      const sol: any = (terrain as any).solids; const body = {radius: a.radius, height: a.height};
      const t0 = sol.touching(last.x, last.z, last.y, body).map((q: any) => q.id + ":" + q.kind); const t1 = sol.touching(last.x, last.z, last.y, {radius: a.radius + 0.02, height: a.height}).map((q: any) => q.id + ":" + q.kind);
      const hit = sol.sweep(last.x, last.z, p.x, p.z, () => last.y, body);
      console.log("  radius", a.radius, "inside0", t0.join(","), "insidePad", t1.join(","), "sweepHit", hit ? hit.id + ":" + hit.kind : null, "rockWall0", drawnRockWall(terrain as any, last as any, p, () => last.y, a.height, last.y + 0.1, a.radius), "rockWallPad", drawnRockWall(terrain as any, last as any, p, () => last.y, a.height, last.y + 0.1, a.radius + 0.02));
    }
  }
  console.log("rejects", bad, "end", s.x.toFixed(2), s.y.toFixed(2), s.z.toFixed(2));
});
