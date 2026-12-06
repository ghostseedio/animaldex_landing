/**
 * ROBLOX-SYNC (12-06, owner "B & C"): the wild island's real Ark animals, where they are and what they are doing at a
 * moment, worked out the way the page works them out (the page's own pure schedule code, run headless), so a Roblox game
 * server can show the same individuals at the same places doing the same things.
 *
 * Wiring, as the page's scene and `scripts/ark-card-truth.mts` wire it: `placeAnimals` → each animal's schedule animal
 * (`withLazyRoost`) → groups → `spaceHomes` → `wireThreats` → `wireRecipes`; then per moment `tripAt` (kept per animal
 * across its slot, as the page keeps it) and `poseOnTrip`. What the page lays over this and the feed does not (yet): the
 * hunting layer's forays and acted-out meals, the liveliness pass (young at heel, rain), each viewer's collision push and
 * reactions. Those move an animal by metres at most, except a hunt in progress.
 *
 * Pure apart from the one world switch: `loadFeedPoses(world)` calls `setArkWorld` before any scene module loads. No
 * DOM, no three.js renderer (only its maths). The snapshot holds people's names (`brought_by`, `bringers`): they are never
 * read here; only ids, slugs, zones and the animal's own name leave this module.
 */

import type {ArkAnimal} from "@/ark-scene/types";
import {feedAge, type FeedAge} from "@/ark-feed/age";

export type FeedWorld = "v2" | "v3";

/** One animal now. Metres in the web island frame (x east, y up, z south, origin at the island's centre); yaw 0 = +z. */
export type FeedPose = {
    id: string;
    x: number;
    y: number;
    z: number;
    yaw: number;
    /** m/s over the last quarter second. */
    speed: number;
    beat: string;
    doing: string;
    moving: boolean;
    aloft: boolean;
    asleep: boolean;
};

/** `home`: absent or null on the wild island; a town animal's "zoo:<enclosure id>" | "pet" | "farm" | "town" (`town.ts`). */
export type FeedRosterEntry = {id: string; slug: string; name: string; zone: string; sex: string | null; home?: string | null; age?: FeedAge | null};

export type FeedPoses = {
    world: FeedWorld;
    roster: FeedRosterEntry[];
    /** Every scheduled animal's pose at `epochSeconds` (an animal with no schedule stands at its home). */
    poseAll(epochSeconds: number): FeedPose[];
    /** How long the build took (ms). */
    buildMs: number;
};

const GROUPED = new Set(["herd", "flock", "school", "troop", "pack", "group", "colony", "swarm"]);

/** The animal's own name only when it is a plain name (no link, no handle); else none. */
export function safeName(raw: unknown): string {
    if (typeof raw !== "string") return "";
    const s = raw.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 40);
    if (/(https?:|www\.|@|\.com\b|\.app\b)/i.test(s)) return "";
    return s;
}

/**
 * Build the schedule for one island's animals. Loads the scene modules after choosing the world, so call it once per
 * process per world (a re-wire after the roster changes reuses the loaded modules and the world's sampler).
 */
