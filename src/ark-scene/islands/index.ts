/**
 * The Ark's islands (islands plan §6; decisions 22, 26, 28): the wild island and the town, countryside and zoo
 * island. One island is loaded at a time. This is the switch hook the islands-on-the-web lane builds the crossing on:
 * which islands there are, where they sit in the archipelago frame (used only for the crossing and the silhouette on
 * the horizon), which island an animal lives on, which island the page opens on, and `loadIsland` to build one.
 *
 * Each island keeps its own local coordinates (placement, atlas, player-control wire): the archipelago frame never
 * moves anything on an island.
 */

import type {Group} from "three";
import {arkWildWorld, arkWorld} from "@/ark-scene/world";
import {WILD_ISLAND, wildReachToward} from "@/ark-scene/islands/wild/index";
import {TOWN_V3} from "@/ark-scene/islands/town/layout";

export type ArkIslandId = "wild" | "town";

export type ArkIslandDef = {
    id: ArkIslandId;
    /** Half the island's terrain square (m), in its own frame. */
    half: number;
    /** Part B chunks across (52.8 m each). */
    chunks: number;
    /** Land (ha), measured at 1 m. */
    landHa: number;
    /** Where its origin sits in the world frame (m): the wild island at the origin, the town across the strait (decision 141). */
    archipelago: {x: number; z: number};
    /** The opening view in its own frame (the camera looks north from the southern sea, as on the wild island). */
    home: {target: [number, number, number]; eye: [number, number, number]};
};

/**
 * One world, both islands in it (decisions 141 and 142; the owner: "the second island should be pannable from the first
 * island, they should be visibly next to each other"): the town across a strait of `ARCHIPELAGO_STRAIT` m of sea between
 * the two coasts, along `ARCHIPELAGO_TOWN_ANGLE` (atan2(dz, dx): east-north-east). The distance is each island's reach of
 * land toward the other (`WILD_REACH`, W1's `wildReachToward(angle)` for its bigger island; `TOWN_REACH` back toward
 * the wild island) plus the strait, so a bigger wild island moves the town out with the same strait. Each island keeps
 * its own local frame; the world frame is the wild island's.
 */
export const ARCHIPELAGO_STRAIT = 250;
export const ARCHIPELAGO_TOWN_ANGLE = (-22.5 * Math.PI) / 180;
/** Today's wild island's land toward the town (m, measured at 0.25 m: `scripts/ark-islands-reach.mts`, checked by the tests). */
export const WILD_REACH = 90.25;
/** The town's land back toward the wild island (m, the same way). */
export const TOWN_REACH = 210.25;
const WILD_HALF = 132;
// p4 (safari): 12 chunks of 52.8 m (was 9, 237.6), for the safari park north-west of the zoo (`town/safari.ts`).
// WORLD-TOWN (v3, PLAN §3.2): 14 chunks (369.6), about 21.8 ha of land; its reach back toward the wild island is the
// same 210.25 m. On the v3 world the town still moves out to where the squares touch (townWorldOrigin).
export const TOWN_HALF_M = TOWN_V3 ? 369.6 : 316.8;
const TOWN_CHUNKS_N = TOWN_V3 ? 14 : 12;
const TOWN_LAND_HA = TOWN_V3 ? 21.8 : 18;

/**
 * The wild island's land toward the town in the world in use (P6, docs/ark/wild-island.md §6): today's `WILD_REACH`, or
 * the v2 island's measured reach (`islands/wild/index.ts` wildReachToward, about 190.5 m), so the strait stays 250 m;
 * on v3 its own (WORLD-LAYOUT: the town's origin moves out with the bigger island, the strait the same).
 */
export function wildReachNow(): number {
    return arkWildWorld() ? wildReachToward(ARCHIPELAGO_TOWN_ANGLE) : WILD_REACH;
}

/** The distance along the strait's angle at which two axis-aligned squares (halves a, b) only touch. */
export function squaresTouchAt(a: number, b: number): number {
    return (a + b) / Math.max(Math.abs(Math.cos(ARCHIPELAGO_TOWN_ANGLE)), Math.abs(Math.sin(ARCHIPELAGO_TOWN_ANGLE)));
}

/** The town's local origin in the world frame (the wild island's): reach + strait + reach along the angle. */
export function townWorldOrigin(wildReach = wildReachNow(), townReach = TOWN_REACH, strait = ARCHIPELAGO_STRAIT): {x: number; z: number} {
    let distance = wildReach + strait + townReach;
    // WORLD-LAYOUT v3 (agreed with WORLD-TOWN, 2026-12-02): the two terrain squares at most touch. Where they overlap,
    // the wild island's deep water is drawn over the town's shelf. The town moves out until they only touch: on v3
    // wild + the v3 town (369.6 m) that is 743 m, (686.4, −284.3), and the strait is 283.25 m. v1 and v2 do not move.
    if (arkWorld() === "v3") distance = Math.max(distance, Math.ceil(squaresTouchAt(WILD_ISLAND.half, TOWN_HALF_M)));
    return {x: Math.round(Math.cos(ARCHIPELAGO_TOWN_ANGLE) * distance * 10) / 10, z: Math.round(Math.sin(ARCHIPELAGO_TOWN_ANGLE) * distance * 10) / 10};
}

