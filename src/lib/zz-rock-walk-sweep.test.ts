import "@/lib/ark-world-v3-first";
import test from "node:test";
import {LazyTerrain} from "@/ark-control/terrain";
import {openIsland} from "@/ark-control/islands";
import {NO_INPUT, startMover, stepMover} from "@/ark-control/movement";
import {newMotion, validatePose} from "@/ark-control/validate";
import {abilitiesOf} from "@/ark-control/species";
import {practiceWildSource} from "@/ark-practice/terrain";
import {worldSampler} from "@/ark-scene/world-sampler";
import {drawnRockPlaces} from "@/ark-scene/collide/rock-surfaces";
test("rock walk sweep", async () => {
  const island = await openIsland("wild", {code: "test"});
  const practice = new LazyTerrain(practiceWildSource(island.half, worldSampler()), 1 << 16);
  const live = new LazyTerrain(island, 1 << 21);
  const places = drawnRockPlaces(); const N = Number(process.env.N ?? 60);
  for (const slug of ["common-frog", "common-wall-lizard", "red-fox", "house-mouse"]) {
    const a = abilitiesOf(slug); const facts: any = {id: "f", slug, zone: "grassland", area: null, enclosure: null, pen: null};
    for (const [name, terrain, wire] of [["practice", practice, false], ["live", live, true]] as const) {
      let walks = 0, rejects = 0, walksBad = 0;
      for (let k = 0; k < Math.min(N, places.length); k++) {
        const p = places[Math.floor((k * places.length) / N)]; const cx = p.m[12], cz = p.m[14];
        const rocks = terrain.rocks; const top = rocks?.top(cx, cz); if (!top) continue;
        for (const yaw of [0.3, 1.9, 3.6, 4.4, 5.5]) {
          const ctx: any = {a, facts, terrain, sig: null, smooth: true, wire};
          let s; try { s = startMover({x: cx, y: top.y, z: cz, yaw, mode: "ground"}, ctx); } catch { continue; }
          if (s.mode !== "ground") continue;
          const m = newMotion({x: s.x, y: s.y, z: s.z, yaw: s.yaw, pitch: 0, roll: 0, mode: s.mode, clip: "idle", speed: 0} as any, 0);
          walks++; let bad = 0;
          for (let i = 1; i <= 360; i++) {
            s = stepMover(s, {...NO_INPUT, dirX: Math.sin(yaw), dirZ: Math.cos(yaw), amount: 1}, 1 / 60, ctx);
            if (i % 6) continue;
            const now = Math.round((i / 60) * 1000);
            const v: any = validatePose(m, {seq: (m.last.seq + 1) & 0xffff, t: now, x: s.x, y: s.y, z: s.z, yaw: s.yaw, pitch: s.pitch, roll: s.roll, mode: s.mode, clip: s.clip, speed: s.speed, flags: 0} as any, now, ctx);
            if (v.kind === "reject") { bad++; const b = m.last; s = {...s, x: b.x, y: b.y, z: b.z, yaw: b.yaw, mode: b.mode, speed: 0, trail: undefined, carry: null} as any; }
          }
          rejects += bad; if (bad) walksBad++;
        }
      }
      console.log(slug, name, "walks", walks, "with corrections", walksBad, "corrections", rejects);
    }
  }
});
