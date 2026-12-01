/**
 * WORLD-LAYOUT (docs/ark/world-layout/PLAN.md §3.6): the v2 wild island's fingerprint. Every value the scene, the
 * engine's atlas script and the control bake read from the v2 world, hashed, so the v3 work can prove v2 is byte for
 * byte what it was. `ark-world-v2-identical.test.ts` compares it against `ark-world-v2-fingerprint.json`, recorded at
 * 7bd25138 before any WORLD-LAYOUT phase 2 edit (`npx tsx scripts/ark-world-v2-fingerprint.mts --write`).
 */

import {createHash} from "node:crypto";
import * as world from "@/ark-scene/world";
import {forestFill, grassTufts, worldDecor} from "@/ark-scene/decor";
import {floorPlacements} from "@/ark-scene/floor-assets";
import {drawnRocks} from "@/ark-scene/map/rocks";
import {allMountainRocks} from "@/ark-scene/rock-layout";
import {allMounds} from "@/ark-scene/mounds";
import {microDecor} from "@/ark-scene/micro-decor";
import {rockAssetFor} from "@/ark-scene/rock-assets";
import {treeAssetFor} from "@/ark-scene/tree-pick";
import {allAttachPoints} from "@/ark-scene/sampler";
import {colliderSetFor} from "@/ark-scene/collide/colliders";
import {sampleWildGround} from "@/ark-scene/islands/wild/ground";
import {wildScenery} from "@/ark-scene/islands/wild/scenery";
import {WILD_GRID, WILD_HALF, WILD_SEGMENTS} from "@/ark-scene/islands/wild/frame";
import {jungleHolds, wildJungle} from "@/ark-scene/islands/wild/jungle";
import {wildZoneSites} from "@/ark-scene/islands/wild/zone-sites";
import {wildCapacities} from "@/ark-scene/islands/wild/sites";
import {bigRanges, whaleCells} from "@/ark-scene/islands/wild/reserves";
import {cliffSkin, fallsBlocks, outflowPath, rimStones} from "@/ark-scene/islands/wild/falls";
import {rillPaths, steamVents} from "@/ark-scene/islands/wild/crater";
import {wildLandBounds, wildReachToward} from "@/ark-scene/islands/wild/index";
import {validateWild} from "@/ark-scene/islands/wild/validate";
import {wildMapSampler} from "@/ark-scene/islands/wild/map-sampler";

const hash = (value: unknown) => createHash("sha1").update(JSON.stringify(value)).digest("hex");

/** Every v2 source, hashed. Call with the world on v2. */
export function v2Fingerprint(): Record<string, string> {
    if (world.arkWorld() !== "v2") throw new Error(`the world is ${world.arkWorld()}, not v2`);
    const ground: number[] = [];
    for (let z = -WILD_HALF; z <= WILD_HALF; z += 3.7) {
        for (let x = -WILD_HALF; x <= WILD_HALF; x += 3.7) {
            const s = sampleWildGround(x, z);
            ground.push(s.height, s.temperature, s.moisture, ...Object.values(s.weights));
        }
    }
    const worldGround: number[] = [];
    for (let z = -WILD_HALF; z <= WILD_HALF; z += 9.1) {
        for (let x = -WILD_HALF; x <= WILD_HALF; x += 9.1) {
            const s = world.sampleGround(x, z);
            worldGround.push(s.height, world.heightAt(x, z), world.riverDistance(x, z));
            worldGround.push(world.zoneAt(s).length);
        }
    }
    const coast: number[] = [];
    for (let i = 0; i < 360; i++) coast.push(world.coastRadius((i / 180) * Math.PI), wildReachToward((i / 180) * Math.PI));
    const map = wildMapSampler();
    const mapCells: unknown[] = [];
    for (let z = -WILD_HALF; z <= WILD_HALF; z += 11.3) {
        for (let x = -WILD_HALF; x <= WILD_HALF; x += 11.3) mapCells.push(map.ground(x, z), map.blocked(x, z, 0.6), map.covered?.(x, z) ?? null, map.walkable?.(x, z, 0.6) ?? null);
    }
    mapCells.push(map.id, map.half, map.anchors(), map.attachPoints());
    const decor = worldDecor();
    const fill = forestFill();
    const height = (x: number, z: number) => world.heightAt(x, z);
    const validation = validateWild();
    return {
        frame: hash({WILD_GRID, WILD_HALF, WILD_SEGMENTS}),
        bindings: hash({
            ZONE_SITES: world.ZONE_SITES, LAKE: world.LAKE, RIVER: world.RIVER, RIVER_UPPER: world.RIVER_UPPER,
            VISITOR_LANDING: world.VISITOR_LANDING, TERRAIN_HALF: world.TERRAIN_HALF, TERRAIN_SEGMENTS: world.TERRAIN_SEGMENTS,
            WORLD_RADIUS: world.WORLD_RADIUS
        }),
        ground: hash(ground),
        worldGround: hash(worldGround),
        coast: hash(coast),
        landBounds: hash(wildLandBounds()),
        map: hash(mapCells),
        zoneSites: hash(wildZoneSites()),
        capacities: hash(wildCapacities()),
        ranges: hash(bigRanges()),
        whales: hash(whaleCells()),
        scenery: hash(wildScenery()),
        jungle: hash(wildJungle()),
        jungleHolds: hash(jungleHolds()),
        falls: hash({skin: cliffSkin(), blocks: fallsBlocks(), outflow: outflowPath(), rim: rimStones()}),
        crater: hash({rills: rillPaths(height), vents: steamVents(height)}),
        validation: hash(validation),
        decor: hash(decor),
        fill: hash(fill),
        grass: hash(grassTufts(22000)),
        micro: hash(microDecor()),
        floor: hash(floorPlacements()),
        rocks: hash(drawnRocks()),
        mountain: hash(allMountainRocks()),
        mounds: hash(allMounds()),
        rockAssets: hash(decor.map((item) => rockAssetFor(item))),
        treeAssets: hash([...decor, ...fill].map((item) => treeAssetFor(item))),
        attach: hash(allAttachPoints()),
        colliders: hash(colliderSetFor(null).list)
    };
}
