/**
 * The town's animals checked where they are drawn (lane TB: "zero sinking, zero floating, and no animal inside a wall
 * or a tank wall"). Pure (node and browser): the town's own placement, tanks and displays, its drawn ground and walk
 * surfaces, the grounding stand (`grounding/stand.ts`, the scene's), the true bases (`grounding/base.ts`), and, through
 * an Ark day, the behaviour schedule on the town's own world (`sampler.ts`), as the scene draws them.
 *
 * Each animal is one of:
 * - **in a tank** (the aquarium's, a home's, a garden pond): its body (its drawn length along its heading, its width
 *   across) inside the tank's water and between the sand and the surface, at every sample (a breath may break it);
 * - **in a display** (a cage, a vivarium): its body inside the display, standing on its tray, perch or substrate;
 * - **in a zoo house**: its body inside the walls, on the floor;
 * - **on the ground** (gardens, yards, paddocks, runs, enclosures, the town's wildlife): standing on the drawn ground
 *   (tile, pavements, paths, floors): its lowest contact within the tolerance (2 cm or 3% of its height: L3's), not in
 *   a building, a trunk, a zoo fence's line, a garden room or a pond; on the schedule, never under the ground where no
 *   water is, never at rest in a building.
 *
 * `legacy` counts the same animals the way the scene stood them before lane TB: on the wild island's drawn ground at
 * the town's world position (the sea floor under the town: ~110 m down on world v2).
 */

import {arkBody, bodyAxisExtent} from "@/ark-scene/stats";
import {behaviourProfile} from "@/ark-scene/behaviour-profile";
import {poseOnTrip, scheduleWorld, tripAt, withLazyRoost, type Trip} from "@/ark-scene/behaviour-schedule";
import {onSchedule} from "@/ark-scene/map/place";
import {inDepthBand, onBehaviourSchedule} from "@/ark-scene/schedule-water";
import {speciesDepth, swimDepth, fitInWater, waterSpec} from "@/ark-scene/sea-depth";
import {floatOver} from "@/ark-scene/water-float";
import {setIslandWater} from "@/ark-scene/water-level";
import {islandHours} from "@/lib/ark-clock";
import {levelBase, modelBase} from "@/ark-scene/grounding/base";
import {drawnGroundHeight} from "@/ark-scene/grounding/drawn-ground";
import {standOnGround} from "@/ark-scene/grounding/stand";
import type {ArkAnimal} from "@/ark-scene/types";
import {inBox, toLocal, type Box} from "@/ark-scene/islands/town/geom";
import {townBuildingFloor, townHeight} from "@/ark-scene/islands/town/ground";
import {townHouseholds, zooLayout} from "@/ark-scene/islands/town/areas";
import {townPlan} from "@/ark-scene/islands/town/plan";
import {placeTownAnimals, type TownPlace} from "@/ark-scene/islands/town/placement";
import {townWorldSampler} from "@/ark-scene/islands/town/sampler";
import {townColliderSet} from "@/ark-scene/islands/town/colliders";
import {bodyShape} from "@/ark-scene/collide/bodies";
import {pushOut} from "@/ark-scene/collide/resolve";
import {attachedOn, tripPhase} from "@/ark-scene/collide/attach";
import {domeBoardwalkFloor} from "@/ark-scene/islands/town/dome-boardwalk";
import {setTownWalkSurfaces, townDrawnHeight, townWalkSurfaces, townWaterLevel, townWaterSurface, type TownWalkSurfaces} from "@/ark-scene/islands/town/drawn-ground";
import {roomCell, roomPose} from "@/ark-scene/islands/town/home-rooms";
import {homeDisplayFloors, homeSiteFootprints, homeSites, perchHeight, tankBox, tankPose, zooHouseFloors, zooHouseFrame, type HomeSite} from "@/ark-scene/islands/town/tanks";
import {buildScenery, buildZooScenery} from "@/ark-scene/islands/town/render/scenery";

export type TownAnimalKind = "tank" | "display" | "zoo_house" | "ground" | "raised" | "water" | "air";
export type TownAnimalProblem = "floats" | "sinks" | "on_water" | "in_wall" | "in_building" | "out_of_tank" | "out_of_display" | "out_of_house";

