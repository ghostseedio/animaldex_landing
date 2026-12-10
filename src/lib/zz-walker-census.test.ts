import "@/lib/ark-world-v3-first";
import test from "node:test";
import {readFileSync} from "node:fs";
import {behaviourProfile} from "@/ark-scene/behaviour-profile";
import {poseOnTrip, scheduleWorld, SLOT_SECONDS, tripAt, type ScheduleAnimal, type Trip} from "@/ark-scene/behaviour-schedule";
import {sceneSampler} from "@/ark-scene/world-sampler";
import {setRecipeColliders} from "@/ark-scene/behaviour-recipes";
import {collideBlocked, collideSegmentClear} from "@/ark-scene/collide";
import {abilitiesOf} from "@/ark-control/species";
import {continuityLimit} from "@/ark-scene/continuity";

// SURFACES probe (owner 12-05: the crane darting / under ground, the flamingo through a rock): the live record's wild
// animals replayed by their schedule. PLACES=<json of __arkDebug.places()>, RE=<slug regex>, N, SECONDS, STEP, T0.
test("walker census", async () => {
    const {openIsland} = await import("@/ark-control/islands");
    const {LazyTerrain} = await import("@/ark-control/terrain");
    const server = new LazyTerrain(await openIsland("wild", {code: "test"}), 1 << 21);
    const rocks = server.rocks!;
    setRecipeColliders({segmentClear: collideSegmentClear, blocked: (x, z, r) => collideBlocked(x, z, r)});
    const sampler = sceneSampler();
    const world = scheduleWorld(sampler);
    const places = JSON.parse(readFileSync(process.env.PLACES!, "utf8")) as Array<{id: string; slug: string; zone: string; activity: string; condition: string | null; town: boolean; x: number; z: number; ground: number}>;
    const re = new RegExp(process.env.RE ?? ".");
    const land = places.filter((p) => !p.town && re.test(p.slug) && p.zone !== "coral_reef" && p.zone !== "open_ocean").sort((a, b) => (a.id < b.id ? -1 : 1));
    const want = Number(process.env.N ?? 240);
    const first = land.filter((p) => /crowned-crane|flamingo/.test(p.slug));
    const rest = land.filter((p) => !first.includes(p));
    const stride = Math.max(1, Math.floor(rest.length / Math.max(want - first.length, 1)));
    const pick = [...first, ...rest.filter((_, i) => i % stride === 0)].slice(0, want);
    const hoursAt = (epoch: number) => (((epoch / 3600) % 24) + 24) % 24;
    const T0 = Number(process.env.T0 ?? 1_800_000_000 + 9 * 3600);
    const SECONDS = Number(process.env.SECONDS ?? 600);
    const STEP = Number(process.env.STEP ?? 0.1);
    const tally: Record<string, number> = {};
    const ex: Record<string, string[]> = {};
    const note = (k: string, s: string) => {
        tally[k] = (tally[k] ?? 0) + 1;
        const l = (ex[k] ??= []);
        if (l.length < 6) l.push(s);
    };
    let frames = 0;
    for (const p of pick) {
        const profile = behaviourProfile(p.slug);
        const own = abilitiesOf(p.slug);
        const top = Math.max(own.walk, own.run, own.sprint, own.swim, own.fly, own.dive, own.climb, own.paddle) || 25;
        const animal: ScheduleAnimal = {id: p.id, zone: p.zone as ScheduleAnimal["zone"], home: {x: p.x, y: p.ground, z: p.z}, length: Math.max(own.radius * 4, 0.3), sea: false};
        let previous: Trip | null = null;
        let last: {x: number; y: number; z: number; t: number; beat: string; doing: string} | null = null;
        for (let t = T0 - SLOT_SECONDS; t < T0 + SECONDS; t += SLOT_SECONDS) {
            const trip: Trip = tripAt(world, profile, animal, t, hoursAt, (p.activity as never) ?? null, previous);
            previous = trip;
            for (let s = Math.max(trip.start, T0); s < Math.min(trip.end, T0 + SECONDS); s += STEP) {
                const pose = poseOnTrip(world, trip, s);
                frames++;
                const tag = `${p.slug} ${trip.doing}/${pose.beat}`;
                if (last && s - last.t < STEP * 1.5) {
                    const d = Math.hypot(pose.x - last.x, pose.y - last.y, pose.z - last.z);
                    if (d > continuityLimit(top, s - last.t)) note(`leap ${p.slug}`, `${(s - T0).toFixed(1)} ${last.doing}/${last.beat}>${trip.doing}/${pose.beat} ${d.toFixed(1)} m at ${pose.x.toFixed(1)},${pose.z.toFixed(1)} ${p.id.slice(0, 8)}`);
                }
                last = {x: pose.x, y: pose.y, z: pose.z, t: s, beat: pose.beat, doing: trip.doing};
                if (pose.aloft) continue;
                const g = sampler.heightAt(pose.x, pose.z);
                const wet = (sampler.waterDepth?.(pose.x, pose.z) ?? 0) > 0 || (sampler.waterSurface?.(pose.x, pose.z) ?? -Infinity) > g + 0.01;
                if (!wet && pose.trunkR === undefined && pose.y < g - 0.05) note(`under ${tag}`, `${(s - T0).toFixed(1)} ${(g - pose.y).toFixed(2)} m under at ${pose.x.toFixed(1)},${pose.z.toFixed(1)} ${p.id.slice(0, 8)}`);
                rocks.spans(pose.x, pose.z, (id, lo, hi) => {
                    if (pose.y < hi - 0.05 && pose.y + 0.3 > lo + 0.02) note(`rock ${tag} ${id.split(":")[0]}`, `${(s - T0).toFixed(1)} ${id} y ${pose.y.toFixed(2)} in ${lo.toFixed(2)}-${hi.toFixed(2)} at ${pose.x.toFixed(1)},${pose.z.toFixed(1)} ${p.id.slice(0, 8)}`);
                }, g);
            }
        }
    }
    console.log(`animals ${pick.length} frames ${frames}`);
    for (const [k, v] of Object.entries(tally).sort((a, b) => b[1] - a[1])) console.log(`${v}\t${k}\t${ex[k].join(" | ")}`);
});
