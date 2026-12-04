/**
 * The town island's plan (docs/ark/town-island.md; AnimalDex docs/ark/islands-plan.md §3; decisions 16–28): the land,
 * the canal, the streets, the old town, the 120 homes with their gardens, the parks, the harbour, the 10 farms on the
 * outskirts and the zoo's enclosure slots. In real metres (x east, z south: +z faces the opening camera, as on the
 * wild island), y up from the sea's mean level.
 *
 * Everything is a pure function of this file: no randomness but seeded hashes, so every viewer, the server's atlas
 * and the nav lane see the same town. The plan is built once (`townPlan()`) and never changes with the population:
 * the town is complete from launch (decision 22), the zoo's unopened slots are landscaped until an arrival opens them
 * (decision 23).
 */

import {
    area,
    box,
    boxesOverlap,
    convexOverlap,
    corners,
    ellipse,
    hashText,
    inBox,
    inPoly,
    local,
    toLocal,
    polylineAt,
    polylineLength,
    polylineNearest,
    polylineWithin,
    rng,
    segmentDistance,
    smoothLine,
    sub,
    unitOf,
    type Box,
    type Poly,
    type Pt
} from "@/ark-scene/islands/town/geom";
import {ZOO_ENCLOSURE_TYPES, ZOO_TYPES, type ZooEnclosureType} from "@/ark-scene/islands/town/zoo-types";
import {RURAL_BUILDINGS, RURAL_LANE, RURAL_LANE_WIDTH, RURAL_PENS, RURAL_POND, RURAL_POND_POLY, RURAL_TRACKS, ruralOrchardTrees} from "@/ark-scene/islands/town/rural";
import type {ZooAnnexTheme} from "@/ark-scene/islands/town/zoo-homes";
import {clipStreets} from "@/ark-scene/islands/town/street-clip";
import {pitOnSlab, type TreePit} from "@/ark-scene/islands/town/pavement-overlap";
import {DOME, DOME_ID, DOME_LOBBY, DOME_LOBE, DOME_LOBE_A, DOME_PLOT, DOME_WALK} from "@/ark-scene/islands/town/dome";
import {SAFARI, SAFARI_AREAS, SAFARI_GATE_ROAD, SAFARI_LOOP, SAFARI_LOOP_STREET, SAFARI_NORTH, SAFARI_ROAD_WIDTH, type SafariHabitat} from "@/ark-scene/islands/town/safari";
import {TOWN_V3} from "@/ark-scene/islands/town/layout";
import {S, TOWN_SPREAD, spreadArea, spreadAt, spreadLobe, spreadPoly, spreadPt, spreadThing} from "@/ark-scene/islands/town/spread";
import type {TownDestination} from "@/ark-scene/islands/town/network";
import {ZOO_V3_BOW_MARGIN, ZOO_V3_FRAME, ZOO_V3_GAP, ZOO_V3_PATH, ZOO_V3_Z, zooWarp, zooWarpTurn} from "@/ark-scene/islands/town/zoo-grid-v3";

// MARK: - The square of terrain and sea

/** Part B's chunk (`streaming/chunks.ts` CHUNK_SEGMENTS × the ground's 1.1 m): the town's square is whole chunks. */
export const TOWN_SEGMENT = 1.1;
export const TOWN_CHUNK_SEGMENTS = 48;
/**
 * p4 (safari): 12 chunks (633.6 m), was 9 (475.2 m): the owner's "add a massive section to the zoo island for a
 * commercial safari" needs land past the old square's north-west corner (`SAFARI_LOBE`). The outer ring is deep sea
 * (no tile is built for a chunk all under 11 m of water: `render/index.ts` groundTile), so only the safari's chunks cost.
 */
export const TOWN_CHUNKS = TOWN_V3 ? 17 : 12;
export const TOWN_SEGMENTS = TOWN_CHUNK_SEGMENTS * TOWN_CHUNKS;
/** Half the terrain square (m): 12 chunks of 52.8 m, 633.6 m across (v3, WORLD-TOWN: 14 chunks, 739.2 m). */
export const TOWN_HALF = (TOWN_SEGMENTS * TOWN_SEGMENT) / 2;

/** The town's ground level (m above the sea's mean); the old town and the homes sit on it. */
export const TOWN_LEVEL = 2.6;
/** The canal and the millpond's water (m): held above the sea by the lock at the harbour. */
export const CANAL_LEVEL = 1.15;
export const CANAL_WIDTH = 7;
/** Each towpath beside the canal (m). */
export const TOWPATH = 3;

// MARK: - The coast

/**
 * The land's outline: a rounded square (superellipse) wider to the west, where the zoo is, with a wobble so the
 * coast never reads as drawn. `coastNorm` < 1 is land.
 */
const COAST_A = {west: 200, east: 192, north: 202, south: 160, power: 3.2};
/** (v3: in the spread frame, `spread.ts`; the outline's own functions read the authored numbers at x / TOWN_SPREAD.) */
export const COAST = TOWN_V3 ? {...COAST_A, west: S(COAST_A.west), east: S(COAST_A.east), north: S(COAST_A.north), south: S(COAST_A.south)} : COAST_A;

export function coastWobble(theta: number): number {
    return 0.028 * Math.sin(3 * theta + 1.3) + 0.02 * Math.sin(7 * theta - 0.4) + 0.012 * Math.sin(13 * theta + 2.1) + 0.006 * Math.sin(23 * theta + 0.7);
}

/**
 * p2 (land), the owner: "the island doesn't have to be round it can be an obscure shape if you need to add extra land":
 * the downtown's headland, a rounded spur of land out to the south-west beyond Sea View and West Street (its own
 * wobble), joined to the island's outline. The town's square (237.6 m) keeps sea round it.
 */
const DOWNTOWN_LOBE_A = {x: -104, z: 170, a: 66, b: 44, power: 2.6};
export const DOWNTOWN_LOBE = spreadLobe(DOWNTOWN_LOBE_A);

/**
 * p4 (safari), the owner: "just add a massive section to the zoo island for a commercial safari ... make it nice and
 * detailed so it matches the rest": a broad lobe of land to the north-west, past the zoo and away from the downtown, for
 * the safari park (`safari.ts`): about 2.5 ha of new land, joined to the island's outline as the headland is.
 */
// (WORLD-TOWN, v3: its land grown north by SAFARI_NORTH (the safari moved north for the zoo), its south edge kept: the
// lobe's middle half that north, its depth half that more, in the authored frame the coast is read in.)
const SAFARI_GROW_A = SAFARI_NORTH / TOWN_SPREAD;
const SAFARI_LOBE_A = {x: -160, z: -226 - SAFARI_GROW_A / 2, a: 128, b: 62 + SAFARI_GROW_A / 2, power: 3};
export const SAFARI_LOBE = spreadLobe(SAFARI_LOBE_A);

function safariNorm(x: number, z: number): number {
    const L = SAFARI_LOBE_A;
    const dx = x - L.x;
    const dz = z - L.z;
    const n = Math.pow(Math.pow(Math.abs(dx / L.a), L.power) + Math.pow(Math.abs(dz / L.b), L.power), 1 / L.power);
    return n - 0.7 * coastWobble(Math.atan2(dz, dx) - 0.8);
}

/**
 * p5 (rural), the owner, 2026-11-17: "somewhere to move the domestic animals ... Add more to the town island like a
 * rural area with lots of fields": a long lobe of land to the east, past East Road's homes and the country lane's
 * farms (`rural.ts`): about 2 ha of fields, joined to the island's outline as the safari's lobe is.
 */
const RURAL_LOBE_A = {x: 236, z: -40, a: 58, b: 132, power: 3};
export const RURAL_LOBE = spreadLobe(RURAL_LOBE_A);

function ruralNorm(x: number, z: number): number {
    const L = RURAL_LOBE_A;
    const dx = x - L.x;
    const dz = z - L.z;
    const n = Math.pow(Math.pow(Math.abs(dx / L.a), L.power) + Math.pow(Math.abs(dz / L.b), L.power), 1 / L.power);
    return n - 0.7 * coastWobble(Math.atan2(dz, dx) + 2.1);
}

function mainNorm(x: number, z: number): number {
    const a = x < 0 ? COAST_A.west : COAST_A.east;
    const b = z < 0 ? COAST_A.north : COAST_A.south;
    const p = COAST_A.power;
    const n = Math.pow(Math.pow(Math.abs(x / a), p) + Math.pow(Math.abs(z / b), p), 1 / p);
    return n - coastWobble(Math.atan2(z, x));
}

function lobeNorm(x: number, z: number): number {
    const L = DOWNTOWN_LOBE_A;
    const dx = x - L.x;
    const dz = z - L.z;
    const n = Math.pow(Math.pow(Math.abs(dx / L.a), L.power) + Math.pow(Math.abs(dz / L.b), L.power), 1 / L.power);
    return n - 0.8 * coastWobble(Math.atan2(dz, dx) + 1.9);
}

/**
 * p5 (zoospace), the owner: "add more land area to the town island and add a giant dome for big aviary": a round lobe
 * of land west of the zoo, past its west path, for the free-flight dome (`dome.ts` DOME_LOBE): about 0.75 ha, joined
 * to the island's outline as the headland and the safari's lobe are.
 */
function domeNorm(x: number, z: number): number {
    const L = DOME_LOBE_A;
    const dx = x - L.x;
    const dz = z - L.z;
    const n = Math.pow(Math.pow(Math.abs(dx / L.a), L.power) + Math.pow(Math.abs(dz / L.b), L.power), 1 / L.power);
    return n - 0.5 * coastWobble(Math.atan2(dz, dx) + 0.6);
}

/**
 * WORLD-TOWN (v3, PLAN §3.2): the zoo's new ground, a broad lobe west of the old zoo lawn out to about x = -330 (the zoo
 * from 3.0 to about 4.6 ha: every enclosure 4 m from the next, sized for its residents at a year), and a small lobe in
 * the bay between the town and the countryside in the south-east, for the shore road. (The dome's lobe moves with the
 * dome to the south-west: `dome.ts`.)
 */
const ZOO_LOBE_V3_A = {x: -236, z: -84, a: 116, b: 114, power: 4};
export const ZOO_LOBE_V3 = spreadLobe(ZOO_LOBE_V3_A);
const SHORE_LOBE_V3_A = {x: 192, z: 86, a: 38, b: 30, power: 2.6};
export const SHORE_LOBE_V3 = spreadLobe(SHORE_LOBE_V3_A);

function zooNormV3(x: number, z: number): number {
    const L = ZOO_LOBE_V3_A;
    const dx = x - L.x;
    const dz = z - L.z;
    const n = Math.pow(Math.pow(Math.abs(dx / L.a), L.power) + Math.pow(Math.abs(dz / L.b), L.power), 1 / L.power);
    return n - 0.5 * coastWobble(Math.atan2(dz, dx) + 1.4);
}

function shoreNormV3(x: number, z: number): number {
    const L = SHORE_LOBE_V3_A;
    const dx = x - L.x;
    const dz = z - L.z;
    const n = Math.pow(Math.pow(Math.abs(dx / L.a), L.power) + Math.pow(Math.abs(dz / L.b), L.power), 1 / L.power);
    return n - 0.4 * coastWobble(Math.atan2(dz, dx) - 0.9);
}

function coastNormA(x: number, z: number): number {
    const v2 = Math.min(mainNorm(x, z), lobeNorm(x, z), safariNorm(x, z), ruralNorm(x, z), domeNorm(x, z));
    return TOWN_V3 ? Math.min(v2, zooNormV3(x, z), shoreNormV3(x, z)) : v2;
}

/**
 * WORLD-TOWN (v3, the +50 %): the coast's fine grain at the authored scale (coves and points tens of metres along, a
 * rock's bulge a few): spreading the outline made its wobble half as long again, so these put back the small bays in
 * metres (`inland`), and in the outline's measure (`coastNorm`) over the authored radius there.
 */
function coastGrain(x: number, z: number): number {
    return (
        1.6 * Math.sin(x * 0.105 - z * 0.061 + 2.1) +
        1.1 * Math.sin(x * 0.161 + z * 0.093 + 0.7) +
        0.8 * Math.sin(x * -0.072 + z * 0.208 + 2.3) +
        0.55 * Math.sin(x * 0.297 - z * 0.214 + 4.1) +
        0.35 * Math.sin(x * 0.52 + z * 0.41 + 1.2)
    );
}

/** Where the coast is: < 1 on land (v3: the authored outline spread, with its fine grain put back). */
export function coastNorm(x: number, z: number): number {
    if (!TOWN_V3) return coastNormA(x, z);
    const ax = x / TOWN_SPREAD;
    const az = z / TOWN_SPREAD;
    const n = coastNormA(ax, az);
    // (The grain as a change in the outline's measure: metres over the outline's radius there, in the spread frame.)
    const radius = Math.max((Math.hypot(ax, az) / Math.max(n, 0.05)) * TOWN_SPREAD, 40);
    return n - coastGrain(x, z) / radius;
}

/** Metres inland (positive on land, negative at sea), near enough within ~40 m of the coast. */
export function inland(x: number, z: number): number {
    return TOWN_V3 ? inlandA(x / TOWN_SPREAD, z / TOWN_SPREAD) * TOWN_SPREAD + coastGrain(x, z) : inlandA(x, z);
}

function inlandA(x: number, z: number): number {
    const r = Math.hypot(x, z) || 1;
    const n = mainNorm(x, z);
    const main = (1 - n) * (r / Math.max(n, 0.05));
    // (The headland in its own measure: from its own centre, so its shore is as wide as the island's.)
    const L = DOWNTOWN_LOBE_A;
    const rl = Math.hypot(x - L.x, z - L.z) || 1;
    const nl = lobeNorm(x, z);
    const lobe = (1 - nl) * (rl / Math.max(nl, 0.05));
    // A smooth union, so the neck between them is a curved bay, not a crease.
    const k = 10;
    const h = Math.max(k - Math.abs(main - lobe), 0) / k;
    const both = Math.max(main, lobe) + h * h * k * 0.25;
    // p4 (safari): the safari's lobe the same way, in its own measure.
    const SL = SAFARI_LOBE_A;
    const rs = Math.hypot(x - SL.x, z - SL.z) || 1;
    const ns = safariNorm(x, z);
    const safari = (1 - ns) * (rs / Math.max(ns, 0.05));
    const k2 = 16;
    const h2 = Math.max(k2 - Math.abs(both - safari), 0) / k2;
    const three = Math.max(both, safari) + h2 * h2 * k2 * 0.25;
    // p5 (rural): the countryside's lobe the same way.
    const R = RURAL_LOBE_A;
    const rr = Math.hypot(x - R.x, z - R.z) || 1;
    const nr = ruralNorm(x, z);
    const rural = (1 - nr) * (rr / Math.max(nr, 0.05));
    const h3 = Math.max(k2 - Math.abs(three - rural), 0) / k2;
    const four = Math.max(three, rural) + h3 * h3 * k2 * 0.25;
    // p5 (zoospace): the dome's lobe the same way, in its own measure.
    const D = DOME_LOBE_A;
    const rd = Math.hypot(x - D.x, z - D.z) || 1;
    const nd = domeNorm(x, z);
    const dome = (1 - nd) * (rd / Math.max(nd, 0.05));
    const k3 = 12;
    const h4 = Math.max(k3 - Math.abs(four - dome), 0) / k3;
    const five = Math.max(four, dome) + h4 * h4 * k3 * 0.25;
    if (!TOWN_V3) return five;
    // WORLD-TOWN (v3): the zoo's lobe and the shore road's, the same way, each in its own measure.
    const Z = ZOO_LOBE_V3_A;
    const rz = Math.hypot(x - Z.x, z - Z.z) || 1;
    const nz = zooNormV3(x, z);
    const zoo = (1 - nz) * (rz / Math.max(nz, 0.05));
    const k4 = 16;
    const h5 = Math.max(k4 - Math.abs(five - zoo), 0) / k4;
    const six = Math.max(five, zoo) + h5 * h5 * k4 * 0.25;
    const E = SHORE_LOBE_V3_A;
    const rs2 = Math.hypot(x - E.x, z - E.z) || 1;
    const ns2 = shoreNormV3(x, z);
    const shore = (1 - ns2) * (rs2 / Math.max(ns2, 0.05));
    const h6 = Math.max(k3 - Math.abs(six - shore), 0) / k3;
    return Math.max(six, shore) + h6 * h6 * k3 * 0.25;
}

// MARK: - Plan types

export type StreetKind = "high" | "road" | "lane" | "track" | "path" | "towpath" | "zoo_path" | "quay";
export type Street = {id: string; kind: StreetKind; line: Poly; /** Carriageway (or path) width. */ width: number; /** Pavement each side (0: none). */ pavement: number; name?: string};

export type BuildingKind =
    | "house"
    | "terrace"
    | "flats"
    | "shop"
    | "church"
    | "hall"
    | "mill"
    | "pub"
    | "harbour_office"
    | "fish_shed"
    | "lighthouse"
    | "farmhouse"
    | "barn"
    | "stable"
    | "coop"
    | "shed"
    | "zoo_house"
    | "zoo_kiosk"
    | "zoo_gate"
    | "keepers_yard"
    | "lock_house"
    // p2 (land): the downtown's towers (offices, `render/buildings.ts` tower).
    | "tower"
    // p4 (safari): the safari park's buildings (`render/buildings.ts` safariBuilding).
    | "safari_gate"
    | "safari_kiosk"
    | "safari_lodge"
    | "safari_toilets"
    | "safari_depot"
    | "safari_tower"
    // p5 (rural): the countryside's own buildings (`render/rural.ts`).
    | "milking_parlour"
    | "field_shelter"
    | "pig_ark"
    | "hen_house";

export type RoofKind = "gable" | "hip" | "flat" | "lean" | "glass" | "none";

export type Building = {
    id: string;
    kind: BuildingKind;
    /** The footprint: `w` along the front, `d` front to back; the front faces local +z. */
    at: Box;
    floors: number;
    /** Eaves height (m) above the ground floor. */
    eaves: number;
    roof: RoofKind;
    /** Households living here (homes only). */
    households: number;
    /** Ridge or roof top (m above the floor), for the urban birds' roof spots and the nav lane. */
    top: number;
    /** A tall building's highest ledge (peregrines): the church tower, the mill chimney, the lighthouse. */
    tall?: {x: number; z: number; y: number};
    /** For a home: its parcel id. For a zoo house: its slot. */
    parcel?: string;
    /** Shops on the ground floor, homes above (terraces on the high street and the market square). */
    shopfront?: boolean;
    /** The street it fronts (bins, cars, the front door). */
    street?: string;
    seed: number;
};