export type TownAnimalSample = {id: string; slug: string; area: string | null; where: string; kind: TownAnimalKind; epoch: number; gap: number; problems: TownAnimalProblem[]; detail: string};

export type TownAnimalCheck = {
    animals: number;
    samples: number;
    kinds: Record<TownAnimalKind, number>;
    /** Animals with at least one sample with the problem (after lane TB), and the same by the scene's old rule (`legacy`). */
    counts: Record<TownAnimalProblem, number>;
    legacy: {floats: number; sinks: number; worstSink: number};
    /** Schedule samples the scene's guard stands back on the ground (under it on dry land: a drink at a walled edge). */
    lifted: number;
    /**
     * Schedule samples whose body's middle is inside a building's drawn volume (its walls or its roof: `in_building`), at
     * rest and on the move (in the air, or walking), as the schedule poses them, before the scene's collisions (lane town
     * birds, "birds inside houses": roof birds asleep on their building's floor, flights through the houses).
     */
    inBuilding: {rest: number; moving: number};
    /** The same where the scene draws them: after its collisions (`collide/resolve.ts` pushOut, the town's colliders). */
    inBuildingDrawn: {rest: number; moving: number};
    problems: TownAnimalSample[];
};

export type TownAnimalOptions = {
    /** Epochs (s) for the tanks' and the schedule's samples (default 12 through one Ark day). */
    epochs?: number[];
    /** Sample the behaviour schedule too (default true): the town's own world, as the scene's. */
    schedule?: boolean;
    /** The world position of the town's origin, for the legacy rule (the wild drawn ground under it). */
    origin?: {x: number; z: number};
    /** Which animals' schedules to sample (default every scheduled one; all are placed either way, as the scene places them). */
    scheduleFor?: (animal: ArkAnimal) => boolean;
};

/** L3's tolerance: 2 cm or 3% of the drawn height. */
export function townGroundTolerance(height: number): number {
    return Math.max(0.02, 0.03 * height);
}

let built: {key: string; surfaces: TownWalkSurfaces} | null = null;

/** The town's walk surfaces as the scene builds them: every decal, the zoo houses' floors, the drawn displays' floors. */
export function townSurfacesFor(open: readonly string[], used: ReadonlyArray<{site: HomeSite; displays: ReadonlySet<string>}>): TownWalkSurfaces {
    const key = `${open.join(",")}|${used.map((u) => `${u.site.household}:${Array.from(u.displays).sort().join("+")}`).sort().join(",")}`;
    if (built?.key === key) return built.surfaces;
    const plan = townPlan();
    const scenery = buildScenery(plan);
    const layout = zooLayout(open, plan);
    const zoo = buildZooScenery(layout);
    const sources: ArrayLike<number>[] = [];
    scenery.chunks.forEach((c) => sources.push(c.decal.pos));
    zoo.chunks.forEach((c) => sources.push(c.decal.pos));
    // p3 (zoofix): the habitats' ground cover, as the scene's (`zoo:cover`).
    if (zoo.cover) sources.push(zoo.cover.pos);
    sources.push(zooHouseFloors(layout.enclosures));
    // ZOO-FIX: the dome's boardwalk deck, as the scene's.
    sources.push(domeBoardwalkFloor());
    const ids = new Set<string>();
    for (const u of used) u.displays.forEach((id) => ids.add(id));
    sources.push(homeDisplayFloors(used.map((u) => u.site), ids));
    built = {key, surfaces: townWalkSurfaces(sources)};
    return built.surfaces;
}

/** The four corners of a body's footprint (its length along its heading, its width across), local frame. */
function bodyCorners(x: number, z: number, yaw: number, length: number, width: number): Array<{x: number; z: number}> {
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    const out: Array<{x: number; z: number}> = [];
    for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) out.push({x: x + fx * (a * length) / 2 + fz * (b * width) / 2, z: z + fz * (a * length) / 2 - fx * (b * width) / 2});
    return out;
}

function within(box: Box, points: ReadonlyArray<{x: number; z: number}>, slack = 0.005): boolean {
    return points.every((p) => {
        const l = toLocal(box, p.x, p.z);
        return Math.abs(l.x) <= box.w / 2 + slack && Math.abs(l.z) <= box.d / 2 + slack;
    });
}

