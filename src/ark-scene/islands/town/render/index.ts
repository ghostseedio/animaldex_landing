/**
 * The town, countryside and zoo island as a three.js group (docs/ark/town-island.md), built for Part B's streaming:
 * every chunk of the 9 × 9 grid is its own group (its ground tile and its merged decal, solid, glass and net meshes),
 * the instanced trees and props keep their chunks, and `setDrawn` takes the streamer's answer for which chunks are
 * drawn. Nothing is placed by the camera: every position is a pure function of the plan and the island clock.
 *
 * `update(clock)` moves what implied people move (once an island minute): lit windows, cars, bins, washing, boats,
 * the market's stalls, the street lamps, the church clock's hands.
 */

import {drawBeeHomes} from "@/ark-scene/bee-homes-draw";
import {townBeeHomes} from "@/ark-scene/islands/town/bee-homes";
import {BackSide, Box3, BufferAttribute, BufferGeometry, Color, DoubleSide, FrontSide, Group, InstancedMesh, LOD, Matrix4, Mesh, MeshStandardMaterial, Uint16BufferAttribute, Uint32BufferAttribute, type Material, type WebGLRenderer} from "three";
import {FarSwitch} from "@/ark-scene/far-switch";
import {FarPieces, orderBySize, type FarPiecesBatch} from "@/ark-scene/islands/town/render/far-pieces";

import {hashText, local, rng} from "@/ark-scene/islands/town/geom";
import {sampleTownGround, TOWN_SURFACES, townHeight, townSurfaceWeightsIn, type TownSurface} from "@/ark-scene/islands/town/ground";
import {CANAL_LEVEL, TOWN_HALF, TOWN_SEGMENTS, townPlan, type TownPlan} from "@/ark-scene/islands/town/plan";
import {TOWN_CHUNK_COUNT, TOWN_GRID, townChunkOf, type TownChunkSpan} from "@/ark-scene/islands/town/chunks";
import {inTownPiece, townPiece} from "@/ark-scene/islands/town/piece";
import {binSpots, launchEnclosures, layoutInPiece, zooLayout} from "@/ark-scene/islands/town/areas";
import {DOME_ID} from "@/ark-scene/islands/town/dome";
import {domeFallsMesh} from "@/ark-scene/islands/town/render/dome-falls";
import {binsOut, boatIn, clockHands, lampsLevel, marketDay, washingOut, type TownClock} from "@/ark-scene/islands/town/people";
import {BuildingDetail, buildBuilding, clockFaces, newBuildingChunk, paneGeometry, paneMaterial, patchBuildingSurfaces, windowState, type BuildingChunk, type WindowRecord} from "@/ark-scene/islands/town/render/buildings";
import {buildScenery, buildZooScenery, type SceneryOut} from "@/ark-scene/islands/town/render/scenery";
import {binGeometry, ChunkedSet, placeMatrix, propMaterial, stallGeometry, treeGeometry, washingGeometry} from "@/ark-scene/islands/town/render/instanced";
import {SafariTrucks} from "@/ark-scene/islands/town/render/safari";
import {loadVehicles, TownVehicles, type TrafficAnimals, type VehicleModel} from "@/ark-scene/islands/town/render/vehicles";
import {lampGlow, lampMapTexture, lightsGeometry, lightsMaterial} from "@/ark-scene/islands/town/render/furniture";
import {christmasSeason, christmasTree} from "@/ark-scene/islands/town/render/downtown";
import {buildTownNear} from "@/ark-scene/islands/town/render/near";
// gfx (WATER): the boats' closed hulls, seated on their water with a bob (`render/boats.ts`).
import {canalBerth, fishingBoatGeometry, floatingMaterial, narrowboatGeometry, NARROWBOAT_LENGTH, NARROWBOAT_LIVERIES} from "@/ark-scene/islands/town/render/boats";
import {buildTownWater, seaDepthMap, type TownWater} from "@/ark-scene/islands/town/render/water";
import {groundHeightMap, TOWN_GROUND} from "@/ark-scene/islands/town/render/surface-detail";
import {Geo, tone} from "@/ark-scene/islands/town/render/kit";
import {TOWN_ASSET_REACH, TownAssets, type TownAssetPlacement} from "@/ark-scene/islands/town/render/assets";
import {zooHabitatPlantings} from "@/ark-scene/islands/town/render/zoo-plantings";
import {townLandmarks} from "@/ark-scene/islands/town/render/landmarks";
import {batchLeafFars, disposeLeafLod, foliageMaterial, leafLods, leafMaterial, townPlantings} from "@/ark-scene/islands/town/render/nature";
import {LEAF_NEAR} from "@/ark-scene/islands/town/render/zoo-leaves";
import {primeTownTrees, townTrees, townZooTrees, type TownTree} from "@/ark-scene/islands/town/trees";
import {townGroundMaterial, townPavingMaterial} from "@/ark-scene/islands/town/render/surfaces";
import {batchedVariant, disposeBatchedVariant, plainCopy, sidedCopy, TownBandParts, TownBatch, townBandOf, townBatchEnabled, type TownBatchPart} from "@/ark-scene/islands/town/render/batches";
import {RockInstances, strataRock} from "@/ark-scene/islands/town/render/rock-instances";
import {townWeather, TOWN_LIGHT} from "@/ark-scene/islands/town/render/materials";
import {buildingProxy, triangleProxy} from "@/ark-scene/islands/town/render/solid-proxies";
import {loadTownTextures} from "@/ark-scene/islands/town/render/textures";
import {setZooPools} from "@/ark-scene/islands/town/render/penguin-pool";
import {gpuPort} from "@/ark-scene/gpu/ports";

/** ARK-SLOW 12-21: the far ground past this many metres from every ground tile, the full one again nearer than the second. */
export const TOWN_GROUND_FAR = 650;
export const TOWN_GROUND_NEAR = 620;

export type TownTier = "high" | "medium" | "low";

/**
 * Per tier: the share of small props drawn, how far the trees' detail reaches (lane GC: every tree is drawn on every
 * tier, as it carries perches and a collider; the tier pulls its levels of detail in instead), shadows. (The render
 * distance is Part B's.)
 */
export const TOWN_TIERS: Record<TownTier, {trees: number; reach: number; props: number; shadows: number; pixelRatio: number; /** The paving's normal maps and close-up grain (lane GA). */ paveNormals: boolean; anisotropy: number}> = {
    high: {trees: 1, reach: TOWN_ASSET_REACH.high, props: 1, shadows: 2048, pixelRatio: 2, paveNormals: true, anisotropy: 8},
    medium: {trees: 1, reach: TOWN_ASSET_REACH.medium, props: 1, shadows: 1024, pixelRatio: 1.5, paveNormals: true, anisotropy: 4},
    low: {trees: 1, reach: TOWN_ASSET_REACH.low, props: 0.5, shadows: 0, pixelRatio: 1, paveNormals: false, anisotropy: 4}
};

/** The close-up detail's share per tier (as the wild island's near detail: 1 / 0.6 / 0.35). */
const NEAR_SHARE: Record<TownTier, number> = {high: 1, medium: 0.6, low: 0.35};

export type TownIsland = {
    root: Group;
    /** Part B: the grid, each chunk's vertical reach, which chunks hold content. */
    grid: typeof TOWN_GRID;
    spans: TownChunkSpan[];
    content: Uint8Array;
    /** Part B's streamer says which chunks are drawn (null: all). */
    setDrawn: (drawn: ((chunk: number) => boolean) | null) => void;
    /**
     * While the town joins (decision 153: shown a few chunks a frame), how many are shown: the chunk layers' batches are
     * let in one a reveal step, so no frame uploads more than one (`render/batches.ts`). All by default.
     */
    setRevealed: (chunks: number) => void;
    /**
     * The open zoo enclosures (the snapshot's `enclosure` names, `areas.ts` enclosuresIn): each drawn on its plot,
     * every other plot landscaped. Rebuilds only the zoo's meshes; call when the set changes.
     */
    setZooOpen: (enclosures: readonly string[]) => void;
    /** The people-implied things and the clocks, on the island clock (call every frame; work happens once a minute). */
    update: (clock: TownClock) => void;
    setShadows: (on: boolean) => void;
    setTier: (tier: TownTier) => void;
    /**
     * The scene's answer for the moving cars (lane GB): the animals near a point at a moment, in the town's frame and on
     * the island clock's seconds (`render/vehicles.ts` TrafficAnimals). Null: no animals (the town's own page).
     */
    setTrafficAnimals: (query: TrafficAnimals | null) => void;
    /** The cars and bicycles (parked, moving, by level). */
    vehicles: TownVehicles;
    heightAt: (x: number, z: number) => number;
    /** Resolves once the library's trees, shrubs and reeds are loaded and drawn (the procedural stand-ins until then). */
    assetsReady: () => Promise<void>;
    /** Resolves once the nearer levels the camera has asked for so far are in (they are read as it comes near). */
    assetsSettled: () => Promise<void>;
    /** A still: the buildings' near detail round the camera built whole now (`BuildingDetail.settle`), not ~2 ms a frame. */
    settleDetail: () => void;
    stats: () => {chunks: number; drawnChunks: number; triangles: number; drawCalls: number; instances: Record<string, number>; windows: number; litWindows: number; zooOpen: number};
    dispose: () => void;
};

// MARK: - Ground colours

const SURFACE_COLOUR: Record<TownSurface, string> = {
    sea: "#b5a37c",
    sand: "#d8c69c",
    shore: "#97a466",
    grass: "#7c9c52",
    lawn: "#6c9a46",
    park: "#71a04a",
    meadow: "#8da858",
    wood: "#56763a",
    field: "#8a9a58",
    orchard: "#7c9e4e",
    paddock: "#86a454",
    farmyard: "#9b8a66",
    zoo: "#76a04c",
    allotment: "#6f8a48",
    churchyard: "#6a9448",
    square: "#a39a8b",
    bank: "#6c8a4c",
    water: "#5a6446",
    // p4 (safari): sun-bleached grass, red-gold sand, wet mud.
    savanna: "#b3a45e",
    desert: "#cfae78",
    mud: "#6b5a40"
};

