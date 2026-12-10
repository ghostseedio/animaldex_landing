import "@/lib/ark-world-v3-first";
import test from "node:test";
import {readFileSync} from "node:fs";
import {behaviourProfile} from "@/ark-scene/behaviour-profile";
import {poseOnTrip, scheduleWorld, SLOT_SECONDS, tripAt, type ScheduleAnimal, type Trip} from "@/ark-scene/behaviour-schedule";
import {sceneSampler} from "@/ark-scene/world-sampler";
import {setRecipeColliders} from "@/ark-scene/behaviour-recipes";
import {collideBlocked, collideSegmentClear} from "@/ark-scene/collide";
import {abilitiesOf} from "@/ark-control/species";
test("one", () => {
    setRecipeColliders({segmentClear: collideSegmentClear, blocked: (x, z, r) => collideBlocked(x, z, r)});
    const sampler = sceneSampler();
    const world = scheduleWorld(sampler);
    const places = JSON.parse(readFileSync(process.env.PLACES!, "utf8")) as Array<{id: string; slug: string; zone: string; activity: string; x: number; z: number; ground: number}>;
    const p = places.find((q) => q.id.startsWith(process.env.ID!))!;
    const own = abilitiesOf(p.slug);
    const animal: ScheduleAnimal = {id: p.id, zone: p.zone as ScheduleAnimal["zone"], home: {x: p.x, y: p.ground, z: p.z}, length: Math.max(own.radius * 4, 0.3), sea: false};
    const profile = behaviourProfile(p.slug);
    const hoursAt = (epoch: number) => (((epoch / 3600) % 24) + 24) % 24;
    const T0 = 1_800_000_000 + 9 * 3600;
    const A = Number(process.env.A), B = Number(process.env.B);
    let previous: Trip | null = null;
    for (let t = T0 - SLOT_SECONDS; t < T0 + B + 2 * SLOT_SECONDS; t += SLOT_SECONDS) {
        const trip = tripAt(world, profile, animal, t, hoursAt, (p.activity as never) ?? null, previous);
        previous = trip;
        if (trip.end < T0 + A || trip.start > T0 + B) continue;
        console.log(`trip ${trip.doing} ${trip.mode} ${(trip.start - T0).toFixed(1)}..${(trip.arrive - T0).toFixed(1)}..${(trip.end - T0).toFixed(1)} from ${trip.from.x.toFixed(1)},${trip.from.y.toFixed(1)},${trip.from.z.toFixed(1)} to ${trip.to.x.toFixed(1)},${trip.to.y.toFixed(1)},${trip.to.z.toFixed(1)} ${trip.to.point} legs ${JSON.stringify(trip.legs).slice(0, 400)}`);
        for (let s = Math.max(trip.start, T0 + A); s < Math.min(trip.end, T0 + B); s += Number(process.env.STEP ?? 0.2)) {
            const q = poseOnTrip(world, trip, s);
            const g = sampler.heightAt(q.x, q.z);
            console.log(`${(s - T0).toFixed(1)} ${q.beat} aloft ${q.aloft} ${q.x.toFixed(2)},${q.y.toFixed(2)},${q.z.toFixed(2)} g ${g.toFixed(2)} wd ${(sampler.waterDepth?.(q.x, q.z) ?? NaN).toFixed(2)} ws ${(sampler.waterSurface?.(q.x, q.z) ?? NaN).toFixed?.(2)} air ${q.air ? `${q.air.stage} u ${q.air.u?.toFixed(2)}` : "-"}`);
        }
    }
});