export async function loadFeedPoses(world: FeedWorld): Promise<(animals: ArkAnimal[]) => FeedPoses> {
    const {setArkWorld} = await import("@/ark-scene/world");
    setArkWorld(world);
    const {arkBody} = await import("@/ark-scene/stats");
    const {behaviourProfile} = await import("@/ark-scene/behaviour-profile");
    const sched = await import("@/ark-scene/behaviour-schedule");
    const {wireRecipes} = await import("@/ark-scene/behaviour-recipes");
    const {eats} = await import("@/ark-scene/food-links");
    const {mapHabitatAt, onSchedule, scheduleRoost} = await import("@/ark-scene/map/place");
    const {placeAnimals} = await import("@/ark-scene/placement");
    const {onBehaviourSchedule} = await import("@/ark-scene/schedule-water");
    const {worldSampler} = await import("@/ark-scene/world-sampler");
    const {heightAt, ZONE_SITES} = await import("@/ark-scene/world");
    const {islandHours} = await import("@/lib/ark-clock");
    const {modelBase} = await import("@/ark-scene/grounding/base");
    const {scheduleStatus} = await import("@/ark-scene/animal-status");

    const sampler = worldSampler();
    const sw = sched.scheduleWorld(sampler);
    const hoursAt = (epoch: number) => islandHours(epoch * 1000, 0);

    return (animals: ArkAnimal[]): FeedPoses => {
        const started = Date.now();
        sched.forgetSchedules();
        const places = placeAnimals(animals);
        type Profile = ReturnType<typeof behaviourProfile>;
        type SA = import("@/ark-scene/behaviour-schedule").ScheduleAnimal;
        type Subject = {animal: ArkAnimal; place: NonNullable<ReturnType<typeof places.get>>; length: number; sched: {profile: Profile; animal: SA} | null; age: FeedAge | null};
        const subjects: Subject[] = [];
        for (const animal of animals) {
            const place = places.get(animal.id);
            if (!place) continue;
            const plan = modelBase(animal.model_slug)?.plan ?? null;
            const body = arkBody(animal, plan);
            const on = onSchedule(place, animal.model_slug) && onBehaviourSchedule(animal.model_slug);
            subjects.push({
                animal,
                place,
                length: body.display,
                sched: on
                    ? {
                          profile: behaviourProfile(animal.model_slug, plan),
                          animal: sched.withLazyRoost({id: animal.id, zone: animal.zone, home: {x: place.x, y: place.ground, z: place.z}, length: body.display, sea: ZONE_SITES[animal.zone]?.kind === "sea"}, () => scheduleRoost(place, animal.zone))
                      }
                    : null,
                age: feedAge(animal, plan)
            });
        }
        // The scene's wiring: groups, spaced homes, threats, recipes.
        const byId = new Map(subjects.map((s) => [s.animal.id, s]));
        const onIt = subjects.filter((s) => s.sched);
        const leaderOf = (s: Subject) => (s.place.leader && s.place.leader !== s.animal.id ? byId.get(s.place.leader) ?? null : null);
        const sizes = new Map<Subject, number>();
        for (const s of onIt) {
            const leader = leaderOf(s);
            if (leader?.sched) sizes.set(leader, (sizes.get(leader) ?? 1) + 1);
        }
        const groups = new Map<Subject, import("@/ark-scene/behaviour-schedule").ScheduleGroup | null>();
        for (const s of onIt) {
            const leader = leaderOf(s);
            const ok = leader && leader.sched && leader.animal.model_slug === s.animal.model_slug && GROUPED.has(s.sched!.profile.social) ? leader : null;
            groups.set(s, ok ? {leader: ok.sched!.animal, profile: ok.sched!.profile, activity: ok.animal.activity, rank: Math.max(s.place.rank ?? 1, 1), size: sizes.get(ok) ?? 2} : null);
        }
        const nav = sw.nav;
        const radius = new Map(onIt.map((s) => [s.animal.id, sched.rangeReach(s.sched!.profile, s.sched!.animal) + (sizes.has(s) ? sched.groupSpread(s.length, sizes.get(s)!) : 0)]));
        const spaced = sched.spaceHomes(
            onIt
                .filter((s) => !groups.get(s))
                .map((s) => ({
                    id: s.animal.id,
                    slug: s.animal.model_slug,
                    home: {x: s.sched!.animal.home.x, z: s.sched!.animal.home.z},
                    length: s.length,
                    walkable: (x: number, z: number) =>
                        s.sched!.profile.move === "swim" || s.sched!.profile.seabed
                            ? nav.swimmable(x, z, 0.5)
                            : s.sched!.profile.move === "fly"
                              ? heightAt(x, z) > 0.05 && mapHabitatAt(s.animal, x, z, 5)
                              : nav.walkable(x, z) && mapHabitatAt(s.animal, x, z, 5)
                })),
            eats,
            (id) => radius.get(id) ?? 3
        );
        for (const s of onIt) {
            const own = s.sched!;
            own.animal.group = groups.get(s) ?? null;
            own.animal.young = false;
            const moved = spaced.get(s.animal.id);
            if (moved) {
                own.animal.home = {x: moved.home.x, y: Math.max(heightAt(moved.home.x, moved.home.z), 0), z: moved.home.z};
                own.animal.range = moved.range === null ? null : sizes.has(s) ? moved.range / 2 : moved.range;
                own.animal.prey = moved.prey;
            }
        }
        for (const s of onIt) {
            const lead = s.sched!.animal.group?.leader;
            const leader = leaderOf(s);
            if (!lead || !leader || !spaced.has(leader.animal.id)) continue;
            s.sched!.animal.home = {...lead.home};
            s.sched!.animal.range = lead.range;
        }
        const list = onIt.map((s) => ({slug: s.animal.model_slug, animal: s.sched!.animal, profile: s.sched!.profile, activity: s.animal.activity}));
        sched.wireThreats(list, eats);
        sched.forgetSchedules();
        wireRecipes(list.map((w) => ({animal: w.animal, profile: w.profile, slug: w.slug, activity: w.activity})));

        type Subj = Parameters<typeof scheduleStatus>[0];
        type TripT = import("@/ark-scene/behaviour-schedule").Trip;
        const live = subjects.map((s) => {
            const subject: Subj | null = s.sched ? {id: s.animal.id, world: sw, profile: s.sched.profile, animalAt: () => s.sched!.animal, feedingAt: null, activity: s.animal.activity, hoursAt} : null;
            return {s, subject, trip: null as TripT | null, status: {at: -1, asleep: false}};
        });
        const tripAt = (l: (typeof live)[number], t: number): TripT => {
            // The page keeps an animal's trip across its slot (and hands it to the next one as `previous`).
            if (l.trip && t >= l.trip.start && t < l.trip.end) return l.trip;
            l.trip = sched.tripAt(sw, l.subject!.profile, l.subject!.animalAt(t), t, hoursAt, l.subject!.activity, l.trip);
            return l.trip;
        };
        const roster: FeedRosterEntry[] = subjects.map((s) => ({id: s.animal.id, slug: s.animal.model_slug, name: safeName(s.animal.name), zone: s.animal.zone, sex: s.animal.sex === "m" || s.animal.sex === "f" ? s.animal.sex : null, age: s.age}));
        const buildMs = Date.now() - started;

        return {
            world,
            roster,
            buildMs,
            poseAll(t: number): FeedPose[] {
                const out: FeedPose[] = [];
                for (const l of live) {
                    const id = l.s.animal.id;
                    if (!l.subject) {
                        const p = l.s.place;
                        out.push({id, x: p.x, y: p.ground, z: p.z, yaw: 0, speed: 0, beat: "rest", doing: "rest", moving: false, aloft: false, asleep: false});
                        continue;
                    }
                    let trip: TripT;
                    try {
                        trip = tripAt(l, t);
                    } catch {
                        continue;
                    }
                    const pose = sched.poseOnTrip(sw, trip, t);
                    const before = t - 0.25 >= trip.start ? sched.poseOnTrip(sw, trip, t - 0.25) : null;
                    const speed = before ? Math.hypot(pose.x - before.x, pose.y - before.y, pose.z - before.z) / 0.25 : 0;
                    // (Asleep: the card's status, re-read once a slot's quarter; it is the schedule's, as the page's card.)
                    if (t - l.status.at > 20 || t < l.status.at) {
                        l.status = {at: t, asleep: scheduleStatus(l.subject, t, {trip}).activity === "sleeping"};
                    }
                    out.push({id, x: pose.x, y: pose.y, z: pose.z, yaw: pose.yaw, speed, beat: pose.beat, doing: trip.doing, moving: pose.moving, aloft: pose.aloft, asleep: l.status.asleep});
                }
                return out;
            }
        };
    };
}