export type GroundGrid = {
    size: number;
    heights: Float32Array;
    colours: Float32Array;
    /** 8 bytes a vertex: what the ground shows of its texture layers (`ground.ts` townSurfaceWeights). */
    surfaces: Uint8Array;
    /** WORLD-TOWN streaming (a block, `townGroundBlock`): its first column and row in the whole grid, and its columns a row. */
    col0?: number;
    row0?: number;
    columns?: number;
};

/** A block of the town ground's vertices: columns `col0…col1` and rows `row0…row1` of the whole grid, both ends in. */
export type TownGroundRange = {col0: number; col1: number; row0: number; row1: number};

/** The ground's heights and colours at every vertex of the 1.1 m grid (433 × 433). */
export function groundGrid(): GroundGrid {
    const size = TOWN_SEGMENTS + 1;
    const piece = townPiece();
    return piece ? pieceGrid(piece) : {...groundRegion(0, size - 1, 0, size - 1), size};
}

/**
 * TOWN-FILM: the ground outside a replay's piece of the town (`piece.ts`): one vertex in this many each way, drawn so and
 * never close to (the piece reaches past where its camera comes).
 */
export const PIECE_FAR_STRIDE = 4;

/**
 * TOWN-FILM: the whole grid for a piece: the piece's chunks sampled at every vertex, to the bit as the whole grid has them
 * (`townGroundBlock`), the rest at one vertex in `PIECE_FAR_STRIDE` and its heights straight between those, so whoever
 * reads a height (the sea's depth, the walls' feet) finds the land where it is.
 */
function pieceGrid(piece: ReadonlySet<number>): GroundGrid {
    const size = TOWN_SEGMENTS + 1;
    const step = PIECE_FAR_STRIDE;
    const heights = new Float32Array(size * size);
    const colours = new Float32Array(size * size * 3);
    const surfaces = new Uint8Array(size * size * 8);
    const far = groundRegion(0, TOWN_SEGMENTS, 0, TOWN_SEGMENTS, step);
    const n = far.size;
    for (let r = 0; r < n; r++) {
        for (let c = 0; c < n; c++) {
            const from = r * n + c;
            const to = r * step * size + c * step;
            for (let k = 0; k < 3; k++) colours[to * 3 + k] = far.colours[from * 3 + k];
            for (let k = 0; k < 8; k++) surfaces[to * 8 + k] = far.surfaces[from * 8 + k];
            if (r === n - 1 || c === n - 1) {
                heights[to] = far.heights[from];
                // (The grid's last column and row, between their own samples.)
                if (c < n - 1) for (let j = 1; j < step; j++) heights[to + j] = far.heights[from] + ((far.heights[from + 1] - far.heights[from]) * j) / step;
                if (r < n - 1) for (let i = 1; i < step; i++) heights[to + i * size] = far.heights[from] + ((far.heights[from + n] - far.heights[from]) * i) / step;
                continue;
            }
            const [a, b, d, e] = [far.heights[from], far.heights[from + 1], far.heights[from + n], far.heights[from + n + 1]];
            for (let i = 0; i < step; i++) {
                const left = a + ((d - a) * i) / step;
                const right = b + ((e - b) * i) / step;
                for (let j = 0; j < step; j++) heights[to + i * size + j] = left + ((right - left) * j) / step;
            }
        }
    }
    const per = TOWN_GRID.segments;
    for (let row = 0; row < TOWN_GRID.rows; row++) {
        for (let column = 0; column < TOWN_GRID.columns; column++) {
            if (!piece.has(row * TOWN_GRID.columns + column)) continue;
            // (A run of the piece's chunks along the row at once.)
            let last = column;
            while (last + 1 < TOWN_GRID.columns && piece.has(row * TOWN_GRID.columns + last + 1)) last++;
            const block = townGroundBlock({col0: column * per, col1: (last + 1) * per, row0: row * per, row1: (row + 1) * per});
            const across = block.columns!;
            for (let r = 0; r < block.heights.length / across; r++) {
                for (let c = 0; c < across; c++) {
                    const x = block.col0! + c;
                    const z = block.row0! + r;
                    const to = z * size + x;
                    const from = r * across + c;
                    heights[to] = block.heights[from];
                    // (Its border vertex is there for the normals; its colours are its own chunk's.)
                    if (x < column * per || x > (last + 1) * per || z < row * per || z > (row + 1) * per) continue;
                    for (let k = 0; k < 3; k++) colours[to * 3 + k] = block.colours[from * 3 + k];
                    for (let k = 0; k < 8; k++) surfaces[to * 8 + k] = block.surfaces[from * 8 + k];
                }
            }
            column = last;
        }
    }
    return {size, heights, colours, surfaces};
}

/**
 * WORLD-TOWN streaming: one block of the ground on its own, to the bit what `groundGrid` gives its vertices (and so
 * `groundTile` cuts the same tile from it). Its border rule: the block and 1 vertex round it (the normals read one
 * neighbour each way; the surfaces' blur a 3 × 3 box), clamped to the grid's edge as the whole grid's neighbours are.
 * Pure in the plan: a worker can build it.
 */
export function townGroundBlock(range: TownGroundRange): GroundGrid {
    const last = TOWN_SEGMENTS;
    return groundRegion(Math.max(range.col0 - 1, 0), Math.min(range.col1 + 1, last), Math.max(range.row0 - 1, 0), Math.min(range.row1 + 1, last));
}

/** The ground's vertices in columns `c0…c1`, rows `r0…r1` (both ends in), sampled as the whole grid samples them (`every`: one in so many, TOWN-FILM's far ground). */
function groundRegion(c0: number, c1: number, r0: number, r1: number, every = 1): GroundGrid {
    const columns = Math.floor((c1 - c0) / every) + 1;
    const rows = Math.floor((r1 - r0) / every) + 1;
    const step = (TOWN_HALF * 2) / TOWN_SEGMENTS;
    const heights = new Float32Array(columns * rows);
    const colours = new Float32Array(columns * rows * 3);
    const surfaceIndex = new Uint8Array(columns * rows);
    // (Each surface's colour parsed once, not at every vertex: the same numbers.)
    const parsed = new Map<TownSurface, Color>();
    for (let row = r0; row <= r1; row += every) {
        const z = -TOWN_HALF + row * step;
        for (let column = c0; column <= c1; column += every) {
            const x = -TOWN_HALF + column * step;
            const g = sampleTownGround(x, z);
            const i = ((row - r0) / every) * columns + (column - c0) / every;
            heights[i] = g.height;
            let c = parsed.get(g.surface);
            if (!c) parsed.set(g.surface, (c = new Color().set(SURFACE_COLOUR[g.surface])));
            surfaceIndex[i] = Math.max(TOWN_SURFACES.indexOf(g.surface), 0);
            // Mottling, and the sea floor darker with depth. (Lane GA: no per-vertex random shade any more; each
            // vertex's own made a 1.1 m speckle. The textures carry the grain.)
            const n = 0.9 + 0.2 * (Math.sin(x * 0.37 + z * 0.11) * 0.5 + Math.sin(x * 0.07 - z * 0.23) * 0.5) * 0.5;
            const deep = g.height < 0 ? Math.max(0.45, 1 + g.height * 0.05) : 1;
            colours[i * 3] = c.r * n * deep;
            colours[i * 3 + 1] = c.g * n * deep;
            colours[i * 3 + 2] = c.b * n * deep;
        }
    }
    return {size: columns, heights, colours, surfaces: townSurfaceWeightsIn(columns, rows, surfaceIndex), col0: c0, row0: r0, columns};
}

/** One chunk's ground tile: the grid's vertices inside the chunk (shared edges), indexed, with normals from the whole grid. */
export function groundTile(grid: GroundGrid, key: number, stride = 1): BufferGeometry | null {
    // (ARK-SLOW 12-21: `stride` 2 is the far ground, every other vertex of the same grid, a quarter of the triangles;
    // each kept vertex has the very height, normal, colour and surfaces it has in the full tile.)
    const per = TOWN_GRID.segments / stride;
    const col0 = (key % TOWN_GRID.columns) * TOWN_GRID.segments;
    const row0 = Math.floor(key / TOWN_GRID.columns) * TOWN_GRID.segments;
    const n = per + 1;
    const step = (TOWN_HALF * 2) / TOWN_SEGMENTS;
    const positions = new Float32Array(n * n * 3);
    const normals = new Float32Array(n * n * 3);
    const colours = new Float32Array(n * n * 3);
    const surf = new Uint8Array(n * n * 4);
    const surf2 = new Uint8Array(n * n * 4);
    // (The whole grid, or a block of it (`townGroundBlock`): the same vertex by its place in the whole grid.)
    const across = grid.columns ?? grid.size;
    const gc0 = grid.col0 ?? 0;
    const gr0 = grid.row0 ?? 0;
    const at = (row: number, column: number) => (row - gr0) * across + (column - gc0);
    let highest = -Infinity;
    for (let r = 0; r < n; r++) {
        for (let c = 0; c < n; c++) {
            const row = row0 + r * stride;
            const column = col0 + c * stride;
            const i = at(row, column);
            const j = r * n + c;
            const h = grid.heights[i];
            highest = Math.max(highest, h);
            positions[j * 3] = -TOWN_HALF + column * step;
            positions[j * 3 + 1] = h;
            positions[j * 3 + 2] = -TOWN_HALF + row * step;
            const left = grid.heights[at(row, Math.max(column - 1, 0))];
            const right = grid.heights[at(row, Math.min(column + 1, TOWN_SEGMENTS))];
            const up = grid.heights[at(Math.max(row - 1, 0), column)];
            const down = grid.heights[at(Math.min(row + 1, TOWN_SEGMENTS), column)];
            const nx = left - right;
            const nz = up - down;
            const ny = 2 * step;
            const l = Math.hypot(nx, ny, nz);
            normals[j * 3] = nx / l;
            normals[j * 3 + 1] = ny / l;
            normals[j * 3 + 2] = nz / l;
            colours[j * 3] = grid.colours[i * 3];
            colours[j * 3 + 1] = grid.colours[i * 3 + 1];
            colours[j * 3 + 2] = grid.colours[i * 3 + 2];
            for (let k = 0; k < 4; k++) {
                surf[j * 4 + k] = grid.surfaces[i * 8 + k];
                surf2[j * 4 + k] = grid.surfaces[i * 8 + 4 + k];
            }
        }
    }
    // Deep sea only: no tile (the water's own depth colour covers it).
    if (highest < -11) return null;
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(positions, 3));
    geometry.setAttribute("normal", new BufferAttribute(normals, 3));
    geometry.setAttribute("color", new BufferAttribute(colours, 3));
    geometry.setAttribute("aTownSurf", new BufferAttribute(surf, 4, true));
    geometry.setAttribute("aTownSurf2", new BufferAttribute(surf2, 4, true));
    // (Every tile's triangles are the same: their index made once, each tile its own copy. Load-alloc: it was a
    // growing array of numbers a tile, then three's typed copy of it.)
    const index = tileIndex(per);
    geometry.setIndex(index instanceof Uint32Array ? new Uint32BufferAttribute(index, 1) : new Uint16BufferAttribute(index, 1));
    geometry.computeBoundingSphere();
    return geometry;
}

