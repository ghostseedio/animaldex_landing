/**
 * TOWN-FILM: what an animal of a town replay lives in, from the place it was recorded at (`film.ts`). The town draws a home's
 * glass garden room, a tower flat's inside, a tank, a cage and a vivarium only for the pets that live there
 * (`islands/scene.ts` showPetHomes), and a file says where its animal stood, not whose home that is. Read from the place
 * alone, a replay shows its animal in its room as it was then, moved house or gone since.
 *
 * In the words an animal's row carries (`placement.ts`, `containers.ts`). Everywhere else in the town (a garden, a farm, the
 * zoo, a roof) is drawn whoever lives there: no words needed. Pure in the plan.
 *
 * And what stands in a zoo plot that no walker is stopped by, for the film's camera (`plotThings`), what grows there and by
 * the ponds (`plotPlants`), and the parked cars and the trees' crowns along the way (`carsAndCrowns`).
 */

import {townIndoors} from "@/ark-control/indoors-town";
import type {Collider} from "@/ark-scene/collide/colliders";
import {townHouseholds, zooLayout, zooSpotsOf, type ZooEnclosure} from "@/ark-scene/islands/town/areas";
import {toLocal} from "@/ark-scene/islands/town/geom";
import {townHeight} from "@/ark-scene/islands/town/ground";
import {townClockAt} from "@/ark-scene/islands/town/people";
import {townPlan, type TownPlan} from "@/ark-scene/islands/town/plan";
import {townPlantings} from "@/ark-scene/islands/town/render/nature";
import {CAR_HALF_LENGTH, CAR_HALF_WIDTH, parkedCar, townParking} from "@/ark-scene/islands/town/render/vehicles";
import {paddockPlants} from "@/ark-scene/islands/town/render/zoo-habitat";
import {hallClimbs, hallLimbs, hallPlants} from "@/ark-scene/islands/town/render/zoo-houses";
import {zooToyParts} from "@/ark-scene/islands/town/render/zoo-life";
import {zooHabitatPlantings} from "@/ark-scene/islands/town/render/zoo-plantings";
import {homeSites, type HomeDisplay} from "@/ark-scene/islands/town/tanks";
import {townTrees, townZooTrees} from "@/ark-scene/islands/town/trees";
import {ZOO_TYPES} from "@/ark-scene/islands/town/zoo-types";
import {ASSETS} from "@/ark-scene/tree-pick";

/** A body in a display stands this far over its sides, its floor or its lid at most (m). */
const OVER = 0.2;

let displays: {plan: TownPlan; list: HomeDisplay[]} | null = null;
function homeDisplays(): HomeDisplay[] {
    const plan = townPlan();
    if (displays?.plan === plan) return displays.list;
    const list: HomeDisplay[] = [];
    homeSites(townHouseholds(plan), plan).forEach((site) => {
        if (site) for (const d of [site.displays.tank, site.displays.cage, site.displays.vivarium, site.displays.pond]) if (d) list.push(d);
    });
    displays = {plan, list};
    return list;
}

/** The display or the room a place (the town's own frame) lies in, as its animal's row names it, or null. */
export function townHomeAt(p: {x: number; y: number; z: number}): {area: "house"; container: string} | null {
    for (const d of homeDisplays()) {
        if (p.y < d.floor - OVER || p.y > d.top + OVER) continue;
        const at = toLocal(d, p.x, p.z);
        // (Beside a garden pond is the garden.)
        const over = d.form === "pond" ? 0 : OVER;
        if (Math.abs(at.x) <= d.w / 2 + over && Math.abs(at.z) <= d.d / 2 + over) return {area: "house", container: d.id};
    }
    // (A storey of a house has nothing of its own to draw: `index.ts` indoorCut gives it its floor and walls.)
    const room = townIndoors().roomAt(p.x, p.z, p.y);
    return room && !room.id.includes("~storey") ? {area: "house", container: room.id} : null;
}

/**
 * The things of these plots that the colliders leave out (`solids.ts`, `zoo-house-solids.ts`: an animal walks among them),
 * though they stand before a camera: the residents' toys, a primate house's climbing posts and its dead tree. As colliders,
 * moved by `origin`.
 */