export type ParcelKind = "house" | "terrace_home" | "flats" | "farm" | "farmstead";
export type Parcel = {
    id: string;
    kind: ParcelKind;
    /** The whole parcel. */
    at: Box;
    /** The front garden (or forecourt) and the back garden (or yard, or the flats' courtyard share). */
    front: Box | null;
    back: Box | null;
    building: string;
    households: number;
    /** The street it fronts (bins go out on it, cars park on it). */
    street: string;
    /** A drive for a car (houses), local to the parcel's front garden. */
    drive: Box | null;
    seed: number;
};

export type GreenKind = "park" | "churchyard" | "allotments" | "wood" | "wild_corner" | "green" | "orchard" | "field" | "paddock" | "farmyard" | "zoo_lawn" | "beach" | "verge" | "arena" | "pig_field";
export type Green = {id: string; kind: GreenKind; poly: Poly; crop?: string};

export type WaterKind = "canal" | "millpond" | "harbour" | "farm_pond" | "fountain" | "zoo_pool" | "garden_pond";
export type Water = {id: string; kind: WaterKind; poly: Poly; level: number; depth: number};

export type FarmPlot = {id: string; kind: "smallholding" | "farmstead"; at: Box; buildings: string[]; paddock: Box; yard: Box; run: Box | null; seed: number};

export type ZooSlot = {
    id: string;
    type: ZooEnclosureType;
    /** The slot's order within its type: slot 0 opens first. */
    rank: number;
    /** The enclosure's ground: its fence (hard bounds); `w` along the path, the front (+z local) on the path. */
    at: Box;
    /** The visitors' path it fronts. */
    path: string;
    seed: number;
    /** p4 (safari): a safari habitat (`safari.ts`): its own capacity, waters and dressing. */
    safari?: SafariHabitat;
    capacity?: number;
    /** p5 (zoospace): one of the zoo's new homes (`zoo-homes.ts`), built on another type's free plot: its theme. */
    annex?: ZooAnnexTheme;
};

/** A spare enclosure plot: landscaped until an enclosure a type opens past its own slots is drawn on it. */
export type ZooSpare = {id: string; at: Box; path: string; seed: number};

export type Hedge = {id: string; line: Poly; height: number; kind: "hedge" | "wall" | "fence" | "railing" | "picket" | "paddock_rail" | "zoo_fence" | "net" | "drystone" | "poultry_net" | "pig_wire"};

export type TownPlan = {
    streets: Street[];
    buildings: Building[];
    parcels: Parcel[];
    greens: Green[];
    waters: Water[];
    farms: FarmPlot[];
    /** The zoo: each type's own slots, and the spares that take an enclosure a type opens past its own (`areas.ts` zooLayout). */
    zoo: {
        area: Box;
        slots: ZooSlot[];
        spares: ZooSpare[];
        plaza: Box;
        yard: Box;
        paths: string[];
        /** WORLD-TOWN (v3): the zoo's other gates' plazas (the north gate on the safari's car park); absent in today's town. */
        gates?: Box[];
    };
    hedges: Hedge[];
    canal: Poly;
    bridges: Array<{id: string; street: string; at: Box}>;
    square: Box;
    /** Trees placed by the plan (parks, gardens, streets, churchyard, wood, orchard, zoo planting). */
    trees: Array<{x: number; z: number; kind: TreeKind; scale: number; seed: number}>;
    /**
     * The tree pits the street trees stand in (ark-world-2: the slab ran through their trunks): a square tray of soil in a
     * granite edging on the pavement slab, the tree's `seed` its own. A street tree is only planted where its whole pit lies on
     * a drawn slab (`pavement-overlap.ts`).
     */
    treePits: TreePit[];
    /** Where the lock gates are (the canal's end at the harbour). */
    lock: Box;
    /** Boat moorings (canal and harbour): who is in on a day is `people.ts`. */
    moorings: Array<{x: number; z: number; turn: number; length: number; harbour: boolean; seed: number}>;
    /** Street furniture spots, for the people-implied props and the urban wildlife. */
    lamps: Pt[];
    drains: Pt[];
    /** p2 (land): the downtown on its headland: its plaza, the Christmas tree's place in it, and the billboards. */
    downtown: Downtown;
    /**
     * WORLD-TOWN (v3 only; absent in today's town): the places a street may end at (`network.ts`): the harbour's mouth,
     * the zoo's plaza and service gate, the safari's plaza and car park, the churchyard, the dome's lobby.
     */
    destinations?: TownDestination[];
};

/** A billboard: its face's middle (`y` over the ground, or over the roof of `on`), its size, which way it faces, its art. */
export type Billboard = {id: string; x: number; z: number; y: number; w: number; h: number; turn: number; design: number; on?: string};
export type Downtown = {plaza: Box; tree: Pt; billboards: Billboard[]};

export type TreeKind = "oak" | "lime" | "plane" | "birch" | "willow" | "poplar" | "pine" | "yew" | "apple" | "cherry" | "acacia" | "palm" | "hedge_shrub";

// MARK: - The canal, the millpond and the harbour

/** The canal: from the millpond, south through the old town, to the lock at the harbour. */
export const CANAL: Poly = smoothLine(spreadPoly([
    {x: 2, z: -60},
    {x: 4, z: -38},
    {x: 2, z: -6},
    {x: 5, z: 30},
    {x: 9, z: 62},
    {x: 12, z: 88},
    {x: 14, z: 102}
]), 3);

/** (v3: its middle and radii spread: the park's water grows with the park.) */
export const MILLPOND = TOWN_V3 ? {x: S(-14), z: S(-72), rx: S(24), rz: S(13)} : {x: -14, z: -72, rx: 24, rz: 13};
/**
 * The millpond's shore as dug (lane SURFACES, coordinator 70's canal item, 12-05: "a natural pond shoreline"): its
 * ellipse's radius at the angle `a` (in the ellipse's own measure: x over rx, z over rz), in coves and points a metre
 * or two either side of it rather than a drawn ellipse. The bowl (`ground.ts`), its water's sheet (`waters`), its reeds,
 * stones and spots all follow it.
 */
export function millpondShore(a: number): number {
    return 1 + 0.04 * Math.sin(3 * a + 1.3) + 0.025 * Math.sin(5 * a + 0.4) + 0.012 * Math.sin(9 * a + 2.1);
}
/** A point's measure from the millpond's middle: 1 on its shore, under 1 over its water (`millpondShore`). */
export function millpondNorm(x: number, z: number): number {
    const u = (x - MILLPOND.x) / MILLPOND.rx;
    const v = (z - MILLPOND.z) / MILLPOND.rz;
    return Math.hypot(u, v) / millpondShore(Math.atan2(v, u));
}
/** The point at the angle `a` and `rr` times the shore's distance from the millpond's middle (1: on its shore). */
export function millpondAt(a: number, rr = 1): Pt {
    const s = millpondShore(a) * rr;
    return {x: MILLPOND.x + Math.cos(a) * MILLPOND.rx * s, z: MILLPOND.z + Math.sin(a) * MILLPOND.rz * s};
}
/** The harbour's basin (sea water, tidal): the canal's lock opens into its north side. */
export const HARBOUR_BASIN = spreadArea(box(16, 131, 66, 52));
/**
 * The breakwaters: two stone arms out from the basin's mouth (a walkway 4.2 m wide on top), the lighthouse on the east one's end
 * (`render/scenery.ts` draws them from these; the reach mask (`reach-mask.ts`) lets a body walk along them).
 */
export const HARBOUR_ARMS: ReadonlyArray<readonly [Pt, Pt]> = [
    [local(HARBOUR_BASIN, -HARBOUR_BASIN.w / 2, HARBOUR_BASIN.d / 2), spreadPt({x: 6, z: 168})],
    [local(HARBOUR_BASIN, HARBOUR_BASIN.w / 2, HARBOUR_BASIN.d / 2), spreadPt({x: 36, z: 166})]
];
export const BREAKWATER_TOP = 4.2;

// MARK: - Building blocks

type Ctx = {
    streets: Street[];
    buildings: Building[];
    parcels: Parcel[];
    greens: Green[];
    hedges: Hedge[];
    trees: TownPlan["trees"];
    treePits: TownPlan["treePits"];
    counts: {house: number; terrace: number; flats: number};
    /** Ground that nothing else may be placed on: blocks of homes and their gardens, the square, fields. */
    keepOut: Box[];
};

/** The church: its nave's length and the west tower's side (m), both inside its footprint. */
export const CHURCH = {nave: 23, tower: 7.4};
const HOUSE = {w: 7.4, d: 8.6, setback: 4.2, eaves: 5.3};
/** Terraces on these streets have shops on the ground floor. */
const SHOP_STREETS = new Set(["high_street", "square_walk"]);
const TERRACE_HOME = {w: 5.1, d: 8.8, setback: 2.4, eaves: 5.4};
const FLATS = {w: 17, d: 10.5, eaves: 11.6};
/** p2 (land): an office tower's storey (m). */
export const TOWER_FLOOR = 3.5;

/**
 * WORLD-TOWN (v3, the owner's spacing, 2026-12-02): the least room between neighbours (m, wall to wall or fence to
 * fence): detached houses and each semi-detached pair; rows of terraces back to back and blocks of flats; farms (with a
 * field between); zoo enclosures. Each generator keeps to its own (`town-spacing` measures them all).
 */
export const MIN_APART = {homes: 8, farms: 15, zoo: 12} as const;

/** A gap along a street: v3 spreads the authored step (the item and its gap) and keeps at least `least`; v2 as it was. */
function spreadGap(w: number, gap: number, least: number): number {
    return TOWN_V3 ? Math.max(S(w + gap) - w, least) : gap;
}

/** The least distance between two boxes' outlines (0 when they overlap). */
function boxGap(a: Box, b: Box): number {
    const pa = corners(a);
    const pb = corners(b);
    if (convexOverlap(pa, pb)) return 0;
    let best = Infinity;
    for (const [p, q] of [
        [pa, pb],
        [pb, pa]
    ]) {
        for (let i = 0; i < p.length; i++) {
            const u = p[i];
            const v = p[(i + 1) % p.length];
            for (const w of q) best = Math.min(best, segmentDistance(w.x, w.z, u.x, u.z, v.x, v.z));
        }
    }
    return best;
}

function addBuilding(ctx: Ctx, building: Omit<Building, "seed">): Building {
    const full = {...building, seed: hashText(building.id)};
    ctx.buildings.push(full);
    return full;
}

/**
 * A row of detached houses along one side of a block: `side` +1 fronts the block's local +z edge, -1 its -z edge.
 * Each parcel runs from the street to the block's middle (back to back with the row behind).
 */
function houseRow(ctx: Ctx, id: string, block: Box, side: 1 | -1, street: string, count: number) {
    ctx.keepOut.push(block);
    const depth = block.d / 2;
    const pitch = block.w / count;
    for (let i = 0; i < count; i++) {
        const n = ctx.counts.house++;
        const pid = `${id}-h${i}`;
        const lx = -block.w / 2 + pitch * (i + 0.5);
        const lz = side * (block.d / 4);
        // The parcel, turned so its own +z is towards the street.
        const parcel = sub(block, lx, lz, pitch, depth, side === 1 ? 0 : Math.PI);
        const r = rng(hashText(pid));
        // Semi-detached pairs: each house against the wall it shares with its pair, its drive on the outer side.
        const pairSide = (i % 2 === 0 ? 1 : -1) * side;
        const pair = count % 2 === 0 || i < count - 1;
        const width = pair ? Math.min(6.5 + (r() - 0.5) * 0.4, pitch - 2.9) : HOUSE.w + (r() - 0.5) * 1.2;
        const deep = HOUSE.d + (r() - 0.5) * 1.0;
        const offset = pair ? pairSide * (pitch / 2 - width / 2) : (r() - 0.5) * Math.max(pitch - width - 3.2, 0);
        const frontZ = depth / 2 - HOUSE.setback;
        const house = sub(parcel, offset, frontZ - deep / 2, width, deep);
        const floors = r() < 0.12 ? 1 : 2;
        const bid = `house-${n}`;
        addBuilding(ctx, {id: bid, kind: "house", at: house, floors, eaves: floors === 1 ? 2.9 : HOUSE.eaves, roof: r() < 0.35 ? "hip" : "gable", households: 1, top: (floors === 1 ? 2.9 : HOUSE.eaves) + 2.6, parcel: pid, street});
        const front = sub(parcel, 0, depth / 2 - HOUSE.setback / 2, pitch, HOUSE.setback);
        const backDepth = depth - HOUSE.setback - deep;
        const back = sub(parcel, 0, -depth / 2 + backDepth / 2, pitch, backDepth);
        // The drive: beside the house on its wider side, from the street to the house's front.
        const driveSide = offset > 0 ? -1 : 1;
        const driveX = offset + driveSide * (width / 2 + 1.4);
        const drive = Math.abs(driveX) + 1.2 <= pitch / 2 ? sub(parcel, driveX, depth / 2 - HOUSE.setback / 2 - 0.4, 2.4, HOUSE.setback + 0.8) : null;
        ctx.parcels.push({id: pid, kind: "house", at: parcel, front, back, building: bid, households: 1, street, drive, seed: hashText(pid)});
        // The boundary between gardens (a fence) and the front wall or hedge.
        const left = local(parcel, -pitch / 2, depth / 2);
        const leftBack = local(parcel, -pitch / 2, -depth / 2);
        ctx.hedges.push({id: `${pid}-side`, line: [left, leftBack], height: 1.6, kind: "fence"});
        // (The front wall or hedge runs along the lawn's side of the front, from the drive's edge to the parcel's: gfx
        // (props) found it laid across the drive on every house whose drive was on the parcel's left.)
        const lawnFrom = driveSide > 0 ? -pitch / 2 + 0.3 : driveX + 1.6 + 0.2;
        const lawnTo = driveSide > 0 ? driveX - 1.6 - 0.2 : pitch / 2 - 0.3;
        if (r() < 0.55) ctx.hedges.push({id: `${pid}-front`, line: [local(parcel, lawnFrom, depth / 2 - 0.4), local(parcel, lawnTo, depth / 2 - 0.4)], height: r() < 0.5 ? 0.8 : 1.1, kind: r() < 0.5 ? "hedge" : "wall"});
        // A garden tree at the back now and then.
        if (r() < 0.5) {
            const t = local(parcel, (r() - 0.5) * (pitch - 3), -depth / 2 + 2 + r() * Math.max(backDepth - 4, 0.5));
            ctx.trees.push({x: t.x, z: t.z, kind: r() < 0.4 ? "apple" : r() < 0.5 ? "cherry" : "birch", scale: 0.7 + r() * 0.35, seed: hashText(`${pid}-tree`)});
        }
    }
    // The back line between the two rows.
    ctx.hedges.push({id: `${id}-back${side}`, line: [local(block, -block.w / 2, 0), local(block, block.w / 2, 0)], height: 1.7, kind: "fence"});
}

/** A row of terraces (4 homes each) along one side of a block, back yards to the middle. */
function terraceRow(ctx: Ctx, id: string, block: Box, side: 1 | -1, street: string, wanted: number) {
    ctx.keepOut.push(block);
    // (WORLD-TOWN, v3: as many terraces as stand 8 m apart, MIN_APART.homes.)
    const count = TOWN_V3 ? Math.max(1, Math.min(wanted, Math.floor(block.w / (TERRACE_HOME.w * 4 + MIN_APART.homes)))) : wanted;
    const depth = block.d / 2;
    const pitch = block.w / count;
    for (let i = 0; i < count; i++) {
        const n = ctx.counts.terrace++;
        const pid = `${id}-t${i}`;
        const lx = -block.w / 2 + pitch * (i + 0.5);
        const parcel = sub(block, lx, side * (block.d / 4), pitch, depth, side === 1 ? 0 : Math.PI);
        const r = rng(hashText(pid));
        const width = TERRACE_HOME.w * 4;
        const frontZ = depth / 2 - TERRACE_HOME.setback;
        const row = sub(parcel, 0, frontZ - TERRACE_HOME.d / 2, width, TERRACE_HOME.d);
        const bid = `terrace-${n}`;
        const floors = r() < 0.3 ? 3 : 2;
        const eaves = floors === 3 ? 8.1 : TERRACE_HOME.eaves;
        addBuilding(ctx, {id: bid, kind: "terrace", at: row, floors, eaves, roof: "gable", households: 4, top: eaves + 2.4, parcel: pid, street, shopfront: SHOP_STREETS.has(street)});
        const front = sub(parcel, 0, depth / 2 - TERRACE_HOME.setback / 2, width, TERRACE_HOME.setback);
        const yardDepth = depth - TERRACE_HOME.setback - TERRACE_HOME.d;
        const back = sub(parcel, 0, -depth / 2 + yardDepth / 2, width, yardDepth);
        ctx.parcels.push({id: pid, kind: "terrace_home", at: parcel, front, back, building: bid, households: 4, street, drive: null, seed: hashText(pid)});
        // Yard walls between the four homes.
        for (let k = 0; k <= 4; k++) {
            const x = -width / 2 + k * TERRACE_HOME.w;
            ctx.hedges.push({id: `${pid}-yard${k}`, line: [local(parcel, x, frontZ - TERRACE_HOME.d), local(parcel, x, -depth / 2)], height: 1.8, kind: "wall"});
        }
        ctx.hedges.push({id: `${pid}-rail`, line: [local(parcel, -width / 2, depth / 2 - 0.3), local(parcel, width / 2, depth / 2 - 0.3)], height: 0.9, kind: "railing"});
    }
    ctx.hedges.push({id: `${id}-back${side}`, line: [local(block, -block.w / 2, 0), local(block, block.w / 2, 0)], height: 1.8, kind: "wall"});
}

