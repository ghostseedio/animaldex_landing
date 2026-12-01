import assert from "node:assert/strict";
import test from "node:test";
import fixtureV2 from "@/ark-scene/fixtures/snapshot-v2.json";
import {behaviourProfile, type ArkBehaviourProfile} from "@/ark-scene/behaviour-profile";
import {forgetSchedulesOf, poseOnTrip, scheduleWorld, tripAt, type ScheduleAnimal, type Trip} from "@/ark-scene/behaviour-schedule";
import {sceneSampler} from "@/ark-scene/world-sampler";
import {placeAnimals} from "@/ark-scene/placement";
import {decodeArkSnapshot} from "@/ark-scene/snapshot";
import {displayLength} from "@/ark-scene/sizes";
import {hashString} from "@/ark-scene/world";
import {heldTrip} from "@/ark-scene/plan-hold";

/**
 * LOCATION M4: an hour of world time, a new snapshot every 10 minutes that re-spaces every animal's home (as the scene's
 * re-layout does when a newcomer, a death or a meal changes who lives where), drawn at 10 frames a second. A plan already
 * begun keeps its path to its end; the new homes take effect from each animal's next trip (`plan-hold.ts`). Before: the
 * re-layout dropped the running trip of every animal whose home moved, and its next pose was a fresh plan's.
 */
const world = scheduleWorld(sceneSampler());
const snapshot = decodeArkSnapshot(fixtureV2)!;
const places = placeAnimals(snapshot.animals);
const SEA = new Set(["coral_reef", "open_ocean"]);
const hours = (epoch: number) => ((epoch / 3600) % 24 + 24) % 24;
const T0 = 1_800_000_000;
const HOUR = 3600;
const UPDATE = 600;
const DT = 0.1;

type Walker = {profile: ArkBehaviourProfile; animal: ScheduleAnimal; trip: Trip | null; activity: ArkBehaviourProfile["activity"]};

const walkers = (): Walker[] =>
    snapshot.animals
        .filter((a) => !SEA.has(a.zone) && places.get(a.id))
        .slice(0, 24)
        .map((a) => {
            const p = places.get(a.id)!;
            const profile = behaviourProfile(a.model_slug);
            return {profile, activity: a.activity ?? profile.activity, trip: null, animal: {id: a.id, zone: a.zone, home: {x: p.x, y: p.ground, z: p.z}, length: displayLength(a), sea: false}};
        });

/** A snapshot's re-spacing: each home nudged 2–8 m (by its id and the update), as `spaceHomes` moves one. */
const respace = (w: Walker, n: number) => {
    const h = hashString(`${w.animal.id}|${n}`);
    const angle = ((h % 6283) / 1000), r = 2 + ((h >>> 13) % 600) / 100;
    w.animal.home = {x: w.animal.home.x + Math.cos(angle) * r, y: w.animal.home.y, z: w.animal.home.z + Math.sin(angle) * r};
};

const run = (hold: boolean, updates = true) => {
    const list = walkers();
    const counts = {frames: 0, moving: 0, jumps: 0, backward: 0, worst: 0, backwardInTripAfterUpdate: 0};
    const heldFrom = new Map<Walker, Trip>();
    const last = new Map<Walker, {x: number; z: number}>();
    let update = 0;
    for (let t = T0; t < T0 + HOUR; t += DT) {
        if (updates && t >= T0 + (update + 1) * UPDATE) {
            update++;
            for (const w of list) respace(w, update);
            forgetSchedulesOf(list.map((w) => w.animal));
            // Before: the running trip dropped (a fresh plan from the new home at once).
            if (!hold) for (const w of list) w.trip = null;
            else for (const w of list) if (w.trip) heldFrom.set(w, w.trip);
        }
        for (const w of list) {
            w.trip = heldTrip(w.trip, t, (previous) => tripAt(world, w.profile, w.animal, t, hours, w.activity, previous));
            const p = poseOnTrip(world, w.trip, t);
            const was = last.get(w);
            last.set(w, {x: p.x, z: p.z});
            if (!was) continue;
            counts.frames++;
            const d = Math.hypot(p.x - was.x, p.z - was.z);
            const top = Math.max(w.profile.speed ?? 1.5, 1.5);
            if (d > Math.max(top * 1.5, 3) * DT + 0.03) {
                counts.jumps++;
                counts.worst = Math.max(counts.worst, d);
                continue;
            }
            if (d / DT < 0.25 || !p.moving) continue;
            counts.moving++;
            const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
            if (((p.x - was.x) * fx + (p.z - was.z) * fz) / d < Math.cos((135 * Math.PI) / 180)) {
                counts.backward++;
                // (In the very trip that was running when an update came: what the hold itself could cause.)
                if (heldFrom.get(w) === w.trip) counts.backwardInTripAfterUpdate++;
            }
        }
    }
    return counts;
};

test("LOCATION M4: an hour with a snapshot every 10 minutes: a plan already begun keeps its path; nothing jumps", () => {
    const before = run(false);
    const after = run(true);
    const none = run(true, false);
    console.log(`# hour sim (24 animals, 10 Hz, 5 updates): before ${JSON.stringify(before)} after ${JSON.stringify(after)} no updates ${JSON.stringify(none)}`);
    assert.equal(after.jumps, 0, `jumps ${after.jumps} (worst ${after.worst.toFixed(2)} m)`);
    // (Backwards: none in a held trip; any other is the schedule's own path in a trip planned after an update.)
    assert.equal(after.backwardInTripAfterUpdate, 0);
    assert.ok(before.jumps > 0, "the old rule jumped (the test measures something)");
});

test("LOCATION M4: heldTrip keeps the running trip to its end, then chains the next from it", () => {
    const trip = {start: 0, end: 80, slot: 7} as unknown as Trip;
    let asked: Trip | null | undefined;
    const next = {start: 80, end: 160, slot: 8} as unknown as Trip;
    assert.equal(heldTrip(trip, 40, () => assert.fail("not before its end")), trip);
    assert.equal(heldTrip(trip, 80, (previous) => ((asked = previous), next)), next);
    assert.equal(asked, trip);
    assert.equal(heldTrip(null, 5, () => next), next);
});
