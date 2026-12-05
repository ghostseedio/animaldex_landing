/**
 * A tree's foot is solid as drawn (lane SURFACES, the owner 12-05 via coordinator 70: "a steered Sumatran tiger walks
 * INTO a big rainforest tree's flared buttress base"). A drawn trunk's solid was the cone fitted to its bark up its
 * height: an emergent's foot flares to 2.3 m from its axis (asset metres) where that cone is 0.6 m, a kapok's to 4.4 m, a
 * mangrove's prop roots to 2.8 m. Now each flared tree's foot is its lod0 wood sliced (`trunk-flares.json`), one model
 * for the page's colliders (the walk grid, every background walker's legs), practice and the server (`trunk-flare.ts`),
 * and for a climber's bark (`tree-climb.ts` barkRadius).
 *
 * - The slices are the drawn wood's (the script's source hash over the trees' GLBs).
 * - The page's collider and the server's solid are one shape, down to the lowest ground under the foot.
 * - A steered tiger, deer and boar pushed at five flared trees (the biggest emergent-a, emergent-b, kapok-a, kapok-b
 *   and mangrove with room round it) from eight ways, live and in practice: never more than 3 cm into the foot.
 * - Background walkers (240 rainforest animals homed round the big feet, ten minutes): no body's middle in a foot or in
 *   one of the jungle's buttress fins (soft colliders for the paths, `colliders.ts`), and a climber on the bark of a
 *   flared tree is on the foot's surface, not inside it.
 */
import "@/lib/ark-world-v3-first";
import assert from "node:assert/strict";
import test, {before} from "node:test";
import {spawnSync} from "node:child_process";
import {LazyTerrain, standingCell, type Terrain} from "@/ark-control/terrain";
import {openIsland} from "@/ark-control/islands";
import {abilitiesOf} from "@/ark-control/species";
import {NO_INPUT, startMover, stepMover} from "@/ark-control/movement";
import {solidDistance, solidsFromColliders, type ColliderLike} from "@/ark-control/solids";
import {flareDistance, flareOutline, flareReach, flareTop, type TrunkFlare} from "@/ark-control/trunk-flare";
import {practiceWildSource} from "@/ark-practice/terrain";
import {buildColliders, colliderDistance, type CircleCollider} from "@/ark-scene/collide/colliders";
import {collideBlocked, collideSegmentClear} from "@/ark-scene/collide";
import {sampleGround} from "@/ark-scene/world";
import {setRecipeColliders} from "@/ark-scene/behaviour-recipes";
import {behaviourProfile} from "@/ark-scene/behaviour-profile";
import {poseOnTrip, scheduleWorld, SLOT_SECONDS, tripAt, type ScheduleAnimal, type Trip} from "@/ark-scene/behaviour-schedule";
import {sceneSampler, worldSampler} from "@/ark-scene/world-sampler";

let live: LazyTerrain;
let practice: Terrain;
let trunks: CircleCollider[];
const flares = () => trunks.map((c) => c.cone!.flare!);

before(async () => {
    const island = await openIsland("wild", {code: "test"});
    live = new LazyTerrain(island, 1 << 21);
    practice = new LazyTerrain(practiceWildSource(island.half, worldSampler()), 1 << 16);
    trunks = buildColliders(null).filter((c): c is CircleCollider => c.kind === "trunk" && c.shape === "circle" && !!c.cone?.flare);
});

test("the feet are the drawn wood's (run node scripts/ark-trunk-flares.mjs when a tree asset changes)", () => {
    const run = spawnSync(process.execPath, ["scripts/ark-trunk-flares.mjs", "--check"], {encoding: "utf8"});
    assert.equal(run.status, 0, run.stdout + run.stderr);
});