/** Blocks of flats round a shared courtyard garden: `count` blocks (2–4) on the courtyard's sides. */
function flatsCourt(ctx: Ctx, id: string, block: Box, streets: string[], sides: Array<"n" | "s" | "e" | "w" | "nn" | "ss" | "ee" | "ww">) {
    ctx.keepOut.push(block);
    const r = rng(hashText(id));
    const blocks: Array<{k: number; bid: string; at: Box; floors: number; eaves: number; roof: RoofKind}> = [];
    sides.forEach((s, k) => {
        const n = ctx.counts.flats++;
        const bid = `flats-${n}`;
        const along = s === "n" || s === "s" ? block.w : block.d;
        // Two blocks on one side ("nn"): side by side, each in its half.
        const twin = s.length === 2;
        const half = twin ? (sides.slice(0, k).includes(s) ? 1 : -1) : 0;
        // East and west blocks stand between the north and south ones: shorter, so the corners keep a gap.
        const between = (s[0] === "e" || s[0] === "w") && sides.some((o) => o[0] === "n" || o[0] === "s");
        const room = twin ? along / 2 - 3 : between ? along - 2 * (FLATS.d + 2) - 2 : along - 11;
        const w = Math.min(FLATS.w + (r() - 0.5) * 2, room);
        const shift = half * (along / 4 + 0.5);
        const at =
            s[0] === "s" ? sub(block, shift, block.d / 2 - 2 - FLATS.d / 2, w, FLATS.d)
            : s[0] === "n" ? sub(block, shift, -block.d / 2 + 2 + FLATS.d / 2, w, FLATS.d, Math.PI)
            : s[0] === "e" ? sub(block, block.w / 2 - 2 - FLATS.d / 2, shift, w, FLATS.d, Math.PI / 2)
            : sub(block, -block.w / 2 + 2 + FLATS.d / 2, shift, w, FLATS.d, -Math.PI / 2);
        const floors = r() < 0.5 ? 4 : 3;
        const eaves = floors * 2.9;
        blocks.push({k, bid, at, floors, eaves, roof: r() < 0.6 ? "flat" : "hip"});
    });
    // WORLD-TOWN (v3): every block 8 m+ from the next and from the buildings already there (MIN_APART.homes): where two
    // corners come closer, both are made shorter along their fronts (each kept on its side's middle line), to 9 m at
    // the least.
    if (TOWN_V3) {
        const before = [...ctx.buildings];
        for (let round = 0; round < 60; round++) {
            let moved = false;
            for (const b of blocks) {
                if (b.at.w <= 9 || !before.some((o) => boxGap(o.at, b.at) < MIN_APART.homes)) continue;
                b.at = {...b.at, w: Math.max(9, b.at.w - 0.5)};
                moved = true;
            }
            for (let i = 0; i < blocks.length; i++) {
                for (let j = i + 1; j < blocks.length; j++) {
                    if (boxGap(blocks[i].at, blocks[j].at) >= MIN_APART.homes) continue;
                    for (const b of [blocks[i], blocks[j]]) {
                        if (b.at.w <= 9) continue;
                        b.at = {...b.at, w: Math.max(9, b.at.w - 0.5)};
                        moved = true;
                    }
                }
            }
            if (!moved) break;
        }
    }
    for (const {k, bid, at, floors, eaves, roof} of blocks) {
        addBuilding(ctx, {id: bid, kind: "flats", at, floors, eaves, roof, households: 8, top: eaves + 1.2, parcel: `${id}-f${k}`, street: streets[k % streets.length]});
        ctx.parcels.push({id: `${id}-f${k}`, kind: "flats", at: block, front: null, back: sub(block, 0, 0, block.w - 2 * (FLATS.d + 3), block.d - 2 * (FLATS.d + 3)), building: bid, households: 8, street: streets[k % streets.length], drive: null, seed: hashText(`${id}-f${k}`)});
    }
    // WORLD-TOWN (v3): with 8 m between the blocks the courtyard opened at its corners (today's blocks all but touch
    // there); a wall across each gap, from a block's court-side corner to its neighbour's nearest, keeps it walled.
    if (TOWN_V3) {
        // (A block's court side: its face whose middle is nearest the courtyard's middle; its two corners.)
        const inner = blocks.map((b) => {
            const c = corners(b.at);
            const faces = c.map((p, k) => [p, c[(k + 1) % c.length]] as [Pt, Pt]);
            const mid = (f: [Pt, Pt]) => Math.hypot((f[0].x + f[1].x) / 2 - block.x, (f[0].z + f[1].z) / 2 - block.z);
            return faces.sort((f, g) => mid(f) - mid(g))[0];
        });
        // (Each court-side corner to the nearest court-side corner of another block: the neighbour round the corner,
        // never the block across the courtyard.)
        const done = new Set<string>();
        inner.forEach((pair, i) =>
            pair.forEach((p, a) => {
                let best: {j: number; b: number; d: number} | null = null;
                inner.forEach((other, j) => {
                    if (j === i) return;
                    other.forEach((q, b) => {
                        const d = Math.hypot(p.x - q.x, p.z - q.z);
                        if (!best || d < best.d) best = {j, b, d};
                    });
                });
                if (!best) return;
                const {j, b, d} = best as {j: number; b: number; d: number};
                const key = i < j ? `${i}.${a}-${j}.${b}` : `${j}.${b}-${i}.${a}`;
                if (d < 0.5 || d > 30 || done.has(key)) return;
                done.add(key);
                ctx.hedges.push({id: `${id}-court-wall-${key}`, line: [p, inner[j][b]], height: 1.8, kind: "wall"});
            })
        );
    }
    ctx.greens.push({id: `${id}-court`, kind: "green", poly: corners(sub(block, 0, 0, block.w - 6, block.d - 6))});
    ctx.trees.push(...[0, 1].map((k) => {
        const t = local(block, (k - 0.5) * block.w * 0.22, (r() - 0.5) * 6);
        return {x: t.x, z: t.z, kind: (k ? "lime" : "birch") as TreeKind, scale: 0.85 + r() * 0.3, seed: hashText(`${id}-tree${k}`)};
    }));
}

// MARK: - Placing along streets and paths

type Full = Ctx & {waters: Water[]; farms: FarmPlot[]; slots: ZooSlot[]; spares: ZooSpare[]; moorings: TownPlan["moorings"]; misses: string[]};

/** Whether a box is clear: on land (`coastMargin` m in), off every street and path, off the canal and the water, off every building and slot. */
export const PLAN_DEBUG: {why: string | null} = {why: null};
function boxClear(ctx: Full, b: Box, options: {coastMargin?: number; streetMargin?: number; ignoreStreets?: string[]; allowGreens?: boolean; apart?: number; farmsApart?: number} = {}): boolean {
    const ok = boxClearWhy(ctx, b, options);
    PLAN_DEBUG.why = ok;
    return ok === null;
}
function boxClearWhy(ctx: Full, b: Box, options: {coastMargin?: number; streetMargin?: number; ignoreStreets?: string[]; allowGreens?: boolean; apart?: number; farmsApart?: number} = {}): string | null {
    const coastMargin = options.coastMargin ?? 4;
    const streetMargin = options.streetMargin ?? 0.4;
    const pts: Pt[] = [];
    const nx = Math.max(2, Math.ceil(b.w / 2.5));
    const nz = Math.max(2, Math.ceil(b.d / 2.5));
    // Sampled 0.3 m inside the edges: a box may touch a pavement's edge or a neighbour's wall.
    const iw = b.w - 0.6;
    const id = b.d - 0.6;
    for (let i = 0; i <= nx; i++) for (let k = 0; k <= nz; k++) pts.push(local(b, -iw / 2 + (iw * i) / nx, -id / 2 + (id * k) / nz));
    for (const p of pts) {
        if (inland(p.x, p.z) < coastMargin) return `coast ${p.x.toFixed(0)},${p.z.toFixed(0)}`;
        if (inBox(HARBOUR_BASIN, p.x, p.z, 3)) return "harbour";
        if (polylineWithin(CANAL, p.x, p.z, CANAL_WIDTH / 2 + TOWPATH + 0.5)) return "canal";
        if (Math.hypot((p.x - MILLPOND.x) / (MILLPOND.rx * 1.08 + 4), (p.z - MILLPOND.z) / (MILLPOND.rz * 1.08 + 4)) < 1) return "millpond";
        for (const s of ctx.streets) {
            if (options.ignoreStreets?.includes(s.id)) continue;
            if (polylineWithin(s.line, p.x, p.z, s.width / 2 + s.pavement + streetMargin)) return `street ${s.id}`;
        }
        for (const w of ctx.waters) if (inPoly(w.poly, p.x, p.z)) return `water ${w.id}`;
    }
    for (const other of ctx.buildings) if (boxesOverlap(other.at, b, -0.3)) return `building ${other.id}`;
    // (WORLD-TOWN, v3: a home's whole plot `apart` m and more from every other building, a farm's `farmsApart` from every
    // other farm: MIN_APART.)
    if (options.apart) for (const other of ctx.buildings) if (boxGap(other.at, b) < options.apart) return `${options.apart} m from ${other.id}`;
    if (options.farmsApart) for (const farm of ctx.farms) if (boxGap(farm.at, b) < options.farmsApart) return `${options.farmsApart} m from ${farm.id}`;
    for (const slot of ctx.slots) if (boxesOverlap(slot.at, b, -0.3)) return `slot ${slot.id}`;
    for (const spare of ctx.spares) if (boxesOverlap(spare.at, b, -0.3)) return `spare ${spare.id}`;
    for (const farm of ctx.farms) if (boxesOverlap(farm.at, b, -0.3)) return `farm ${farm.id}`;
    for (const keep of ctx.keepOut) if (boxesOverlap(keep, b, -0.3)) return `keepOut ${keep.x.toFixed(0)},${keep.z.toFixed(0)}`;
    return null;
}

/** The turn of a box whose front (local +z) faces back across the street from `side` (+1: right of the street's direction). */
function facing(dir: Pt, side: 1 | -1): number {
    return Math.atan2(-side * dir.z, -side * dir.x);
}

type AlongItem = {w: number; d: number; setback?: number; gap?: number; key: string; /** Fill as many as fit: not a miss when left out. */ optional?: boolean};

/**
 * Walks a street from `from` to `to` metres along it, placing each item on `side` with its front on the pavement's
 * edge (plus its setback), skipping ahead where an item would not be clear. Returns the boxes placed, by key.
 */
function alongStreet(ctx: Full, street: Street, side: 1 | -1, from: number, to: number, items: AlongItem[], options: Parameters<typeof boxClear>[2] = {}): Array<{item: AlongItem; at: Box}> {
    const placed: Array<{item: AlongItem; at: Box}> = [];
    // (v3: `from` and `to` are authored distances along the street, spread with it.)
    let at = S(from);
    let index = 0;
    let lastWhy: string | null = null;
    let lastIndex = -1;
    const end = Math.min(S(to), polylineLength(street.line));
    while (index < items.length && at < end) {
        const item = items[index];
        if (at + item.w > end) break;
        const {point, dir} = polylineAt(street.line, at + item.w / 2);
        const nx = -dir.z * side;
        const nz = dir.x * side;
        const reach = street.width / 2 + street.pavement + (item.setback ?? 0.2) + item.d / 2;
        const b = box(point.x + nx * reach, point.z + nz * reach, item.w, item.d, facing(dir, side));
        // (v3: the boxes this walk has placed are not in the plan yet: kept `apart` / `farmsApart` from them too.)
        const least = options.farmsApart ?? options.apart ?? 0;
        const crowded = least > 0 && placed.some((p) => boxGap(p.at, b) < least);
        if (!crowded && boxClear(ctx, b, options)) {
            placed.push({item, at: b});
            at += item.w + (item.gap ?? 0);
            index++;
        } else {
            if (lastWhy === null || lastIndex !== index) lastWhy = PLAN_DEBUG.why;
            lastIndex = index;
            at += 1;
        }
    }
    for (let i = index; i < items.length; i++) if (!items[i].optional) ctx.misses.push(`${street.id}:${items[i].key}${i === index && lastWhy ? ` (${lastWhy})` : ""}`);
    return placed;
}

// MARK: - The plan

function road(id: string, kind: StreetKind, points: Array<[number, number]>, width: number, pavement: number, name?: string, smooth = 2): Street {
    const line = points.map(([x, z]) => ({x, z}));
    return {id, kind, line: smooth > 0 && line.length > 2 ? smoothLine(line, smooth) : line, width, pavement, name};
}

let cached: TownPlan | null = null;

export function townPlan(): TownPlan {
    if (!cached) cached = buildPlan();
    return cached;
}

/** The plan worked out elsewhere (the town's prebuild worker, decision 153): the same plan, not built again here. */
export function primeTownPlan(plan: TownPlan): void {
    cached ??= plan;
}

/** What the plan could not place (for the validator: empty when the plan is whole). */
export function townPlanMisses(): string[] {
    townPlan();
    return lastMisses;
}
let lastMisses: string[] = [];

/**
 * The streets. Through the old town the high street crosses the canal by the market square; Mill Lane and Harbour
 * Road cross it too; a footbridge links the square to the church: four bridges. East of Park Road the streets are
 * straight (the newer town's grid), so the old streets meet it with a dog-leg at Park Road.
 */
export const TOWN_STREETS: Street[] = TOWN_V3 ? townStreetsV3() : [
    road("high_street", "high", [[-166, 34], [-120, 33], [-76, 30], [-40, 31], [-4, 30], [24, 28], [52, 24]], 7, 2.2, "High Street"),
    road("high_street_east", "high", [[52, -1], [186, -1]], 7, 2.2, "High Street", 0),
    road("mill_lane", "road", [[-62, -38], [-30, -38], [20, -41], [52, -46]], 6, 1.8, "Mill Lane"),
    road("mill_lane_east", "road", [[52, -54.5], [180, -54.5]], 6, 1.8, "Mill Lane", 0),
    road("harbour_road", "road", [[-176, 86], [-120, 85], [-78, 84], [-40, 86], [0, 90], [30, 88], [52, 82]], 6, 1.8, "Harbour Road"),
    road("harbour_road_east", "road", [[52, 51.25], [188, 51.25]], 6, 1.8, "Harbour Road", 0),
    road("park_road", "road", [[52, -108.6], [52, 104]], 6, 1.8, "Park Road", 0),
    road("east_road", "road", [[118, -108.6], [118, 104]], 6, 1.8, "East Road", 0),
    road("west_street", "road", [[-76, 30], [-78, 84], [-80, 132]], 6, 1.8, "West Street", 0),
    road("sea_view", "road", [[-127, 33], [-127, 85], [-128, 124]], 6, 1.8, "Sea View", 0),
    road("bay_road", "road", [[52, 104], [118, 104], [167, 104]], 6, 1.8, "Bay Road", 0),
    road("square_walk", "path", [[-57, 24], [-57, -30]], 3, 0, "Market Walk", 0),
    road("church_walk", "path", [[-10, -10], [30, -12]], 3, 0, "Church Walk", 0),
    road("country_lane", "lane", [[-62, -114], [-20, -116], [24, -114], [52, -111], [182, -111]], 5, 0, "Country Lane", 1),
    road("farm_road", "lane", [[-56, -153], [0, -154], [60, -153], [124, -153]], 4.5, 0, "Farm Road", 1),
    road("farm_track_w", "track", [[-6, -116], [-6, -154]], 3.2, 0, undefined, 0),
    road("farm_track_e", "track", [[124, -111], [124, -153]], 3.2, 0, undefined, 0),
    road("quay", "quay", [[-21, 158], [-21, 101.5], [53, 101.5], [53, 158]], 4.5, 0, "The Quay", 0)
];

/** Points round a bend of radius `r` about (cx, cz) from bearing `a0` to `a1` (radians, atan2(dz, dx)), the ends included. */
function arcPoints(cx: number, cz: number, r: number, a0: number, a1: number, steps = 8): Pt[] {
    const out: Pt[] = [];
    for (let k = 0; k <= steps; k++) {
        const a = a0 + ((a1 - a0) * k) / steps;
        out.push({x: cx + r * Math.cos(a), z: cz + r * Math.sin(a)});
    }
    return out;
}

/**
 * WORLD-TOWN (v3, PLAN §3.2): one road network. Every street end is a junction (on another street), a continuation (two
 * streets meeting end to end in line), a filled corner (two ends meeting at an angle: the outside drawn round,
 * `network.ts` townCorners, `render/streets.ts`) or a destination (the quay, a plaza, a car park, the service gate). Today's streets keep their lines
 * but for their ends: the east ends run on to the new **Shore Road** (from the countryside's lane down the east coast to
 * Bay Road), Park Road and East Road meet Country Lane, the high street's and Harbour Road's west ends are joined by
 * **West Road** round the old wood, the walks reach the pavements they lead to. New streets are listed after today's,
 * so where two run through a junction the old one keeps it (`street-clip.ts`).
 */
function townStreetsV3(): Street[] {
    const R = 8;
    // West Road: on from the high street's west end, round a bend south at x = -184, down past the flats and round
    // into Harbour Road's west end (each end in line with the street it continues).
    const westRoad: Pt[] = [{x: -166, z: 34}, ...arcPoints(-176, 34 + R, R, -Math.PI / 2, -Math.PI), ...arcPoints(-176, 86 - R, R, Math.PI, Math.PI / 2)];
    // Shore Road: off Rural Lane at x = 191, south down the east coast, round into Bay Road's east end.
    // (Rural Lane is in the spread frame already: its point back in the authored one.)
    const lane = {z: polylineNearest(RURAL_LANE, S(191), S(-110.7)).point.z / TOWN_SPREAD};
    const shore: Pt[] = [{x: 191, z: lane.z}, ...arcPoints(191 - 12, 104 - 12, 12, 0, Math.PI / 2, 24), {x: 167, z: 104}];
    return [
        road("high_street", "high", [[-166, 34], [-120, 33], [-76, 30], [-40, 31], [-4, 30], [24, 28], [52, 24]], 7, 2.2, "High Street"),
        road("high_street_east", "high", [[52, -1], [191, -1]], 7, 2.2, "High Street", 0),
        road("mill_lane", "road", [[-62, -38], [-30, -38], [20, -41], [52, -46]], 6, 1.8, "Mill Lane"),
        road("mill_lane_east", "road", [[52, -54.5], [191, -54.5]], 6, 1.8, "Mill Lane", 0),
        road("harbour_road", "road", [[-176, 86], [-120, 85], [-78, 84], [-40, 86], [0, 90], [30, 88], [52, 82]], 6, 1.8, "Harbour Road"),
        road("harbour_road_east", "road", [[52, 51.25], [191, 51.25]], 6, 1.8, "Harbour Road", 0),
        // (Their north ends on Country Lane's carriageway, short of the farms' fronts across it.)
        road("park_road", "road", [[52, -109.2], [52, 104]], 6, 1.8, "Park Road", 0),
        road("east_road", "road", [[118, -108.6], [118, 104]], 6, 1.8, "East Road", 0),
        road("west_street", "road", [[-76, 30], [-78, 84], [-80, 132]], 6, 1.8, "West Street", 0),
        road("sea_view", "road", [[-127, 33], [-127, 85], [-128, 124]], 6, 1.8, "Sea View", 0),
        road("bay_road", "road", [[52, 104], [118, 104], [167, 104]], 6, 1.8, "Bay Road", 0),
        road("square_walk", "path", [[-57, 25.4], [-57, -33.6]], 3, 0, "Market Walk", 0),
        road("church_walk", "path", [[-19, 0.8], [-10, -10], [30, -12]], 3, 0, "Church Walk", 0),
        // (WORLD-TOWN, v3, the owner's "roads widened where tight": the lanes 5.5 m, two cars pass.)
        road("country_lane", "lane", [[-62, -114], [-20, -116], [24, -114], [52, -111], [182, -111]], 5.5, 0, "Country Lane", 1),
        road("farm_road", "lane", [[-56, -153], [0, -154], [60, -153], [124, -153]], 5.5, 0, "Farm Road", 1),
        road("farm_track_w", "track", [[-6, -116], [-6, -154]], 3.2, 0, undefined, 0),
        road("farm_track_e", "track", [[124, -111], [124, -153]], 3.2, 0, undefined, 0),
        road("quay", "quay", [[-21, 158], [-21, 101.5], [53, 101.5], [53, 158]], 4.5, 0, "The Quay", 0),
        {id: "shore_road", kind: "road", line: shore, width: 6, pavement: 1.8, name: "Shore Road"},
        {id: "west_road", kind: "road", line: westRoad, width: 6, pavement: 1.8, name: "West Road"}
    ]
        .map((st): Street => ({...st, kind: st.kind as StreetKind, line: spreadPoly(st.line)}))
        .map((st) => {
            // (Market Walk's ends on the pavements it leads to: the spread draws the street lines apart by a quarter, the
            // pavements not, so the walk is carried on to 0.4 m inside each pavement's outer edge.)
            if (st.id !== "square_walk") return st;
            const [a, b] = st.line;
            return {...st, line: [{x: a.x, z: S(30.5) - 3.5 - 2.2 + 0.4}, {x: b.x, z: S(-38) + 3 + 1.8 - 0.4}]};
        });
}

