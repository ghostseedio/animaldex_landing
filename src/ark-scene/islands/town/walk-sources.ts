/**
 * The town's walk surfaces' sources (`drawn-ground.ts` townWalkSurfaces), one list for the scene's validator
 * (`validate-animals.ts` townSurfacesFor), the walkers' town ground (`ark-control/islands.ts` townGround) and the town's
 * prebuild worker (`prebuild-worker.ts`), so the three are the same triangles in the same order: every decal the
 * scenery and the zoo draw, the zoo habitats' ground cover, the zoo houses' floors and the dome's boardwalk deck.
 *
 * The walkers' ground on the page (lane SURFACES, coordinator 70, 2026-12-04: "make sure that build never blocks the
 * first frame or a steering input"): building the scenery again on the main thread to read its decals took about 1.5 s
 * of the 2 s the page spent when a player took an animal in the town. The prebuild worker has built that scenery
 * already, so it works out the walkers' triangles there too and hands them over (`primeTownControlWalk`); the page
 * builds them itself only without the worker.
 */

import {zooLayout, type ZooEnclosure} from "@/ark-scene/islands/town/areas";
import {townPlan} from "@/ark-scene/islands/town/plan";
import {zooHouseFloors} from "@/ark-scene/islands/town/tanks";
import {domeBoardwalkFloor} from "@/ark-scene/islands/town/dome-boardwalk";
import {townWalkSurfaces} from "@/ark-scene/islands/town/drawn-ground";
import {canalCopingTris} from "@/ark-scene/islands/town/render/scenery";
import {arkWorld} from "@/ark-scene/world";

type Triangles = {pos: ArrayLike<number>};
/** The scenery and zoo as `buildScenery` and `buildZooScenery` give them (or the town's build data, `townBuildData`). */
export type WalkBuild = {scenery: {chunks: Map<number, {decal: Triangles}>}; zoo: {chunks: Map<number, {decal: Triangles}>; cover?: Triangles | null}};

/** The walk surfaces' sources for a build, its zoo's enclosures (no households' display floors: the page's alone). */
export function townWalkSources(build: WalkBuild, enclosures: readonly ZooEnclosure[]): ArrayLike<number>[] {
    const sources: ArrayLike<number>[] = [];
    build.scenery.chunks.forEach((c) => sources.push(c.decal.pos));
    build.zoo.chunks.forEach((c) => sources.push(c.decal.pos));
    // p3 (zoofix): the habitats' ground cover, as the scene's (`zoo:cover`).
    if (build.zoo.cover) sources.push(build.zoo.cover.pos);
    sources.push(zooHouseFloors(enclosures));
    // ZOO-FIX: the dome's boardwalk deck, as the scene's.
    sources.push(domeBoardwalkFloor());
    // (Lane SURFACES 12-04, world v3: the canal walls' coping, 0.55 m of stone along each bank, its top 0.18 m over the
    // town's level: a body at the edge stood on the bank's ground sloping into the bed under it, up to 3 m inside the wall.)
    if (arkWorld() === "v3") sources.push(canalCopingTris());
    return sources;
}

/** The walkers' walk-surface triangles for an open set from a build of it (nine numbers a triangle, a copy). */
export function townControlWalkTris(build: WalkBuild, open: readonly string[]): Float32Array {
    return Float32Array.from(townWalkSurfaces(townWalkSources(build, zooLayout(open, townPlan()).enclosures)).tris);
}

const keyOf = (open: readonly string[]) => [...open].sort().join(",");
let primed: {key: string; tris: Float32Array} | null = null;

/** The prebuild worker's walkers' triangles for its open set (`prebuild.ts` TownPrebuild.walkTops). */
export function primeTownControlWalk(open: readonly string[], tris: Float32Array): void {
    primed = {key: keyOf(open), tris};
}

/** The primed triangles for this open set, or null (none, or another set's). */
export function primedTownControlWalk(open: readonly string[]): Float32Array | null {
    return primed && primed.key === keyOf(open) ? primed.tris : null;
}
