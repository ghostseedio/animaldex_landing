import "@/lib/ark-world-v3-first";
import test from "node:test";
import fixture from "@/ark-scene/fixtures/snapshot.json";
import {behaviourProfile} from "@/ark-scene/behaviour-profile";
import {scheduleWorld, tripAt, poseOnTrip, aquatic, SLOT_SECONDS, type ScheduleAnimal} from "@/ark-scene/behaviour-schedule";
import {sceneSampler} from "@/ark-scene/world-sampler";
import {placeAnimals} from "@/ark-scene/placement";
import {decodeArkSnapshot} from "@/ark-scene/snapshot";
import {displayLength} from "@/ark-scene/sizes";
import {waterSurfaceOf} from "@/ark-scene/behaviour-water";
import {arkWorld} from "@/ark-scene/world";
test("deer water", () => {
  const sampler = sceneSampler(); const world = scheduleWorld(sampler);
  const snap = decodeArkSnapshot(fixture)!; const places = placeAnimals(snap.animals);
  const SEA = new Set(["coral_reef", "open_ocean"]);
  const hoursAt = (epoch: number) => (((epoch / 3600) % 24) + 24) % 24;
  const only = process.env.SLUG;
  const wild = snap.animals.filter((a) => !a.area && (!only || a.model_slug.includes(only)));
  console.log("world", arkWorld(), "wild", wild.length, "of", snap.animals.length);
  const depthAt = (x: number, z: number) => waterSurfaceOf(sampler, x, z) - sampler.heightAt(x, z);
  let legsWet = 0, legs = 0, posesOn = 0, poses = 0; const kinds: Record<string, number> = {}; const diag: Record<string, any> = {}; const onKinds: Record<string, number> = {}; const seenK = new Set<string>(); const ex: string[] = [];
  const t0 = 1_800_000_000; const DAY = Number(process.env.HOURS ?? 24) * 3600;
  for (const a of wild.slice(0, Number(process.env.N ?? 400))) {
    const profile = behaviourProfile(a.model_slug); if (aquatic(profile)) continue;
    const p = places.get(a.id); if (!p) continue;
    const animal: ScheduleAnimal = {id: a.id, zone: a.zone, home: {x: p.x, y: p.ground, z: p.z}, length: displayLength(a), sea: SEA.has(a.zone)};
    let prev = null as any;
    for (let t = t0; t < t0 + DAY; t += SLOT_SECONDS) {
      const trip = tripAt(world, profile, animal, t, hoursAt, a.activity, prev); prev = trip;
      for (const leg of trip.legs) {
        if (leg.mode !== "ground" || !leg.path) continue; legs++;
        let wetMax = 0; for (let i = 1; i < leg.path.length; i++) { const A = leg.path[i - 1], B = leg.path[i]; const n = Math.ceil(Math.hypot(B.x - A.x, B.z - A.z) / 0.5); for (let k = 0; k <= n; k++) { const d = depthAt(A.x + ((B.x - A.x) * k) / n, A.z + ((B.z - A.z) * k) / n); wetMax = Math.max(wetMax, d); } }
        if (wetMax > 0.1) {
          let wx = 0, wz = 0, wd = 0, wi = 0; const pts: any[] = []; for (let i = 1; i < leg.path.length; i++) { const A = leg.path[i - 1], B = leg.path[i]; const n = Math.ceil(Math.hypot(B.x - A.x, B.z - A.z) / 0.5); for (let k = 0; k <= n; k++) { const x = A.x + ((B.x - A.x) * k) / n, z = A.z + ((B.z - A.z) * k) / n; const d = depthAt(x, z); if (d > wd) { wd = d; wx = x; wz = z; wi = i; } } }
          const nav = world.nav as any; const [ci, cj] = nav.cellOf(wx, wz); const kk = cj * nav.size + ci;
          const dEnd = Math.min(Math.hypot(wx - leg.path[0].x, wz - leg.path[0].z), Math.hypot(wx - leg.path[leg.path.length - 1].x, wz - leg.path[leg.path.length - 1].z));
          const key = `${a.model_slug}`; diag[key] ??= {n: 0, navWalk: 0, navDepth0: 0, nearEnd: 0, startWet: 0, endWet: 0};
          const D = diag[key]; D.n++; D.navWalk += nav.walkable(wx, wz, 99) ? 1 : 0; D.navDepth0 += nav.depth[kk] > 0 ? 0 : 1; D.nearEnd += dEnd < 1.5 ? 1 : 0; D.startWet += depthAt(leg.path[0].x, leg.path[0].z) > 0.1 ? 1 : 0; D.endWet += depthAt(leg.path[leg.path.length - 1].x, leg.path[leg.path.length - 1].z) > 0.1 ? 1 : 0;
        }
        if (wetMax > 0.1) { legsWet++; kinds[a.model_slug] = (kinds[a.model_slug] ?? 0) + 1; if (ex.filter((e) => e.startsWith(a.model_slug + " leg")).length < 2) ex.push(`${a.model_slug} leg ${leg.beat} ${leg.length.toFixed(1)}m wet ${wetMax.toFixed(2)}m swims=${profile.moves.join("/")}`); }
      }
      for (let s = trip.start; s < trip.end; s += 4) {
        const pose = poseOnTrip(world, trip, s); poses++;
        const d = depthAt(pose.x, pose.z); const surf = waterSurfaceOf(sampler, pose.x, pose.z);
        if (d > 0.25 && pose.y > surf - 0.05 && pose.beat !== "swim") { posesOn++; const kk = `${a.model_slug}|${pose.beat}|${pose.moving ? "moving" : "still"}`; onKinds[kk] = (onKinds[kk] ?? 0) + 1; if (!seenK.has(kk)) { seenK.add(kk); ex.push(`${a.model_slug} ON water beat ${pose.beat} moving ${pose.moving} depth ${d.toFixed(2)} at ${pose.x.toFixed(1)},${pose.z.toFixed(1)} y ${pose.y.toFixed(2)} surf ${surf.toFixed(2)} moves=${profile.move}/${profile.moves.join(",")} roost=${profile.roost}`); } }
      }
    }
  }
  console.log("ground legs", legs, "crossing water >10cm", legsWet, JSON.stringify(kinds));
  console.log("poses", poses, "standing on water >25cm deep (not swimming)", posesOn);
  console.log("DIAG", JSON.stringify(diag));
  console.log(JSON.stringify(onKinds));
  for (const e of ex) console.log("  ", e);
});