function buildPlan(): TownPlan {
    const ctx: Full = {streets: [], buildings: [], parcels: [], greens: [], hedges: [], trees: [], treePits: [], counts: {house: 0, terrace: 0, flats: 0}, waters: [], farms: [], slots: [], spares: [], moorings: [], misses: [], keepOut: []};
    ctx.streets.push(...TOWN_STREETS);
    const street = (id: string) => ctx.streets.find((s) => s.id === id)!;

    // MARK: Water: the millpond, the harbour basin, the farm pond (the canal is a line, `CANAL`).
    ctx.waters.push({id: "millpond", kind: "millpond", poly: Array.from({length: 72}, (_, i) => millpondAt((i / 72) * Math.PI * 2)), level: CANAL_LEVEL, depth: 1.6});
    ctx.waters.push({id: "harbour", kind: "harbour", poly: corners(HARBOUR_BASIN), level: 0, depth: 3.5});
    ctx.waters.push({id: "farm_pond", kind: "farm_pond", poly: ellipse(S(161), S(-144), 5.5, 4, 24, 0.3), level: 0, depth: 1.1});

    // MARK: The market square and the civic buildings (kept clear of everything else).
    const square = spreadArea(box(-36, 12, 38, 25, 0.02));
    ctx.keepOut.push(square);
    ctx.greens.push({id: "square", kind: "verge", poly: corners(square)});
    ctx.waters.push({id: "fountain", kind: "fountain", poly: ellipse(square.x, square.z, 2.6, 2.6, 16), level: TOWN_LEVEL + 0.55, depth: 0.5});
    addBuilding(ctx, {id: "town_hall", kind: "hall", at: spreadThing(box(-36, -8, 20, 12, Math.PI + 0.02)), floors: 2, eaves: 8, roof: "hip", households: 0, top: 13, tall: {x: S(-36), z: S(-8), y: 16}});
    // The church: the nave east–west, the tower at the west end by the canal. The footprint holds the tower too (its
    // front, local +z, is the west end): the tower used to be drawn 3.6 m past the footprint's other end, on Park
    // Road (the owner, 2026-11-17: "fix the church, it's rendering on the road"). The belfry stays at `tall`.
    addBuilding(ctx, {id: "church", kind: "church", at: spreadThing(box(30.5, -20, 11, CHURCH.nave + CHURCH.tower, Math.PI / 2 + 0.05)), floors: 1, eaves: 9, roof: "gable", households: 0, top: 15, tall: {x: S(30.5) - 11.5, z: S(-20) - 0.6, y: 31}});
    const churchyard: Poly = spreadPoly([{x: 13, z: -34}, {x: 46, z: -38}, {x: 46, z: 14}, {x: 14, z: 16}]);
    ctx.greens.push({id: "churchyard", kind: "churchyard", poly: churchyard});
    ctx.keepOut.push(spreadArea(box(30, -11, 32, 48)));
    for (let i = 0; i < 10; i++) {
        const r = rng(hashText(`churchyard-${i}`));
        const x = 16 + r() * 28;
        const z = -32 + r() * 44;
        if (Math.abs(z + 20) < 8 && x > 13) continue;
        // (Off Church Walk: a yew stood on the path.)
        if (polylineWithin(street("church_walk").line, S(x), S(z), 3)) continue;
        ctx.trees.push({x: S(x), z: S(z), kind: i % 3 === 0 ? "yew" : i % 3 === 1 ? "lime" : "oak", scale: 0.9 + r() * 0.5, seed: hashText(`churchyard-${i}`)});
    }
    // The mill on the canal by the millpond (its chimney: the town's other tall perch).
    addBuilding(ctx, {id: "mill", kind: "mill", at: spreadThing(box(17, -64, 20, 12, -Math.PI / 2)), floors: 4, eaves: 12, roof: "gable", households: 0, top: 16, tall: {x: S(17), z: S(-64) - 12, y: 30}});
    // The harbour: the office, the fish shed, the lighthouse on the breakwater, the lock keeper's house.
    addBuilding(ctx, {id: "harbour_office", kind: "harbour_office", at: TOWN_V3 ? box(S(-30) + 1, S(116), 9, 7, Math.PI / 2) : box(-30, 116, 9, 7, Math.PI / 2), floors: 2, eaves: 6, roof: "hip", households: 0, top: 9});
    addBuilding(ctx, {id: "fish_shed", kind: "fish_shed", at: spreadThing(box(62, 128, 18, 9, -Math.PI / 2)), floors: 1, eaves: 4.5, roof: "gable", households: 0, top: 7});
    addBuilding(ctx, {id: "lighthouse", kind: "lighthouse", at: spreadThing(box(36, 166, 5, 5)), floors: 5, eaves: 16, roof: "none", households: 0, top: 19, tall: {x: S(36), z: S(166), y: 18}});
    addBuilding(ctx, {id: "lock_house", kind: "lock_house", at: spreadThing(box(28, 96, 5.8, 5.4, Math.PI / 2)), floors: 2, eaves: 5.4, roof: "gable", households: 0, top: 8});

    // MARK: Homes east of Park Road: two columns of blocks between the straight streets, four rows.
    const colA = {x0: 57, x1: 113};
    const colB = {x0: 123, x1: 179};
    const rowsEast = [
        {z0: -105.5, z1: -59.5, north: "country_lane", south: "mill_lane_east"},
        {z0: -49.5, z1: -6, north: "mill_lane_east", south: "high_street_east"},
        {z0: 4, z1: 46.25, north: "high_street_east", south: "harbour_road_east"},
        {z0: 56.25, z1: 99, north: "harbour_road_east", south: "bay_road"}
    ];
    const blockOf = (col: {x0: number; x1: number}, row: {z0: number; z1: number}) => spreadArea(box((col.x0 + col.x1) / 2, (row.z0 + row.z1) / 2, col.x1 - col.x0, row.z1 - row.z0));
    for (let r = 0; r < rowsEast.length; r++) {
        const row = rowsEast[r];
        for (let c = 0; c < 2; c++) {
            const col = c ? colB : colA;
            const id = `e${r + 1}${c ? "b" : "a"}`;
            const block = blockOf(col, row);
            if (r === 3 && c === 1) {
                flatsCourt(ctx, id, block, ["harbour_road_east", "harbour_road_east", "east_road", "bay_road", "bay_road", "east_road"], ["nn", "nn", "w", "ss", "ss", "e"]);
            } else if (r === 2 && c === 1) {
                terraceRow(ctx, id, block, -1, row.north, 2);
                terraceRow(ctx, id, block, 1, row.south, 2);
            } else {
                houseRow(ctx, id, block, -1, row.north, 6);
                houseRow(ctx, id, block, 1, row.south, 6);
            }
        }
    }

    // MARK: The old town: shops along the high street and Mill Lane, terraces back to back, flats round courtyards.
    const shopItems = (prefix: string, n: number): AlongItem[] => Array.from({length: n}, (_, i) => {
        const r = rng(hashText(`${prefix}-${i}`));
        return {key: `${prefix}-${i}`, w: 6 + Math.floor(r() * 4), d: 10 + Math.floor(r() * 3), setback: 0.1, gap: 0, optional: true};
    });
    const shops = (id: string, side: 1 | -1, from: number, to: number) => {
        for (const {item, at} of alongStreet(ctx, street(id), side, from, to, shopItems(`${id}${side}`, 30))) {
            const r = rng(hashText(item.key));
            const floors = r() < 0.5 ? 3 : 2;
            const kind: BuildingKind = r() < 0.1 ? "pub" : "shop";
            addBuilding(ctx, {id: `shop-${item.key}`, kind, at, floors, eaves: floors * 3.1 + 0.4, roof: "gable", households: 0, top: floors * 3.1 + 3});
        }
    };
    shops("high_street", -1, 114, 200);
    shops("mill_lane", 1, 6, 120);
    shops("mill_lane", -1, 70, 120);

    // Homes along streets: `t` a terrace of four, `f` a block of eight flats with its garden behind.
    const homesAlong = (id: string, side: 1 | -1, from: number, to: number, kinds: string, yard = 8.5) => {
        const items: AlongItem[] = kinds.split("").map((k, i) => (k === "t" ? {key: `${id}${side}-t${i}`, w: TERRACE_HOME.w * 4 + 0.6, d: TERRACE_HOME.d + yard, setback: 0.4, gap: spreadGap(TERRACE_HOME.w * 4 + 0.6, 1.6, MIN_APART.homes)} : {key: `${id}${side}-f${i}`, w: FLATS.w + 1, d: FLATS.d + 9, setback: 1.2, gap: spreadGap(FLATS.w + 1, 2.4, MIN_APART.homes)}));
        for (const {item, at} of alongStreet(ctx, street(id), side, from, to, items, TOWN_V3 ? {apart: MIN_APART.homes} : {})) {
            if (item.key.includes("-t")) terraceParcel(ctx, item.key, at, id);
            else flatsParcel(ctx, item.key, at, id);
        }
    };
    // Back-to-back terraces between the high street and Harbour Road, west of the canal.
    terraceRow(ctx, "ot1", spreadArea(box(-39.5, 57.5, 66, 42, 0.02)), -1, "high_street", 3);
    terraceRow(ctx, "ot1", spreadArea(box(-39.5, 57.5, 66, 42, 0.02)), 1, "harbour_road", 3);
    // The south-west: flats round courtyards either side of Sea View, homes along Harbour Road, West Street and Sea View.
    flatsCourt(ctx, "sw1", spreadArea(box(-151.5, 59, 41, 40)), ["high_street", "sea_view", "harbour_road", "high_street"], ["n", "e", "s", "w"]);
    flatsCourt(ctx, "sw2", spreadArea(box(-102, 58.5, 40, 40)), ["high_street", "west_street", "harbour_road", "sea_view"], ["n", "e", "s", "w"]);
    homesAlong("harbour_road", 1, 0, 92, "tt");
    flatsCourt(ctx, "sh1", spreadArea(box(-55, 112, 36, 40, 0.03)), ["harbour_road", "west_street", "harbour_road", "harbour_road"], ["n", "w", "s", "e"]);
    homesAlong("west_street", 1, 58, 125, "t");
    homesAlong("sea_view", -1, 58, 125, "t");
    homesAlong("sea_view", 1, 58, 100, "t");
    // Terraces facing the market square from the west (Market Walk), and up Park Road by the mill.
    homesAlong("square_walk", -1, 1, 54, "tt");
    // Along the high street west of the old town, backing onto the zoo's savanna (shallower yards).
    homesAlong("high_street", -1, 2, 84, "ttt", 6.8);
    homesAlong("park_road", 1, 4, 64, TOWN_V3 ? "t" : "tt");
    // East of the canal: flats by the church and along the seafront on Bay Road.
    flatsCourt(ctx, "os1", spreadArea(box(30, 58, 34, 40, -0.02)), ["high_street", "park_road", "harbour_road", "park_road"], ["n", "e", "s", "w"]);
    homesAlong("bay_road", 1, 2, 150, "fff");

    // MARK: The town park and the millpond, allotments, a small wood and a wild corner.
    const park: Poly = spreadPoly([{x: -50, z: -108}, {x: -4, z: -110}, {x: 6, z: -108}, {x: 8, z: -48}, {x: -20, z: -46}, {x: -50, z: -46}]);
    ctx.greens.push({id: "park", kind: "park", poly: park});
    for (let i = 0; i < 30; i++) {
        const r = rng(hashText(`park-${i}`));
        const a = r() * Math.PI * 2;
        const rr = 1.3 + r() * 0.8;
        const x = MILLPOND.x + Math.cos(a) * MILLPOND.rx * rr;
        const z = MILLPOND.z + Math.sin(a) * MILLPOND.rz * rr * 1.7;
        if (x < S(-46) || x > 0 || z < S(-104) || z > S(-52)) continue;
        ctx.trees.push({x, z, kind: i % 5 === 0 ? "willow" : i % 5 === 1 ? "plane" : i % 5 === 2 ? "oak" : i % 5 === 3 ? "lime" : "birch", scale: 0.9 + r() * 0.5, seed: hashText(`park-${i}`)});
    }
    ctx.greens.push({id: "allotments", kind: "allotments", poly: corners(spreadArea(box(17, -97, 16, 20)))});
    ctx.greens.push({id: "wild_corner", kind: "wild_corner", poly: corners(spreadArea(box(-44, -96, 22, 14, 0.1)))});
    ctx.greens.push({id: "beach", kind: "beach", poly: spreadPoly([{x: 58, z: 132}, {x: 120, z: 132}, {x: 186, z: 120}, {x: 190, z: 160}, {x: 58, z: 160}])});
    // (WORLD-TOWN, v3: the wood 18 m west, on the zoo lobe's ground, for West Road beside it.)
    const woodShift = TOWN_V3 ? -18 : 0;
    ctx.greens.push({id: "wood", kind: "wood", poly: spreadPoly([{x: -198 + woodShift, z: 22}, {x: -176 + woodShift, z: 22}, {x: -174 + woodShift, z: 84}, {x: -194 + woodShift, z: 84}])});
    for (let i = 0; i < 18; i++) {
        const r = rng(hashText(`wood-${i}`));
        const x = S(-192 + woodShift + r() * 14);
        const z = S(24 + r() * 56);
        if (inland(x, z) < 5) continue;
        ctx.trees.push({x, z, kind: i % 4 === 0 ? "pine" : i % 4 === 1 ? "birch" : "oak", scale: 0.85 + r() * 0.5, seed: hashText(`wood-${i}`)});
    }

    // MARK: Moorings: boats at the quay and along the canal (who is in on a day: people.ts).
    for (let i = 0; i < 8; i++) {
        const r = rng(hashText(`mooring-h${i}`));
        const east = i % 2 === 1;
        ctx.moorings.push({x: east ? S(49) - 2.5 : S(-17) + 2.5, z: S(112 + Math.floor(i / 2) * 10), turn: (r() - 0.5) * 0.08, length: 6 + r() * 4, harbour: true, seed: hashText(`mooring-h${i}`)});
    }
    // p4 (townfix): never moored under a bridge (four of six were: their cabins and poles stood through the deck).
    const bridged = TOWN_STREETS.filter((s) => s.kind === "high" || s.kind === "road" || s.kind === "path");
    const underBridge = (along: number, length: number) => {
        for (let t = -length / 2 - 1; t <= length / 2 + 1; t += 0.5) {
            const p = polylineAt(CANAL, along + t).point;
            if (bridged.some((s) => polylineWithin(s.line, p.x, p.z, s.width / 2 + s.pavement + 1.2))) return true;
        }
        return false;
    };
    const canalLength = polylineLength(CANAL);
    for (let i = 0; i < 6; i++) {
        const length = 12 + (i % 3) * 3;
        // The nearest clear berth to its own: off the bridges, in the canal short of the lock.
        let along = 30 + i * 24;
        for (let k = 0; k < 60; k++) {
            const tryAt = 30 + i * 24 + (k % 2 ? -1 : 1) * Math.ceil(k / 2);
            if (tryAt - length / 2 < 4 || tryAt + length / 2 > canalLength - 14) continue;
            if (!underBridge(tryAt, length)) {
                along = tryAt;
                break;
            }
        }
        const {point, dir} = polylineAt(CANAL, along);
        const side = i % 2 ? 1 : -1;
        const nx = -dir.z * side;
        const nz = dir.x * side;
        ctx.moorings.push({x: point.x + nx * (CANAL_WIDTH / 2 - 1.3), z: point.z + nz * (CANAL_WIDTH / 2 - 1.3), turn: Math.atan2(dir.x, dir.z), length: 12 + (i % 3) * 3, harbour: false, seed: hashText(`mooring-c${i}`)});
    }

    // MARK: The farmland: ten farms in two rows (along the country lane, along the farm road), fields and an orchard.
    const farmAlong = (id: string, side: 1 | -1, from: number, keys: string[]) => {
        // (v3: 15 m+ of field between neighbours, at the lane's bends too: `farmFields`.)
        const items: AlongItem[] = keys.map((key) => (key.startsWith("farmstead") ? {key, w: 40, d: 30, setback: 0.6, gap: TOWN_V3 ? MIN_APART.farms : 5} : {key, w: 25, d: 25, setback: 0.6, gap: TOWN_V3 ? MIN_APART.farms : 5}));
        const placed = alongStreet(ctx, street(id), side, from, 400, items, {coastMargin: 6, ...(TOWN_V3 ? {farmsApart: MIN_APART.farms} : {})});
        for (const {item, at} of placed) addFarm(ctx, item.key, at);
        if (TOWN_V3) farmFields(ctx, placed.map((p) => p.at));
    };
    farmAlong("country_lane", -1, 1, ["farmstead-0", "smallholding-0", "smallholding-1", "smallholding-2", "smallholding-3", "smallholding-7"]);
    farmAlong("farm_road", -1, 2, ["smallholding-4", "smallholding-5", "farmstead-1", "smallholding-6"]);
    // Fields: north of the farm road, and the north-east between the lane and the coast; an orchard among them.
    const crops = ["cereal", "pasture", "maize", "cabbage", "cereal", "tilled", "pasture", "sprouts"];
    let fieldIndex = 0;
    const field = (b: Box, crop?: string) => {
        const ok = corners(b).every((p) => inland(p.x, p.z) > 4) && boxClear(ctx, b, {coastMargin: 4});
        if (!ok) {
            ctx.misses.push(`field ${crop ?? ""} at ${b.x},${b.z} (${PLAN_DEBUG.why ?? "coast"})`);
            return;
        }
        const i = fieldIndex++;
        const kind: GreenKind = crop === "orchard" ? "orchard" : "field";
        ctx.greens.push({id: `field-${i}`, kind, poly: corners(b), crop: crop ?? crops[i % crops.length]});
        ctx.keepOut.push(b);
        const p = corners(b);
        ctx.hedges.push({id: `field-${i}-hedge`, line: [p[0], p[1], p[2], p[3], p[0]], height: 1.6, kind: "hedge"});
        if (kind === "orchard") {
            // Fruit trees in rows about 4.5 m apart.
            const columns = Math.max(2, Math.floor((b.w - 2) / 4.5) + 1);
            const rows = Math.max(2, Math.floor((b.d - 2) / 4.5) + 1);
            for (let k = 0; k < columns * rows; k++) {
                const t = local(b, -b.w / 2 + 2 + (k % columns) * ((b.w - 4) / (columns - 1)), -b.d / 2 + 2 + Math.floor(k / columns) * ((b.d - 4) / (rows - 1)));
                ctx.trees.push({x: t.x, z: t.z, kind: "apple", scale: 0.7, seed: hashText(`orchard-${k}`)});
            }
        }
    };
    // The north-east corner between the farm track, the lane and the coast: two fields and the orchard.
    field(spreadArea(box(160.5, -124, 15, 17, 0.02)), "pasture");
    field(spreadArea(box(134, -152, 14, 14, 0.02)), "orchard");

    let zooPaths: Street[];
    let zooFrame: {area: Box; plaza: Box; yard: Box; gates?: Box[]};
    if (TOWN_V3) {
        ({paths: zooPaths, frame: zooFrame} = buildZooV3(ctx));
    } else {
        // MARK: The zoo: rows of enclosures back to back between three paths, the entrance plaza by the park.
        // p2 (town2): the west path runs along the shore, never on the beach or in the sea (the owner: "the path on the
        // coastline on the town island is going into the sea"; it bowed out to 5 m past the waterline): both its edges and
        // every street's end stay 3 m+ inland (`src/lib/ark-town-bins-bikes.test.ts`).
        zooPaths = [
            road("zoo_a", "zoo_path", [[-70, -32], [-120, -32], [-186, -32]], 5, 0, undefined, 0),
            road("zoo_b", "zoo_path", [[-70, -88], [-130, -88], [-182, -88]], 5, 0, undefined, 0),
            road("zoo_c", "zoo_path", [[-70, -144], [-120, -144], [-180, -144]], 5, 0, undefined, 0),
            road("zoo_spine", "zoo_path", [[-66, -26], [-66, -150]], 5, 0, undefined, 0),
            road("zoo_west", "zoo_path", [[-186, -32], [-185.5, -46], [-183, -62], [-182, -88], [-181.5, -112], [-179.5, -130], [-180, -144]], 4, 0, undefined, 2)
        ];
        ctx.streets.push(...zooPaths);
        const rank: Record<string, number> = {};
        const zooRow = (path: string, side: 1 | -1, depth: number, rows: Array<[ZooEnclosureType, number]>, from = 10) => {
            const items: AlongItem[] = rows.flatMap(([type, n]) => Array.from({length: n}, () => {
                const spec = ZOO_TYPES[type];
                const wanted = spec.w * spec.d;
                const w = Math.max(Math.min(wanted / depth, depth * 2.2), spec.form === "house" ? 9 : 11);
                const d = Math.min(depth, wanted / w);
                const k = (rank[type] = (rank[type] ?? -1) + 1);
                // The server's enclosure name: the type and its number from 1 (`voyage_zoo_enclosure_pick`).
                return {key: `${type}-${k + 1}`, w, d, setback: 0.4, gap: spec.form === "house" ? 0.3 : 1.4};
            }));
            for (const {item, at} of alongStreet(ctx, street(path), side, from, 400, items, {coastMargin: 5})) {
                const type = item.key.replace(/-\d+$/, "") as ZooEnclosureType;
                ctx.slots.push({id: item.key, type, rank: Number(item.key.split("-").pop()) - 1, at, path, seed: hashText(item.key)});
            }
        };
        // Walking west, side 1 is north. The launch slots of each type nearest the entrance (rank 0 first).
        zooRow("zoo_a", -1, 40.5, [["savanna_paddocks", 3]], 8);
        zooRow("zoo_a", 1, 24, [["big_cats", 2], ["bears_wolves", 3]], 8);
        zooRow("zoo_b", -1, 23, [["aquarium", 2], ["reptile_house", 3], ["insect_house", 1], ["nocturnal_house", 2]], 8);
        zooRow("zoo_b", 1, 24.5, [["hoofstock_paddocks", 3], ["small_mammals", 1]], 8);
        zooRow("zoo_c", -1, 23.5, [["primate_house", 4], ["penguin_seal_pools", 1], ["small_mammals", 1]], 8);
        zooRow("zoo_c", 1, 20, [["aviaries", 5]], 8);
        // Walking north up the spine, side 1 is east (towards the park), side -1 the 9 m strip before the rows.
        zooRow("zoo_spine", 1, 12, [["childrens_farm", 2], ["small_mammals", 1]], 14);
        zooRow("zoo_spine", -1, 8.5, [["aviaries", 1]], 12);
        // Two spare plots beside the savanna, for an enclosure a type opens past its own slots (the server opens up to 40).
        for (const {item, at} of alongStreet(ctx, street("zoo_a"), -1, 8, 400, [{key: "spare-1", w: 15, d: 24, setback: 0.4, gap: 1.4, optional: true}], {coastMargin: 5})) {
            ctx.spares.push({id: item.key, at, path: "zoo_a", seed: hashText(item.key)});
        }
        // The second on the lawn north of the aviaries, by the coast path.
        for (const candidate of [box(-100, -178, 18, 18), box(-122, -177, 18, 18), box(-90, -176, 16, 16)]) {
            if (ctx.spares.length >= 2) break;
            if (boxClear(ctx, candidate, {coastMargin: 5})) ctx.spares.push({id: `spare-${ctx.spares.length + 1}`, at: candidate, path: "zoo_c", seed: hashText(`spare-${ctx.spares.length + 1}`)});
        }
        if (ctx.spares.length < 2) ctx.misses.push("zoo: spare plots");
        ctx.greens.push({id: "zoo_lawn", kind: "zoo_lawn", poly: [{x: -200, z: -190}, {x: -54, z: -190}, {x: -54, z: 16}, {x: -200, z: 16}]});
        zooFrame = {area: box(-128, -87, 144, 206), plaza: box(-62, -20, 12, 14), yard: box(-184, -10, 16, 12)};
    }

    // p2 (land): the downtown, on its headland past Sea View and West Street.
    const downtown = buildDowntown(ctx);
    // WORLD-TOWN (v3): the terraces the spacing moved (two from the old town's back-to-back rows, one from Park Road), on
    // the headland's streets south of the old town.
    if (TOWN_V3) {
        homesAlong("sea_view_south", 1, 4, 200, "tt");
        homesAlong("west_street_south", -1, 4, 200, "t");
    }

    // p4 (safari): the safari park on the north-west lobe.
    buildSafari(ctx);

    // p5 (rural): the countryside on the east lobe.
    buildRural(ctx);
    // p5 (zoospace): the free-flight dome on its lobe west of the zoo.
    buildDome(ctx);

    plant(ctx);

    // WORLD-TOWN (v3): where streets end that are not junctions, continuations or corners (`network.ts`).
    const destinations: TownDestination[] | null = TOWN_V3
        ? [
              {id: "harbour_mouth_w", what: "the quay's end at the west breakwater", at: box(HARBOUR_ARMS[0][0].x - 3, HARBOUR_ARMS[0][0].z + 1, 9, 6)},
              {id: "harbour_mouth_e", what: "the quay's end at the east breakwater", at: box(HARBOUR_ARMS[1][0].x + 3, HARBOUR_ARMS[1][0].z + 1, 9, 6)},
              {id: "zoo_plaza", what: "the zoo's entrance plaza", at: zooFrame.plaza},
              {id: "zoo_service_gate", what: "the zoo's service gate", at: ZOO_SERVICE_GATE_V3},
              ...(zooFrame.gates ?? []).map((at, k) => ({id: `zoo_gate_${k + 1}`, what: "a zoo gate's plaza", at})),
              {id: "safari_plaza", what: "the safari's plaza", at: SAFARI.plaza},
              {id: "safari_car_park", what: "the safari's car park", at: SAFARI.carPark},
              {id: "market_square", what: "the market square", at: square},
              {id: "churchyard", what: "the churchyard", poly: ctx.greens.find((g) => g.id === "churchyard")!.poly},
              {id: "dome_lobby", what: "the dome's lobby", at: DOME_LOBBY}
          ]
        : null;

    lastMisses = ctx.misses;
    return {
        streets: ctx.streets,
        buildings: ctx.buildings,
        parcels: ctx.parcels,
        greens: ctx.greens,
        waters: ctx.waters,
        farms: ctx.farms,
        zoo: {area: zooFrame.area, slots: ctx.slots, spares: ctx.spares, plaza: zooFrame.plaza, yard: zooFrame.yard, paths: zooPaths.map((p) => p.id), ...(zooFrame.gates ? {gates: zooFrame.gates} : {})},
        hedges: ctx.hedges,
        canal: CANAL,
        bridges: [],
        square,
        trees: ctx.trees,
        treePits: ctx.treePits,
        lock: spreadThing(box(14, 100, 10, 6)),
        moorings: ctx.moorings,
        lamps: [],
        drains: [],
        downtown,
        ...(destinations ? {destinations} : {})
    };
}

