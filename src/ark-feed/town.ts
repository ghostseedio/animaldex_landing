/**
 * ROBLOX-SYNC (owner 12-06: the town's real animals on Roblox too): the TOWN island's real Ark animals (zoo residents in
 * their enclosures, pets at their households, farm livestock, the town's own wildlife), where they are and what they are
 * doing at a moment, worked out the way the page works them out: its own town scene (`islands/scene.ts`
 * loadTownScene, run headless at the low tier: its placement, schedule world, pens, tanks, rooms and the primate
 * house's frames) and the page's pose order for a town animal (`index.ts` poseOf): a tank's swim, a room indoors, the
 * primate house's climbing frames, the schedule (bounded by its pen or enclosure, a hen into her house at night), else
 * still at its place (bounded the same way).
 *
 * Not carried over from the page (rare, visual only): a micro animal's murmuration or swarm round its spot (it stands at
 * its spot), a bee's foraging trips from its hive, riders on hosts, hunting forays, each viewer's collision push.
 *
 * Positions are metres in the WORLD frame (the wild island's; the town's local frame plus `townWorldOrigin()`), as the page
 * draws them, so Roblox maps them with the same `World.Coords` as the wild island's.
 *
 * Call `loadTownPoses` once per process, AFTER the world and the town layout are chosen (`feed-worker.mts` sets
 * `__ARK_WORLD__` and `__ARK_TOWN_LAYOUT__` before any scene module loads).
 */

import type {ArkAnimal} from "@/ark-scene/types";
import {safeName, type FeedPose, type FeedRosterEntry} from "@/ark-feed/poses";
import {feedAge, type FeedAge} from "@/ark-feed/age";

/** The roster's home code of a town animal: "zoo:<enclosure id>", "pet", "farm" or "town" (its own wildlife). */
export function homeCode(area: string | null | undefined, townArea: string | null | undefined, enclosure: string | null | undefined): string {
    if (townArea === "zoo" && enclosure) return `zoo:${enclosure}`;
    if (townArea === "farm" || area === "farm") return "farm";
    if (townArea === "house" || area === "house") return "pet";
    if (area === "zoo") return enclosure ? `zoo:${enclosure}` : "zoo";
    return "town";
}

/** `origin`: the town's local frame in the world frame (ark-control's town room relays poses in the local frame). */
export type TownPoses = {roster: FeedRosterEntry[]; poseAll(epochSeconds: number): FeedPose[]; buildMs: number; open: readonly string[]; origin: {x: number; z: number}};

const GROUPED = new Set(["herd", "flock", "school", "troop", "pack", "group", "colony", "swarm"]);

