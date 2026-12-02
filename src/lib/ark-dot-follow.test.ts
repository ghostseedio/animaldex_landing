import assert from "node:assert/strict";
import test from "node:test";
import fixtureV2 from "@/ark-scene/fixtures/snapshot-v2.json";
import {abilitiesOf} from "@/ark-control/species";
import {behaviourProfile} from "@/ark-scene/behaviour-profile";
import {poseOnTrip, scheduleWorld, tripAt, type ScheduleAnimal, type Trip} from "@/ark-scene/behaviour-schedule";
import {continuityStep, type ContinuityState} from "@/ark-scene/continuity";
import {DOT_GLIDE_MOST_S, dotBetween, dotFollowed, type DotTrack} from "@/ark-scene/dot-follow";
import {placeAnimals} from "@/ark-scene/placement";
import {decodeArkSnapshot} from "@/ark-scene/snapshot";
import {displayLength} from "@/ark-scene/sizes";
import {sceneSampler} from "@/ark-scene/world-sampler";

/**
 * LOCATION (the owner after the 21:28 deploy: birds "glide very slowly ... almost hovering"): a shown dot is followed one
 * frame in six (M3 perf) and every drawn animal goes through the continuity guard (M2). Real flyers from the fixture, on
 * their real schedule, drawn as the scene draws a dot: their drawn path is their schedule's, within 5%.
 */
const FOLLOW_EVERY = 6;
const world = scheduleWorld(sceneSampler());
const snapshot = decodeArkSnapshot(fixtureV2)!;
const places = placeAnimals(snapshot.animals);
const hours = (epoch: number) => ((epoch / 3600) % 24 + 24) % 24;
const T0 = 1_800_000_000 + 9 * 3600;

const flyers = snapshot.animals
    .filter((a) => places.get(a.id) && behaviourProfile(a.model_slug).move === "fly")
    .slice(0, 16)
    .map((a, i) => {
        const p = places.get(a.id)!;
        const profile = behaviourProfile(a.model_slug);
        const ab = abilitiesOf(a.model_slug);
        const animal: ScheduleAnimal = {id: a.id, zone: a.zone, home: {x: p.x, y: p.ground, z: p.z}, length: displayLength(a), sea: false};
        return {slug: a.model_slug, profile, animal, activity: a.activity ?? profile.activity, phase: i % FOLLOW_EVERY, top: Math.max(ab.walk, ab.run, ab.sprint, ab.swim, ab.fly, ab.dive, ab.climb, ab.paddle) || 25, walk: Math.max(0.15, Math.min(ab.walk || 1.2, 2.5))};
    });

/**
 * How far it is drawn against how far its schedule took it (m), over 1 s windows in the air (aloft at both ends): its
 * flight's own displacement, at `fps` (uneven when `jitter`), the dot held between follows or carried on.
 */
const fly = (f: (typeof flyers)[number], glide: boolean, seconds: number, fps: number, jitter = 0) => {
    let trip: Trip | null = null;
    const at = (t: number) => {
        if (!trip || t < trip.start || t >= trip.end) trip = tripAt(world, f.profile, f.animal, t, hours, f.activity, trip);
        return poseOnTrip(world, trip, t);
    };
    let pose = at(T0);
    let track: DotTrack | null = null;
    let guard: ContinuityState | null = null;
    let sched = 0, drawn = 0, windowAt = T0;
    let from: {sx: number; sz: number; dx: number; dz: number; aloft: boolean} | null = null;
    const out = {x: 0, y: 0, z: 0};
    let t = T0;
    for (let frame = 0; t < T0 + seconds; frame++) {
        t += (1 / fps) * (jitter ? 1 + jitter * Math.sin(frame * 1.7) : 1);
        let p: {x: number; y: number; z: number};
        if ((frame + f.phase) % FOLLOW_EVERY === 0) {
            pose = at(t);
            track = dotFollowed(track, pose.x, pose.y, pose.z, t, f.top * 1.5 + 3);
            p = {x: pose.x, y: pose.y, z: pose.z};
        } else p = glide && track ? {...dotBetween(track, t, out)} : {x: pose.x, y: pose.y, z: pose.z};
        const step = continuityStep(guard, p.x, p.y, p.z, t, {top: f.top, walk: f.walk, length: f.animal.length});
        guard = step.state;
        guard.seen = true;
        if (t - windowAt >= 1) {
            const truth = at(t);
            const now = {sx: truth.x, sz: truth.z, dx: step.step.x, dz: step.step.z, aloft: Boolean(truth.aloft)};
            if (from && from.aloft && now.aloft) {
                const s = Math.hypot(now.sx - from.sx, now.sz - from.sz);
                // (Not a new trip's first pose: a flight's second, at most its top speed and a half.)
                if (s > 0.5 && s < f.top * 1.5 * (t - windowAt)) {
                    sched += s;
                    drawn += Math.hypot(now.dx - from.dx, now.dz - from.dz);
                }
            }
            from = now;
            windowAt = t;
        }
    }
    return {sched, drawn, ratio: sched > 0 ? drawn / sched : 1};
};

test("LOCATION: a flying bird drawn as a dot keeps its schedule's speed through the guard (within 5%), at 60 and ~47 fps", () => {
    const SECONDS = 600;
    let flights = 0;
    let slowBefore = 0;
    const lines: string[] = [];
    for (const f of flyers) {
        const before = fly(f, false, SECONDS, 60);
        const after = fly(f, true, SECONDS, 60);
        const uneven = fly(f, true, SECONDS, 47, 0.35);
        lines.push(`${f.slug}: flown ${after.sched.toFixed(0)} m; drawn/schedule held ${before.ratio.toFixed(3)} -> carried ${after.ratio.toFixed(3)} (47 fps uneven ${uneven.ratio.toFixed(3)})`);
        if (after.sched < 50) continue;
        flights++;
        if (before.ratio < 0.95) slowBefore++;
        assert.ok(Math.abs(after.ratio - 1) <= 0.05, `${f.slug} drawn ${after.drawn.toFixed(1)} m against its schedule's ${after.sched.toFixed(1)} m`);
        assert.ok(Math.abs(uneven.ratio - 1) <= 0.05, `${f.slug} at an uneven 47 fps: drawn ${uneven.drawn.toFixed(1)} m against ${uneven.sched.toFixed(1)} m`);
    }
    console.log(`# ${lines.join("\n# ")}`);
    assert.ok(flights >= 2, `flights measured: ${flights}`);
    assert.ok(slowBefore >= 1, "held between follows, a flight was drawn slower (the test measures something)");
});

test("LOCATION: a dot's track: no velocity from a leap or after a gap, and never carried on past its most", () => {
    let t = dotFollowed(null, 0, 5, 0, 10, 20);
    assert.deepEqual([t.vx, t.vy, t.vz], [0, 0, 0]);
    t = dotFollowed(t, 1, 5, 0, 10.1, 20);
    assert.ok(Math.abs(t.vx - 10) < 1e-9);
    const out = {x: 0, y: 0, z: 0};
    assert.ok(Math.abs(dotBetween(t, 10.15, out).x - 1.5) < 1e-9);
    assert.ok(Math.abs(dotBetween(t, 99, out).x - (1 + 10 * DOT_GLIDE_MOST_S)) < 1e-9);
    t = dotFollowed(t, 40, 5, 0, 10.2, 20);
    assert.equal(t.vx, 0, "a 390 m/s step is a leap");
    t = dotFollowed(t, 41, 5, 0, 11.5, 20);
    assert.equal(t.vx, 0, "a gap gives no velocity");
});
