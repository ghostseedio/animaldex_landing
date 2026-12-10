import "@/lib/ark-world-v3-first";
import test from "node:test";
import {behaviourProfile} from "@/ark-scene/behaviour-profile";
import {poseOnTrip, scheduleWorld, SLOT_SECONDS, tripAt, type ScheduleAnimal, type Trip} from "@/ark-scene/behaviour-schedule";
import {sceneSampler} from "@/ark-scene/world-sampler";
import {setRecipeColliders} from "@/ark-scene/behaviour-recipes";
import {collideBlocked, collideSegmentClear} from "@/ark-scene/collide";
import {abilitiesOf} from "@/ark-control/species";
import {forestFill, worldDecor} from "@/ark-scene/decor";
import {jungleTrees} from "@/ark-scene/islands/wild/jungle";
import {assetTreePlacement} from "@/ark-scene/tree-assets";
import {flareDistance, flareReach, hasFlare, type TrunkFlare} from "@/ark-control/trunk-flare";
test("census", async () => {
    const {openIsland} = await import("@/ark-control/islands");
    const {LazyTerrain} = await import("@/ark-control/terrain");
    const server = new LazyTerrain(await openIsland("wild", {code: "test"}), 1 << 21);
    const rocks = server.rocks!;
    let finIn = 0;
    const finEx: string[] = [];
    setRecipeColliders({segmentClear: collideSegmentClear, blocked: (x, z, r) => collideBlocked(x, z, r)});
    const sampler = sceneSampler();
    const world = scheduleWorld(sampler);
    const flares: TrunkFlare[] = [];
    for (const list of [worldDecor(), forestFill(), jungleTrees()] as Array<ReadonlyArray<Record<string, unknown>>>) {
        for (const item of list) {
            const p = assetTreePlacement(item as never);
            if (p && hasFlare(p.id)) flares.push({asset: p.id, x: p.x, y: p.y, z: p.z, rot: p.rotation, k: p.scale});
        }
    }
    const cell = new Map<string, TrunkFlare[]>();
    for (const f of flares) {
        const k = `${Math.floor(f.x / 10)},${Math.floor(f.z / 10)}`;
        (cell.get(k) ?? cell.set(k, []).get(k)!).push(f);
    }
    const near = (x: number, z: number) => {
        const out: TrunkFlare[] = [];
        for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) out.push(...(cell.get(`${Math.floor(x / 10) + i},${Math.floor(z / 10) + j}`) ?? []));
        return out;
    };
    const hoursAt = (epoch: number) => (((epoch / 3600) % 24) + 24) % 24;
    const kinds: Array<[string, number]> = [["sumatran-tiger", 2.4], ["wild-boar", 1.4], ["white-tailed-deer", 1.9], ["long-tailed-macaque", 0.5], ["malayan-tapir", 2.2], ["red-junglefowl", 0.6]];
    let deepest = 0;
    const deepBy: Record<string, number> = {};
    let poses = 0, centreIn = 0, bodyIn = 0, animals = 0;
    const ex: string[] = [];
    const tally: Record<string, number> = {};
    const T0 = Number(process.env.T0 ?? 1_800_000_000);
    const big = flares.filter((f) => flareReach(f) > 1.5);
    for (let n = 0; n < 240; n++) {
        if (process.env.ONLY && Number(process.env.ONLY) !== n) continue;
        const f = big[(n * 7919) % big.length];
        const [slug, length] = kinds[n % kinds.length];
        const profile = behaviourProfile(slug);
        const own = abilitiesOf(slug);
        const ang = n * 2.399;
        const R = flareReach(f) + 3 + (n % 5) * 2;
        const hx = f.x + Math.cos(ang) * R;
        const hz = f.z + Math.sin(ang) * R;
        animals++;
        const animal: ScheduleAnimal = {id: `census-${n}`, zone: "rainforest" as ScheduleAnimal["zone"], home: {x: hx, y: sampler.heightAt(hx, hz), z: hz}, length, sea: false};
        let previous: Trip | null = null;
        for (let t = T0 - SLOT_SECONDS; t < T0 + 600; t += SLOT_SECONDS) {
            const trip: Trip = tripAt(world, profile, animal, t, hoursAt, null, previous);
            previous = trip;
            for (let s = Math.max(trip.start, T0); s < Math.min(trip.end, T0 + 600); s += 0.5) {
                const pose = poseOnTrip(world, trip, s);
                if (process.env.ONLY) { const g = near(pose.x, pose.z).map((q) => flareDistance(q, pose.x, pose.z, pose.y)); console.log(`${(s - T0).toFixed(1)} ${trip.doing} ${pose.beat} ${pose.x.toFixed(2)},${pose.z.toFixed(2)} y ${pose.y.toFixed(2)} ny ${pose.ny.toFixed(2)} tR ${pose.trunkR} d ${Math.min(...g).toFixed(2)}`); }
                if (pose.aloft || pose.trunkR !== undefined || pose.ny < 0.6) continue;
                if (Math.abs(pose.y - sampler.heightAt(pose.x, pose.z)) > 0.1) continue;
                poses++;
                rocks.spans(pose.x, pose.z, (id, lo, hi) => { if (id.startsWith('buttress:') && pose.y < hi - 0.05 && pose.y + 0.3 > lo + 0.02) { finIn++; if (finEx.length < 6) finEx.push(`${slug} ${pose.beat} ${id} at ${pose.x.toFixed(1)},${pose.z.toFixed(1)} y ${pose.y.toFixed(2)} fin ${lo.toFixed(2)}-${hi.toFixed(2)}`); } });
                for (const g of near(pose.x, pose.z)) {
                    const d = flareDistance(g, pose.x, pose.z, pose.y);
                    if (d < -0.03) { centreIn++; deepest = Math.max(deepest, -d); const b = -d < 0.1 ? '<10cm' : -d < 0.3 ? '10-30cm' : '>30cm'; deepBy[b] = (deepBy[b] ?? 0) + 1; }
                    if (d < own.radius - 0.03) {
                        bodyIn++;
                        tally[`${slug} ${pose.beat} ${d < -0.03 ? 'centre' : 'edge'}`] = (tally[`${slug} ${pose.beat} ${d < -0.03 ? 'centre' : 'edge'}`] ?? 0) + 1;
                        if (d < own.radius - 0.03 && ex.length < 40 && (ex.length < 3 || d < -0.03)) ex.push(JSON.stringify({pose, trip: Object.fromEntries(Object.entries(trip).map(([k, v]) => [k, typeof v === 'object' ? JSON.stringify(v)?.slice(0, 300) : v]))}).slice(0, 1500) + ' || ' + `${slug} ${pose.beat} ${g.asset} d ${d.toFixed(2)} r ${own.radius.toFixed(2)} at ${pose.x.toFixed(1)},${pose.z.toFixed(1)} y ${pose.y.toFixed(2)} root ${g.y.toFixed(2)}`);
                    }
                }
            }
        }
    }
    console.log(`flares ${flares.length} animals ${animals} poses ${poses} centreIn ${centreIn} bodyIn ${bodyIn}`);
    console.log('finIn', finIn, finEx.join(' | '));
    console.log(JSON.stringify(tally));
    console.log('deepest', deepest.toFixed(2), JSON.stringify(deepBy));
    for (const e of ex) console.log(e.replace(/\\\\/g, ''));
});