const tileIndices = new Map<number, Uint16Array | Uint32Array>();
/** A ground tile's index (`per` × `per` quads), as three's `setIndex` typed it from an array: 16 bits unless one is 65,535 or more. */
function tileIndex(per: number): Uint16Array | Uint32Array {
    let index = tileIndices.get(per);
    if (index) return index;
    const n = per + 1;
    const out: number[] = [];
    for (let r = 0; r < per; r++) {
        for (let c = 0; c < per; c++) {
            const a = r * n + c;
            const b = a + 1;
            const d = a + n;
            const e = d + 1;
            out.push(a, d, b, b, d, e);
        }
    }
    index = out.some((v) => v >= 65535) ? new Uint32Array(out) : new Uint16Array(out);
    tileIndices.set(per, index);
    return index;
}

// MARK: - Materials

function glassMaterial(): MeshStandardMaterial {
    const material = new MeshStandardMaterial({vertexColors: true, roughness: 0.12, metalness: 0.35});
    material.onBeforeCompile = (shader) => {
        shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nattribute float aLit;\nvarying float vLit;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvLit = aLit;");
        shader.fragmentShader = shader.fragmentShader
            .replace("#include <common>", "#include <common>\nvarying float vLit;")
            .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(1.0, 0.72, 0.4) * vLit * 3.2;\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.8, 0.55), vLit * 0.6);");
    };
    return material;
}

/**
 * The zoo's mesh, netting and clear panels (lane GC, `render/zoo-barriers.ts`; the net channel's `aTag`: 0 welded mesh
 * on a 5 cm grid, 1 an aviary's fine stainless netting on 2.5 cm, 2 clear glass). The wires are drawn at their real
 * thickness in the plane's own coordinates and anti-aliased by their screen size, so close up they are wires and far
 * away the mesh becomes the faint veil of its coverage: what is behind (the birds in an aviary) is seen through it.
 */
function netMaterial(): MeshStandardMaterial {
    const material = new MeshStandardMaterial({vertexColors: true, roughness: 0.55, metalness: 0.35, transparent: true, side: DoubleSide, depthWrite: false});
    material.customProgramCacheKey = () => "town-net-4";
    material.onBeforeCompile = (shader) => {
        shader.vertexShader = shader.vertexShader
            .replace("#include <common>", "#include <common>\nattribute float aTag;\nvarying vec3 vNetWorld;\nvarying vec3 vNetNormal;\nvarying float vNetKind;")
            .replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\nvNetWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvNetNormal = normalize(mat3(modelMatrix) * objectNormal);\nvNetKind = aTag;");
        shader.fragmentShader = shader.fragmentShader
            .replace("#include <common>", "#include <common>\nvarying vec3 vNetWorld;\nvarying vec3 vNetNormal;\nvarying float vNetKind;")
            .replace(
                "#include <alphatest_fragment>",
                `{
    if (vNetKind > 2.5) {
        // ZOO-GRAPHICS pass 2: galvanised stock (hinge-joint) mesh. The tag's fraction is the height up the mesh (m), so
        // the line wires follow the panel as it sags: wires at 7.5 cm + 0.6 cm more each one up (closer at the foot),
        // stays every 15 cm along, 2.5 mm wire shaded round, a wrapped knot at each crossing, white rust here and there.
        vec3 n = normalize(vNetNormal);
        vec3 t = normalize(cross(vec3(0.0, 1.0, 0.0), n) + vec3(1e-5, 0.0, 0.0));
        float y = vNetKind - 3.0;
        float k = (-0.075 + sqrt(0.075 * 0.075 + 0.024 * max(y, 0.0))) / 0.012;
        float dk = abs(k - floor(k + 0.5)) * (0.075 + 0.012 * k);
        float x = dot(vNetWorld, t);
        float dx = abs(fract(x / 0.15 + 0.5) - 0.5) * 0.15;
        float half_ = 0.00125;
        vec2 w = vec2(fwidth(dk), fwidth(dx)) + 1e-5;
        // (A wire under a pixel is drawn a pixel wide at its coverage, so it thins out with distance instead of vanishing.)
        vec2 hw = max(vec2(half_), w * 0.6);
        vec2 keep = vec2(half_) / hw;
        float lineW = (1.0 - smoothstep(hw.x - w.x * 0.5, hw.x + w.x * 0.5, dk)) * keep.x;
        float stayW = (1.0 - smoothstep(hw.y - w.y * 0.5, hw.y + w.y * 0.5, dx)) * keep.y;
        float kr = max(0.004, max(w.x, w.y) * 0.8);
        float knot = (1.0 - smoothstep(kr - max(w.x, w.y) * 0.5, kr + max(w.x, w.y) * 0.5, length(vec2(dk * 1.6, dx)))) * min(1.0, 0.004 / kr);
        float cov = max(max(lineW, stayW), knot);
        float far = smoothstep(4.0, 9.0, max(w.x, w.y) / 0.0025);
        diffuseColor.a = mix(min(1.0, cov * 1.15), 0.1, far);
        // (Round: brighter along each wire's middle, darker at its edges.)
        float across = lineW >= stayW ? dk / hw.x : dx / hw.y;
        float roundW = 1.0 - clamp(across, 0.0, 1.0);
        float rustW = smoothstep(0.75, 0.95, fract(sin(dot(floor(vec2(x * 7.0, y * 9.0)), vec2(12.9898, 78.233))) * 43758.5453));
        diffuseColor.rgb *= mix(1.0, (0.7 + 0.5 * roundW) * mix(1.0, 1.25, rustW * 0.5), 1.0 - far);
    } else if (vNetKind > 1.5) {
        // Clear glass: a faint tint, brighter at a grazing angle.
        float facing = abs(dot(normalize(vNetNormal), normalize(cameraPosition - vNetWorld)));
        diffuseColor.a = mix(0.42, 0.1, facing);
    } else {
        vec3 n = normalize(vNetNormal);
        vec3 t = abs(n.y) > 0.8 ? vec3(1.0, 0.0, 0.0) : normalize(cross(vec3(0.0, 1.0, 0.0), n));
        vec3 b = cross(n, t);
        float cells = vNetKind > 0.5 ? 40.0 : 20.0;
        float thick = vNetKind > 0.5 ? 0.06 : 0.08;
        vec2 uv = vec2(dot(vNetWorld, t), dot(vNetWorld, b)) * cells;
        vec2 d = abs(fract(uv) - 0.5);
        vec2 w = max(fwidth(uv), vec2(1e-4));
        vec2 wire = 1.0 - smoothstep(vec2(thick * 0.5) - w, vec2(thick * 0.5) + w, 0.5 - d);
        float near = max(wire.x, wire.y);
        float cover = 1.0 - (1.0 - thick) * (1.0 - thick);
        // Far away (a wire under a pixel): its coverage, a faint veil.
        float far = smoothstep(0.25, 0.7, max(w.x, w.y));
        diffuseColor.a = mix(near * 0.95, cover * 1.6 + 0.04, far);
        if (vNetKind > 0.5) {
            // p2 (zoo): the aviary netting's support cables, a 3 cm rope grid every 60 cm the netting is laced to: the
            // net reads as a fine grid from the paths and from the default view, not as a pane of glass.
            vec2 cuv = vec2(dot(vNetWorld, t), dot(vNetWorld, b)) / 0.6;
            vec2 cd = abs(fract(cuv) - 0.5);
            vec2 cw = max(fwidth(cuv), vec2(1e-4));
            vec2 cable = 1.0 - smoothstep(vec2(0.025) - cw, vec2(0.025) + cw, 0.5 - cd);
            float cfar = smoothstep(0.3, 0.8, max(cw.x, cw.y));
            diffuseColor.a = max(diffuseColor.a, mix(max(cable.x, cable.y) * 0.9, 0.34, cfar));
        }
    }
}
#include <alphatest_fragment>`
            );
    };
    // (WebGPU: the same in TSL over the kit's colour, "surfaces:net": without it every panel drew solid.)
    return gpuPort("surfaces:net", townWeather(material, {soak: 0, cloud: false}));
}

// MARK: - Building it

