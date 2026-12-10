import "@/lib/ark-world-v3-first";
import test from "node:test";
import {readFileSync} from "node:fs";
import {behaviourProfile} from "@/ark-scene/behaviour-profile";
import {poseOnTrip, scheduleWorld, SLOT_SECONDS, tripAt, type ScheduleAnimal, type Trip} from "@/ark-scene/behaviour-schedule";
import {sceneSampler} from "@/ark-scene/world-sampler";
import {setRecipeColliders} from "@/ark-scene/behaviour-recipes";
import {collideBlocked, collideSegmentClear} from "@/ark-scene/collide";
import {abilitiesOf} from "@/ark-control/species";
test("one", async () => {
    const {openIsland} = await import("@/ark-control/islands");
    const {LazyTerrain} = await import("@/ark-control/terrain");
    const server = new LazyTerrain(await openIsland("wild", {code: "test"}), 1 << 21);
    setRecipeColliders({segmentClear: collideSegmentClear, blocked: (x, z, r) => collideBlocked(x, z, r)});
    const sampler = sceneSampler();
    const world = scheduleWorld(sampler);
    const homes = JSON.parse(readFileSync("src/lib/__fixtures__/ark-walker-census-homes.json", "utf8")).animals as Array<[string, string, string, string, number, number, number]>;
    const hoursAt = (e: number) => (((e / 3600) % 24) + 24) % 24;
    const T0 = 1_800_000_000 + 9 * 3600;
    for (const [id, slug, zone, activity, x, z, ground] of homes.filter((h) => new RegExp(process.env.RE!).test(h[1]))) {
        const own = abilitiesOf(slug);
        const animal: ScheduleAnimal = {id, zone: zone as never, home: {x, y: ground, z}, length: Math.max(own.radius * 4, 0.3), sea: false};
        let prev: Trip | null = null;
        for (let t = T0 - SLOT_SECONDS; t < T0 + 600; t += SLOT_SECONDS) {
            const trip = tripAt(world, behaviourProfile(slug), animal, t, hoursAt, activity as never, prev); prev = trip;
            const a = Number(process.env.A), b = Number(process.env.B);
            for (let s = Math.max(trip.start, T0 + a); s < Math.min(trip.end, T0 + b); s += 0.5) {
                const p = poseOnTrip(world, trip, s);
                const spans: string[] = [];
                server.rocks!.spans(p.x, p.z, (rid, lo, hi) => spans.push(`${rid} ${lo.toFixed(2)}-${hi.toFixed(2)}`), sampler.heightAt(p.x, p.z));
                console.log(slug, id.slice(0, 8), (s - T0).toFixed(1), trip.doing, trip.recipe, p.beat, p.x.toFixed(2), p.y.toFixed(2), p.z.toFixed(2), "g", sampler.heightAt(p.x, p.z).toFixed(2), "to", JSON.stringify(trip.to && {x: +trip.to.x.toFixed(2), y: +trip.to.y.toFixed(2), z: +trip.to.z.toFixed(2), tag: (trip.to as {tag?: string}).tag, ny: trip.to.ny}), spans.join(";"));
            }
        }
    }
});
