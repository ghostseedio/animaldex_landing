/**
 * WORLD-TOWN (docs/ark/world-layout/PLAN.md §3.2, §3.4; stage 4): which town this page, worker, test or script draws.
 *
 * - `v2`: today's town (12 × 12 chunks), exactly as it was: the default while the switch is off.
 * - `v3`: the town's new layout, ridden on the one world switch (`voyage_config.world_layout` = `v3`, the same flip as
 *   the wild island's v3): the 14 × 14 square, the zoo's grid at 4 m with visitor and keeper paths, every enclosure
 *   sized for its residents at a year, the aquarium's hall of its own, gardens whose trees never cross a fence or a
 *   roof, and one road network (every end a junction, a filled corner, a turning head or a destination).
 *
 * Chosen once, as the module loads, before anything builds from the plan (the town's modules derive grids from its
 * square as they load): `globalThis.__ARK_TOWN_LAYOUT__` or `?town=` (a review), else the world asked for
 * (`globalThis.__ARK_WORLD__`, a page's or worker's `?world=`, a process's `ARK_WORLD`, as `world.ts` reads it): `v3`
 * there is the new town. A process's `ARK_TOWN_LAYOUT` the same. The page sets the global from the snapshot's config
 * before it imports the scene; the town's prebuild worker takes it from its URL (`prebuild.ts`). Its own module with
 * nothing imported, so it is read before any of the scene's modules load.
 */

export type TownLayoutId = "v2" | "v3";

function askedLayout(): TownLayoutId {
    const g = globalThis as unknown as {__ARK_TOWN_LAYOUT__?: string; __ARK_WORLD__?: string; location?: {search?: string}; process?: {env?: Record<string, string | undefined>}};
    const params = g.location?.search ? new URLSearchParams(g.location.search) : null;
    const town = g.__ARK_TOWN_LAYOUT__ ?? params?.get("town") ?? g.process?.env?.ARK_TOWN_LAYOUT;
    if (town === "v2" || town === "v3") return town;
    // (Any of the world's asks: a measure page sets `__ARK_WORLD__` to the wild island's world, v1 or v2, and leaves
    // its `?world=v3` in the URL.)
    const worlds = [g.__ARK_WORLD__, params?.get("world"), g.process?.env?.ARK_WORLD];
    return worlds.includes("v3") ? "v3" : "v2";
}

/** The town in use (fixed for the module's life: a switch across `world_layout_at` remounts the scene's code). */
export const TOWN_LAYOUT: TownLayoutId = askedLayout();
/** The new layout. */
export const TOWN_V3 = TOWN_LAYOUT === "v3";

/** The query a town worker's URL carries so it builds the same town (empty for today's). */
export function townLayoutQuery(): string {
    return TOWN_V3 ? "town=v3" : "";
}
