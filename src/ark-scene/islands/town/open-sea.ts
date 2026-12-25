/**
 * TOWN-FILM: the wild island's place in a town replay (`film.ts`): open sea. The scene is always built with the wild
 * island (`index.ts` mountArk); here every part of it that a page has worked out ahead (`runtime/prebuild.ts`) is handed
 * over empty, so nothing of it is built, by a worker or on the page, and what asks its ground finds the deep water off
 * its corner (`world-patch.ts`, as outside a wild replay's own patch). Only the replay page's town films call this.
 */

import {primeWildJungle} from "@/ark-scene/islands/wild/jungle";
import {WILD_HALF, WILD_SEGMENTS} from "@/ark-scene/islands/wild/frame";
import {setGroundWorkerUrl} from "@/ark-scene/islands/wild/render/ground-stream";
import type {WildGround} from "@/ark-scene/islands/wild/render/ground";
import {setNavGroundWorkerUrl} from "@/ark-scene/nav-ground";
import {GRASS_BUILD} from "@/ark-scene/runtime/budgets";
import {applyArkPrebuild, arkStartTier, packGrass} from "@/ark-scene/runtime/prebuild";
import {ARK_ZONES, type ArkAnimal} from "@/ark-scene/types";
import {setArkPatch} from "@/ark-scene/world-patch";

/** The sea's floor (m): deeper than any tile drawn close (`streaming/ground-tiles.ts` DEEP_TILE_BELOW). */
const FLOOR = -14;

/** The wild island's square as a flat sea floor under opaque water (the ground's arrays, `terrain.ts` GroundArrays). */
export function seaFloor(): WildGround {
    const size = WILD_SEGMENTS + 1;
    const count = size * size;
    const segment = (WILD_HALF * 2) / WILD_SEGMENTS;
    const positions = new Float32Array(count * 3);
    const normals = new Float32Array(count * 3);
    const uvs = new Float32Array(count * 2);
    const depth = new Uint8Array(count * 4);
    for (let row = 0, i = 0; row < size; row++) {
        for (let column = 0; column < size; column++, i++) {
            positions[i * 3] = column * segment - WILD_HALF;
            positions[i * 3 + 1] = FLOOR;
            positions[i * 3 + 2] = row * segment - WILD_HALF;
            normals[i * 3 + 1] = 1;
            uvs[i * 2] = column / WILD_SEGMENTS;
            uvs[i * 2 + 1] = 1 - row / WILD_SEGMENTS;
            // (The water's depth map: 12 m and deeper.)
            depth[i * 4] = 255;
        }
    }
    return {
        size,
        positions,
        normals,
        uvs,
        // (Its tiles make their own triangles: `ground-tiles.ts` tileArrays.)
        index: new Uint32Array(0),
        colors: new Float32Array(count * 3).fill(0.05),
        layers: new Float32Array(count * 4),
        layers2: new Float32Array(count * 4),
        rock: new Float32Array(count * 3),
        depth,
        freshLevels: new Float32Array(count).fill(Number.NaN),
        freshBed: new Float32Array(count)
    };
}

/** Before the mount: the wild island as open sea. `animals`: the very (empty) list of its animals the mount is given. */
export function primeOpenSea(animals: ArkAnimal[]): void {
    const corner = {x0: -WILD_HALF, z0: WILD_HALF - 52.8, x1: -WILD_HALF + 52.8, z1: WILD_HALF};
    setArkPatch(corner, corner);
    primeWildJungle({trees: [], gaps: []});
    // (No tile of it is ever near enough to be asked for in full, and no one walks it.)
    setGroundWorkerUrl(null);
    setNavGroundWorkerUrl(null);
    applyArkPrebuild(
        {
            decor: [],
            fill: [],
            grass: packGrass([], GRASS_BUILD[arkStartTier()]),
            ground: seaFloor(),
            reef: [],
            floor: [],
            wheat: [],
            mountain: {crags: [], boulders: [], scree: []},
            mounds: [],
            rocks: [],
            trees: {decor: [], fill: []},
            wild: [],
            places: [],
            capacities: ARK_ZONES.map((zone) => [zone, 64])
        },
        animals
    );
}
