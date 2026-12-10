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
import {abilitiesOf} from "@/ark-control/species";
test("wild deep", () => {
  const sampler = sceneSampler(); const world = scheduleWorld(sampler);
  const snap = decodeArkSnapshot(fixture)!; const places = placeAnimals(snap.animals);
  const SEA = new Set(["coral_reef", "open_ocean"]);
  const hoursAt = (epoch: number) => (((epoch / 3600) % 24) + 24) % 24;
  const out: Record<string, {wade: number; floatSwimmer: number; deepNonSwimmer: number; samples: number}> = {};
  const ex: string[] = [];
  const t0 = 1_800_000_000; const DAY = Number(process.env.HOURS ?? 24) * 3600;
  for (const a of snap.animals.filter((a) => !a.area)) {
    const profile = behaviourProfile(a.model_slug); if (aquatic(profile)) continue;
    const ab = abilitiesOf(a.model_slug); if (ab.band) continue; // band animals: the scene's own water bands
    const p = places.get(a.id); if (!p) continue;
    const animal: ScheduleAnimal = {id: a.id, zone: a.zone, home: {x: p.x, y: p.ground, z: p.z}, length: displayLength(a), sea: SEA.has(a.zone)};
    const o = (out[a.model_slug] ??= {wade: 0, floatSwimmer: 0, deepNonSwimmer: 0, samples: 0});
    let prev = null as any;
    for (let t = t0; t < t0 + DAY; t += SLOT_SECONDS) {
      const trip = tripAt(world, profile, animal, t, hoursAt, a.activity, prev); prev = trip;
      for (let s = trip.start; s < trip.end; s += 4) {
        const pose = poseOnTrip(world, trip, s); o.samples++;
        if (pose.aloft) continue;
        const top = waterSurfaceOf(sampler, pose.x, pose.z), g = sampler.heightAt(pose.x, pose.z), d = top - g;
        if (d <= 0.02 || pose.y < g - 0.01 || pose.y > top + 0.02) continue;
        if (d <= ab.wadeDepth) o.wade++;
        else if (ab.canSwim || ab.paddles) o.floatSwimmer++;
        else { o.deepNonSwimmer++; const dd = (q: any) => q ? (waterSurfaceOf(sampler, q.x, q.z) - sampler.heightAt(q.x, q.z)).toFixed(2) + (q.y !== undefined ? "@y" + (q.y - sampler.heightAt(q.x, q.z)).toFixed(2) : "") : "-"; const nav = world.nav as any; if (ex.filter((e) => e.includes("| " + a.model_slug)).length < 4) ex.push(`from ${dd(trip.from)} to ${dd(trip.to)} toPoint ${trip.to.point} mode ${trip.mode} legs ${trip.legs.map((l: any) => l.mode).join("/")} stay ${trip.stay.length} navWalk(here) ${nav.walkable(pose.x, pose.z, 99)} navFits ${nav.fits(pose.x, pose.z, 0.2, 99)} | ${a.model_slug} ${pose.beat}${pose.moving ? " moving" : ""} depth ${d.toFixed(2)} wade ${ab.wadeDepth.toFixed(2)} at ${pose.x.toFixed(1)},${pose.z.toFixed(1)} doing ${trip.doing}`); }
      }
    }
  }
  const rows = Object.entries(out).filter(([, v]) => v.wade + v.floatSwimmer + v.deepNonSwimmer > 0);
  console.log("kinds over water", rows.length, "totals", JSON.stringify(rows.reduce((t, [, v]) => ({wade: t.wade + v.wade, floatSwimmer: t.floatSwimmer + v.floatSwimmer, deepNonSwimmer: t.deepNonSwimmer + v.deepNonSwimmer}), {wade: 0, floatSwimmer: 0, deepNonSwimmer: 0})));
  for (const [k, v] of rows) console.log("  ", k, JSON.stringify(v));
  for (const e of ex) console.log("   ex", e);
});