/** A chunk with content: its group (its nets and, close up, its buildings' near detail); its layers are in the band batches. */
type ChunkMeshes = {group: Group; meshes: Mesh[]};
type ChunkLayer = "ground" | "decal" | "solid" | "foliage" | "glass" | "panes";

/**
 * The town's heavy, pure part (decision 153: built in the town's prebuild worker, off the page's main thread): the
 * ground's grid, the scenery with every building in its chunk, and the zoo's scenery for the open enclosures.
 */
export type TownBuildData = {grid: GroundGrid; scenery: SceneryOut; perChunk: Map<number, BuildingChunk>; zoo: SceneryOut; zooOpen: string[]; /** The trees as settled (lane GC). */ trees: TownTree[]};

export function townBuildData(zooOpen: readonly string[] = launchEnclosures(), steps?: Record<string, number>): TownBuildData {
    const plan = townPlan();
    // (`steps`: each part's time (ms), for the worker's measurements.)
    let mark = performance.now();
    const took = (name: string) => {
        if (!steps) return;
        const now = performance.now();
        steps[name] = Math.round(now - mark);
        mark = now;
    };
    const grid = groundGrid();
    took("ground");
    const scenery = buildScenery(plan);
    took("scenery");
    const perChunk = new Map<number, BuildingChunk>();
    for (const b of plan.buildings) {
        const key = townChunkOf(b.at.x, b.at.z);
        let c = perChunk.get(key);
        if (!c) {
            const sc = scenery.chunks.get(key);
            c = newBuildingChunk(sc);
            perChunk.set(key, c);
        }
        buildBuilding(c, b);
    }
    took("buildings");
    const zoo = buildZooScenery(layoutInPiece(zooLayout(zooOpen, plan)));
    took("zoo");
    // ARK-SLOW-3: each chunk's solid in order of its pieces' size, for the far view (`far-pieces.ts`), here in the worker.
    // (TOWN-FILM: a replay's piece of the town is never seen from afar.)
    if (!townPiece()) orderSolids([...perChunk.values()].map((c) => c.solid), [...scenery.chunks.values()].map((c) => c.solid), [...zoo.chunks.values()].map((c) => c.solid));
    took("farOrder");
    return {grid, scenery, perChunk, zoo, zooOpen: [...zooOpen], trees: townTrees(plan)};
}

/** Every chunk solid put in order of piece size once (a building chunk's solid is its scenery chunk's own). */
function orderSolids(...lists: Geo[][]) {
    const seen = new Set<Geo>();
    for (const list of lists) {
        for (const geo of list) {
            if (!geo || seen.has(geo) || !geo.triangles) continue;
            seen.add(geo);
            orderBySize(geo);
        }
    }
}

/** `vehicles`: the car models already read (null: proxies only); left out, they are read from `VEHICLE_FILE`. */
type TownIslandOptions = {tier?: TownTier; zooOpen?: readonly string[]; built?: TownBuildData; vehicles?: Map<string, VehicleModel> | null; /** The asset library's base (`ArkMountOptions.assetBase`), lane GC. */ assetBase?: string};

export function buildTownIsland(options: TownIslandOptions = {}): TownIsland {
    const steps = townIslandSteps(options);
    for (;;) {
        const next = steps.next();
        if (next.done) return next.value;
    }
}

/**
 * The town's build as steps (decision 153): each yield is a point the page may draw a frame at, so a caller can spread
 * the build over idle slices (`islands/scene.ts`); `buildTownIsland` runs them all at once, exactly as before.
 * `built`: the heavy part already worked out (the prebuild worker's `townBuildData`).
 */