/** Today's wild island (v1). */
const WILD_V1: ArkIslandDef = {id: "wild", half: WILD_HALF, chunks: 5, landHa: 2.38, archipelago: {x: 0, z: 0}, home: {target: [0, 0, 0], eye: [0, 160, 300]}};
/** The bigger wild island (v2, `islands/wild/index.ts` WILD_ISLAND: 528 m, 10 × 10 chunks, 11.9 ha). */
const WILD_V2: ArkIslandDef = {id: "wild", half: WILD_ISLAND.half, chunks: WILD_ISLAND.chunks, landHa: WILD_ISLAND.landHa, archipelago: {x: 0, z: 0}, home: WILD_ISLAND.home};
/** WORLD-LAYOUT's v3 (PLAN §3.1: 633.6 m, 12 × 12 chunks, about 21 ha); made at first use, the layout on v3 by then. */
let WILD_V3: ArkIslandDef | null = null;
function wildV3Def(): ArkIslandDef {
    return (WILD_V3 ??= {id: "wild", half: WILD_ISLAND.half, chunks: WILD_ISLAND.chunks, landHa: WILD_ISLAND.landHa, archipelago: {x: 0, z: 0}, home: {target: [0, 8, -36], eye: [0, 276, 672]}});
}
const TOWN_HOME: ArkIslandDef["home"] = {target: [10, 0, -10], eye: [40, 190, 430]};
/** The town's record per world (its origin moves out with the bigger wild island). */
const townDefs = new Map<string, ArkIslandDef>();

/**
 * The islands in the world in use (P6, docs/ark/wild-island.md): `wild` is v1's or v2's record and the town's
 * `archipelago` its origin across the strait from that island, both read at use (the world is chosen before the scene
 * builds, after this module may have loaded).
 */
export const ARK_ISLANDS: Record<ArkIslandId, ArkIslandDef> = {
    get wild(): ArkIslandDef {
        const world = arkWorld();
        return world === "v3" ? wildV3Def() : world === "v2" ? WILD_V2 : WILD_V1;
    },
    get town(): ArkIslandDef {
        const world = arkWorld();
        let def = townDefs.get(world);
        if (!def) townDefs.set(world, (def = {id: "town", half: TOWN_HALF_M, chunks: TOWN_CHUNKS_N, landHa: TOWN_LAND_HA, archipelago: townWorldOrigin(), home: TOWN_HOME}));
        return def;
    }
};

/** A point on an island in the archipelago frame (for the crossing's flight path and the horizon silhouette). */
export function toArchipelago(island: ArkIslandId, x: number, z: number): {x: number; z: number} {
    const o = ARK_ISLANDS[island].archipelago;
    return {x: o.x + x, z: o.z + z};
}

/** The bearing (radians, atan2(dz, dx)) from one island to the other, for the crossing's turn. */
export function bearingBetween(from: ArkIslandId, to: ArkIslandId): number {
    const a = ARK_ISLANDS[from].archipelago;
    const b = ARK_ISLANDS[to].archipelago;
    return Math.atan2(b.z - a.z, b.x - a.x);
}

/**
 * Which island an animal lives on: the server's `island` field (migration I1, `voyage_animals.island`), else from
 * its area (`zoo`, `house`, `farm` are the town's), else the wild island (today's snapshot, before the move).
 */
export function islandOfAnimal(animal: {island?: string | null; area?: string | null}): ArkIslandId {
    if (animal.island === "town" || animal.island === "wild") return animal.island;
    if (animal.area === "zoo" || animal.area === "house" || animal.area === "farm") return "town";
    return "wild";
}

/** The island the page opens on (decision 26): the one with most of the viewer's animals; visitors without any: wild. */
export function openingIsland(mine: ReadonlyArray<{island?: string | null; area?: string | null}>): ArkIslandId {
    let town = 0;
    let wild = 0;
    for (const a of mine) {
        if (islandOfAnimal(a) === "town") town++;
        else wild++;
    }
    return town > wild ? "town" : "wild";
}

/** A loaded island, as the scene holds it while it is the one shown. */
export type ArkIslandWorld = {
    id: ArkIslandId;
    root: Group;
    heightAt: (x: number, z: number) => number;
    /** Part B's grid, spans and content for this island; the streamer's answer goes to `setDrawn`. */
    grid: {originX: number; originZ: number; size: number; columns: number; rows: number; segments: number};
    spans: Array<{minY: number; maxY: number}>;
    content: Uint8Array;
    setDrawn: (drawn: ((chunk: number) => boolean) | null) => void;
    /** Every frame, the shared clock's epoch milliseconds (the island's own schedules work from it). */
    update: (epochMs: number) => void;
    setShadows: (on: boolean) => void;
    setTier: (tier: "high" | "medium" | "low") => void;
    /** The town: the open zoo enclosures' names from the snapshot (`voyage_animals.enclosure`); the wild island has none. */
    setZooOpen?: (enclosures: readonly string[]) => void;
    dispose: () => void;
};

/**
 * Builds the town island (the wild island is today's scene, `index.ts`). Imported on demand so the wild island's
 * page does not carry the town's code until a crossing asks for it.
 */
export async function loadIsland(id: "town", options: {tier: "high" | "medium" | "low"; offsetHours?: number; zooOpen?: readonly string[]}): Promise<ArkIslandWorld> {
    const [{buildTownIsland}, {townClockAt}] = await Promise.all([import("@/ark-scene/islands/town/render/index"), import("@/ark-scene/islands/town/people")]);
    const town = buildTownIsland({tier: options.tier, zooOpen: options.zooOpen});
    return {
        id,
        root: town.root,
        heightAt: town.heightAt,
        grid: town.grid,
        spans: town.spans,
        content: town.content,
        setDrawn: town.setDrawn,
        update: (epochMs) => town.update(townClockAt(epochMs, options.offsetHours ?? 0)),
        setShadows: town.setShadows,
        setTier: town.setTier,
        setZooOpen: town.setZooOpen,
        dispose: town.dispose
    };
}
