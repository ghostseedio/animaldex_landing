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
import {coveDistance} from "@/ark-scene/islands/wild/fields";
import {fbm, smoothstep} from "@/ark-scene/world";
import {SNOW_LINE_V3} from "@/ark-scene/snow";

export const HABITAT_BANDS = [
    "sea", "polar_sea", "river_lake", "wetland", "mangrove", "seashore",
    "jungle", "rainforest", "cloud_forest", "temperate", "montane", "dry_forest",
    "savanna", "grassland", "desert",
    "alpine", "scree", "volcanic", "caldera", "snowfield", "glacier",
    "tundra", "polar_shore", "ice"
] as const;
export type HabitatBand = typeof HABITAT_BANDS[number];

/** v3's snow line by aspect (snow.ts, the terrain shader's): 64 m on a south face, 48 m on a north face. */
export {SNOW_LINE_V3};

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
    // (v3: the polar sea is the frozen inlet and its mouth, and patches off the cold shore by a broad noise, ragged and
    // banded, never an even strip all along it: the coordinator, 2026-12-02.)
    if (s.height < 0 && s.ice < 0.5) return wildV3() && s.temperature < 0.47 && (coveDistance(x, z) < 1.8 || s.inland > -48 * smoothstep(0.42, 0.62, fbm(x * 0.018 + 4, z * 0.018 - 9))) ? "polar_sea" : "sea";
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

/**
 * How much snow lies on the ground at a point (0…1), the rule the ground's shader lays it by (`render/ground.ts`): the
 * polar ground's patches where it is cold, and all of the ice. WORLD-ART (2026-12-02): no floor litter, grass or warm
 * ground's decals over about 0.3 of it, pebbles cut to a tenth (`floor-assets.ts`, `near-detail.ts`, the grass).
 */
export function wildGroundSnow(s: WildGroundSample, x: number, z: number): number {
    const patches = smoothstep(0.5, 0.7, fbm(x * 0.06 + 3, z * 0.06 - 9));
    if (wildV3()) {
        // (v3, the coordinator 2026-12-02: the polar north snowy from the air: lying snow on its ridges and its north
        // shore, patchy where it meets the tundra lower down.)
        const cold = smoothstep(0.26, 0.1, s.temperature);
        const ridges = smoothstep(5, 12, s.height) * smoothstep(0.32, 0.14, s.temperature);
        return Math.max(Math.min(1, s.weights.polar * smoothstep(0.3, 1, s.land) * (cold * (0.6 + 0.4 * patches) + 0.9 * ridges)), s.ice);
    }
    return Math.max(s.weights.polar * smoothstep(0.3, 1, s.land) * smoothstep(0.24, 0.08, s.temperature) * (0.4 + 0.6 * patches), s.ice);
}
/** The snow over which the floor's litter, grass and warm decals are left out. */
export const SNOW_BARE = 0.3;