/** The lowest and highest contact of a stand over a ground (m). */
function contactGap(x: number, z: number, yaw: number, pitch: number, roll: number, rootY: number, scale: number, base: number, footprint: {x0: number; x1: number; z0: number; z1: number}, ground: (x: number, z: number) => number): number {
    const cy = Math.cos(yaw);
    const sy = Math.sin(yaw);
    const cp = Math.cos(pitch);
    const sp = Math.sin(pitch);
    const cr = Math.cos(roll);
    const sr = Math.sin(roll);
    const zc = (footprint.z0 + footprint.z1) / 2;
    const xc = (footprint.x0 + footprint.x1) / 2;
    let lowest = Infinity;
    for (const [lx, lz] of [[xc, footprint.z1], [xc, footprint.z0], [footprint.x1, zc], [footprint.x0, zc], [footprint.x1, footprint.z1], [footprint.x0, footprint.z1], [footprint.x1, footprint.z0], [footprint.x0, footprint.z0]] as const) {
        const x1 = (lx * cr - base * sr) * scale;
        const y1 = (lx * sr + base * cr) * scale;
        const z1 = lz * scale;
        const y2 = y1 * cp - z1 * sp;
        const z2 = y1 * sp + z1 * cp;
        lowest = Math.min(lowest, rootY + y2 - ground(x + x1 * cy + z2 * sy, z - x1 * sy + z2 * cy));
    }
    return lowest;
}

const HIGH = new Set(["roof", "eave", "ledge", "tall", "belfry", "balcony", "lamp_wall"]);

/**
 * Epochs (s) through 55 real minutes from 2026-11-12 00:00 UTC, as L3's audit. (The island's hours are UTC's,
 * `islandHours`: by default its night; a `start` at noon for its day.)
 */
export function townDayEpochs(count = 12, start = Date.UTC(2026, 10, 12) / 1000): number[] {
    return Array.from({length: count}, (_, i) => start + (i * 3300) / count + 7.3 * i);
}