export function* townIslandSteps(options: TownIslandOptions = {}): Generator<void, TownIsland> {
    const plan = townPlan();
    let tier: TownTier = options.tier ?? "high";
    const root = new Group();
    root.name = "island:town";
    const built = options.built ?? null;
    if (built?.trees) primeTownTrees(plan, built.trees);
    const grid = built?.grid ?? groundGrid();
    yield;
    // (Lane GA: the ground and the paving are tiled PBR, `surfaces.ts`; the solids, props and trees answer the rain,
    // the cloud shade and the street lamps through the town's kit, `materials.ts`.)
    const materials = {ground: townGroundMaterial(), decal: townPavingMaterial(), solid: townWeather(new MeshStandardMaterial({vertexColors: true, roughness: 0.84, metalness: 0}), {soak: 0.35}), glass: glassMaterial(), net: netMaterial(), prop: townWeather(propMaterial(), {soak: 0.1, wetRoughness: 0.2}), tree: townWeather(new MeshStandardMaterial({vertexColors: true, roughness: 0.9}), {soak: 0.3, wetRoughness: 0.45}), foliage: foliageMaterial()};
    // The buildings' surfaces and windows (lane GB): the solid material draws tagged faces' brick, tiles and weathering.
    patchBuildingSurfaces(materials.solid);
    const paneMat = paneMaterial();

    // Scenery and buildings, chunk by chunk (worked out already when `built` is given).
    const scenery = built?.scenery ?? buildScenery(plan);
    if (!built) yield;
    const chunks: Array<ChunkMeshes | null> = new Array(TOWN_CHUNK_COUNT).fill(null);
    const perChunk = built?.perChunk ?? new Map<number, BuildingChunk>();
    if (!built) {
        for (const b of plan.buildings) {
            const key = townChunkOf(b.at.x, b.at.z);
            let c = perChunk.get(key);
            if (!c) {
                const sc = scenery.chunks.get(key);
                c = newBuildingChunk(sc);
                perChunk.set(key, c);
            }
            buildBuilding(c, b);
        }
        yield;
    }
    const content = new Uint8Array(TOWN_CHUNK_COUNT);
    const spans: TownChunkSpan[] = [];
    let triangles = 0;
    // The paving textures load when the town is first drawn (the renderer is known then), for the tier's needs.
    let seenRenderer: WebGLRenderer | null = null;
    const askTextures = (renderer: WebGLRenderer) => {
        if (seenRenderer) return;
        seenRenderer = renderer;
        loadTownTextures(renderer, {normals: TOWN_TIERS[tier].paveNormals, anisotropy: TOWN_TIERS[tier].anisotropy});
    };
    // The chunks' layers, batched by band (town performance lane, `render/batches.ts`): a band's layer is one draw call
    // with each chunk an instance, culled and streamed per chunk as its own mesh was. Their order here is their order in
    // the join (one let in a reveal step) and three's order of materials.
    const layers: Array<{name: ChunkLayer; material: Material; castShadow: boolean; receiveShadow: boolean; release?: boolean}> = [
        // (The ground's and the walls' arrays: nothing reads them back (the walk surfaces read the decals' alone, `islands/scene.ts`; the
        // lit windows write the glass's and the panes' `aLit`), so the page's copy goes once on the GPU: ~50 MB of the phone's heap with
        // the real Ark, measured 2026-11-19.)
        {name: "ground", material: materials.ground, castShadow: false, receiveShadow: true, release: true},
        {name: "decal", material: materials.decal, castShadow: false, receiveShadow: true},
        {name: "solid", material: materials.solid, castShadow: true, receiveShadow: true, release: true},
        {name: "glass", material: materials.glass, castShadow: false, receiveShadow: false},
        // (Hedges, flower beds and crops: nothing reads their arrays back, so the page's copies go once on the GPU, phone heap.)
        {name: "foliage", material: materials.foliage, castShadow: true, receiveShadow: true, release: true},
        {name: "panes", material: paneMat, castShadow: false, receiveShadow: true}
    ];
    // (Their batch materials made now, in the materials' own order: three draws opaque materials in the order they were
    // made. The near detail's own copy of the solid material right after the walls' batch: its trim (a shop's striped
    // awning, a sill) is drawn after the walls it lies on, as the near detail is meant; before, sorted by depth with its
    // chunk's walls, it lost to them in some views. Still before the glass and the panes, as when they shared one.)
    let detailMaterial: Material = materials.solid;
    for (const layer of layers) {
        batchedVariant(layer.material);
        if (layer.name === "solid") detailMaterial = plainCopy(materials.solid);
    }
    const batchRoot = new Group();
    batchRoot.name = "town:chunk-batches";
    // (The join's reveal leaves it to the town: its batches are let in one at a time, `setRevealed`.)
    batchRoot.userData.townChunks = true;
    root.add(batchRoot);
    // ARK-SLOW 12-21 (the owner: "the town drawn in less detail from across the strait", `far-switch.ts`): the ground in two
    // sets of batches, the full grid near and every other vertex far (a quarter of the triangles; ~0.37 M fewer), the far
    // set drawn while the camera is more than TOWN_GROUND_FAR m from every ground tile, the near one again within
    // TOWN_GROUND_NEAR m. Each set's batches stream and join as the ground's did.
    const groundNear = new Group();
    groundNear.name = "town:ground-near";
    const groundFar = new Group();
    groundFar.name = "town:ground-far";
    groundFar.visible = false;
    batchRoot.add(groundNear, groundFar);
    const groundBox = new Box3();
    const batches: Array<{batch: TownBatch; band: number; order: number}> = [];
    const bandParts = new TownBandParts();
    /** Each chunk's lit windows: where its panes (or its glass) are in their batch's `aLit`, and its windows. */
    const litOf: Array<{attribute: BufferAttribute; offset: number; windows: WindowRecord[]} | null> = new Array(TOWN_CHUNK_COUNT).fill(null);
    const litLayer = new Map<number, {layer: "glass" | "panes"; windows: WindowRecord[]}>();
    // Lane SEAT: each building's walls and roof for the seat pass (the solid batch lets its arrays go), in its chunk.
    const buildingsOf = new Map<number, number[]>();
    plan.buildings.forEach((b, i) => {
        const key = townChunkOf(b.at.x, b.at.z);
        const list = buildingsOf.get(key);
        if (list) list.push(i);
        else buildingsOf.set(key, [i]);
    });
    for (let key = 0; key < TOWN_CHUNK_COUNT; key++) {
        const group = new Group();
        group.name = `town:chunk:${key}`;
        const meshes: Mesh[] = [];
        for (const i of buildingsOf.get(key) ?? []) group.add(buildingProxy(plan.buildings[i], i));
        // (And the millpond's edge stones in it, `render/scenery.ts`.)
        const stones = scenery.stones?.get(key);
        if (stones?.triangles) group.add(triangleProxy(stones.pos, `town:solid-proxy:stones:${key}`));
        let has = false;
        const tile = groundTile(grid, key, inTownPiece(key) ? 1 : PIECE_FAR_STRIDE);
        let minY = 0;
        let maxY = 0;
        if (tile) {
            bandParts.add("ground", key, tile);
            const farTile = townPiece() ? null : groundTile(grid, key, 2);
            if (farTile) bandParts.add("groundFar", key, farTile);
            has = true;
            tile.computeBoundingBox();
            if (tile.boundingBox!.max.y > -2) groundBox.union(tile.boundingBox!);
            minY = Math.min(minY, tile.boundingBox!.min.y);
            maxY = Math.max(maxY, tile.boundingBox!.max.y);
            if (tile.boundingBox!.max.y > 0.2) content[key] = 1;
            triangles += tile.index!.count / 3;
        }
        const sc = scenery.chunks.get(key);
        const bc = perChunk.get(key);
        const add = (geo: Geo | undefined, layer: ChunkLayer | null, extra = false) => {
            if (!geo || geo.triangles === 0) return null;
            // (ARK-SLOW-3: the far view's order, `far-pieces.ts`: done in the worker already when it built the town.)
            if (layer === "solid" && !townPiece()) orderBySize(geo);
            const geometry = geo.toGeometry(extra);
            if (layer === "solid" && geo.farSizes) geometry.userData.farSizes = geo.farSizes;
            if (layer) bandParts.add(layer, key, geometry);
            has = true;
            triangles += geo.triangles;
            content[key] = 1;
            geometry.computeBoundingBox();
            maxY = Math.max(maxY, geometry.boundingBox!.max.y);
            return geometry;
        };
        // (Decals carry their surface tag: `surface-tags.ts`, lane GA.)
        add(sc?.decal, "decal", true);
        add(bc?.solid ?? sc?.solid, "solid");
        // (Nets are transparent and two-sided: a mesh of the chunk's own, as before.)
        const net = add(sc?.net, null, true);
        if (net) {
            const mesh = new Mesh(net, materials.net);
            mesh.name = "net";
            mesh.receiveShadow = true;
            meshes.push(mesh);
        }
        // Hedges, flower beds and crops (lane GC, `render/nature.ts`): their sway weight rides in `aTag`.
        add(sc?.foliage, "foliage", true);
        const glassGeo = bc?.glass ?? sc?.glass;
        if (glassGeo && glassGeo.triangles > 0) {
            const geometry = glassGeo.toGeometry();
            geometry.setAttribute("aLit", new BufferAttribute(new Float32Array(glassGeo.pos.length / 3), 1));
            bandParts.add("glass", key, geometry);
            has = true;
            triangles += glassGeo.triangles;
            litLayer.set(key, {layer: "glass", windows: bc?.windows ?? []});
        }
        // The buildings' windows (lane GB): a pane a window, lit on the island clock (their records are the panes').
        if (bc && bc.panes.pos.length) {
            const {geometry} = paneGeometry(bc.panes);
            bandParts.add("panes", key, geometry);
            has = true;
            triangles += bc.panes.pos.length / 9;
            litLayer.set(key, {layer: "panes", windows: bc.windows});
        }
        for (const mesh of meshes) group.add(mesh);
        spans.push({minY: Math.min(minY, -4), maxY: maxY + 6});
        // (The chunk's group holds its nets and, close up, its buildings' near detail; it follows the streamer.)
        if (has) {
            root.add(group);
            chunks[key] = {group, meshes};
        }
        // (Lane GC, phone heap: the chunk's arrays are in its band's batches now; the worker's copies are let go.)
        scenery.chunks.delete(key);
        perChunk.delete(key);
        yield;
        // The band is complete: its layers batched, one a step (the chunks' own copies let go after).
        const band = townBandOf(key);
        if (key + 1 < TOWN_CHUNK_COUNT && townBandOf(key + 1) === band) continue;
        for (let order = 0; order < layers.length; order++) {
            const layer = layers[order];
            const all = bandParts.take(layer.name);
            if (!all.length) continue;
            // (WORLD-TOWN, v3: a band of 17 columns can hold more ground tiles than 16-bit indices reach: its ground in
            // as few batches as keep each under 65,536 vertices. Every other layer is one batch a band.)
            for (const parts of layer.name === "ground" ? underVertices(all, 65_536) : [all]) {
                // (Named as each chunk's mesh of the layer was: the walk surfaces read the paving's triangles, "decal".)
                const batch = new TownBatch(parts, layer.material, layer.name, {castShadow: layer.castShadow, receiveShadow: layer.receiveShadow, release: layer.release});
                batch.mesh.userData.band = band;
                if (layer.name === "ground") batch.chainBeforeRender(askTextures);
                if (layer.name === "glass" || layer.name === "panes") {
                    const attribute = batch.mesh.geometry.getAttribute("aLit") as BufferAttribute;
                    batch.chunks.forEach((chunk, i) => {
                        const lit = litLayer.get(chunk);
                        if (lit && lit.layer === layer.name) litOf[chunk] = {attribute, offset: batch.vertexStart[i], windows: lit.windows};
                    });
                }
                batches.push({batch, band, order});
                (layer.name === "ground" ? groundNear : batchRoot).add(batch.mesh);
                yield;
            }
            // (ARK-SLOW 12-21: the far ground's batches with the ground's, let in at the ground's step.)
            if (layer.name === "ground") {
                const far = bandParts.take("groundFar");
                for (const parts of far.length ? underVertices(far, 65_536) : []) {
                    const batch = new TownBatch(parts, layer.material, "ground-far", {castShadow: layer.castShadow, receiveShadow: layer.receiveShadow, release: layer.release});
                    batch.mesh.userData.band = band;
                    batch.chainBeforeRender(askTextures);
                    batches.push({batch, band, order});
                    groundFar.add(batch.mesh);
                    yield;
                }
            }
        }
    }
    if (!groundBox.isEmpty() && !townPiece()) {
        const farSwitch = new FarSwitch(groundBox, TOWN_GROUND_FAR, TOWN_GROUND_NEAR, (far) => {
            groundNear.visible = !far;
            groundFar.visible = far;
        }, "town:ground-far-switch");
        batchRoot.add(farSwitch);
        batchRoot.children.splice(batchRoot.children.indexOf(farSwitch), 1);
        batchRoot.children.unshift(farSwitch);
    }
    // ARK-SLOW-3 (the same approval, `far-pieces.ts`): each chunk's solid drawn without its pieces under a pixel at its
    // distance, from FAR_PIECES_FROM m away. Before the batches.
    const solidBatches: FarPiecesBatch[] = batches.filter(({batch}) => batch.mesh.name === "solid").map(({batch}) => batch);
    const bufferHeight = () => (seenRenderer ? seenRenderer.getContext().drawingBufferHeight : 1080);
    const farPieces = new FarPieces(() => solidBatches, () => true, bufferHeight, "town:far-pieces");
    batchRoot.add(farPieces);
    batchRoot.children.splice(batchRoot.children.indexOf(farPieces), 1);
    batchRoot.children.splice(groundBox.isEmpty() ? 0 : 1, 0, farPieces);

    let drawn: ((chunk: number) => boolean) | null = null;
    // The buildings' near detail, by chunk round the camera (lane GB).
    const detail = new BuildingDetail(plan, detailMaterial, (key) => chunks[key]?.group ?? null, spans, tier);
    yield;
    // Water: the sea round the island and in the harbour, the fresh water.
    const depth = seaDepthMap(grid.heights, grid.size);
    // ZOO-GRAPHICS: the ground's heights for the building surfaces' wall feet (`surface-detail.ts`).
    const groundMap = groundHeightMap(grid.heights, grid.size, TOWN_HALF);
    // (The low tier's phones keep the surfaces as they were: the close-up detail and relief off.)
    TOWN_GROUND.detail.value = tier === "low" ? 0 : 1;
    const water: TownWater = buildTownWater(depth, scenery.fresh.triangles ? scenery.fresh.toGeometry() : null);
    root.add(water.sea);
    if (water.fresh) root.add(water.fresh);
    if (!water.fresh) throw new Error("the town's fresh water is missing");

    // The zoo: its own meshes, rebuilt when enclosures open.
    const zooRoot = new Group();
    zooRoot.name = "town:zoo";
    root.add(zooRoot);
    // ARK-SLOW-3: the zoo's solids short from across the water too (`far-pieces.ts`).
    zooRoot.add(new FarPieces(() => zooBatches.filter((batch) => batch.mesh.name === "zoo:solid"), () => true, bufferHeight, "town:zoo-far-pieces"));
    /**
     * Its decals, solids, glass and foliage as batches (one instance a chunk); its nets as two (their back faces, then their
     * front faces, sharing one geometry: as three's two passes draw a two-sided transparent mesh); its pools a mesh.
     */
    const netSides = {back: sidedCopy(materials.net, BackSide), front: sidedCopy(materials.net, FrontSide)};
    let zooBatches: TownBatch[] = [];
    let zooMeshes: Array<{key: number; mesh: Mesh}> = [];
    // p3 (zoofix): the zoo's boulders, instanced (`rock-instances.ts`), in the solids' look without the buildings' surfaces.
    const zooRockMaterial = strataRock(townWeather(new MeshStandardMaterial({vertexColors: true, roughness: 0.84, metalness: 0}), {soak: 0.35})); // p4 (townfix): strata, joints, grain
    let zooRocks: RockInstances | null = null;
    // LOOK (12-05): the habitats' broad leaves (`zoo-leaves.ts`), a level of detail a 24 m cell, each in its chunk.
    const zooLeafMaterial = leafMaterial(false);
    let zooLeaves: Array<{key: number; lod: LOD}> = [];
    let zooLeafFars: TownBatch | null = null;
    let zooOpenNow: readonly string[] = options.zooOpen ?? launchEnclosures();
    let assetsMade = false;
    const buildZoo = (open: readonly string[]) => {
        for (const batch of zooBatches) batch.dispose();
        zooBatches = [];
        for (const {mesh} of zooMeshes) {
            mesh.geometry.dispose();
            zooRoot.remove(mesh);
        }
        zooMeshes = [];
        zooRocks?.dispose();
        zooRocks = null;
        for (const {lod} of zooLeaves) {
            disposeLeafLod(lod);
            zooRoot.remove(lod);
        }
        zooLeaves = [];
        zooLeafFars?.dispose();
        zooLeafFars = null;
        // ZOO-PENGUINS: the penguin pools' cuts in the ground and their rocks' waterline (`render/penguin-pool.ts`).
        setZooPools(zooLayout(open, plan).enclosures);
        // (The prebuild's zoo scenery when it was worked out for these very enclosures.)
        const fromBuilt = Boolean(built && built.zoo.chunks.size && built.zooOpen.join(",") === open.join(","));
        const zoo = fromBuilt ? built!.zoo : buildZooScenery(layoutInPiece(zooLayout(open, plan)));
        // p3 (zoofix): the prebuild's zoo arrays let go once made into meshes (~11 MB of the phone's heap held for good):
        // the zoo is worked out afresh if this set of enclosures opens again.
        if (fromBuilt) built!.zoo = {chunks: new Map(), fresh: new Geo(), trees: [], lamps: [], bridges: []};
        if (assetsMade) assets.setPlacements([...planTrees, ...zooTreesFor(open)]);
        const parts = new TownBandParts();
        zoo.chunks.forEach((c, key) => {
            const list: Array<[Geo, string]> = [[c.decal, "decal"], [c.solid, "solid"], [c.glass, "glass"], [c.net, "net"], ...(c.foliage ? [[c.foliage, "foliage"] as [Geo, string]] : [])];
            for (const [geo, name] of list) {
                if (!geo.triangles) continue;
                // (ARK-SLOW-3: the far view's order, `far-pieces.ts`: done in the worker for the launch set.)
                if (name === "solid" && !townPiece()) orderBySize(geo);
                const geometry = geo.toGeometry(name === "decal" || name === "foliage" || name === "net");
                if (name === "solid" && geo.farSizes) geometry.userData.farSizes = geo.farSizes;
                // (SIG4: the solid's ground-cover patches, ground to the seat pass: `TownBatch`, `seat/trigrid.ts`.)
                if (geo.sheets?.length) geometry.userData.seatGround = Uint32Array.from(geo.sheets);
                if (name === "glass") geometry.setAttribute("aLit", new BufferAttribute(new Float32Array(geo.pos.length / 3), 1));
                parts.add(name, key, geometry);
            }
        });
        zoo.chunks.forEach((c, key) => {
            if (!c.leaves?.triangles) return;
            for (const lod of leafLods(c.leaves, c.leavesFar ?? new Geo(), zooLeafMaterial, LEAF_NEAR[tier], "zoo:leaves")) {
                lod.visible = !drawn || drawn(key);
                zooRoot.add(lod);
                zooLeaves.push({key, lod});
            }
            // (Not `release`d: from the worker its arrays are typed, of a fixed length; the chunk is let go below.)
        });
        // ARK-SLOW-3: the cells' far cards in one draw (`batchLeafFars`: each shown exactly as its level of detail says).
        zooLeafFars = batchLeafFars(zooLeaves.map(({lod}) => lod), zooLeafMaterial, "zoo:leaves");
        if (zooLeafFars) zooRoot.add(zooLeafFars.mesh);
        const rockRecords: number[] = [];
        zoo.chunks.forEach((c) => {
            if (c.solid.rocks) for (let i = 0; i < c.solid.rocks.length; i++) rockRecords.push(c.solid.rocks[i]);
        });
        if (rockRecords.length) {
            zooRocks = new RockInstances(rockRecords, zooRockMaterial, "zoo:rocks", {castShadow: true, groupOf: townChunkOf});
            for (const mesh of zooRocks.meshes) zooRoot.add(mesh);
            zooRocks.setShown(drawn);
        }
        const nets = parts.take("net");
        for (const [name, material, list] of [["decal", materials.decal], ["solid", materials.solid], ["glass", materials.glass], ["net", netSides.back, nets], ["net:front", netSides.front, nets], ["foliage", materials.foliage]] as Array<[string, Material, TownBatchPart[] | undefined]>) {
            const from = list ?? parts.take(name);
            if (!from.length) continue;
            // (p3 zoofix: the solids' and the foliage's page copies let go once on the GPU, as the town's foliage. SIG4: but the
            // solids' positions kept (2.7 MB at launch): the seat pass reads the habitats' rockwork, sheds, perches, banks and
            // ground cover by their drawn triangles; without them animals stood and slept inside them.)
            const batch = new TownBatch(from, material, `zoo:${name}`, {castShadow: name === "solid" || name === "foliage", receiveShadow: true, release: name === "solid" || name === "foliage", keepPositions: name === "solid"});
            // (The front faces' batch draws the back faces' geometry: one copy, as the two meshes of a split shared it.)
            if (name === "net:front") batch.shareGeometry(zooBatches[zooBatches.length - 1]);
            batch.setDrawn(drawn);
            zooRoot.add(batch.mesh);
            zooBatches.push(batch);
        }
        // ark-world round 2: the dome's waterfall, moving water (`render/dome-falls.ts`), while the dome is open.
        if (open.includes(DOME_ID)) {
            const falls = domeFallsMesh();
            zooRoot.add(falls);
            zooMeshes.push({key: -1, mesh: falls});
        }
        // p3 (zoofix): the habitats' ground cover (drawn in the solids), walked on: never drawn itself, its positions read
        // for the walk surfaces by name (`islands/scene.ts` walkSurfacesNow).
        if (zoo.cover?.triangles) {
            const geometry = new BufferGeometry();
            geometry.setAttribute("position", new BufferAttribute(new Float32Array(zoo.cover.pos), 3));
            const mesh = new Mesh(geometry);
            mesh.name = "zoo:cover";
            mesh.visible = false;
            zooRoot.add(mesh);
            zooMeshes.push({key: -2, mesh});
        }
        if (zoo.fresh.triangles && water.fresh) {
            const mesh = new Mesh(zoo.fresh.toGeometry(), water.fresh.material as Material);
            mesh.name = "zoo:pools";
            mesh.renderOrder = 2;
            zooRoot.add(mesh);
            zooMeshes.push({key: -1, mesh});
        }
    };

    yield;
    // Trees and shrubs (lane GC): the asset library's, settled by L6's spacing (`trees.ts`), instanced per asset and level
    // of detail (`render/assets.ts`); the zoo's own with its enclosures. Until they load, the procedural stand-ins.
    const placementOf = (t: TownTree): TownAssetPlacement => ({asset: t.asset, x: t.x, y: t.y, z: t.z, rotation: t.rotation, scale: t.scale, shade: 0.9 + 0.2 * (((t.seed >>> 5) % 1000) / 1000)});
    // (With them, the millpond's and the farm pond's reeds and lily pads, `render/nature.ts`.)
    const planTrees = [...townTrees(plan).map(placementOf), ...townPlantings(plan), ...townLandmarks(plan)];
    // p4 (townfix): with the enclosures' library logs, dead trees, bushes, ferns and reeds (`render/zoo-plantings.ts`).
    const zooTreesFor = (open: readonly string[]) => {
        const layout = zooLayout(open, plan);
        return [...townZooTrees(layout, plan).map(placementOf), ...zooHabitatPlantings(layout.enclosures)];
    };
    const assets = new TownAssets([...planTrees, ...zooTreesFor(options.zooOpen ?? launchEnclosures())], options.assetBase, "town:trees");
    assets.setTier(TOWN_TIERS[tier].reach, TOWN_TIERS[tier].shadows > 0);
    root.add(assets.group);
    const treeSets = new Map<string, ChunkedSet>();
    const byKind = new Map<string, TownTree[]>();
    for (const t of townTrees(plan)) {
        const list = byKind.get(t.kind) ?? [];
        list.push(t);
        byKind.set(t.kind, list);
    }
    byKind.forEach((list, kind) => {
        const set = new ChunkedSet(treeGeometry(kind), materials.tree, list.length);
        set.mesh.castShadow = true;
        set.mesh.receiveShadow = true;
        set.mesh.name = `trees:${kind}`;
        // (The stand-in drawn at the settled tree's height: the procedural shapes are about 11 m at scale 1.)
        list.forEach((t, i) => set.set(i, placeMatrix(t.x, t.y, t.z, t.rotation, t.height / standInHeight(kind))));
        set.write();
        treeSets.set(kind, set);
        root.add(set.mesh);
    });
    const assetsReady = assets.whenReady().then(() => {
        treeSets.forEach((set) => {
            root.remove(set.mesh);
            set.dispose();
        });
        treeSets.clear();
    });

    yield;
    // People-implied props.
    // The cars and bicycles (lane GB: `render/vehicles.ts`), parked and moving, their models read once for the page.
    const vehicles = new TownVehicles(plan, tier);
    root.add(vehicles.group);
    // p4 (safari): the safari trucks on the visitor loop (one instanced mesh).
    const trucks = new SafariTrucks(materials.solid);
    root.add(trucks.mesh);
    let disposed = false;
    if (options.vehicles !== undefined) vehicles.setModels(options.vehicles);
    // (Town performance lane: the models (`vehicles.bin`) are read only once the camera comes within `VEHICLES_FROM` of the
    // town. Beyond the middle distance every car is its proxy, made from the same boxes before and after they are in.)
    let vehiclesAsked = options.vehicles !== undefined;
    const askVehicles = () => {
        if (vehiclesAsked || vehicles.hasModels) return;
        const eye = vehicles.eye;
        if (Number.isNaN(eye.x) || townBoxDistance(eye.x, eye.y, eye.z) > VEHICLES_FROM) return;
        vehiclesAsked = true;
        void loadVehicles().then((models) => {
            if (!disposed && !vehicles.hasModels) vehicles.setModels(models);
        });
    };
    const bins = binSpots(plan);
    const washingLines = plan.parcels.filter((p) => (p.kind === "house" || p.kind === "terrace_home") && p.back && p.back.d > 4);
    const stallSpots = Array.from({length: 10}, (_, i) => local(plan.square, -plan.square.w / 2 + 5 + (i % 5) * 7, i < 5 ? -6 : 6));
    const binSet = new ChunkedSet(binGeometry(), materials.prop, bins.length, true);
    const washSet = new ChunkedSet(washingGeometry(), materials.prop, washingLines.length);
    // The harbour's fishing boats; the canal's narrowboats in four liveries (one set each: their colours are painted on, lane GC).
    // gfx (WATER): each on its own floating material (the harbour's rides the tide), each narrowboat's berth fitted to the canal.
    const harbourBoatMaterial = townWeather(floatingMaterial(propMaterial(), true), {soak: 0.1, wetRoughness: 0.2});
    const canalBoatMaterial = townWeather(floatingMaterial(propMaterial(), false), {soak: 0.1, wetRoughness: 0.2});
    const berths = plan.moorings.map((m) => (m.harbour ? null : canalBerth(m)));
    const boatSet = new ChunkedSet(fishingBoatGeometry(), harbourBoatMaterial, plan.moorings.length, true);
    const narrowboatSets = NARROWBOAT_LIVERIES.map((livery) => new ChunkedSet(narrowboatGeometry(livery), canalBoatMaterial, plan.moorings.length, true));
    const stallSet = new ChunkedSet(stallGeometry(), materials.prop, stallSpots.length, true);
    for (const [name, set] of [["bins", binSet], ["washing", washSet], ["boats", boatSet], ["stalls", stallSet], ...narrowboatSets.map((nb, k) => [`narrowboats${k}`, nb] as const)] as const) {
        set.mesh.name = `props:${name}`;
        set.mesh.castShadow = true;
        set.mesh.receiveShadow = true;
        root.add(set.mesh);
    }
    const colour = new Color();
    // The street lamps and furniture (lane GA, `furniture.ts`): their bodies are in the chunks' solids; here the
    // lights (lamps, signals, beacons), the glow round each lit lamp, and the lamp map that lights the town at night.
    const furniture = scenery.furniture ?? null;
    const lightsMesh = furniture && furniture.lights.triangles ? new Mesh(lightsGeometry(furniture.lights), lightsMaterial()) : null;
    if (lightsMesh) {
        lightsMesh.name = "town:lights";
        root.add(lightsMesh);
    }
    const glow = furniture && furniture.heads.length ? lampGlow(furniture.heads) : null;
    if (glow) root.add(glow);
    // p2 (land): the downtown's Christmas tree and its fairy lights, shown in their season only (`downtown.ts`).
    const xmas = plan.downtown ? christmasTree(plan.downtown.tree, sampleTownGround(plan.downtown.tree.x, plan.downtown.tree.z).height) : null;
    const xmasGroup = new Group();
    xmasGroup.name = "town:christmas";
    if (xmas) {
        const tree = new Mesh(xmas.solid.toGeometry(), materials.solid);
        tree.castShadow = true;
        tree.receiveShadow = true;
        xmasGroup.add(tree, new Mesh(lightsGeometry(xmas.lights), lightsMaterial()));
        xmasGroup.visible = false;
        root.add(xmasGroup);
    }
    if (furniture) TOWN_LIGHT.lampMap.value = lampMapTexture(furniture.lampMap);
    // Close up: leaves, weeds, grit, daisies and the odd scrap round the camera when it comes down to the street.
    const near = buildTownNear(plan, scenery.trees);
    near.setShare(NEAR_SHARE[tier]);
    root.add(near.group);
    // BEE HOMES (the owner, 12-05): the apiary at the allotments, the giant honey bees' comb, the cavities' mouths, and
    // each colony's own bees round its home near the camera (`islands/town/bee-homes.ts`, `bee-homes-draw.ts`).
    const beeHomesTown = townBeeHomes(plan);
    const beeHomes = drawBeeHomes(beeHomesTown.homes, beeHomesTown.hives);
    root.add(beeHomes.group);
    const binColours = ["#2b4a2f", "#3a3d40", "#2a4a7a", "#7a4a2a"];
    // (Lane perf-ark-frame: by the exact point, `townHeight`: the scene asks the town's height of every animal there each frame.)
    const ground = townHeight;

    yield;
    // The church's and the town hall's clock hands.
    const faces = plan.buildings.flatMap((b) => clockFaces(b));
    const handGeo = new Geo();
    handGeo.box({x: 0, y: 0, z: 0, rot: 0}, 0, 0, 0, 0.09, 1, 0.04, tone("#1c1c1c"));
    const hands = new InstancedMesh(handGeo.toGeometry(), materials.solid, Math.max(faces.length * 2, 1));
    hands.name = "town:clock-hands";
    hands.count = faces.length * 2;
    root.add(hands);

    let lastMinute = -1;
    let litCount = 0;
    let windowCount = 0;
    for (const lit of litOf) if (lit) windowCount += lit.windows.length;

    const update = (clock: TownClock) => {
        // The cars every frame (the moving ones on the island clock's seconds; the parked once a minute inside).
        vehicles.update(clock, ((clock.day - 4) * 24 + clock.hours) * 3600);
        trucks.update(((clock.day - 4) * 24 + clock.hours) * 3600, clock.hours);
        askVehicles();
        detail.update(vehicles.eye, typeof performance !== "undefined" ? performance.now() : 0, drawn);
        beeHomes.update(vehicles.eye, ((clock.day - 4) * 24 + clock.hours) * 3600, clock.hours);
        // The town's frame in the world, for the paving and the lamps (`materials.ts` TOWN_LIGHT.origin).
        TOWN_LIGHT.origin.value.set(root.matrixWorld.elements[12], root.matrixWorld.elements[14]);
        TOWN_GROUND.origin.value.set(root.matrixWorld.elements[12], root.matrixWorld.elements[13], root.matrixWorld.elements[14], 0);
        // The street lamps and the windows' night glow, warming up at dusk and fading before dawn (`people.ts` lampsLevel).
        const lamps = lampsLevel(clock);
        TOWN_LIGHT.lampOn.value = lamps;
        if (xmas) xmasGroup.visible = christmasSeason(clock);
        if (glow) glow.visible = lamps > 0;
        const minute = Math.floor(clock.day * 1440 + clock.hours * 60);
        if (minute === lastMinute) return;
        lastMinute = minute;
        const share = TOWN_TIERS[tier].props;
        // Lit windows.
        litCount = 0;
        for (const lit of litOf) {
            if (!lit) continue;
            const array = lit.attribute.array as Float32Array;
            for (const w of lit.windows) {
                // (Lit, plus 2 with the curtains drawn: `buildings.ts` windowState.)
                const state = windowState(w, clock);
                if (state % 2 > 0) litCount++;
                for (let v = w.start; v < w.start + w.count; v++) array[lit.offset + v] = state;
            }
            lit.attribute.needsUpdate = true;
        }
        bins.forEach((b, i) => {
            const out = binsOut(b.street, b.id, clock);
            const p = out ? b.kerb : b.home;
            colour.set(binColours[hashText(b.id) % binColours.length]);
            binSet.set(i, placeMatrix(p.x, ground(p.x, p.z) + 0.12, p.z, b.turn + (out ? Math.PI : 0)), true, colour);
        });
        binSet.write();
        washingLines.forEach((p, i) => {
            const at = local(p.back!, 0, -p.back!.d / 4);
            washSet.set(i, placeMatrix(at.x, ground(at.x, at.z), at.z, p.at.rot), washingOut(p.id, clock) && (p.seed % 1000) / 1000 < share);
        });
        washSet.write();
        plan.moorings.forEach((m, i) => {
            const shown = boatIn(`${m.seed}`, m.harbour, clock);
            colour.set(1, 1, 1);
            if (m.harbour) {
                // (A fishing boat at its true size: 6–10 m; its waterline at the sea's mean level, the material adds the tide.)
                boatSet.set(i, placeMatrix(m.x, 0, m.z, m.turn, m.length / 7), shown, colour);
                narrowboatSets.forEach((set) => set.set(i, placeMatrix(m.x, CANAL_LEVEL, m.z, m.turn), false, colour));
                return;
            }
            boatSet.set(i, placeMatrix(m.x, 0, m.z, m.turn), false, colour);
            // A narrowboat at its true beam (2.08 m), its length the mooring's (12–18 m, shorter if the canal's bend will not
            // take it), on the canal's water.
            const b = berths[i]!;
            narrowboatSets.forEach((set, k) => set.set(i, placeMatrix(b.x, CANAL_LEVEL, b.z, b.turn, 1, undefined, b.length / NARROWBOAT_LENGTH), shown && b.length > 0 && m.seed % narrowboatSets.length === k, colour));
        });
        boatSet.write();
        for (const set of narrowboatSets) set.write();
        const market = marketDay(clock);
        stallSpots.forEach((p, i) => {
            colour.set(["#2f6a4a", "#8a2f2f", "#2f4a7a", "#c9a23c", "#6a3a6a"][i % 5]);
            stallSet.set(i, placeMatrix(p.x, ground(p.x, p.z) + 0.1, p.z, plan.square.rot + (i < 5 ? 0 : Math.PI)), market, colour);
        });
        stallSet.write();
        // Clock hands: hour (short, thick) and minute (long), turned in each face's plane.
        const {hour, minute: min} = clockHands(clock);
        const m = new Matrix4();
        faces.forEach((f, i) => {
            for (const [k, angle, length] of [[0, hour, f.r * 0.55], [1, min, f.r * 0.85]] as const) {
                // The face's plane: its right is (nz, -nx) seen from the front; a hand points up at 0 and turns clockwise.
                const rx = f.nz;
                const rz = -f.nx;
                const dx = Math.sin(angle) * rx;
                const dz = Math.sin(angle) * rz;
                const dy = Math.cos(angle);
                const cx = f.x + f.nx * (0.05 + k * 0.03);
                const cy = f.y;
                const cz = f.z + f.nz * (0.05 + k * 0.03);
                // Basis: y along the hand, z out of the face, x = y × z.
                const yx = dx;
                const yy = dy;
                const yz = dz;
                const zx = f.nx;
                const zz = f.nz;
                const xx = yy * zz - 0;
                const xy = yz * zx - yx * zz;
                const xz = 0 - yy * zx;
                m.set(xx * (k ? 1 : 1.6), yx * length, zx, cx, xy * (k ? 1 : 1.6), yy * length, 0, cy, xz * (k ? 1 : 1.6), yz * length, zz, cz, 0, 0, 0, 1);
                hands.setMatrixAt(i * 2 + k, m);
            }
        });
        hands.instanceMatrix.needsUpdate = true;
    };

    const setDrawn = (next: ((chunk: number) => boolean) | null) => {
        drawn = next;
        chunks.forEach((c, key) => {
            if (c) c.group.visible = !next || next(key);
        });
        for (const {batch} of batches) batch.setDrawn(next);
        for (const batch of zooBatches) batch.setDrawn(next);
        zooRocks?.setShown(next);
        for (const set of [...Array.from(treeSets.values()), binSet, washSet, boatSet, stallSet, ...narrowboatSets]) set.setDrawn(next);
        assets.setDrawn(next);
        vehicles.setDrawn(next);
        for (const {key, mesh} of zooMeshes) if (key >= 0) mesh.visible = !next || next(key);
        for (const {key, lod} of zooLeaves) lod.visible = !next || next(key);
    };

    const setShadows = (on: boolean) => {
        for (const {batch} of batches) if (batch.mesh.name === "solid" || batch.mesh.name === "foliage") batch.mesh.castShadow = on;
        treeSets.forEach((set) => {
            set.mesh.castShadow = on;
        });
        assets.setShadows(on);
    };

    const setTier = (next: TownTier) => {
        tier = next;
        assets.setTier(TOWN_TIERS[tier].reach, TOWN_TIERS[tier].shadows > 0);
        lastMinute = -1;
        vehicles.setTier(tier);
        detail.setTier(tier);
        TOWN_GROUND.detail.value = tier === "low" ? 0 : 1;
        setShadows(TOWN_TIERS[tier].shadows > 0);
        if (seenRenderer) loadTownTextures(seenRenderer, {normals: TOWN_TIERS[tier].paveNormals, anisotropy: TOWN_TIERS[tier].anisotropy});
        near.setShare(NEAR_SHARE[tier]);
        for (const {lod} of zooLeaves) if (lod.levels[1]) lod.levels[1].distance = LEAF_NEAR[tier] + (lod.userData.leafPad ?? 0);
    };

    const stats = () => {
        let drawnChunks = 0;
        let drawCalls = 0;
        chunks.forEach((c, key) => {
            if (!c) return;
            if (!drawn || drawn(key)) {
                drawnChunks++;
                drawCalls += c.meshes.length;
            }
        });
        // (A batch is one call: one multi-draw of its chunks in view.)
        for (const {batch} of batches) if (batch.mesh.visible) drawCalls++;
        for (const batch of zooBatches) if (batch.mesh.visible) drawCalls++;
        drawCalls += zooRocks?.meshes.length ?? 0;
        const instances: Record<string, number> = {};
        treeSets.forEach((set, kind) => {
            instances[`tree:${kind}`] = set.shown;
            drawCalls++;
        });
        const trees = assets.stats();
        for (const [id, n] of Object.entries(trees.instances)) instances[`tree:${id}`] = n;
        drawCalls += trees.drawCalls;
        instances.lamps = furniture ? furniture.heads.length / 4 : 0;
        for (const [name, set] of [["bins", binSet], ["washing", washSet], ["boats", boatSet], ["stalls", stallSet]] as const) {
            instances[name] = set.shown;
            drawCalls++;
        }
        const traffic = vehicles.stats();
        instances.cars = traffic.parked;
        instances.moving_cars = traffic.moving;
        instances.bikes = traffic.bikes;
        for (const [level, n] of Object.entries(traffic.byLevel)) instances[`cars_${level}`] = n;
        drawCalls += traffic.drawCalls + detail.shown();
        instances.detail_chunks = detail.shown();
        instances.detail_triangles = detail.triangles;
        drawCalls += zooMeshes.filter(({key, mesh}) => key < 0 || mesh.visible).length;
        return {chunks: chunks.filter(Boolean).length, drawnChunks, triangles, drawCalls: drawCalls + 4 + (lightsMesh ? 1 : 0) + (glow?.visible ? 1 : 0) + (xmas && xmasGroup.visible ? 2 : 0), instances, windows: windowCount, litWindows: litCount, zooOpen: zooOpenNow.length};
    };

    yield;
    buildZoo(zooOpenNow);
    assetsMade = true;
    yield;
    void rng;
    return {
        setZooOpen: (enclosures) => {
            const next = Array.from(new Set(enclosures)).sort();
            if (next.join() === Array.from(zooOpenNow).sort().join()) return;
            zooOpenNow = next;
            buildZoo(next);
        },
        root,
        grid: TOWN_GRID,
        spans,
        content,
        setDrawn,
        setRevealed: (shown) => {
            for (const entry of batches) entry.batch.enabled = townBatchEnabled(entry.band, entry.order, shown);
            setDrawn(drawn);
        },
        update,
        setShadows,
        setTier,
        setTrafficAnimals: (query) => vehicles.setAnimals(query),
        vehicles,
        heightAt: ground,
        assetsReady: () => assetsReady,
        assetsSettled: () => assets.settled(),
        settleDetail: () => detail.settle(vehicles.eye, typeof performance !== "undefined" ? performance.now() : 0, drawn),
        stats,
        dispose: () => {
            disposed = true;
            vehicles.dispose();
            trucks.dispose();
            beeHomes.dispose();
            detail.dispose();
            if (TOWN_GROUND.map.value === groundMap) {
                TOWN_GROUND.map.value = null;
                TOWN_GROUND.rect.value.w = 0;
            }
            groundMap.dispose();
            paneMat.dispose();
            root.traverse((o) => {
                const mesh = o as Mesh;
                if (mesh.isMesh && mesh.geometry) mesh.geometry.dispose();
            });
            near.dispose();
            (lightsMesh?.material as Material | undefined)?.dispose();
            ((xmasGroup.children[1] as Mesh | undefined)?.material as Material | undefined)?.dispose();
            harbourBoatMaterial.dispose();
            canalBoatMaterial.dispose();
            (glow?.material as Material | undefined)?.dispose();
            if (furniture && TOWN_LIGHT.lampMap.value) {
                TOWN_LIGHT.lampMap.value.dispose();
                TOWN_LIGHT.lampMap.value = null;
            }
            for (const {batch} of batches) batch.dispose();
            for (const batch of zooBatches) batch.dispose();
            zooRocks?.dispose();
            zooRockMaterial.dispose();
            zooLeafMaterial.dispose();
            for (const m of [...Object.values(materials), paneMat, netSides.back, netSides.front]) disposeBatchedVariant(m);
            netSides.back.dispose();
            netSides.front.dispose();
            detailMaterial.dispose();
            Object.values(materials).forEach((m) => m.dispose());
            depth.dispose();
            water.dispose();
            assets.dispose();
            hands.dispose();
        }
    };
}