/** WORLD-TOWN (v3): Country Lane's west end where it meets the zoo's spine: a paved apron (the keepers' and deliveries' way in; no gate is drawn yet). */
export const ZOO_SERVICE_GATE_V3: Box = spreadThing(box(-62.6, -114.4, 3.4, 6.4));

/**
 * WORLD-TOWN (v3, PLAN §3.2; the grid's lines in `zoo-grid-v3.ts`; the owner's spacing, 2026-12-02): the zoo's plots in
 * five rows, east to west from the spine, each `w` along its path and `d` back from it, sized for its type's residents
 * at a year (`zoo-types.ts`; the plan's table): 12 m and more between plots along a row (MIN_APART.zoo), the aquarium's
 * hall (its two plots side by side, one building) among them. The ids and the order of each type's slots are the
 * server's (`<type>-<n>`, n from 1 nearest the entrance); the spares on their own ground (spare-3 by the west path).
 * `east` is the row's east end (x, the spread frame).
 */
export const ZOO_V3_ROWS: ReadonlyArray<{row: string; path: string; side: "south" | "north"; east: number; plots: ReadonlyArray<{type: ZooEnclosureType | "spare"; w: number; d: number; gap?: number; spare?: number}>}> = [
    {
        row: "R1",
        path: "zoo_a",
        side: "south",
        east: -106.5,
        plots: [
            {type: "aquarium", w: 28, d: 36},
            {type: "aquarium", w: 28, d: 36, gap: 0.4},
            {type: "savanna_paddocks", w: 36, d: 47},
            {type: "savanna_paddocks", w: 36, d: 47},
            {type: "savanna_paddocks", w: 36, d: 47},
            {type: "spare", w: 32, d: 36, spare: 1},
            {type: "spare", w: 22, d: 26, spare: 4}
        ]
    },
    {
        row: "R2",
        path: "zoo_a",
        side: "north",
        east: -95.5,
        plots: [
            {type: "bears_wolves", w: 36, d: 32},
            {type: "bears_wolves", w: 36, d: 32},
            {type: "bears_wolves", w: 36, d: 32},
            // (28 × 32 and the high platform, the plan's; 34 along the path so the raptor and owl flights on them, 4 m
            // apart, are each 5 m wide and more: a night's forage walk fits a 4 m one only by luck.)
            {type: "big_cats", w: 34, d: 32},
            {type: "big_cats", w: 34, d: 32},
            {type: "spare", w: 32, d: 32, spare: 2}
        ]
    },
    {
        row: "R3",
        path: "zoo_b",
        side: "south",
        east: -87,
        plots: [
            {type: "hoofstock_paddocks", w: 36, d: 30},
            {type: "hoofstock_paddocks", w: 36, d: 30},
            // (Its plot holds the walkabout row: the tortoises, the walkabout and three carnivores' pens, 4 m apart.)
            {type: "hoofstock_paddocks", w: 44, d: 30},
            {type: "primate_house", w: 22, d: 28},
            {type: "primate_house", w: 22, d: 28},
            {type: "primate_house", w: 22, d: 28},
            {type: "primate_house", w: 22, d: 28}
        ]
    },
    {
        row: "R4",
        path: "zoo_b",
        side: "north",
        east: -87,
        plots: [
            {type: "reptile_house", w: 16, d: 24},
            {type: "reptile_house", w: 16, d: 24},
            {type: "reptile_house", w: 16, d: 24},
            {type: "penguin_seal_pools", w: 22, d: 26},
            {type: "nocturnal_house", w: 16, d: 20},
            {type: "nocturnal_house", w: 16, d: 20},
            {type: "insect_house", w: 16, d: 18},
            {type: "childrens_farm", w: 30, d: 18},
            {type: "childrens_farm", w: 30, d: 18}
        ]
    },
    {
        row: "R5",
        path: "zoo_c",
        side: "south",
        // (Short of the north gate's plaza at zoo_c's east end.)
        east: -112,
        plots: [...Array.from({length: 6}, () => ({type: "aviaries" as const, w: 16, d: 22})), ...Array.from({length: 3}, () => ({type: "small_mammals" as const, w: 16, d: 16}))]
    }
];

/** WORLD-TOWN (v3): the spare on the west path (its own ground on the zoo lobe's west strip, fronting the path). */
const ZOO_V3_WEST_SPARE = {id: "spare-3", w: 40, d: 22} as const;
/** WORLD-TOWN (v3): the glade in R3 (after its third plot, the walkabout's) widened for the zoo's pond and its lawn. */
const ZOO_V3_POND_GAP = 2;

/**
 * A visitor path that winds: its middle line `z` east to west, bowed `wind` m either way in long slow curves (about
 * 70–110 m from bend to bend), straight for its last 12 m at each end so it meets its junctions square.
 */
function windingPath(id: string, x0: number, x1: number, z: number, wind: number, seed: number): Pt[] {
    const r = rng(seed);
    const length = Math.abs(x1 - x0);
    const waves = [
        {k: (2 * Math.PI) / (150 + r() * 70), p: r() * Math.PI * 2, a: 0.65},
        {k: (2 * Math.PI) / (70 + r() * 30), p: r() * Math.PI * 2, a: 0.35}
    ];
    const out: Pt[] = [];
    const steps = Math.max(8, Math.round(length / 6));
    for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const x = x0 + (x1 - x0) * t;
        const along = length * t;
        // (An envelope: none at the ends, the whole bow from 12 m in.)
        const ease = Math.min(1, along / 12, (length - along) / 12);
        const bow = waves.reduce((sum, w) => sum + w.a * Math.sin(w.k * along + w.p), 0);
        out.push({x, z: z + wind * ease * Math.max(-1, Math.min(1, bow))});
    }
    return out;
}

/** A plot's half extents in x and z once turned by `rot` (its axis-aligned box). */
function turnedHalf(w: number, d: number, rot: number): {hx: number; hz: number} {
    const c = Math.abs(Math.cos(rot));
    const s = Math.abs(Math.sin(rot));
    return {hx: (w / 2) * c + (d / 2) * s, hz: (w / 2) * s + (d / 2) * c};
}