export function validateTownAnimals(animals: readonly ArkAnimal[], options: TownAnimalOptions = {}): TownAnimalCheck {
    const epochs = options.epochs ?? townDayEpochs();
    const origin = options.origin ?? {x: 0, z: 0};
    const placed = placeTownAnimals(animals);
    const plan = townPlan();
    const households = townHouseholds(plan);
    const sites = homeSites(households, plan);
    // The displays in use, as the scene draws them.
    const byHousehold = new Map<string, Set<string>>();
    placed.town.forEach((info) => {
        if (!info.display) return;
        const set = byHousehold.get(info.display.household) ?? new Set<string>();
        set.add(info.display.id);
        byHousehold.set(info.display.household, set);
    });
    const used = Array.from(byHousehold.entries()).flatMap(([h, displays]) => (sites.get(h) ? [{site: sites.get(h)!, displays}] : []));
    const surfaces = townSurfacesFor(placed.open, used);
    setTownWalkSurfaces(surfaces);
    setIslandWater({level: townWaterLevel, surface: townWaterSurface});
    const drawn = (x: number, z: number) => townDrawnHeight(x, z, surfaces);
    /** The drawn ground under a body at a height (stacked floors: the one it is on). */
    const drawnAt = (near: number) => (x: number, z: number) => townDrawnHeight(x, z, surfaces, near);
    // (With the town's colliders, as the scene's: its walk grid and its push out of anything solid.)
    const colliders = townColliderSet(placed.open, {x: 0, z: 0});
    const sampler = townWorldSampler(placed.open, {x: 0, z: 0}, colliders);
    const world = options.schedule === false ? null : scheduleWorld(sampler);
    const roomsAndPonds = homeSiteFootprints(households, plan);
    const buildings = plan.buildings.map((b) => b.at);
    // (Each building's drawn volume: from its floor to its roof's top, `render/buildings.ts`; 0.1 m in from its walls.)
    const volumes = plan.buildings.map((b) => ({box: b.at, floor: townBuildingFloor(b.at), top: b.top}));
    const inVolume = (x: number, y: number, z: number) => volumes.some((v) => y > v.floor + 0.05 && y < v.floor + v.top - 0.05 && inBox(v.box, x, z, -0.1));
    const inBuildingSamples = {rest: 0, moving: 0};
    const inBuildingDrawn = {rest: 0, moving: 0};
    const buildingName = new Map(plan.buildings.map((b) => [b.at, `${b.kind} ${b.id}`] as [Box, string]));
    const houses = zooLayout(placed.open, plan).enclosures.filter((e) => !e.shared && e.indoor);
    const hoursAt = (epoch: number) => islandHours(epoch * 1000, 0);

    const samples: TownAnimalSample[] = [];
    const kinds = {tank: 0, display: 0, zoo_house: 0, ground: 0, raised: 0, water: 0, air: 0} as Record<TownAnimalKind, number>;
    const legacy = {floats: 0, sinks: 0, worstSink: 0};
    /** Schedule samples under the drawn ground on dry land, stood on it by the scene's guard. */
    let lifted = 0;
    const sample = (a: ArkAnimal, info: TownPlace, kind: TownAnimalKind, epoch: number, gap: number, problems: TownAnimalProblem[], detail = "") => {
        kinds[kind]++;
        samples.push({id: a.id, slug: a.model_slug, area: a.area ?? null, where: info.where, kind, epoch, gap, problems, detail});
    };
    const inBuilding = (points: ReadonlyArray<{x: number; z: number}>, ownHouse: Box | null) => {
        for (const p of points) {
            for (const b of buildings) if (inBox(b, p.x, p.z, -0.02)) return `a building (${buildingName.get(b)})`;
            for (const b of roomsAndPonds) if (inBox(b, p.x, p.z, -0.02)) return "a garden room or pond";
            for (const e of houses) {
                const f = zooHouseFrame(e);
                if (ownHouse === f.box) continue;
                if (inBox(f.box, p.x, p.z, -0.02)) return `the ${e.type.replace(/_/g, " ")}`;
            }
        }
        return null;
    };

    for (const a of animals) {
        const info = placed.town.get(a.id);
        const place = placed.places.get(a.id);
        if (!info || !place) continue;
        const found = modelBase(a.model_slug);
        const plan0 = found?.plan ?? null;
        const body = arkBody(a, plan0);
        const size = found?.size ?? {x: 0.3, y: 0.5, z: 1};
        const scale = body.display / Math.max(bodyAxisExtent(a.model_slug, plan0, size), 0.05);
        const length = size.z * scale;
        const width = size.x * scale;
        const height = size.y * scale;
        const tol = townGroundTolerance(height);
        const footprint = found?.footprint ?? {x0: -0.1, x1: 0.1, z0: -0.3, z1: 0.3};
        const base = levelBase(a.model_slug, "near", found?.near.minY ?? -0.25);
        if (info.tank) {
            const t = info.tank;
            for (const epoch of epochs) {
                const pose = tankPose(t, a, body.display, height, plan0, epoch);
                const problems: TownAnimalProblem[] = [];
                const corners = bodyCorners(pose.x, pose.z, pose.yaw, length, width);
                let detail = "";
                if (!within(tankBox(t), corners)) {
                    problems.push("out_of_tank");
                    detail = `through the glass (${body.display.toFixed(2)} m in a ${t.w.toFixed(2)} × ${t.d.toFixed(2)} m tank)`;
                }
                const sinkInto = pose.motion === "hole" ? 0.3 * height + 0.01 : 0.01;
                if (pose.base < t.floor - sinkInto || (pose.spec.breath === 0 && pose.base + height > t.top + 0.02 && pose.motion !== "float")) {
                    problems.push("out_of_tank");
                    detail ||= `out of the water's column (base ${pose.base.toFixed(2)}, ${t.floor.toFixed(2)}–${t.top.toFixed(2)})`;
                }
                sample(a, info, "tank", epoch, 0, problems, detail);
            }
            continue;
        }
        if (info.display) {
            const d = info.display;
            const corners = bodyCorners(place.x, place.z, place.yaw, length, width);
            const problems: TownAnimalProblem[] = [];
            if (!within({x: d.x, z: d.z, w: d.w, d: d.d, rot: d.rot}, corners, 0.02)) problems.push("out_of_display");
            const on = drawnAt(place.ground);
            const stand = standOnGround(place.x, place.z, place.yaw, scale, base, footprint, 0, 0, on, 0.5 * tol);
            const gap = contactGap(place.x, place.z, place.yaw, stand.pitch, stand.roll, stand.rootY, scale, base, footprint, on);
            // (On its tray, perch or substrate: the drawn ground there is the display's floor.)
            // (A perched bird is held at its perch over the tray: its base is the perch's height.)
            const perched = d.form === "cage" && place.ground > d.floor + 0.02;
            const off = perched ? Math.abs(place.ground - perchHeight(d)) > 0.005 : Math.abs(stand.ground - place.ground) > 0.02;
            if ((!perched && gap > tol) || off) problems.push("floats");
            if (!perched && gap < -tol) problems.push("sinks");
            sample(a, info, "display", 0, gap, problems, problems.length ? `in its ${d.form} (${d.w.toFixed(2)} m), ${off ? `the floor ${stand.ground.toFixed(2)} vs ${place.ground.toFixed(2)}` : `gap ${gap.toFixed(3)}`}` : "");
            continue;
        }
        if (info.where === "pool") {
            sample(a, info, "water", 0, 0, []);
            continue;
        }
        if (info.room) {
            // p5 (homes): a pet indoors (its garden room, a tower apartment): its body in its cell of the room's floor at
            // every moment of its walk about it, stood on that floor (`home-rooms.ts` roomPose).
            const room = info.room;
            const cell = roomCell(room);
            const floor = () => room.room.floor;
            const problems: TownAnimalProblem[] = [];
            let worst = 0;
            for (const epoch of epochs.length ? epochs : [0]) {
                const pose = roomPose(room, a.id, length, epoch);
                if (!within(cell, bodyCorners(pose.x, pose.z, pose.yaw, length * 0.6, width * 0.6), 0.01) && !problems.includes("out_of_house")) problems.push("out_of_house");
                const stand = standOnGround(pose.x, pose.z, pose.yaw, scale, base, footprint, 0, 0, floor, 0.5 * tol);
                const gap = contactGap(pose.x, pose.z, pose.yaw, stand.pitch, stand.roll, stand.rootY, scale, base, footprint, floor);
                if (Math.abs(gap) > Math.abs(worst)) worst = gap;
                if (Math.abs(pose.base - room.room.floor) > 1e-6 && !problems.includes("floats")) problems.push("floats");
            }
            if (worst > tol && !problems.includes("floats")) problems.push("floats");
            if (worst < -tol) problems.push("sinks");
            sample(a, info, "display", 0, worst, problems, problems.length ? `in ${room.room.id}: gap ${worst.toFixed(3)}` : "");
            continue;
        }
        const zooHouse = info.where === "indoor" && info.enclosure ? zooHouseFrame(info.enclosure) : null;
        if (zooHouse) {
            const corners = bodyCorners(place.x, place.z, place.yaw, length, width);
            const problems: TownAnimalProblem[] = [];
            if (!within(zooHouse.inner, corners, 0.01)) problems.push("out_of_house");
            const on = drawnAt(place.ground);
            const stand = standOnGround(place.x, place.z, place.yaw, scale, base, footprint, 0, 0, on, 0.5 * tol);
            const gap = contactGap(place.x, place.z, place.yaw, stand.pitch, stand.roll, stand.rootY, scale, base, footprint, on);
            if (gap > tol || Math.abs(stand.ground - zooHouse.floor) > 0.02) problems.push("floats");
            if (gap < -tol) problems.push("sinks");
            sample(a, info, "zoo_house", 0, gap, problems, problems.length ? `${(gap * 100).toFixed(1)} cm, floor ${stand.ground.toFixed(2)} vs ${zooHouse.floor.toFixed(2)}` : "");
            continue;
        }
        // (On a raised place, a roof, a ledge, a balcony: there; its schedule below as anyone's.)
        const high = HIGH.has(info.where);
        // p3 (zoofix): a floater (a duck, a goose, a swan, a coot) placed on the canal or a pond: drawn at its float line
        // (`water-float.ts`, the scene's place pose), its feet under the surface, never stood on the water (`on_water`).
        const band = swimDepth(a.model_slug, a.zone);
        const placedSurface = townWaterSurface(place.x, place.z);
        const placedFloat = !high && placedSurface !== null ? floatOver(band, townHeight(place.x, place.z), placedSurface, height) : null;
        if (placedFloat) {
            const out = placedFloat.base > placedSurface! - 0.02;
            sample(a, info, "water", 0, placedSurface! - placedFloat.base, out ? ["on_water"] : [], out ? `placed: feet ${(placedFloat.base - placedSurface!).toFixed(2)} m over the surface` : "");
        } else if (high) sample(a, info, "raised", 0, 0, []);
        else {
            // On the ground at its place (as the scene stands it when it rests there, or before its schedule is in).
            const on = drawnAt(place.ground);
            const stand = standOnGround(place.x, place.z, place.yaw, scale, base, footprint, 0, 0, on, 0.5 * tol);
            const gap = contactGap(place.x, place.z, place.yaw, stand.pitch, stand.roll, stand.rootY, scale, base, footprint, on);
            const problems: TownAnimalProblem[] = [];
            if (gap > tol) problems.push("floats");
            if (gap < -tol) problems.push("sinks");
            const wall = inBuilding(bodyCorners(place.x, place.z, place.yaw, length * 0.6, width * 0.6), null);
            if (wall) problems.push("in_wall");
            sample(a, info, "ground", 0, gap, problems, wall ? `in ${wall}` : problems.length ? `${(gap * 100).toFixed(1)} cm` : "");
            // The scene's old rule: the wild island's drawn ground at the town's world position.
            const wild = (x: number, z: number) => drawnGroundHeight(x + origin.x, z + origin.z);
            const before = standOnGround(place.x, place.z, place.yaw, scale, base, footprint, 0, 0, wild, 0.5 * tol);
            const beforeGap = contactGap(place.x, place.z, place.yaw, before.pitch, before.roll, before.rootY, scale, base, footprint, on);
            if (beforeGap < -tol) legacy.sinks++;
            else if (beforeGap > tol) legacy.floats++;
            legacy.worstSink = Math.min(legacy.worstSink, beforeGap);
        }

        // Through the day on the schedule (the town's own world, as the scene's; a scheduled town animal only).
        const scheduled = world && (options.scheduleFor?.(a) ?? true) && !info.still && !["window", "indoor", "pool"].includes(info.where) && onSchedule(place, a.model_slug) && onBehaviourSchedule(a.model_slug);
        if (!scheduled) continue;
        const profile = behaviourProfile(a.model_slug, plan0);
        const own = withLazyRoost({id: a.id, zone: a.zone, home: {x: place.x, y: place.ground, z: place.z}, length: body.display, sea: false, range: Math.max(info.range, 0.6) * 1.5}, () => null);
        let trip: Trip | null = null;
        const depth = speciesDepth(a.model_slug, a.zone);
        for (const epoch of epochs) {
            if (!trip || epoch < trip.start || epoch >= trip.end) trip = tripAt(world, profile, own, epoch, hoursAt, a.activity ?? null, trip);
            const at = poseOnTrip(world, trip, epoch);
            // (Its body's middle in a building's walls or roof: never, asleep, at rest, walking or flying; lane town birds.)
            const housed = inVolume(at.x, at.y + height * 0.5, at.z);
            const moving = at.aloft || at.moving ? "moving" : "rest";
            if (housed) {
                inBuildingSamples[moving]++;
                // (Where the scene draws it: pushed out of the walls it stands in, as `index.ts` collideInput, unless held
                // on its perch.)
                const attached = attachedOn(trip, epoch);
                const phase = tripPhase(trip, epoch);
                const fixed = !at.aloft && at.y > townHeight(at.x, at.z) + 0.3 && (phase === "stay" || phase === "pause") && Boolean(attached);
                const shape = bodyShape(a.model_slug, body.display);
                const out = pushOut(colliders, {id: a.id, radius: shape.radius, half: shape.half, height: shape.height}, {x: at.x, y: at.y, z: at.z, yaw: at.yaw, aloft: at.aloft, still: !at.aloft && !at.moving, attached, fixed});
                if (inVolume(out.x, at.y + height * 0.5, out.z)) inBuildingDrawn[moving]++;
            }
            const inside: TownAnimalProblem[] = housed ? ["in_building"] : [];
            const insideDetail = housed ? `${trip.doing} ${trip.to.point ?? "-"} in a building at ${at.y.toFixed(2)} m` : "";
            if (at.aloft) {
                sample(a, info, "air", epoch, 0, inside, insideDetail);
                continue;
            }
            // (Up on its roof, its ledge, its tower: raised, not on the ground.)
            if (high && at.y > townHeight(at.x, at.z) + 0.4) {
                sample(a, info, "raised", epoch, 0, inside, insideDetail);
                continue;
            }
            const ground = townHeight(at.x, at.z);
            const surface = townWaterSurface(at.x, at.z);
            const wet = surface !== null && ground < surface;
            if (wet || inDepthBand(depth, at, ground, surface ?? 0)) {
                // In the canal or a pond: within its water, never under its bed.
                const problems: TownAnimalProblem[] = at.y < ground - 0.05 ? ["sinks"] : [];
                // p3 (zoofix): a floater's feet under the surface, drawn as the scene does (`index.ts` fromSchedule: in its
                // band at its float line; else where its schedule has it).
                let detail = problems.length ? `under the bed by ${(ground - at.y).toFixed(2)} m` : "";
                const top = surface ?? 0;
                if (band && band.sink !== undefined && wet) {
                    const drawnBase = inDepthBand(band, at, ground, top) ? fitInWater(waterSpec(band, ground, 0, 0, 0, top), height).base : at.y;
                    if (drawnBase > top - 0.02) {
                        problems.push("on_water");
                        detail ||= `${trip.doing}: feet ${(drawnBase - top).toFixed(2)} m over the surface`;
                    }
                }
                sample(a, info, "water", epoch, at.y - ground, problems, detail);
                continue;
            }
            const top = drawnAt(at.y)(at.x, at.z);
            const problems: TownAnimalProblem[] = [];
            // (Under the drawn ground where no water is, the scene stands it on the ground: `islands/scene.ts` bound.)
            const under = at.y < ground - 0.02;
            if (under) lifted++;
            const y = under ? drawnAt(ground)(at.x, at.z) : at.y;
            // (Sunk: under what is drawn there, the tile, a pavement, a floor; the analytic ground is not drawn.)
            if (y < Math.min(ground - 0.01, top - 0.02)) problems.push("sinks");
            const clearance = Math.min(Math.max(body.display * 0.2, 0.1), 0.6);
            // (In a wall: its middle in a building, a garden room, a pond, a zoo house; the walk grid's fat fence lines are not walls.)
            void clearance;
            const blocked = false;
            const wall = !at.moving && y <= top + 0.05 ? inBuilding([{x: at.x, z: at.z}], null) : null;
            if (wall) problems.push("in_wall");
            problems.push(...inside);
            sample(a, info, y > top + 0.05 ? "raised" : "ground", epoch, y - top, problems, problems.length ? `${trip.doing} ${trip.to.point ?? "-"} ${problems.includes("sinks") ? `${(ground - at.y).toFixed(2)} m under the ground` : ""}${wall ? ` in ${wall}` : blocked ? " in a building, trunk or fence line" : ""}` : "");
        }
    }
    setIslandWater(null);
    const counts = {floats: 0, sinks: 0, on_water: 0, in_wall: 0, in_building: 0, out_of_tank: 0, out_of_display: 0, out_of_house: 0} as Record<TownAnimalProblem, number>;
    const per = new Map<string, Set<TownAnimalProblem>>();
    for (const s of samples) for (const p of s.problems) (per.get(s.id) ?? per.set(s.id, new Set()).get(s.id)!).add(p);
    per.forEach((set) => set.forEach((p) => counts[p]++));
    return {animals: animals.length, samples: samples.length, kinds, counts, legacy, lifted, inBuilding: inBuildingSamples, inBuildingDrawn, problems: samples.filter((s) => s.problems.length)};
}