export type {TownPlan};

/**
 * How near the town (m, from the camera to its square up to its rooftops) the cars' models are read: the highest tier's
 * middle distance (80 m, `VEHICLE_TIERS`), where the first car leaves its proxy, and a lead for the read.
 */
export const VEHICLES_FROM = 230;

/** From a point (the town's frame) to the town's square up to its rooftops (m). */
export function townBoxDistance(x: number, y: number, z: number): number {
    const dx = Math.max(Math.abs(x) - TOWN_HALF, 0);
    const dz = Math.max(Math.abs(z) - TOWN_HALF, 0);
    const dy = y < 0 ? -y : Math.max(y - 40, 0);
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

/** The procedural stand-ins' height at scale 1 (`instanced.ts` treeGeometry), for drawing them at a settled tree's height. */
function standInHeight(kind: string): number {
    return kind === "pine" ? 13 : kind === "poplar" ? 16.5 : kind === "yew" ? 7 : kind === "willow" ? 9.8 : kind === "birch" ? 12.3 : kind === "apple" || kind === "cherry" ? 5.3 : kind === "acacia" ? 7.2 : kind === "palm" ? 8.3 : kind === "hedge_shrub" ? 2 : 12;
}

/** Parts in runs (their order kept) of at most `most` vertices together: one run when they fit. */
function underVertices<T extends {geometry: BufferGeometry}>(parts: readonly T[], most: number): T[][] {
    const runs: T[][] = [[]];
    let count = 0;
    for (const part of parts) {
        const n = part.geometry.getAttribute("position").count;
        if (count + n > most && runs[runs.length - 1].length) {
            runs.push([]);
            count = 0;
        }
        runs[runs.length - 1].push(part);
        count += n;
    }
    return runs;
}