function buildZooV3(ctx: Full): {paths: Street[]; frame: {area: Box; plaza: Box; yard: Box; gates: Box[]}} {
    const Z = ZOO_V3_Z;
    const F = ZOO_V3_FRAME;
    const P = ZOO_V3_PATH;
    const R = Z.rows;
    // The north gate: a plaza at zoo_c's east end, on the car park's west edge (visitors in from the safari's side).
    const carParkWest = SAFARI.carPark.x - SAFARI.carPark.w / 2;
    const northGate = box(carParkWest - 7, Z.zooC, 12, 12, Math.PI / 2);
    // (Every line and plot of the grid is laid out straight, then bowed: `zoo-grid-v3.ts` zooWarp.)
    const bow = (line: Pt[]): Pt[] => line.map((q) => ({x: q.x, z: zooWarp(q.x, q.z)}));
    const bowBox = (b: Box): Box => ({...b, z: zooWarp(b.x, b.z), rot: b.rot + zooWarpTurn(b.x, b.z)});
    const straight = (z: number): Pt[] => Array.from({length: 61}, (_, i) => ({x: F.spine + ((F.west - F.spine) * i) / 60, z}));
    const visitor = (id: string, x0: number, x1: number, z: number, seed: string): Street => ({id, kind: "zoo_path", line: bow(windingPath(id, x0, x1, z, 0, hashText(seed))), width: P.visitor, pavement: 0});
    // zoo_d: the south walk behind the first row, from the west path east, round a bend north at x = spine - 20 to zoo_a.
    const bendX = F.spine - 20;
    const southWalk: Pt[] = [{x: F.west, z: Z.zooD}, ...arcPoints(bendX - 6, Z.zooD - 6, 6, Math.PI / 2, 0, 6), {x: bendX, z: Z.zooA}];
    const paths: Street[] = [
        visitor("zoo_a", F.spine, F.west, Z.zooA, "zoo_a-wind"),
        visitor("zoo_b", F.spine, F.west, Z.zooB, "zoo_b-wind"),
        // (Its east end in the north gate's plaza.)
        visitor("zoo_c", northGate.x, F.west, Z.zooC, "zoo_c-wind"),
        road("zoo_spine", "zoo_path", [[F.spine, Z.zooA], [F.spine, SAFARI.walk[0].z]], P.visitor, 0, undefined, 0),
        // (Past the end paths' middles by their half width: their ends meet it square, its own ends inside theirs.)
        road("zoo_west", "zoo_path", [[F.west, Z.zooC - P.visitor / 2], [F.west, Z.zooD + P.visitor / 2]], 4, 0, undefined, 0),
        {id: "zoo_d", kind: "zoo_path", line: southWalk, width: P.visitor, pavement: 0},
        {id: "zoo_keep_1", kind: "zoo_path", line: bow(straight(Z.keep1)), width: P.keeper, pavement: 0},
        {id: "zoo_keep_2", kind: "zoo_path", line: bow(straight(Z.keep2)), width: P.keeper, pavement: 0}
    ];
    ctx.streets.push(...paths);
    const bands: Record<string, {front: number; back: number}> = {
        R1: {front: R.r1Front, back: R.r1Back},
        R2: {front: R.r2Front, back: R.r2Back},
        R3: {front: R.r3Front, back: R.r3Back},
        R4: {front: R.r4Front, back: R.r4Back},
        R5: {front: R.r5Front, back: R.r5Back}
    };
    const westEnd = F.west + 2 + 4;
    const rank: Record<string, number> = {};
    for (const row of ZOO_V3_ROWS) {
        const band = bands[row.row];
        const sign = row.side === "south" ? 1 : -1;
        const depth = Math.abs(band.back - band.front);
        // Each plot's turn (a few degrees, as its row's depth leaves room) and its setback within the band, by its own
        // seed: no two alike, never a fence out of the band. (`bend`: the bent row's own turn at the plot, its x-extent
        // reckoned with it; a first layout finds where each plot is.)
        const layout = (bend: readonly number[]) => {
            const shapes = row.plots.map((plot, k) => {
                const r = rng(hashText(`${row.row}-${k}-lay`));
                const room = depth - plot.d;
                const most = plot.gap !== undefined && plot.gap < 1 ? 0 : Math.min(0.16, Math.asin(Math.min(1, (room * 0.8) / plot.w)));
                const tilt = (k > 0 && row.plots[k - 1].gap !== undefined && row.plots[k - 1].gap! < 1) || (row.plots[k + 1]?.gap ?? 1) < 1 ? 0 : (r() * 2 - 1) * most * tiltScale;
                const half = turnedHalf(plot.w, plot.d, tilt);
                const across = turnedHalf(plot.w, plot.d, tilt + bend[k]);
                const setback = Math.max(0, depth - 2 * half.hz) * r();
                return {tilt, half: {hx: across.hx, hz: half.hz}, setback};
            });
            // (Plots joined into one building, the aquarium's hall: one setback, the first's.)
            row.plots.forEach((plot, k) => {
                if (k > 0 && plot.gap !== undefined && plot.gap < 1) shapes[k].setback = shapes[k - 1].setback;
            });
            // The gaps: at least 12 m, the row's slack shared out very unevenly (12 m here, 20 there), and some of it
            // before the row's first plot, so no two rows' plots stand in columns. (R3's middle glade the widest: the pond.)
            const span = row.east - westEnd;
            const used = shapes.reduce((sum, sh) => sum + 2 * sh.half.hx, 0);
            const gaps = row.plots.slice(1).map((plot) => plot.gap ?? ZOO_V3_GAP);
            const slack = span - used - gaps.reduce((a, b) => a + b, 0);
            const weights = gaps.map((g, k) => (g < 1 ? 0 : 0.15 + 3 * Math.pow(rng(hashText(`${row.row}-gap-${k}`))(), 3)));
            const pond = row.row === "R3" ? ZOO_V3_POND_GAP : -1;
            const pondShare = pond >= 0 ? Math.min(Math.max(slack, 0), 18) : 0;
            const lead = Math.max(slack - pondShare, 0) * 0.35 * rng(hashText(`${row.row}-lead`))();
            const rest = Math.max(slack - pondShare - lead, 0);
            const sumW = weights.reduce((a, b) => a + b, 0) || 1;
            const xs: number[] = [];
            let x = row.east - lead;
            row.plots.forEach((plot, k) => {
                if (k > 0) x -= gaps[k - 1] + (rest * weights[k - 1]) / sumW + (k - 1 === pond ? pondShare : 0);
                xs.push(x - shapes[k].half.hx);
                x -= 2 * shapes[k].half.hx;
            });
            return {shapes, xs, slack};
        };
        // (A row with no slack (R1) turns its plots less, as far as it must to fit.)
        let tiltScale = 1;
        const fits = (bend: readonly number[]) => {
            for (tiltScale = 1; tiltScale > 0.01; tiltScale *= 0.5) if (layout(bend).slack >= 0) return;
            tiltScale = 0;
        };
        fits(row.plots.map(() => 0));
        const first = layout(row.plots.map(() => 0));
        const bends = first.xs.map((cx, k) => zooWarpTurn(cx, band.front + sign * (first.shapes[k].setback + first.shapes[k].half.hz)));
        fits(bends);
        const {shapes, xs, slack} = layout(bends);
        if (slack < 0) ctx.misses.push(`zoo v3 ${row.row}: ${(-slack).toFixed(1)} m too long`);
        row.plots.forEach((plot, k) => {
            const sh = shapes[k];
            const cz = band.front + sign * (sh.setback + sh.half.hz);
            // (South of its path a plot looks north: turned half round, as `alongStreet` turns them.)
            const at = bowBox(box(xs[k], cz, plot.w, plot.d, (row.side === "south" ? Math.PI : 0) + sh.tilt));
            if (!boxClear(ctx, at, {coastMargin: 5, ignoreStreets: paths.map((p) => p.id)})) ctx.misses.push(`zoo v3 ${row.row}:${plot.type} (${PLAN_DEBUG.why})`);
            if (plot.type === "spare") {
                const id = `spare-${plot.spare}`;
                ctx.spares.push({id, at, path: row.path, seed: hashText(id)});
            } else {
                const n = (rank[plot.type] = (rank[plot.type] ?? 0) + 1);
                const id = `${plot.type}-${n}`;
                ctx.slots.push({id, type: plot.type, rank: n - 1, at, path: row.path, seed: hashText(id)});
            }
        });
    }
    // The west spare: north of zoo_c's west end, fronting it (its front looks south), the first clear place from the
    // west (WORLD-TOWN: off the west strip, so the perimeter path there follows the coast). 12 m and more from the
    // safari's habitats and clear of its loop (built after the zoo).
    let spareAt: Box | null = null;
    {
        const s = ZOO_V3_WEST_SPARE;
        // (Square to the path, or a quarter turned where the coast and the safari leave a narrower strip.)
        const tries: Box[] = [];
        for (const [w, d, rot] of [[s.w, s.d, 0], [s.d, s.w, Math.PI / 2]] as const) {
            for (let x = F.west + 6 + w / 2; x < F.west + 120; x += 3) tries.push(box(x, Z.zooC - P.visitor / 2 - P.verge - d / 2, s.w, s.d, rot));
        }
        for (const t of tries) {
            if (spareAt) break;
            const c = bowBox(t);
            const safari = SAFARI_AREAS.some((a) => corners(c).some((q) => inBox(a.at, q.x, q.z, 12)) || corners(a.at).some((q) => inBox(c, q.x, q.z, 12)));
            if (safari || SAFARI_LOOP.some((q) => inBox(c, q.x, q.z, 6))) continue;
            if (boxClear(ctx, c, {coastMargin: 5, ignoreStreets: paths.map((p) => p.id)})) spareAt = c;
        }
        if (!spareAt) {
            ctx.misses.push(`zoo v3 ${s.id}: no clear place north of zoo_c`);
            spareAt = box(F.west - 2 - P.verge - s.d / 2, (Z.zooA + Z.zooB) / 2, s.w, s.d, -Math.PI / 2);
        }
        ctx.spares.push({id: s.id, at: spareAt, path: "zoo_c", seed: hashText(s.id)});
    }
    // The perimeter path (zoo_west): from zoo_c's west end to the south walk's, 12 m in from the coast where the coast
    // swings in, never east of its straight line (the rows' west ends); the paths' west ends run on to it.
    {
        const z0 = Z.zooC;
        const z1 = Z.zooD;
        const n = Math.max(8, Math.round(Math.abs(z1 - z0) / 4));
        let xs: number[] = [];
        const zs: number[] = [];
        for (let i = 0; i <= n; i++) {
            const z = z0 + ((z1 - z0) * i) / n;
            let x = F.west;
            while (x > F.west - 45 && inland(x - 1, z) > 14) x -= 1;
            xs.push(x);
            zs.push(z);
        }
        for (let pass = 0; pass < 12; pass++) xs = xs.map((x, i) => Math.min(F.west, (xs[Math.max(i - 1, 0)] + x * 2 + xs[Math.min(i + 1, xs.length - 1)]) / 4));
        const line = xs.map((x, i) => ({x, z: zs[i]}));
        const westPath = paths.find((p) => p.id === "zoo_west")!;
        westPath.line = smoothLine(line, 2);
        // (The perimeter's x at a z: its line runs south, each z on it once. `polylineNearest` from a point 30 m west found a bend
        // of the line instead at its south end, where the coast swings it back east, and zoo_d ran 6 m on past it into grass.)
        const westAt = (z: number): number => {
            const l = westPath.line;
            for (let i = 1; i < l.length; i++) {
                if ((z - l[i - 1].z) * (z - l[i].z) <= 0 && l[i].z !== l[i - 1].z) return l[i - 1].x + ((l[i].x - l[i - 1].x) * (z - l[i - 1].z)) / (l[i].z - l[i - 1].z);
            }
            return polylineNearest(l, F.west - 30, z).point.x;
        };
        // (The keepers' paths too: they ended at the straight line the perimeter followed before the coast pulled it west.)
        for (const id of ["zoo_a", "zoo_b", "zoo_c", "zoo_keep_1", "zoo_keep_2"]) {
            const st = paths.find((p) => p.id === id)!;
            const end = st.line[st.line.length - 1];
            st.line = [...st.line, {x: Math.min(end.x, westAt(end.z)) - P.visitor / 2 + 2, z: end.z}];
        }
        const d = paths.find((p) => p.id === "zoo_d")!;
        d.line = [{x: Math.min(d.line[0].x, westAt(d.line[0].z)) - P.visitor / 2 + 2, z: d.line[0].z}, ...d.line];
    }
    // (The spares in their numbers' order: an enclosure past its type's slots takes the lowest free.)
    ctx.spares.sort((a, b) => Number(a.id.slice(6)) - Number(b.id.slice(6)));
    for (const type of ZOO_ENCLOSURE_TYPES) if ((rank[type] ?? 0) !== ZOO_TYPES[type].slots) ctx.misses.push(`zoo v3: ${type} has ${rank[type] ?? 0} of ${ZOO_TYPES[type].slots} slots`);
    const west = F.west - 8;
    const north = Z.north - ZOO_V3_BOW_MARGIN - 3;
    const east = F.spine + 12;
    ctx.greens.push({id: "zoo_lawn", kind: "zoo_lawn", poly: [{x: west, z: north}, {x: east, z: north}, {x: east, z: F.south}, {x: west, z: F.south}]});
    const plots = [...ctx.slots, ...ctx.spares].filter((p) => p.path.startsWith("zoo_"));
    // WORLD-TOWN (the coordinator, 2026-12-02: "the zoo still reads as rows"): curved cross-walks through the glades,
    // each from one visitor path to the next across a pair of rows (along the keepers' path between them for the jog
    // from one row's glade to the other's), so the visitors' ways loop round blocks of plots, not along five lines.
    // Two per pair of rows, one in each half of the zoo, through the glades nearest in line; the first row's to the
    // south walk. 3 m, 3.2 m and more off every fence (every glade is 12 m and more).
    const sideOf = (row: (typeof ZOO_V3_ROWS)[number]) => row.side === "south" ? 1 : -1;
    const pathZ = (id: string) => (id === "zoo_a" ? Z.zooA : id === "zoo_b" ? Z.zooB : id === "zoo_c" ? Z.zooC : Z.zooD);
    const gapsOf = (row: (typeof ZOO_V3_ROWS)[number]) => {
        const mine = plots.filter((p) => p.path === row.path && Math.sign(p.at.z - pathZ(row.path)) === sideOf(row)).sort((a, b) => b.at.x - a.at.x);
        const out: Array<{row: string; k: number; x: number; w: number}> = [];
        for (let k = 0; k + 1 < mine.length; k++) {
            const x1 = Math.min(...corners(mine[k].at).map((q) => q.x));
            const x0 = Math.max(...corners(mine[k + 1].at).map((q) => q.x));
            if (x1 - x0 >= 3 + 2 * 3.2 && !(row.row === "R3" && k === ZOO_V3_POND_GAP)) out.push({row: row.row, k, x: (x0 + x1) / 2, w: x1 - x0});
        }
        return out;
    };
    const rowBy = (id: string) => ZOO_V3_ROWS.find((r) => r.row === id)!;
    const walked = new Set<string>();
    const mid = (F.spine + F.west) / 2;
    let walks = 0;
    for (const [ra, rb, keep] of [
        ["R2", "R3", Z.keep1],
        ["R4", "R5", Z.keep2]
    ] as const) {
        const ga = gapsOf(rowBy(ra));
        const gb = gapsOf(rowBy(rb));
        for (const east of [true, false]) {
            let best: {a: (typeof ga)[number]; b: (typeof gb)[number]} | null = null;
            for (const a of ga) for (const b of gb) if ((a.x > mid) === east && (b.x > mid) === east && (!best || Math.abs(a.x - b.x) < Math.abs(best.a.x - best.b.x))) best = {a, b};
            if (!best) continue;
            const za = pathZ(rowBy(ra).path);
            const zb = pathZ(rowBy(rb).path);
            const fa = bands[ra].front;
            const fb = bands[rb].front;
            // (Into each path on a slant, 7 m along it towards the other glade, rounded: no square T.)
            const lean = best.b.x >= best.a.x ? 1 : -1;
            const line = smoothLine(bow([{x: best.a.x - lean * 7, z: za}, {x: best.a.x, z: fa}, {x: best.a.x, z: (fa + keep) / 2}, {x: best.a.x, z: keep}, {x: best.b.x, z: keep}, {x: best.b.x, z: (keep + fb) / 2}, {x: best.b.x, z: fb}, {x: best.b.x + lean * 7, z: zb}]), 3);
            ctx.streets.push({id: `zoo_walk_${++walks}`, kind: "zoo_path", line, width: 3, pavement: 0});
            walked.add(`${ra}-${best.a.k}`);
            walked.add(`${rb}-${best.b.k}`);
        }
    }
    // (The first row's: from zoo_a south to the south walk, through a glade in each half.)
    for (const east of [true, false]) {
        const g = gapsOf(rowBy("R1")).filter((q) => (q.x > mid) === east).sort((a, b) => b.w - a.w)[0];
        if (!g) continue;
        const lean = east ? 1 : -1;
        ctx.streets.push({id: `zoo_walk_${++walks}`, kind: "zoo_path", line: smoothLine(bow([{x: g.x - lean * 7, z: Z.zooA}, {x: g.x, z: R.r1Front}, {x: g.x, z: R.r1Back}, {x: g.x + lean * 7, z: Z.zooD}]), 3), width: 3, pavement: 0});
        walked.add(`R1-${g.k}`);
    }
    // The planted islands: in each gap along a row, a bed of meadow and shrubs (`plant` sets its shrubs), 2.5 m in
    // from the fences either side and off the verges.
    for (const row of ZOO_V3_ROWS) {
        const band = bands[row.row];
        const mine = plots.filter((p) => p.path === row.path && Math.sign(p.at.z - (row.path === "zoo_a" ? Z.zooA : row.path === "zoo_b" ? Z.zooB : Z.zooC)) === (row.side === "south" ? 1 : -1)).sort((a, b) => b.at.x - a.at.x);
        for (let k = 0; k + 1 < mine.length; k++) {
            const a = corners(mine[k].at);
            const b = corners(mine[k + 1].at);
            const x0 = Math.max(...b.map((p) => p.x)) + 2.5;
            const x1 = Math.min(...a.map((p) => p.x)) - 2.5;
            if (x1 - x0 < 4) continue;
            // (A glade a cross-walk runs through: its verges, no bed.)
            if (walked.has(`${row.row}-${k}`)) continue;
            const z0 = Math.min(band.front, band.back) + 1.5;
            const z1 = Math.max(band.front, band.back) - 1.5;
            if (row.row === "R3" && k === ZOO_V3_POND_GAP) {
                // WORLD-TOWN (the coordinator: "a small lake or pond with a viewing lawn in the middle of the zoo"): the
                // widest glade's pond, its lawn round it to the fences' verges, open to zoo_b.
                const cx = (x0 + x1) / 2;
                const cz = (z0 + z1) / 2;
                const rx = Math.max((x1 - x0) / 2 - 3, 3);
                const rz = Math.max(Math.min((z1 - z0) / 2 - 5, rx * 1.6), 3);
                const turn = zooWarpTurn(cx, cz);
                ctx.waters.push({id: "zoo_pond", kind: "farm_pond", poly: ellipse(cx, zooWarp(cx, cz), rx, rz, 28, turn), level: 0, depth: 1.2});
                ctx.greens.push({id: "zoo_pond_lawn", kind: "park", poly: corners(bowBox(box(cx, cz, x1 - x0, z1 - z0)))});
                continue;
            }
            const id = `zoo-island-${row.row}-${k}`;
            ctx.greens.push({id, kind: "wild_corner", poly: corners(bowBox(box((x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0)))});
        }
    }
    // The entrance plaza at Mill Lane's west end (the lane's destination), the spine and zoo_a out of it; its gate looks east.
    const millEnd = ctx.streets.find((st) => st.id === "mill_lane")!.line[0];
    const plaza = box(millEnd.x - 6.8, Z.zooA, 14, 13.6, Math.PI / 2);
    ctx.keepOut.push(plaza, northGate);
    // The café (the safari lodge's build: a veranda with its tables) between the entrance plaza and the aquarium, facing
    // zoo_a; its picnic lawn south of it, to the gardens' fences.
    const cafe = box(F.spine - 7.5, R.r1Front + 6.5, 10, 6, Math.PI);
    if (!boxClear(ctx, cafe, {coastMargin: 5, ignoreStreets: paths.map((p) => p.id)})) ctx.misses.push(`zoo v3 cafe (${PLAN_DEBUG.why})`);
    addBuilding(ctx, {id: "zoo_cafe", kind: "safari_lodge", at: cafe, floors: 1, eaves: 3.4, roof: "hip", households: 0, top: 7.6});
    ctx.keepOut.push({...cafe, w: cafe.w + 4, d: cafe.d + 8});
    ctx.greens.push({id: "zoo_picnic", kind: "park", poly: corners(box(F.spine - 12, (R.r1Front + 12 + F.south - 3) / 2, 18, F.south - 3 - (R.r1Front + 12)))});
    return {paths, frame: {area: box((west + east) / 2, (north + F.south) / 2, east - west, F.south - north), plaza, yard: ZOO_SERVICE_GATE_V3, gates: [northGate]}};
}

/**
 * p5 (rural): the countryside (`rural.ts`): Rural Lane and its farm tracks, the fields (greens with their crops or
 * grass, their hedges, dry-stone walls, rails, netting or pig wire), the duck pond (a farm pond), the buildings, the
 * orchard's apple trees and hedgerow oaks; each field kept clear of everything else.
 */
function buildRural(ctx: Full) {
    ctx.streets.push({id: "rural_lane", kind: "lane", line: RURAL_LANE, width: RURAL_LANE_WIDTH, pavement: 0, name: "Rural Lane"});
    // WORLD-TOWN (v3): the farm tracks run on west to Shore Road, and the lane on from its south end round the duck
    // pond to Shore Road (its end in line with the lane's).
    for (const t of RURAL_TRACKS) ctx.streets.push({id: t.id, kind: "track", line: TOWN_V3 ? [...t.line, {x: S(191), z: t.line[t.line.length - 1].z}] : t.line, width: 3.2, pavement: 0});
    if (TOWN_V3) ctx.streets.push({id: "rural_lane_south", kind: "lane", line: smoothLine([RURAL_LANE[RURAL_LANE.length - 1], ...spreadPoly([{x: 229.6, z: 73}, {x: 214, z: 81.5}, {x: 191, z: 83}])], 2), width: RURAL_LANE_WIDTH, pavement: 0, name: "Rural Lane"});
    for (const p of RURAL_PENS) {
        const c = corners(p.at);
        const kind: GreenKind = p.ground === "arena" ? "arena" : p.ground === "pig" ? "pig_field" : p.ground === "yard" ? "farmyard" : p.ground === "orchard" ? "orchard" : "field";
        ctx.greens.push({id: p.id, kind, poly: c, ...(kind === "field" || kind === "orchard" ? {crop: p.crop ?? "pasture"} : {})});
        const edge = p.edge === "hedge" ? "hedge" : p.edge;
        ctx.hedges.push({id: `${p.id}-${p.edge === "hedge" ? "hedge" : "edge"}`, line: [c[0], c[1], c[2], c[3], c[0]], height: p.edge === "hedge" ? 1.6 : p.edge === "drystone" ? 1.15 : p.edge === "poultry_net" ? 1.1 : p.edge === "pig_wire" ? 0.75 : 1.3, kind: edge});
        ctx.keepOut.push(p.at);
    }
    ctx.waters.push({id: "rural_pond", kind: "farm_pond", poly: RURAL_POND_POLY, level: 0, depth: 0.9});
    for (const b of RURAL_BUILDINGS) {
        addBuilding(ctx, {id: b.id, kind: b.kind, at: b.at, floors: b.kind === "farmhouse" ? 2 : 1, eaves: b.eaves, roof: b.roof, households: 0, top: b.top, parcel: "rural"});
        ctx.keepOut.push(b.at);
    }
    ruralOrchardTrees().forEach((t, i) => ctx.trees.push({x: t.x, z: t.z, kind: "apple", scale: 0.72, seed: hashText(`rural-orchard-${i}`)}));
    // Hedgerow oaks and ashes along the lane's verges and the fields' outer hedges; a willow by the duck pond.
    const r = rng(hashText("rural-planting"));
    const used = (x: number, z: number, m: number) => RURAL_PENS.some((p) => inBox(p.at, x, z, m)) || RURAL_BUILDINGS.some((b) => inBox(b.at, x, z, m + 1));
    const onWay = (x: number, z: number) => ctx.streets.some((st) => (st.id.startsWith("rural") || st.id === "country_lane") && polylineWithin(st.line, x, z, st.width / 2 + 2.5));
    for (let i = 0; i < 90; i++) {
        const x = S(186 + r() * 106);
        const z = S(-160 + r() * 240);
        if (inland(x, z) < 6 || used(x, z, 1.2) || onWay(x, z)) continue;
        if (ctx.trees.some((t) => Math.hypot(t.x - x, t.z - z) < 7)) continue;
        ctx.trees.push({x, z, kind: r() < 0.6 ? "oak" : r() < 0.5 ? "lime" : "poplar", scale: 0.75 + r() * 0.4, seed: hashText(`rural-tree-${i}`)});
    }
    ctx.trees.push({x: RURAL_POND.x - 8.5, z: RURAL_POND.z - 7, kind: "willow", scale: 0.85, seed: hashText("rural-willow")});
}

/**
 * p5 (zoospace): the free-flight dome (`dome.ts`): its plot as a zoo slot (an aviary of its own capacity), the walk to
 * its lobby from the end of the zoo's middle path, the zoo's lawn carried onto its lobe, and its ground kept clear.
 */
function buildDome(ctx: Full) {
    ctx.streets.push({id: "dome_walk", kind: "zoo_path", line: DOME_WALK, width: 4, pavement: 0});
    ctx.slots.push({id: DOME_ID, type: "aviaries", rank: 0, at: DOME_PLOT, path: "dome_walk", seed: hashText(DOME_ID), annex: "dome", capacity: 200});
    ctx.keepOut.push({...DOME_PLOT, w: DOME.r * 2 + 3, d: DOME.r * 2 + 3}, DOME_LOBBY);
    // (WORLD-TOWN, v3: the lobe south of the zoo, its lawn from the zoo's south walk to the lobe's shore, west of the wood.)
    const lawnEast = TOWN_V3 ? DOME.x + DOME.r + 22 : -196;
    const lawnNorth = TOWN_V3 ? ZOO_V3_FRAME.south : DOME_LOBE.z - DOME_LOBE.b - 4;
    ctx.greens.push({id: "dome_lawn", kind: "zoo_lawn", poly: [{x: DOME_LOBE.x - DOME_LOBE.a - 4, z: lawnNorth}, {x: lawnEast, z: lawnNorth}, {x: lawnEast, z: DOME_LOBE.z + DOME_LOBE.b + 4}, {x: DOME_LOBE.x - DOME_LOBE.a - 4, z: DOME_LOBE.z + DOME_LOBE.b + 4}]});
    // Palms and shrubs on the lobe's lawn round the dome, clear of it, its walk and the shore.
    const r = rng(hashText("dome-planting"));
    for (let i = 0; i < 26; i++) {
        const a = r() * Math.PI * 2;
        const rho = DOME.r + 5 + r() * 14;
        const x = DOME.x + Math.cos(a) * rho;
        const z = DOME.z + Math.sin(a) * rho;
        if (inland(x, z) < 6 || polylineWithin(DOME_WALK, x, z, 6) || inBox(DOME_LOBBY, x, z, 4) || (TOWN_V3 ? z < ZOO_V3_FRAME.south + 3 || x > lawnEast - 2 : x > -190)) continue;
        if (ctx.trees.some((t) => Math.hypot(t.x - x, t.z - z) < 5)) continue;
        const kind: TreeKind = r() < 0.55 ? "palm" : "hedge_shrub";
        ctx.trees.push({x, z, kind, scale: kind === "hedge_shrub" ? 1 : 0.8 + r() * 0.3, seed: hashText(`dome-tree-${i}`)});
    }
}

/**
 * p4 (safari): the safari park (`safari.ts`): its roads (the visitor loop and the gate road, gravel tracks; the zoo's
 * walk; the car park's drive off Farm Road), its habitats as zoo slots, its buildings, and its ground kept clear.
 */
function buildSafari(ctx: Full) {
    // (WORLD-TOWN, v3: the loop's end runs on to the gate road's edge, a junction, not 5 m short of it; to its edge, not
    // its middle (15 cm short of it: the gate road bends there), so the two gravel strips never lie one on the other.)
    const loopEnd = SAFARI_LOOP_STREET[SAFARI_LOOP_STREET.length - 1];
    const meet = polylineNearest(SAFARI_GATE_ROAD, loopEnd.x, loopEnd.z).point;
    const back = Math.hypot(loopEnd.x - meet.x, loopEnd.z - meet.z) || 1;
    const edge = SAFARI_ROAD_WIDTH / 2 + 0.15;
    const loop = TOWN_V3 ? [...SAFARI_LOOP_STREET, {x: meet.x + ((loopEnd.x - meet.x) * edge) / back, z: meet.z + ((loopEnd.z - meet.z) * edge) / back}] : SAFARI_LOOP_STREET;
    ctx.streets.push({id: "safari_loop", kind: "track", line: loop, width: SAFARI_ROAD_WIDTH, pavement: 0, name: "Safari Drive"});
    ctx.streets.push({id: "safari_gate_road", kind: "track", line: SAFARI_GATE_ROAD, width: SAFARI_ROAD_WIDTH, pavement: 0});
    ctx.streets.push({id: "safari_walk", kind: "zoo_path", line: SAFARI.walk, width: 4, pavement: 0});
    ctx.streets.push({id: "safari_drive", kind: "lane", line: SAFARI.drive, width: 5, pavement: 0});
    for (const a of SAFARI_AREAS) {
        ctx.slots.push({id: a.id, type: a.type, rank: 0, at: a.at, path: "safari_loop", seed: hashText(a.id), safari: a.habitat, capacity: a.capacity});
        ctx.keepOut.push(a.at);
    }
    for (const b of [SAFARI.plaza, SAFARI.carPark, SAFARI.depot, SAFARI.hub]) ctx.keepOut.push(b);
    const add = (id: string, kind: BuildingKind, at: Box, floors: number, eaves: number, roof: RoofKind, top: number) => addBuilding(ctx, {id, kind, at, floors, eaves, roof, households: 0, top});
    add("safari_gatehouse", "safari_gate", SAFARI.gatehouse, 1, 3.2, "hip", 6.2);
    SAFARI.kiosks.forEach((k, i) => add(`safari_kiosk_${i + 1}`, "safari_kiosk", k, 1, 2.6, "hip", 3.8));
    add("safari_depot", "safari_depot", SAFARI.depotShed, 1, 4.4, "lean", 5.4);
    add("safari_lodge", "safari_lodge", SAFARI.lodge, 1, 3.6, "hip", 8.4);
    add("safari_toilets", "safari_toilets", SAFARI.toilets, 1, 2.8, "lean", 3.4);
    // Shade trees round the entrance, the car park and the hub; acacias and scrub along the loop's outer verge.
    const r = rng(hashText("safari-planting"));
    const onRoad = (x: number, z: number) => ctx.streets.some((st) => st.id.startsWith("safari") && polylineWithin(st.line, x, z, st.width / 2 + 3.5));
    const inUse = (x: number, z: number) => SAFARI_AREAS.some((a) => inBox(a.at, x, z, 3)) || [SAFARI.plaza, SAFARI.carPark, SAFARI.depot].some((b) => inBox(b, x, z, 1.5)) || ctx.buildings.some((b) => b.id.startsWith("safari") && inBox(b.at, x, z, 3));
    const plantAt = (x: number, z: number, kind: TreeKind, scale: number, id: string) => {
        if (onRoad(x, z) || inUse(x, z) || inland(x, z) < 7) return;
        if (ctx.trees.some((t) => Math.hypot(t.x - x, t.z - z) < 5)) return;
        ctx.trees.push({x, z, kind, scale, seed: hashText(id)});
    };
    for (let i = 0; i < 70; i++) {
        const x = S(-272 + r() * 222);
        const z = S(-284 + r() * 112);
        const near = Math.hypot(x - SAFARI.hub.x, z - SAFARI.hub.z) < 22 || Math.hypot(x - SAFARI.plaza.x, z - SAFARI.plaza.z) < 22;
        const kind: TreeKind = near ? (r() < 0.5 ? "palm" : "acacia") : r() < 0.8 ? "acacia" : "hedge_shrub";
        plantAt(x, z, kind, kind === "hedge_shrub" ? 1 : 0.8 + r() * 0.35, `safari-tree-${i}`);
    }
    addBuilding(ctx, {id: "safari_tower", kind: "safari_tower", at: SAFARI.tower, floors: 1, eaves: SAFARI.towerHeight, roof: "hip", households: 0, top: SAFARI.towerHeight + 3.2, tall: {x: SAFARI.tower.x, z: SAFARI.tower.z, y: SAFARI.towerHeight + 3.2}});
}

/**
 * The downtown (p2 (land), the owner, 2026-11-16: "could do with a couple very tall buildings in the town too and
 * billboards with night lights and an area for a giant christmas tree with fairy lights"): Sea View and West Street run
 * on south onto the headland and meet along Tower Row; between them two office towers (24 and 16 storeys) over a paved
 * plaza with the Christmas tree's place in its middle, a third (12 storeys) across West Street; billboards on two posts
 * at the plaza's corners and on the third tower's roof. Their art is AnimalDex's own (no brands: `render/downtown.ts`).
 */
function buildDowntown(ctx: Full): Downtown {
    ctx.streets.push(
        ...[
            road("sea_view_south", "road", [[-128, 124], [-128, 194]], 6, 1.8, "Sea View", 0),
            road("west_street_south", "road", [[-80, 132], [-80, 194]], 6, 1.8, "West Street", 0),
            road("tower_row", "road", [[-128, 194], [-80, 194]], 6, 1.8, "Tower Row", 0)
        ].map((st) => ({...st, line: spreadPoly(st.line)}))
    );
    const towers: Array<{id: string; at: Box; floors: number}> = [
        {id: "tower-1", at: spreadThing(box(-113.5, 147.5, 17, 17)), floors: 24},
        {id: "tower-2", at: spreadThing(box(-94.5, 145.5, 15, 15)), floors: 16},
        {id: "tower-3", at: spreadThing(box(-61.5, 160, 18, 22)), floors: 12}
    ];
    for (const t of towers) {
        const eaves = t.floors * TOWER_FLOOR;
        // (Its roof's felt at the eaves + 0.75 m, inside the parapet; a peregrine's ledge on the parapet's front corner.)
        const corner = local(t.at, t.at.w / 2 - 0.4, t.at.d / 2 - 0.4);
        addBuilding(ctx, {id: t.id, kind: "tower", at: t.at, floors: t.floors, eaves, roof: "flat", households: 0, top: eaves + 0.75, tall: {x: corner.x, z: corner.z, y: eaves + 0.76}});
        ctx.keepOut.push(box(t.at.x, t.at.z, t.at.w + 3, t.at.d + 3, t.at.rot));
    }
    // The plaza and the towers' forecourts: one paved block between the streets.
    const plaza = spreadArea(box(-104, 175.5, 36, 25));
    ctx.keepOut.push(plaza);
    ctx.greens.push({id: "downtown", kind: "verge", poly: corners(spreadArea(box(-104, 160.5, 38.4, 57)))});
    ctx.greens.push({id: "tower_3_forecourt", kind: "verge", poly: corners(spreadArea(box(-63, 160, 24, 28)))});
    const billboards: Billboard[] = [
        {id: "billboard-plaza-w", x: S(-121), z: S(166), y: 5.2, w: 7.2, h: 3.2, turn: -Math.PI / 2, design: 0},
        {id: "billboard-plaza-s", x: S(-90), z: S(186.5), y: 5.2, w: 7.2, h: 3.2, turn: 0, design: 1},
        {id: "billboard-tower-3", x: S(-61.5) - 5.5, z: S(160), y: 3.2, w: 12, h: 4.4, turn: -Math.PI / 2, design: 2, on: "tower-3"}
    ];
    return {plaza, tree: {x: plaza.x, z: plaza.z}, billboards};
}

/**
 * The planting: trees in the park, the wood, the zoo between its enclosures, along hedgerows, some streets and the
 * coast; more garden trees and front-garden shrubs. Each tree only where it is clear of buildings, streets, water,
 * fields and enclosures (a tree is a nav obstacle: its trunk).
 */
function plant(ctx: Full) {
    const clear = (x: number, z: number, r: number, options: Parameters<typeof boxClear>[2] = {}) => boxClear(ctx, box(x, z, r * 2, r * 2), {coastMargin: 3, streetMargin: 0.6, ...options});
    const add = (x: number, z: number, kind: TreeKind, scale: number, seed: string) => ctx.trees.push({x, z, kind, scale, seed: hashText(seed)});
    // The park round the millpond: a loose scatter of parkland trees.
    const park = ctx.greens.find((g) => g.id === "park");
    if (park) {
        const r = rng(hashText("park-planting"));
        for (let x = -48; x < 6; x += 8) {
            for (let z = -106; z < -48; z += 8) {
                const px = S(x + r() * 6);
                const pz = S(z + r() * 6);
                if (r() > 0.42 || !inPoly(park.poly, px, pz) || !clear(px, pz, 1.5)) continue;
                if (ctx.trees.some((t) => Math.hypot(t.x - px, t.z - pz) < 6)) continue;
                add(px, pz, (["oak", "lime", "plane", "birch", "willow"] as TreeKind[])[Math.floor(r() * 5)], 0.85 + r() * 0.4, `park-p-${x}-${z}`);
            }
        }
    }
    // The wood: dense.
    const wood = ctx.greens.find((g) => g.id === "wood");
    if (wood) {
        const r = rng(hashText("wood-planting"));
        for (let x = -198 + (TOWN_V3 ? -18 : 0); x < -170 + (TOWN_V3 ? -18 : 0); x += 4.5) {
            for (let z = 20; z < 86; z += 4.5) {
                const px = S(x + r() * 3);
                const pz = S(z + r() * 3);
                if (!inPoly(wood.poly, px, pz) || inland(px, pz) < 3 || r() < 0.2) continue;
                if (ctx.trees.some((t) => Math.hypot(t.x - px, t.z - pz) < 3.6)) continue;
                add(px, pz, (["oak", "birch", "pine", "oak", "lime"] as TreeKind[])[Math.floor(r() * 5)], 0.75 + r() * 0.45, `wood-p-${Math.round(x)}-${Math.round(z)}`);
            }
        }
    }
    // The zoo: trees along its paths, between the enclosures, and round its edge.
    const r = rng(hashText("zoo-planting"));
    for (const id of TOWN_V3 ? ["zoo_a", "zoo_b", "zoo_c", "zoo_spine", "zoo_west", "zoo_d"] : ["zoo_a", "zoo_b", "zoo_c", "zoo_spine", "zoo_west"]) {
        const path = ctx.streets.find((s) => s.id === id);
        if (!path) continue;
        const length = polylineLength(path.line);
        for (let a = 4; a < length; a += 7) {
            const {point, dir} = polylineAt(path.line, a);
            for (const side of [-1, 1]) {
                const off = side * (path.width / 2 + 1.6);
                const px = point.x - dir.z * off;
                const pz = point.z + dir.x * off;
                if (TOWN_V3 || r() < 0.45 || !clear(px, pz, 0.9)) continue;
                add(px, pz, (["lime", "birch", "plane", "oak", "pine"] as TreeKind[])[Math.floor(r() * 5)], 0.6 + r() * 0.35, `zoo-p-${id}-${a}-${side}`);
            }
        }
    }
    // WORLD-TOWN (v3, the coordinator: "dense tree and shrub belts along both sides of every path, so they read as
    // garden walks"): every zoo path's verges planted thick, shrubs near the path and trees behind them, with a break
    // where a plot's front looks onto the path (every 30 m or so), so the walks are green corridors.
    if (TOWN_V3) {
        const rb = rng(hashText("zoo-belts"));
        for (const path of ctx.streets.filter((st) => st.kind === "zoo_path" && (st.id.startsWith("zoo_") || st.id === "dome_walk"))) {
            const length = polylineLength(path.line);
            for (let a = 3; a < length - 3; a += 2.6) {
                // (A view gap: 6 m open in every 30.)
                if (a % 30 < 6) continue;
                const {point, dir} = polylineAt(path.line, a);
                for (const side of [-1, 1]) {
                    if (rb() < 0.2) continue;
                    const tree = rb() < 0.35;
                    const off = side * (path.width / 2 + (tree ? 3 + rb() * 1.2 : 1.1 + rb() * 0.8));
                    const px = point.x - dir.z * off + (rb() - 0.5) * 0.8;
                    const pz = point.z + dir.x * off + (rb() - 0.5) * 0.8;
                    if (!clear(px, pz, tree ? 0.9 : 0.5) || ctx.trees.some((t) => Math.hypot(t.x - px, t.z - pz) < (tree ? 3.6 : 1.6))) continue;
                    add(px, pz, tree ? (["lime", "birch", "cherry", "yew", "plane"] as TreeKind[])[Math.floor(rb() * 5)] : "hedge_shrub", tree ? 0.55 + rb() * 0.3 : 0.8 + rb() * 0.4, `zoo-belt-${path.id}-${Math.round(a * 10)}-${side}`);
                }
            }
        }
    }
    const zooX0 = TOWN_V3 ? ZOO_V3_FRAME.west - 8 : -196;
    const zooZ0 = TOWN_V3 ? ZOO_V3_Z.north - ZOO_V3_BOW_MARGIN - 3 : -192;
    const zooZ1 = TOWN_V3 ? ZOO_V3_FRAME.south : 16;
    // WORLD-TOWN (v3, "the zoo still reads as rows"): the zoo's trees in clumps of three to six, one kind and a second
    // in each, in the glades and verges, open lawn between; not an even scatter.
    if (TOWN_V3) {
        const kinds: TreeKind[] = ["oak", "pine", "birch", "lime", "plane"];
        for (let x = zooX0; x < -54; x += 19) {
            for (let z = zooZ0; z < zooZ1; z += 19) {
                if (r() < 0.3) continue;
                const cx = x + r() * 14;
                const cz = z + r() * 14;
                const main = kinds[Math.floor(r() * kinds.length)];
                const other = kinds[Math.floor(r() * kinds.length)];
                const want = 3 + Math.floor(r() * 4);
                let got = 0;
                for (let k = 0; k < want * 3 && got < want; k++) {
                    const a = r() * Math.PI * 2;
                    const d = 1.5 + r() * 5;
                    const px = cx + Math.cos(a) * d;
                    const pz = cz + Math.sin(a) * d;
                    if (!clear(px, pz, 1.2) || ctx.trees.some((t) => Math.hypot(t.x - px, t.z - pz) < 3.4)) continue;
                    add(px, pz, r() < 0.7 ? main : other, 0.65 + r() * 0.45, `zoo-c-${Math.round(x)}-${Math.round(z)}-${k}`);
                    got++;
                }
            }
        }
    }
    for (let x = zooX0; x < (TOWN_V3 ? zooX0 : -54); x += 7) {
        for (let z = zooZ0; z < zooZ1; z += 7) {
            const px = x + r() * 5;
            const pz = z + r() * 5;
            if (r() < 0.5 || !clear(px, pz, 1.4)) continue;
            if (ctx.trees.some((t) => Math.hypot(t.x - px, t.z - pz) < 5)) continue;
            add(px, pz, (["oak", "pine", "birch", "lime"] as TreeKind[])[Math.floor(r() * 4)], 0.7 + r() * 0.4, `zoo-e-${Math.round(x)}-${Math.round(z)}`);
        }
    }
    // Hedgerow trees along the farms' and fields' hedges; trees by the farmhouses.
    for (const h of ctx.hedges) {
        if (h.kind !== "hedge" || !(h.id.startsWith("field") || h.id.startsWith("rural") || h.id.includes("smallholding") || h.id.includes("farmstead"))) continue;
        const length = polylineLength(h.line);
        for (let a = 6; a < length; a += 19) {
            const {point} = polylineAt(h.line, a);
            if (r() < 0.45 || ctx.trees.some((t) => Math.hypot(t.x - point.x, t.z - point.z) < 8)) continue;
            add(point.x, point.z, r() < 0.7 ? "oak" : "lime", 0.8 + r() * 0.35, `hedge-${h.id}-${a}`);
        }
    }
    // The grassy shore: a fringe of pines, oaks and shrubs, where nothing else stands.
    for (let k = 0; k < 360; k++) {
        const theta = (k / 360) * Math.PI * 2;
        const rr = S(150);
        let px = Math.cos(theta) * rr;
        let pz = Math.sin(theta) * rr;
        // Walk in from far out to 9 m inland.
        for (let s = 0; s < 40; s++) {
            if (inland(px, pz) >= 9) break;
            px *= 0.985;
            pz *= 0.985;
        }
        if (r() < 0.62 || (px > S(52) && pz > S(100)) || !clear(px, pz, 1.2, {coastMargin: 5})) continue;
        if (ctx.trees.some((t) => Math.hypot(t.x - px, t.z - pz) < 7)) continue;
        add(px, pz, r() < 0.5 ? "pine" : r() < 0.5 ? "hedge_shrub" : "oak", 0.7 + r() * 0.4, `shore-${k}`);
    }
    // Street trees on the town's wider streets, each in a tree pit in the middle of its slab (ark-world-2, the owner: "a street tree's
    // trunk passes through the pavement": they stood 0.55 m in from the slab's outer edge, trunks 0.9 m across, so the slab, which
    // floats 16 cm over the verge with no edge face, ran through every one of them and the trunk showed under its edge). A pit is a
    // square tray of soil in an edging, laid on the slab (`render/tree-pits.ts`); the tree is planted only where its whole pit lies
    // on a drawn slab (`pavement-overlap.ts`).
    const clip = clipStreets(ctx.streets);
    for (const id of ["high_street_east", "harbour_road_east", "mill_lane_east", "east_road", "park_road", "harbour_road", "high_street"]) {
        const s = ctx.streets.find((q) => q.id === id);
        if (!s) continue;
        const length = polylineLength(s.line);
        // The slab's middle, and the pit's half side: the slab less 0.18 m a side to walk past, at most 0.65.
        const slab = s.pavement - 0.16;
        const half = Math.min(0.65, (slab - 0.36) / 2);
        if (half < 0.5) continue;
        for (let a = 10; a < length - 6; a += 18) {
            const {point, dir} = polylineAt(s.line, a);
            const side = Math.floor(a / 18) % 2 ? 1 : -1;
            const off = side * (s.width / 2 + 0.16 + slab / 2);
            const px = point.x - dir.z * off;
            const pz = point.z + dir.x * off;
            if (ctx.streets.some((o) => o.id !== s.id && polylineWithin(o.line, px, pz, o.width / 2 + o.pavement + 3))) continue;
            if (polylineWithin(CANAL, px, pz, CANAL_WIDTH / 2 + 6)) continue;
            if (ctx.parcels.some((p) => p.drive && inBox(p.drive, px, pz, 1.5))) continue;
            if (ctx.trees.some((t) => Math.hypot(t.x - px, t.z - pz) < 7)) continue;
            const name = `street-${id}-${a}`;
            const pit: TreePit = {x: px, z: pz, heading: Math.atan2(dir.z, dir.x), half, street: id, seed: hashText(name)};
            if (!pitOnSlab(clip, pit)) continue;
            ctx.treePits.push(pit);
            add(px, pz, "lime", 0.62 + r() * 0.15, name);
        }
    }
    // Gardens: more back-garden trees, a shrub or two in the front gardens.
    for (const p of ctx.parcels) {
        const q = rng(p.seed + 7);
        if (p.kind === "house" && p.back && q() < 0.45) {
            const t = local(p.back, (q() - 0.5) * (p.back.w - 3), (q() - 0.5) * (p.back.d - 3));
            if (!ctx.trees.some((u) => Math.hypot(u.x - t.x, u.z - t.z) < 4)) add(t.x, t.z, q() < 0.4 ? "apple" : q() < 0.5 ? "cherry" : "birch", 0.6 + q() * 0.3, `garden-${p.id}`);
        }
        if (p.front && q() < 0.6) {
            const t = local(p.front, (q() < 0.5 ? -1 : 1) * (p.front.w / 2 - 1.1), 0);
            add(t.x, t.z, "hedge_shrub", 0.55 + q() * 0.25, `front-${p.id}`);
        }
    }
}

/**
 * WORLD-TOWN (v3): the fields between neighbouring farms along a lane: each gap (15 m+) a field of its own, hedged, so a
 * farm stands among fields rather than yard to yard.
 */
function farmFields(ctx: Full, farms: Box[]) {
    for (let i = 0; i + 1 < farms.length; i++) {
        const a = farms[i];
        const b = farms[i + 1];
        // In a's frame: the strip between its side and b's nearer side, as deep as the shallower plot.
        const pb = toLocal(a, b.x, b.z);
        const dir = Math.sign(pb.x) || 1;
        const inner = a.w / 2 + 1;
        const outer = Math.abs(pb.x) - b.w / 2 - 1;
        const depth = Math.min(a.d, b.d) - 2;
        if (outer - inner < 6 || Math.abs(pb.z) > 6) continue;
        const id = `farm-field-${ctx.greens.filter((g) => g.id.startsWith("farm-field-")).length}`;
        // (Where the lane bends the two plots' corners close in: the strip 1.5 m narrower each side then.)
        const f = [0, 1.5].map((inset) => sub(a, (dir * (inner + outer)) / 2, pb.z / 2 - 0.5, outer - inner - 2 * inset, depth - inset)).find((b) => boxClear(ctx, b, {coastMargin: 4}));
        if (!f) continue;
        ctx.greens.push({id, kind: "field", poly: corners(f), crop: ["pasture", "cereal", "tilled", "maize"][hashText(id) % 4]});
        ctx.keepOut.push(f);
        const c = corners(f);
        ctx.hedges.push({id: `${id}-hedge`, line: [c[0], c[1], c[2], c[3], c[0]], height: 1.6, kind: "hedge"});
    }
}

/** A farm on a plot placed along a lane: the farmhouse at the front, the barn behind, a coop and run, a paddock and a yard. */
function addFarm(ctx: Full, id: string, at: Box) {
    const kind = id.startsWith("farmstead") ? "farmstead" : "smallholding";
    const r = rng(hashText(id));
    const left = r() < 0.5 ? 1 : -1;
    const buildings: string[] = [];
    const house = sub(at, (kind === "farmstead" ? -12 : -6.5) * left, at.d / 2 - 5.2, kind === "farmstead" ? 10 : 7.5, kind === "farmstead" ? 8 : 7);
    addBuilding(ctx, {id: `${id}-house`, kind: "farmhouse", at: house, floors: 2, eaves: 5.2, roof: "gable", households: 0, top: 8, parcel: id});
    buildings.push(`${id}-house`);
    const barnW = kind === "farmstead" ? 14 : 10;
    const barnD = kind === "farmstead" ? 10 : 7;
    const barn = sub(at, (at.w / 2 - barnW / 2 - 1.5) * left, -at.d / 2 + barnD / 2 + 1.5, barnW, barnD);
    addBuilding(ctx, {id: `${id}-barn`, kind: "barn", at: barn, floors: 1, eaves: kind === "farmstead" ? 5 : 4, roof: "gable", households: 0, top: kind === "farmstead" ? 9 : 7, parcel: id});
    buildings.push(`${id}-barn`);
    if (kind === "farmstead") {
        addBuilding(ctx, {id: `${id}-stable`, kind: "stable", at: sub(at, -8 * left, -at.d / 2 + 4, 12, 5.5), floors: 1, eaves: 3, roof: "lean", households: 0, top: 4.5, parcel: id});
        buildings.push(`${id}-stable`);
    }
    const coop = sub(at, (at.w / 2 - 3) * left, at.d / 2 - 3.2, 2.6, 2);
    addBuilding(ctx, {id: `${id}-coop`, kind: "coop", at: coop, floors: 1, eaves: 1.4, roof: "gable", households: 0, top: 2.1, parcel: id});
    buildings.push(`${id}-coop`);
    const paddock = sub(at, -2 * left, kind === "farmstead" ? -2 : -1.5, at.w * 0.55, at.d * 0.36);
    const yard = sub(at, 2 * left, at.d / 2 - 5.2, at.w * 0.3, 6);
    const run = sub(at, (at.w / 2 - 4) * left, at.d / 2 - 8, 6, 5);
    ctx.farms.push({id, kind, at, buildings, paddock, yard, run, seed: hashText(id)});
    ctx.greens.push({id: `${id}-paddock`, kind: "paddock", poly: corners(paddock)});
    // The farm's crop patch in the back corner opposite the barn (crops by its seed).
    const crops = sub(at, -left * (at.w / 2 - at.w * 0.2 - 1), -at.d / 2 + at.d * 0.1 + 1.2, at.w * 0.4, at.d * 0.2);
    ctx.greens.push({id: `${id}-crops`, kind: "field", poly: corners(crops), crop: ["cabbage", "cereal", "sprouts", "maize", "tilled"][hashText(id) % 5]});
    ctx.greens.push({id: `${id}-yard`, kind: "farmyard", poly: corners(yard)});
    const p = corners(at);
    ctx.hedges.push({id: `${id}-hedge`, line: [p[0], p[1], p[2], p[3], p[0]], height: 1.5, kind: "hedge"});
    const q = corners(paddock);
    ctx.hedges.push({id: `${id}-rails`, line: [q[0], q[1], q[2], q[3], q[0]], height: 1.1, kind: "paddock_rail"});
    const u = corners(run);
    ctx.hedges.push({id: `${id}-run`, line: [u[0], u[1], u[2], u[3], u[0]], height: 1.2, kind: "fence"});
}

/** A block of eight flats on a parcel placed along a street: the block at the front, its garden behind. */
function flatsParcel(ctx: Ctx, pid: string, parcel: Box, street: string) {
    const n = ctx.counts.flats++;
    const r = rng(hashText(pid));
    const at = sub(parcel, 0, parcel.d / 2 - FLATS.d / 2 - 0.6, FLATS.w, FLATS.d);
    const floors = r() < 0.5 ? 4 : 3;
    const bid = `flats-${n}`;
    addBuilding(ctx, {id: bid, kind: "flats", at, floors, eaves: floors * 2.9, roof: r() < 0.6 ? "flat" : "hip", households: 8, top: floors * 2.9 + 1.2, parcel: pid, street});
    const gardenDepth = parcel.d - FLATS.d - 1.2;
    const back = sub(parcel, 0, -parcel.d / 2 + gardenDepth / 2, parcel.w, gardenDepth);
    ctx.parcels.push({id: pid, kind: "flats", at: parcel, front: null, back, building: bid, households: 8, street, drive: null, seed: hashText(pid)});
    ctx.greens.push({id: `${pid}-garden`, kind: "green", poly: corners(back)});
    const p = corners(parcel);
    ctx.hedges.push({id: `${pid}-hedge`, line: [local(parcel, -parcel.w / 2, parcel.d / 2 - FLATS.d - 1.2), p[0], p[1], local(parcel, parcel.w / 2, parcel.d / 2 - FLATS.d - 1.2)], height: 1.4, kind: "hedge"});
}

/** One terrace row on a parcel placed by `alongStreet`: four homes at the front, back yards behind. */
function terraceParcel(ctx: Ctx, pid: string, parcel: Box, street: string) {
    const n = ctx.counts.terrace++;
    const r = rng(hashText(pid));
    const width = TERRACE_HOME.w * 4;
    const frontZ = parcel.d / 2 - TERRACE_HOME.setback * 0.5;
    const row = sub(parcel, 0, frontZ - TERRACE_HOME.d / 2, width, TERRACE_HOME.d);
    const bid = `terrace-${n}`;
    const floors = r() < 0.35 ? 3 : 2;
    const eaves = floors === 3 ? 8.1 : TERRACE_HOME.eaves;
    addBuilding(ctx, {id: bid, kind: "terrace", at: row, floors, eaves, roof: "gable", households: 4, top: eaves + 2.4, parcel: pid, street, shopfront: SHOP_STREETS.has(street)});
    const yardDepth = parcel.d - TERRACE_HOME.d - TERRACE_HOME.setback * 0.5;
    const back = sub(parcel, 0, -parcel.d / 2 + yardDepth / 2, width, yardDepth);
    ctx.parcels.push({id: pid, kind: "terrace_home", at: parcel, front: null, back, building: bid, households: 4, street, drive: null, seed: hashText(pid)});
    for (let k = 0; k <= 4; k++) {
        const x = -width / 2 + k * TERRACE_HOME.w;
        ctx.hedges.push({id: `${pid}-yard${k}`, line: [local(parcel, x, frontZ - TERRACE_HOME.d), local(parcel, x, -parcel.d / 2)], height: 1.8, kind: "wall"});
    }
    ctx.hedges.push({id: `${pid}-back`, line: [local(parcel, -width / 2, -parcel.d / 2), local(parcel, width / 2, -parcel.d / 2)], height: 1.8, kind: "wall"});
}

/** Land area (m²) of the plan's island, sampled at 1 m. */
export function landArea(step = 1): number {
    let count = 0;
    for (let x = -TOWN_HALF; x < TOWN_HALF; x += step) for (let z = -TOWN_HALF; z < TOWN_HALF; z += step) if (coastNorm(x + step / 2, z + step / 2) < 1 && !inBox(HARBOUR_BASIN, x, z)) count++;
    return count * step * step;
}

export {area, boxesOverlap, corners, ellipse, polylineLength, unitOf};
export type {Box, Poly, Pt};
export const ZOO_TYPE_ORDER = ZOO_ENCLOSURE_TYPES.map((type) => ({type, ...ZOO_TYPES[type]}));
