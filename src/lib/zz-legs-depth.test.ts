import "@/lib/ark-world-v3-first";
import test from "node:test";
import fixture from "@/ark-scene/fixtures/snapshot.json";
import {behaviourProfile} from "@/ark-scene/behaviour-profile";
import {scheduleWorld, tripAt, aquatic, SLOT_SECONDS, type ScheduleAnimal} from "@/ark-scene/behaviour-schedule";
import {sceneSampler} from "@/ark-scene/world-sampler";
import {placeAnimals} from "@/ark-scene/placement";
import {decodeArkSnapshot} from "@/ark-scene/snapshot";
import {displayLength} from "@/ark-scene/sizes";
import {waterSurfaceOf} from "@/ark-scene/behaviour-water";
import {abilitiesOf} from "@/ark-control/species";
test("legs depth", () => {
  const sampler = sceneSampler(); const world = scheduleWorld(sampler);
  const snap = decodeArkSnapshot(fixture)!; const places = placeAnimals(snap.animals);
  const hoursAt = (epoch: number) => (((epoch / 3600) % 24) + 24) % 24;
  const depthAt = (x: number, z: number) => waterSurfaceOf(sampler, x, z) - sampler.heightAt(x, z);
  const r = {trips: 0, legs: 0, swimmerDeep: 0, nonSwimmerDeep: 0, tripsDeep: 0}; const by: Record<string, number> = {};
  for (const a of snap.animals.filter((q) => !q.area)) {
    const profile = behaviourProfile(a.model_slug); if (aquatic(profile)) continue;
    const own = abilitiesOf(a.model_slug); const p = places.get(a.id); if (!p) continue;
    const animal: ScheduleAnimal = {id: a.id, zone: a.zone, home: {x: p.x, y: p.ground, z: p.z}, length: displayLength(a), sea: false};
    let prev = null as any;
    for (let t = 1_800_000_000; t < 1_800_000_000 + 24 * 3600; t += SLOT_SECONDS) {
      const trip = tripAt(world, profile, animal, t, hoursAt, a.activity, prev); prev = trip; r.trips++; let deepTrip = false;
      for (const leg of trip.legs) {
        if (leg.mode !== "ground" || !leg.path) continue; r.legs++;
        let worst = 0; for (let i = 1; i < leg.path.length; i++) { const A = leg.path[i - 1], B = leg.path[i]; const n = Math.ceil(Math.hypot(B.x - A.x, B.z - A.z) / 0.5); for (let k = 0; k <= n; k++) worst = Math.max(worst, depthAt(A.x + ((B.x - A.x) * k) / n, A.z + ((B.z - A.z) * k) / n)); }
        if (worst > own.wadeDepth + 0.02) { deepTrip = true; if (own.canSwim || own.paddles) r.swimmerDeep++; else r.nonSwimmerDeep++; by[a.model_slug] = (by[a.model_slug] ?? 0) + 1; }
      }
      if (deepTrip) r.tripsDeep++;
    }
  }
  console.log(JSON.stringify(r), JSON.stringify(by));
});