export async function loadTownPoses(): Promise<(animals: ArkAnimal[]) => Promise<TownPoses>> {
    const {loadTownScene} = await import("@/ark-scene/islands/scene");
    const {enclosuresIn, launchEnclosures} = await import("@/ark-scene/islands/town/areas");
    const sched = await import("@/ark-scene/behaviour-schedule");
    const {behaviourProfile} = await import("@/ark-scene/behaviour-profile");
    const {wireRecipes} = await import("@/ark-scene/behaviour-recipes");
    const {eats} = await import("@/ark-scene/food-links");
    const {arkBody} = await import("@/ark-scene/stats");
    const {modelBase} = await import("@/ark-scene/grounding/base");
    const {onSchedule} = await import("@/ark-scene/map/place");
    const {onBehaviourSchedule} = await import("@/ark-scene/schedule-water");
    const {islandHours} = await import("@/lib/ark-clock");
    const {arkSleepOf} = await import("@/ark-scene/sleep-hours");
    const {arkThriveOf} = await import("@/ark-scene/thrive");
    const {groupLives} = await import("@/ark-scene/behaviour-group");
    const {scheduleStatus} = await import("@/ark-scene/animal-status");
    const {townIslandAnimal} = {townIslandAnimal: (a: ArkAnimal) => a.island === "town" || (!a.island && (a.area === "house" || a.area === "farm" || a.area === "zoo"))};

    type Island = Awaited<ReturnType<typeof loadTownScene>>;
    let island: Island | null = null;
    let islandOpen = "";
    const hoursAt = (epoch: number) => islandHours(epoch * 1000, 0);

    return async (given: ArkAnimal[]): Promise<TownPoses> => {
        const started = Date.now();
        const animals = given.filter(townIslandAnimal);
        // The open zoo enclosures come from the snapshot (as the page): a new set builds the town again.
        const open = enclosuresIn(animals);
        const openKey = (open.length ? open : launchEnclosures()).slice().sort().join(",");
        if (!island || openKey !== islandOpen) {
            island?.dispose();
            island = await loadTownScene({tier: "low", animals, between: "task"});
            islandOpen = openKey;
        }
        const isl = island;
        const sw = sched.scheduleWorld(isl.sampler());
        sched.forgetSchedules();
        const places = isl.place(animals);
        type Profile = ReturnType<typeof behaviourProfile>;
        type SA = import("@/ark-scene/behaviour-schedule").ScheduleAnimal;
        type Place = NonNullable<ReturnType<typeof places.get>>;
        type Subject = {animal: ArkAnimal; place: Place; length: number; height: number; home: string; sched: {profile: Profile; animal: SA} | null; age: FeedAge | null};
        const byId = new Map<string, Subject>();
        const subjects: Subject[] = [];
        const makeSched = (animal: ArkAnimal, place: Place, length: number): Subject["sched"] => {
            // (The page's makeSched for a town animal: on its schedule unless still, at a window, indoors or in a pool.)
            if (!onSchedule(place, animal.model_slug) || !onBehaviourSchedule(animal.model_slug) || !isl.scheduled(animal.id)) return null;
            const plan = modelBase(animal.model_slug)?.plan ?? null;
            return {
                profile: behaviourProfile(animal.model_slug, plan),
                animal: sched.withLazyRoost(
                    {
                        id: animal.id,
                        zone: animal.zone,
                        home: {x: place.x, y: place.ground, z: place.z},
                        length,
                        sea: false,
                        thrive: arkThriveOf(animal),
                        sleep: arkSleepOf(animal),
                        condition: animal.condition ?? null,
                        range: isl.rangeOf(animal.id),
                        kept: true,
                        keep: isl.keep?.(animal.id) ?? null,
                        room: isl.room?.(animal.id) ?? null,
                        bed: isl.bed?.(animal.id) ?? null,
                        mates: () =>
                            (isl.mates?.(animal.id) ?? []).flatMap((id) => {
                                const e = byId.get(id);
                                return e?.sched ? [{animal: e.sched.animal, profile: e.sched.profile, activity: e.animal.activity}] : [];
                            })
                    },
                    () => null
                )
            };
        };
        for (const animal of animals) {
            const place = places.get(animal.id);
            if (!place) continue;
            const plan = modelBase(animal.model_slug)?.plan ?? null;
            const body = arkBody(animal, plan);
            const tp = isl.townPlace(animal.id);
            const s: Subject = {animal, place, length: body.display, height: Math.max(body.display * 0.3, 0.05), home: homeCode(animal.area, tp?.area, tp?.enclosure?.id ?? (tp?.area === "zoo" ? tp.place : null)), sched: null, age: feedAge(animal, plan)};
            s.sched = makeSched(animal, place, body.display);
            subjects.push(s);
            byId.set(animal.id, s);
        }

        // The page's wiring (`index.ts` wireSchedules): a kept town animal keeps to its placement's leader (the group's
        // size the whole snapshot's); the town's own wildlife as the wild island's; only the non-kept are spaced.
        const onIt = subjects.filter((s) => s.sched);
        const keptSizes = new Map<string, number>();
        for (const s of onIt) {
            const lead = s.place.leader;
            if (!lead || lead === s.animal.id || !isl.kept(s.animal.id) || keptSizes.has(lead)) continue;
            let n = 1;
            places.forEach((p, id) => {
                if (id !== lead && p.leader === lead && byId.get(id)?.animal.model_slug === s.animal.model_slug) n++;
            });
            keptSizes.set(lead, n);
        }
        const sizes = new Map<Subject, number>();
        const leaderOf = (s: Subject) => (s.place.leader && s.place.leader !== s.animal.id ? byId.get(s.place.leader) ?? null : null);
        for (const s of onIt) {
            const l = leaderOf(s);
            if (l?.sched) sizes.set(l, (sizes.get(l) ?? 1) + 1);
        }
        const groups = new Map<Subject, import("@/ark-scene/behaviour-schedule").ScheduleGroup | null>();
        for (const s of onIt) {
            const own = s.sched!;
            const grouped = GROUPED.has(own.profile.social) || groupLives(s.animal.model_slug);
            const l = grouped ? leaderOf(s) : null;
            if (l?.sched && l.animal.model_slug === s.animal.model_slug) {
                const size = isl.kept(s.animal.id) ? Math.max(keptSizes.get(l.animal.id) ?? 2, 2) : sizes.get(l) ?? 2;
                groups.set(s, {leader: l.sched.animal, profile: l.sched.profile, activity: l.animal.activity, rank: Math.max(s.place.rank ?? 1, 1), size});
            } else groups.set(s, null);
        }
        const nav = sw.nav;
        const radius = new Map(onIt.map((s) => [s.animal.id, sched.rangeReach(s.sched!.profile, s.sched!.animal) + (sizes.has(s) ? sched.groupSpread(s.length, sizes.get(s)!) : 0)]));
        const spaced = sched.spaceHomes(
            onIt
                .filter((s) => !groups.get(s) && !isl.kept(s.animal.id))
                .map((s) => ({
                    id: s.animal.id,
                    slug: s.animal.model_slug,
                    home: {x: s.sched!.animal.home.x, z: s.sched!.animal.home.z},
                    length: s.length,
                    walkable: (x: number, z: number) =>
                        s.sched!.profile.move === "swim" || s.sched!.profile.seabed ? nav.swimmable(x, z, 0.5) : s.sched!.profile.move === "fly" ? isl.heightAt(x, z) > 0.05 : nav.walkable(x, z)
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
                own.animal.home = {x: moved.home.x, y: Math.max(isl.heightAt(moved.home.x, moved.home.z), 0), z: moved.home.z};
                own.animal.range = moved.range === null ? null : sizes.has(s) ? moved.range / 2 : moved.range;
                own.animal.prey = moved.prey;
            }
        }
        for (const s of onIt) {
            const lead = s.sched!.animal.group?.leader;
            const l = leaderOf(s);
            if (!lead || !l || !spaced.has(l.animal.id)) continue;
            s.sched!.animal.home = {...lead.home};
            s.sched!.animal.range = lead.range;
        }
        const list = onIt.map((s) => ({slug: s.animal.model_slug, animal: s.sched!.animal, profile: s.sched!.profile, activity: s.animal.activity}));
        sched.wireThreats(list, eats);
        sched.forgetSchedules();
        wireRecipes(list.map((w) => ({animal: w.animal, profile: w.profile, slug: w.slug, activity: w.activity})));

        type TripT = import("@/ark-scene/behaviour-schedule").Trip;
        type Subj = Parameters<typeof scheduleStatus>[0];
        const live = subjects.map((s) => ({
            s,
            subject: s.sched ? ({id: s.animal.id, world: sw, profile: s.sched.profile, animalAt: () => s.sched!.animal, feedingAt: null, activity: s.animal.activity, hoursAt} as Subj) : null,
            trip: null as TripT | null,
            status: {at: -1, asleep: false},
            last: null as {x: number; z: number; t: number} | null
        }));
        // The page's tripFor: a zoo animal's feeding slots take it to its enclosure's station.
        const tripFor = (l: (typeof live)[number], t: number): TripT => {
            const own = l.s.sched!;
            let trip = l.trip;
            if (trip && t >= trip.start && t < trip.end) return trip;
            const activity = l.s.animal.activity ?? own.profile.activity;
            const rhythm = {activity, awake: (e: number) => sched.awakeAt(own.profile, l.s.animal.activity, hoursAt(e), arkSleepOf(own.animal))};
            const who = isl.feedingAnimal(own.animal, t, rhythm);
            let previous = trip;
            const before = isl.feedingAnimal(own.animal, t - sched.SLOT_SECONDS, rhythm);
            const held = previous && t - sched.SLOT_SECONDS >= previous.start && t - sched.SLOT_SECONDS < previous.end;
            if (before !== who && !held) previous = sched.tripAt(sw, own.profile, before, t - sched.SLOT_SECONDS, hoursAt, l.s.animal.activity, null);
            l.trip = trip = sched.tripAt(sw, own.profile, who, t, hoursAt, l.s.animal.activity, previous);
            return trip;
        };
        const roster: FeedRosterEntry[] = subjects.map((s) => ({id: s.animal.id, slug: s.animal.model_slug, name: safeName(s.animal.name), zone: s.animal.zone, sex: s.animal.sex === "m" || s.animal.sex === "f" ? s.animal.sex : null, home: s.home, age: s.age}));

        const poseOne = (l: (typeof live)[number], t: number): FeedPose | null => {
            const s = l.s;
            const id = s.animal.id;
            const place = s.place;
            const moved = (x: number, z: number) => {
                const p = l.last;
                const speed = p && t > p.t ? Math.hypot(x - p.x, z - p.z) / (t - p.t) : 0;
                l.last = {x, z, t};
                return speed;
            };
            // The status: the schedule's (the page's card), re-read every 20 s; one off its schedule sleeps by its hours.
            const asleep = () => {
                if (t - l.status.at > 20 || t < l.status.at) {
                    const awake = l.subject ? scheduleStatus(l.subject, t, l.trip ? {trip: l.trip} : undefined).activity !== "sleeping" : sched.awakeAt(behaviourProfile(s.animal.model_slug, null), s.animal.activity, hoursAt(t), arkSleepOf(s.animal));
                    l.status = {at: t, asleep: !awake};
                }
                return l.status.asleep;
            };
            const tank = isl.tankPose(id, s.length, s.height, t);
            if (tank) {
                const speed = moved(tank.x, tank.z);
                return {id, x: tank.x, y: tank.base, z: tank.z, yaw: tank.yaw, speed, beat: "swim", doing: "swim", moving: speed > 0.05, aloft: false, asleep: false};
            }
            const room = isl.roomPose(id, s.length, t);
            if (room) {
                const speed = moved(room.x, room.z);
                return {id, x: room.x, y: room.base, z: room.z, yaw: room.yaw, speed, beat: speed > 0.05 ? "walk" : "rest", doing: speed > 0.05 ? "wander" : "rest", moving: speed > 0.05, aloft: false, asleep: false};
            }
            if (isl.held(id)) {
                const sleeping = asleep();
                const swing = isl.zooSwing(s.animal, s.length, {x: place.x, y: place.ground, z: place.z}, t, !sleeping);
                if (swing) {
                    const speed = moved(swing.x, swing.z);
                    return {id, x: swing.x, y: swing.y, z: swing.z, yaw: Math.atan2(swing.tx, swing.tz), speed, beat: "climb", doing: "climb", moving: speed > 0.05, aloft: swing.air, asleep: sleeping};
                }
            }
            if (l.subject) {
                let trip: TripT;
                try {
                    trip = tripFor(l, t);
                } catch {
                    return null;
                }
                const pose = sched.poseOnTrip(sw, trip, t);
                const before = t - 0.25 >= trip.start ? sched.poseOnTrip(sw, trip, t - 0.25) : null;
                const at = {x: pose.x, z: pose.z, base: pose.y, yaw: pose.yaw};
                // Part C: a kept animal never leaves its pen or enclosure (the mask is its hard bound), as the page draws it.
                isl.bound(id, at);
                let speed = before ? Math.hypot(pose.x - before.x, pose.y - before.y, pose.z - before.z) / 0.25 : 0;
                if (Math.hypot(at.x - pose.x, at.z - pose.z) > 0.05) speed = moved(at.x, at.z);
                else l.last = {x: at.x, z: at.z, t};
                return {id, x: at.x, y: at.base ?? pose.y, z: at.z, yaw: at.yaw ?? pose.yaw, speed, beat: pose.beat, doing: trip.doing, moving: pose.moving, aloft: pose.aloft, asleep: asleep()};
            }
            // Still at its place (a window, behind the glass, a perch, a pool), bounded as the page bounds it (a hen into
            // her house at night).
            const still = {x: place.x, z: place.z, base: place.ground, yaw: place.yaw};
            isl.bound(id, still);
            const speed = moved(still.x, still.z);
            const sleeping = asleep();
            return {id, x: still.x, y: still.base ?? place.ground, z: still.z, yaw: still.yaw ?? place.yaw, speed, beat: sleeping ? "sleep" : "rest", doing: sleeping ? "sleep" : "rest", moving: false, aloft: Boolean(place.perch || place.canopy), asleep: sleeping};
        };

        return {
            roster,
            open: islandOpen.split(","),
            origin: {x: isl.origin.x, z: isl.origin.z},
            buildMs: Date.now() - started,
            poseAll(t: number): FeedPose[] {
                const out: FeedPose[] = [];
                for (const l of live) {
                    try {
                        const p = poseOne(l, t);
                        if (p && Number.isFinite(p.x) && Number.isFinite(p.z) && Number.isFinite(p.y)) out.push(p);
                    } catch {
                        // (one animal's odd case never stops the frame)
                    }
                }
                return out;
            }
        };
    };
}