test("every flared tree's collider is its foot, the page's and the server's one shape, down to the lowest ground under it", () => {
    const by: Record<string, number> = {};
    for (const f of flares()) by[f.asset] = (by[f.asset] ?? 0) + 1;
    assert.ok(trunks.length > 900 && by["kapok-a"] > 20 && by["emergent-b"] > 500 && by["mangrove-b"] >= 1, JSON.stringify(by));
    const solids = solidsFromColliders(trunks as unknown as ColliderLike[]);
    trunks.forEach((c, i) => {
        if (i % 7) return;
        const f = c.cone!.flare!;
        const s = solids[i];
        for (const p of flareOutline(f)) {
            // (On the outline, the foot's edge: in or on the collider (the cone may stand wider between two fins), page
            // and server alike; its collider reaches it and stands under it.)
            assert.ok(colliderDistance(c, p.x, p.z) < 0.02, `${c.id}: the outline ${colliderDistance(c, p.x, p.z).toFixed(3)} out of its collider`);
            assert.ok(Math.abs(flareDistance(f, p.x, p.z)) < 0.02, `${c.id}: the outline ${flareDistance(f, p.x, p.z).toFixed(3)} off its foot`);
            assert.ok(Math.abs(solidDistance(s, p.x, p.z) - colliderDistance(c, p.x, p.z)) < 0.02, `${c.id}: page and server`);
            // (And a little way up, where a fin's edge falls so shallowly that a root stored to the centimetre moved it 8 cm.)
            for (const up of [0.05, 0.1, 0.2]) {
                const page = colliderDistance(c, p.x, p.z, {lo: f.y + up, hi: f.y + up + 0.5});
                const server = solidDistance(s, p.x, p.z, f.y + up, 0.5);
                assert.ok(Math.abs(page - server) < 0.02, `${c.id} ${up} m up: page ${page.toFixed(3)}, server ${server.toFixed(3)}`);
            }
            assert.ok(Math.hypot(p.x - c.cx, p.z - c.cz) <= c.reach + 1e-6, `${c.id}: its reach`);
            assert.ok(c.y0 <= sampleGround(p.x, p.z).height - 0.19, `${c.id}: its foot over the ground at its edge`);
        }
        // (Above the foot's top, the cone alone.)
        assert.equal(flareDistance(f, f.x, f.z, flareTop(f) + 0.01), Infinity);
    });
});

/** The biggest tree of each flared kind with room round it (no other foot within 1.5 m of its own), else its roomiest. */
function picks(): TrunkFlare[] {
    const all = flares();
    const room = (f: TrunkFlare) => Math.min(...all.filter((g) => g !== f && Math.abs(g.x - f.x) < 20 && Math.abs(g.z - f.z) < 20).map((g) => Math.hypot(g.x - f.x, g.z - f.z) - flareReach(g) - flareReach(f)), 99);
    return ["emergent-a", "emergent-b", "kapok-a", "kapok-b", "mangrove-b"].map((asset) => {
        const kind = all.filter((f) => f.asset === asset).map((f) => ({f, room: room(f)}));
        // (Else the one with the most room: the mangroves stand in their thickets.)
        return (kind.filter((e) => e.room > 1.5).sort((a, b) => b.f.k - a.f.k)[0] ?? kind.sort((a, b) => b.room - a.room)[0])?.f;
    });
}

test("a steered tiger, deer and boar pushed at five flared feet from eight ways, live and in practice: never more than 3 cm in", () => {
    const five = picks();
    assert.equal(five.filter(Boolean).length, 5, "five trees");
    for (const [name, terrain] of [["live", live], ["practice", practice]] as const) {
        for (const slug of ["sumatran-tiger", "white-tailed-deer", "wild-boar"]) {
            const a = abilitiesOf(slug);
            const facts = {id: "m", slug, zone: "rainforest" as const, area: null, enclosure: null};
            const ctx = {a, facts, terrain, sig: null};
            let reached = 0;
            for (const f of five) {
                for (let k = 0; k < 8; k++) {
                    const ang = (k / 8) * Math.PI * 2 + 0.2;
                    const L = flareReach(f) + 4;
                    const x0 = f.x + Math.cos(ang) * L;
                    const z0 = f.z + Math.sin(ang) * L;
                    let s = startMover({x: x0, y: standingCell(terrain, x0, z0, "ground", 99).ground, z: z0, yaw: 0, mode: "ground"}, ctx as never);
                    let nearest = Infinity;
                    for (let i = 0; i < 60 * 6; i++) {
                        s = stepMover(s, {...NO_INPUT, dirX: -Math.cos(ang), dirZ: -Math.sin(ang), amount: 1}, 1 / 60, ctx as never);
                        if (s.mode !== "ground") continue;
                        const d = flareDistance(f, s.x, s.z, s.y);
                        assert.ok(d > a.radius - 0.03, `${name} ${slug} at ${f.asset} (${f.x.toFixed(1)}, ${f.z.toFixed(1)}) from ${k}: ${((a.radius - d) * 100).toFixed(1)} cm into its foot`);
                        nearest = Math.min(nearest, d - a.radius);
                    }
                    if (nearest < 0.3) reached++;
                }
            }
            // (Most pushes get to the foot: the rest are stopped short by the ground or the jungle's own fins.)
            assert.ok(reached >= 24, `${name} ${slug}: ${reached} of 40 pushes reached a foot`);
        }
    }
});

