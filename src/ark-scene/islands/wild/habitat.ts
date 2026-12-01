/**
 * WORLD-LAYOUT (docs/ark/world-layout/PLAN.md §2.3.2, coordinator ruling 2: no new zone ids, sub-biomes as habitat
 * bands): where a point is inside its zone. The zone stays the species' catalogue label (the ecology rules, the routing,
 * the hunt regions read it); the band says which part of it the ground is: the rainforest's lowland jungle, the
 * woodland's montane conifers or cloud forest or dry forest, the mountains' alpine meadow, scree, snowfield or glacier,
 * the polar zone's tundra, shore and ice. The scenery picks its trees and rocks by band (stage 3), the positions atlas
 * gives each cell its band and each species' sheet asks for its bands (stage 5, POSITIONS_VERSION 5).
 *
 * Pure: a function of the ground sample and the 2 m height grid (for which way a slope faces).
 */

import {wildZoneAt, type WildGroundSample} from "@/ark-scene/islands/wild/ground";
import {gridHeight} from "@/ark-scene/islands/wild/terrain-cache";
import {CRATER_SNOW_LIFT} from "@/ark-scene/islands/wild/crater";
import {wildV3} from "@/ark-scene/islands/wild/layout";

export const HABITAT_BANDS = [
    "sea", "polar_sea", "river_lake", "wetland", "mangrove", "seashore",
    "jungle", "rainforest", "cloud_forest", "temperate", "montane", "dry_forest",
    "savanna", "grassland", "desert",
    "alpine", "scree", "volcanic", "caldera", "snowfield", "glacier",
    "tundra", "polar_shore", "ice"
] as const;
export type HabitatBand = typeof HABITAT_BANDS[number];

/**
 * v3's snow line (m) on a south face at no snow cover, and on a north face (PLAN §3.1: glacier and snowfield on the north
 * face over 48 m; the sunny south face holds it only over 64 m, so the volcano's south rim is bare rock, not snow).
 */
export const SNOW_LINE_V3 = {south: 64, north: 48};

/** How much a slope faces north (0…1): the ground's fall toward −z, from the 2 m grid. */
export function northFacing(x: number, z: number): number {
    const fall = (gridHeight(x, z + 3) - gridHeight(x, z - 3)) / 6;
    const across = (gridHeight(x + 3, z) - gridHeight(x - 3, z)) / 6;
    const slope = Math.hypot(fall, across);
    if (slope < 0.08) return 0;
    return Math.min(Math.max(fall / slope, 0), 1) * Math.min(slope / 0.3, 1);
}

/** v3's snow line at a point (m): lower on a north face, higher on the caldera's warm floor. */
export function snowLineV3At(x: number, z: number, warm: number): number {
    return SNOW_LINE_V3.south - (SNOW_LINE_V3.south - SNOW_LINE_V3.north) * northFacing(x, z) + CRATER_SNOW_LIFT * warm;
}

/** The band a ground point is in. */
export function habitatBandOf(s: WildGroundSample, x: number, z: number): HabitatBand {
    if (s.height < 0 && s.ice < 0.5) return wildV3() && s.temperature < 0.47 && s.inland > -48 ? "polar_sea" : "sea";
    if (s.ice > 0.5) return "ice";
    if (s.fresh >= 0.5) return s.crater.inside > 0.5 ? "caldera" : "river_lake";
    const zone = wildZoneAt(s);
    const v3 = wildV3();
    const snow = s.height >= (v3 ? snowLineV3At(x, z, s.warm) : 52 + CRATER_SNOW_LIFT * s.warm);
    if (snow && zone !== "river_lake") return v3 && northFacing(x, z) > 0.45 && s.height >= SNOW_LINE_V3.north + 8 ? "glacier" : "snowfield";
    switch (zone) {
        case "river_lake":
            return "river_lake";
        case "wetland":
            return s.estuary > 0.35 ? "mangrove" : "wetland";
        case "seashore":
            return s.estuary > 0.5 ? "mangrove" : "seashore";
        case "rainforest":
            return v3 ? "jungle" : "rainforest";
        case "woodland":
            if (s.elevation >= 22) return "montane";
            if (s.moisture > 0.86 && s.temperature < 0.74) return "cloud_forest";
            if (s.temperature > 0.82) return "dry_forest";
            return "temperate";
        case "grassland":
            return s.temperature > 0.8 ? "savanna" : "grassland";
        case "desert":
            return "desert";
        case "mountains":
            if (s.crater.inside > 0.5) return "caldera";
            if (s.crater.volcanic > 0.55) return "volcanic";
            return s.elevation > 44 && s.cliff < 0.5 && gridSlope2(x, z) > 0.75 ? "scree" : "alpine";
        case "polar":
            return s.inland < 14 ? "polar_shore" : "tundra";
        default:
            return "temperate";
    }
}

function gridSlope2(x: number, z: number): number {
    return Math.hypot(gridHeight(x + 2, z) - gridHeight(x - 2, z), gridHeight(x, z + 2) - gridHeight(x, z - 2)) / 4;
}