export function plotThings(plots: ReadonlyArray<ZooEnclosure | null>, origin: {x: number; z: number}): Collider[] {
    const out: Collider[] = [];
    const stand = (x: number, z: number, r: number, y0: number, y1: number) =>
        out.push({id: `film:thing-${out.length}`, kind: "post", gap: 0, shape: "circle", cx: x + origin.x, cz: z + origin.z, r, reach: r, y0, y1});
    const seen = new Set<string>();
    for (const e of plots) {
        if (!e || seen.has(e.id)) continue;
        seen.add(e.id);
        for (const toy of zooToyParts(e, townHeight)) stand(toy.x, toy.z, toy.r, toy.y0, toy.y1);
        if (e.type !== "primate_house") continue;
        for (const beam of hallClimbs(e)) beam.feet.forEach((foot, i) => stand(foot[0], foot[2], 0.2, foot[1], beam.posts[i][1]));
        for (const limb of hallLimbs(e)) stand(limb.foot[0], limb.foot[2], 0.2, limb.foot[1], limb.fork[1]);
    }
    return out;
}

/** Past this far (m) from the way a car or a crown is behind the animal at most. */
const ALONG = 40;

/** The cars parked at a time (ms) and the crowns of the trees along a way: drawn, but no colliders. As colliders for the camera, moved by `origin`. */
export function carsAndCrowns(way: ReadonlyArray<{x: number; z: number}>, zoo: readonly string[], ms: number, origin: {x: number; z: number}): Collider[] {
    const plan = townPlan();
    const clock = townClockAt(ms);
    const along = (at: {x: number; z: number}) => way.some((p) => Math.hypot(p.x - at.x, p.z - at.z) < ALONG);
    const cars = townParking(plan).filter((s) => along(s) && parkedCar(s, clock).parked).map((s): Collider => {
        const y = townHeight(s.x, s.z);
        const [w, l] = [CAR_HALF_WIDTH, CAR_HALF_LENGTH];
        return {id: `film:${s.id}`, kind: "hay", gap: 0, shape: "box", cx: s.x + origin.x, cz: s.z + origin.z, cos: Math.cos(s.turn), sin: Math.sin(s.turn), hx0: -w, hx1: w, hz0: -l, hz1: l, reach: Math.hypot(w, l), y0: y, y1: y + 1.5};
    });
    const crowns = [...townTrees(plan), ...townZooTrees(zooLayout(zoo, plan), plan)].filter((t) => !t.low && along(t)).map((t): Collider => (
        {id: `film:crown-${t.id}`, kind: "shrub", gap: 0, shape: "circle", cx: t.x + origin.x, cz: t.z + origin.z, r: t.crown, reach: t.crown, y0: t.y + t.crownBase, y1: t.y + t.height}
    ));
    return [...cars, ...crowns];
}

/** A clump of leaves: how far it reaches round its foot, and up to where (`top`, the world's height). */
export type FilmPlant = {x: number; z: number; r: number; top: number};

/**
 * The grass, ferns and reeds of these plots, and the ponds' reeds: a small animal is hidden behind one from a camera as low as a
 * film's, though a walker goes through (no colliders). Moved by `origin`.
 */
export function plotPlants(plots: ReadonlyArray<ZooEnclosure | null>, origin: {x: number; z: number}): FilmPlant[] {
    const own = plots.filter((e, i): e is ZooEnclosure => e !== null && plots.findIndex((o) => o?.id === e.id) === i);
    const drawn = own.flatMap((e) => {
        if (e.type === "primate_house") return hallPlants(e);
        const form = ZOO_TYPES[e.type].form;
        return !e.shared && (form === "paddock" || form === "aviary") ? paddockPlants(e, zooSpotsOf(e), townHeight) : [];
    });
    // (The asset library's: a loose edge and thin tips hide nothing.)
    const library = [...zooHabitatPlantings(own), ...townPlantings(townPlan())].flatMap((p) => {
        const box = /^(grass|fern|reeds)-/.test(p.asset) ? ASSETS[p.asset]?.bounds : null;
        return box ? [{x: p.x, z: p.z, r: 0.35 * (box.max[0] - box.min[0]) * p.scale, top: p.y + 0.85 * box.max[1] * p.scale}] : [];
    });
    return [...drawn, ...library].map((g) => ({...g, x: g.x + origin.x, z: g.z + origin.z}));
}