test("background walkers round the big feet for ten minutes: no body's middle in a foot or a buttress fin, a climber on its surface", () => {
    // (As the scene wires the recipe legs: against the colliders.)
    setRecipeColliders({segmentClear: collideSegmentClear, blocked: (x, z, r) => collideBlocked(x, z, r)});
    const sampler = sceneSampler();
    const world = scheduleWorld(sampler);
    const all = flares();
    const cells = new Map<string, TrunkFlare[]>();
    const key = (x: number, z: number) => `${Math.floor(x / 10)},${Math.floor(z / 10)}`;
    for (const f of all) (cells.get(key(f.x, f.z)) ?? cells.set(key(f.x, f.z), []).get(key(f.x, f.z))!).push(f);
    const near = (x: number, z: number) => {
        const out: TrunkFlare[] = [];
        for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) out.push(...(cells.get(`${Math.floor(x / 10) + i},${Math.floor(z / 10) + j}`) ?? []));
        return out;
    };
    const hoursAt = (epoch: number) => (((epoch / 3600) % 24) + 24) % 24;
    const kinds: Array<[string, number]> = [["sumatran-tiger", 2.4], ["wild-boar", 1.4], ["white-tailed-deer", 1.9], ["long-tailed-macaque", 0.5], ["malayan-tapir", 2.2], ["red-junglefowl", 0.6]];
    const big = all.filter((f) => flareReach(f) > 1.5);
    const T0 = 1_800_000_000;
    let poses = 0;
    let climbing = 0;
    const bad: string[] = [];
    for (let n = 0; n < 240; n++) {
        const f = big[(n * 7919) % big.length];
        const [slug, length] = kinds[n % kinds.length];
        const profile = behaviourProfile(slug);
        const ang = n * 2.399;
        const R = flareReach(f) + 3 + (n % 5) * 2;
        const hx = f.x + Math.cos(ang) * R;
        const hz = f.z + Math.sin(ang) * R;
        const animal: ScheduleAnimal = {id: `flare-${n}`, zone: "rainforest" as ScheduleAnimal["zone"], home: {x: hx, y: sampler.heightAt(hx, hz), z: hz}, length, sea: false};
        let previous: Trip | null = null;
        for (let t = T0 - SLOT_SECONDS; t < T0 + 600; t += SLOT_SECONDS) {
            const trip: Trip = tripAt(world, profile, animal, t, hoursAt, null, previous);
            previous = trip;
            for (let s = Math.max(trip.start, T0); s < Math.min(trip.end, T0 + 600); s += 0.5) {
                const pose = poseOnTrip(world, trip, s);
                if (pose.aloft) continue;
                const onBark = (pose.trunkR ?? 0) > 0;
                const onGround = !onBark && pose.ny >= 0.6 && Math.abs(pose.y - sampler.heightAt(pose.x, pose.z)) <= 0.1;
                if (!onBark && !onGround) continue;
                poses++;
                if (onBark) climbing++;
                // (And the jungle's buttress fins, the walkers' drawn surfaces: a body's middle never in one.)
                if (onGround) {
                    live.rocks!.spans(pose.x, pose.z, (id, lo, hi) => {
                        if (id.startsWith("buttress:") && pose.y < hi - 0.05 && pose.y + 0.3 > lo + 0.02 && bad.length < 50) bad.push(`${slug} ${pose.beat} in ${id}'s fin at ${pose.x.toFixed(1)}, ${pose.z.toFixed(1)}`);
                    });
                }
                for (const g of near(pose.x, pose.z)) {
                    const d = flareDistance(g, pose.x, pose.z, pose.y);
                    if (d < -0.03 && bad.length < 50) bad.push(`${slug} ${pose.beat}${onBark ? " on the bark" : ""} ${(-d * 100).toFixed(0)} cm in ${g.asset} at ${pose.x.toFixed(1)}, ${pose.z.toFixed(1)}`);
                }
            }
        }
    }
    assert.ok(poses > 200_000 && climbing > 500, `${poses} poses, ${climbing} on the bark`);
    assert.deepEqual(bad.slice(0, 8), [], `${bad.length} poses with a body's middle in a foot`);
});
