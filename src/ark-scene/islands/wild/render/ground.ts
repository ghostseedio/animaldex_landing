/**
 * The wild island's ground as the Ark's ground arrays (`terrain.ts` GroundArrays, the same layout and attributes), so
 * the Ark's own ground material and water draw it: its 481 × 481 vertices at 1.1 m (Part B's grid), colours from the
 * zone palettes blended by the zone weights, the material's layers (sand, mud, snow; forest floor, open ground, wet
 * bank, cliff; scree, massif, fresh water) and the water's depth map (depth, reef, fresh, the river's flow).
 *
 * Plain typed arrays and three's Color as math only: it can be built in a worker. Pure.
 */

import {BufferAttribute, BufferGeometry, Color} from "three";
import {ZONE_PALETTES} from "@/ark-scene/palettes";
import {fbm, smoothstep} from "@/ark-scene/world";
import {tidalReach} from "@/ark-scene/water-level";
import type {GroundArrays} from "@/ark-scene/terrain";
import {realWildGround, sampleWildGround, type WildGroundSample} from "@/ark-scene/islands/wild/ground";
import {arkPatch, type ArkPatch} from "@/ark-scene/world-patch";
import {LAKE, lakeEdge} from "@/ark-scene/islands/wild/fields";
import {CRATER, lavaFlow} from "@/ark-scene/islands/wild/crater";
import {WILD_HALF, WILD_SEGMENTS} from "@/ark-scene/islands/wild/frame";
import {wildV3} from "@/ark-scene/islands/wild/layout";
import {v3TreeCover} from "@/ark-scene/islands/wild/groves";
import {wildGroundSnow} from "@/ark-scene/islands/wild/habitat";

function srgb(hex: string): Color {
    return new Color(hex).convertSRGBToLinear();
}

/** The snow line on the wild island's taller mountains (the Ark ground material's own is 27 m, for today's peaks). */
export const WILD_SNOW_LINE = 52;
/** Its lake's water colour (linear): a clearer, lighter teal than today's small lake (seen from above it read as ink). */
export const WILD_LAKE_COLOUR = new Color(0.16, 0.42, 0.36);

/** The lake's and the river's water: the ground's quads with fresh water over them, at each vertex's own level. */
export function freshWaterGeometry(ground: GroundArrays & {freshLevels: Float32Array}): BufferGeometry {
    const size = ground.size;
    const positions: number[] = [];
    const levels = ground.freshLevels;
    const p = ground.positions;
    // (Load-alloc: a quad's four corners, levels and points as plain numbers, not five arrays a quad over the 230k quads.)
    for (let row = 0; row < size - 1; row++) {
        for (let column = 0; column < size - 1; column++) {
            const i0 = row * size + column;
            const i1 = row * size + column + 1;
            const i2 = (row + 1) * size + column + 1;
            const i3 = (row + 1) * size + column;
            const l0 = levels[i0];
            const l1 = levels[i1];
            const l2 = levels[i2];
            const l3 = levels[i3];
            const n0 = Number.isNaN(l0);
            const n1 = Number.isNaN(l1);
            const n2 = Number.isNaN(l2);
            const n3 = Number.isNaN(l3);
            if (n0 && n1 && n2 && n3) continue;
            // (The highest of those it has: Math.max over the same numbers.)
            let top = -Infinity;
            if (!n0) top = Math.max(top, l0);
            if (!n1) top = Math.max(top, l1);
            if (!n2) top = Math.max(top, l2);
            if (!n3) top = Math.max(top, l3);
            const y0 = n0 ? top : l0;
            const y1 = n1 ? top : l1;
            const y2 = n2 ? top : l2;
            const y3 = n3 ? top : l3;
            positions.push(p[i0 * 3], y0, p[i0 * 3 + 2], p[i3 * 3], y3, p[i3 * 3 + 2], p[i1 * 3], y1, p[i1 * 3 + 2], p[i3 * 3], y3, p[i3 * 3 + 2], p[i2 * 3], y2, p[i2 * 3 + 2], p[i1 * 3], y1, p[i1 * 3 + 2]);
        }
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
    // The river's tidal reach (`water-level.ts`): how much each vertex follows the sea's level (0 everywhere above it).
    const tidal = new Float32Array(positions.length / 3);
    for (let i = 0; i < tidal.length; i++) tidal[i] = tidalReach(positions[i * 3 + 1]);
    geometry.setAttribute("arkTidal", new BufferAttribute(tidal, 1));
    // Normals (lane ark-lake-ghost): the water's own shader never reads them, but the high tier's ambient occlusion
    // (`post.ts` GTAO) draws every mesh with one normal material, and with none the lake read as a surface facing
    // nowhere: the whole lake shaded to ink, with a bright figure where anything with normals stood in it.
    geometry.computeVertexNormals();
    return geometry;
}

export type WildGround = GroundArrays & {
    /** Each vertex's fresh-water surface (NaN where there is none), for the lake's and the river's water. */
    freshLevels: Float32Array;
    /** The same with no gaps (a bank vertex takes its neighbours' level, else 0): the ground shader's fresh bed. */
    freshBed: Float32Array;
};

/** The ground's tones (linear), built once per build: the per-vertex shading's constants. */
function groundTones() {
    const palettes = Object.fromEntries(Object.entries(ZONE_PALETTES).map(([zone, p]) => [zone, [srgb(p.ground[0]), srgb(p.ground[1])]])) as Record<string, [Color, Color]>;
    const sand = srgb(ZONE_PALETTES.seashore.ground[0]);
    const warmSand = srgb("#d0a868");
    // (v3: the lagoon's reef flats pale coral sand with warm coral heads, not the grey-brown that read as blobs from the
    // air, the coordinator 2026-12-02.)
    const reefFloor = wildV3() ? srgb("#d6c79a") : srgb(ZONE_PALETTES.coral_reef.ground[0]);
    const coralHeads = srgb("#c0907a");
    const seaFloor = srgb(ZONE_PALETTES.open_ocean.ground[0]);
    const alpine = srgb("#8a8f62");
    const tundra = srgb("#9d9c78");
    const savannaGreen = srgb("#8f9a50");
    const straw = srgb("#b9aa68");
    const duneSand = srgb("#e2c48e");
    const meadowA = srgb("#7f9548");
    const meadowB = srgb("#9aa458");
    const scrub = srgb("#a59a5c");
    const lichen = [srgb("#7d7d4a"), srgb("#8f6a45"), srgb("#a68f55"), srgb("#7f8a72")];
    const bog = srgb("#5a5a3c");
    const basalt = srgb("#3a393c");
    const basaltPale = srgb("#5d5853");
    const scoria = srgb("#70453a");
    const lavaDark = srgb("#232226");
    const shelfBed = srgb("#b9c9a8");
    const deepBed = srgb("#0d2a30");
    const color = new Color();
    const mix = new Color();
    const tone = new Color();
    return {coralHeads, lichen, bog, meadowA, meadowB, scrub, palettes, sand, warmSand, reefFloor, seaFloor, alpine, tundra, savannaGreen, straw, duneSand, basalt, basaltPale, scoria, lavaDark, shelfBed, deepBed, color, mix, tone};
}
type GroundTones = ReturnType<typeof groundTones>;

/** The shaded attributes a vertex is written into (`wildGroundArrays`' whole island, `wildGroundBlock`'s tile). */
type ShadeOut = {colors: Float32Array; layers: Float32Array; layers2: Float32Array; rock: Float32Array; depth: Uint8Array};

/**
 * One vertex's colour (before the ambient occlusion), layers, rock (but its scree, x) and depth pixel, from its sample:
 * the one rule both builds share, so a tile built on its own is the whole island's to the bit.
 */
function shadeVertex(t: GroundTones, s: WildGroundSample, x: number, z: number, i: number, out: ShadeOut): void {
    const {coralHeads, lichen, bog, meadowA, meadowB, scrub, palettes, sand, warmSand, reefFloor, seaFloor, alpine, tundra, savannaGreen, straw, duneSand, basalt, basaltPale, scoria, lavaDark, shelfBed, deepBed, color, mix, tone} = t;
    const {colors, layers, layers2, rock, depth} = out;
    const w = s.weights;
    color.setRGB(0, 0, 0);
    for (const [zone, weight] of Object.entries(w)) {
        if (weight < 0.004 || zone === "farm_garden") continue;
        const [a, b] = palettes[zone];
        mix.copy(a).lerp(b, fbm(x * 0.07 + 11, z * 0.07 - 3));
        color.r += mix.r * weight;
        color.g += mix.g * weight;
        color.b += mix.b * weight;
    }
    // The savanna: straw where it is dry, greener where it is wetter (beside the woods and the river); the desert's sand.
    color.lerp(straw, w.grassland * 0.6);
    color.lerp(savannaGreen, w.grassland * smoothstep(0.28, 0.58, s.moisture) * 0.6);
    color.lerp(duneSand, w.desert * 0.65);
    // WORLD-LAYOUT v3 (the coordinator, 2026-12-02: "open land means grassland and meadow, not bare dirt"): where the woods'
    // trees were thinned to open country (`scenery.ts` v3Keeps' groves), meadow, not forest floor; the desert and the
    // savanna's dry ground broken by scrubby, tufted patches, not one flat colour.
    let open = 0;
    if (wildV3()) {
        open = w.woodland * (1 - v3TreeCover(x, z));
        color.lerp(mix.copy(meadowA).lerp(meadowB, fbm(x * 0.05 - 4, z * 0.05 + 6)), open * 0.85);
        const tufts = smoothstep(0.45, 0.7, fbm(x * 0.09 + 2, z * 0.09 - 8)) * 0.55 + smoothstep(0.5, 0.75, fbm(x * 0.025 - 9, z * 0.025 + 1)) * 0.3;
        color.lerp(scrub, (w.desert * 0.8 + w.grassland * 0.4) * tufts);
        // The tundra (WORLD-ART's ask): moss and lichen in olive, rust, ochre and grey-green patches, darker in the wet lows.
        const tundraShare = w.polar * (1 - s.ice);
        if (tundraShare > 0.01) {
            const n = fbm(x * 0.03 + 31, z * 0.03 - 17) * 3.99;
            const k = Math.floor(n);
            tone.copy(lichen[k]).lerp(lichen[(k + 1) % 4], smoothstep(0.3, 0.7, n - k));
            tone.lerp(bog, smoothstep(0.55, 0.8, s.moisture) * smoothstep(3, 0.5, s.height) * 0.6 + 0.25 * smoothstep(0.55, 0.75, fbm(x * 0.08 - 5, z * 0.08 + 9)));
            color.lerp(tone, tundraShare * 0.7);
        }
    }
    // The mountains' alpine meadows green above the tree line, the cove's tundra olive.
    color.lerp(alpine, w.mountains * smoothstep(26, 40, s.height) * (1 - smoothstep(44, 52, s.height)) * 0.45);
    color.lerp(tundra, w.polar * (1 - s.ice) * 0.4);
    // p5 (crater): the old volcano's ground: dark basalt in layered bands (the cone's lava beds showing on its walls and
    // flanks), rusty scoria in patches, the old flows darker still with paler levees; the caldera's warm bench meadow.
    const volcanic = s.crater.volcanic;
    const meadow = s.height > 0 ? smoothstep(-5.5, -9, s.crater.rim) * smoothstep(-0.5, 1.5, s.crater.shore) : 0;
    if (volcanic > 0.01 && s.height > 0.3) {
        const beds = 0.5 + 0.5 * Math.sin(s.height * 0.85 + 2.6 * fbm(x * 0.045 + 7, z * 0.045 - 3));
        tone.copy(basalt).lerp(basaltPale, beds * 0.7);
        tone.lerp(scoria, smoothstep(0.52, 0.74, fbm(x * 0.04 + 19, z * 0.04 + 4)) * 0.75);
        const lava = lavaFlow(x, z);
        tone.lerp(lavaDark, lava.flow * 0.85).lerp(basaltPale, lava.levee * 0.5);
        color.lerp(tone, volcanic * (1 - meadow) * 0.86);
    }
    color.lerp(alpine, meadow * 0.7);
    const beach = (1 - smoothstep(0.45, 1, s.land)) * (1 - w.polar) * (1 - s.cliff);
    tone.copy(sand).lerp(warmSand, Math.min(w.grassland + w.desert + s.temperature * 0.3, 1) * 0.8);
    color.lerp(tone, beach * 0.85);
    if (s.height < 0) {
        mix.copy(seaFloor).lerp(reefFloor, s.reef);
        if (wildV3()) mix.lerp(coralHeads, s.reef * 0.45 * smoothstep(0.55, 0.75, fbm(x * 0.12 + 6, z * 0.12 - 2)));
        color.lerp(mix, smoothstep(0.2, 3, -s.height));
    }
    // p5: the crater lake's bed: pale shelves (turquoise through the shallow water), dark in its deep middle.
    if (s.crater.shore < 0 && s.height < CRATER.level) color.copy(shelfBed).lerp(deepBed, smoothstep(1.2, 5, CRATER.level - s.height));
    colors[i * 3] = color.r;
    colors[i * 3 + 1] = color.g;
    colors[i * 3 + 2] = color.b;
    // The tundra holds snow in patches (and in the coldest hollows), the ice shelf is all snow.
    const patches = smoothstep(0.5, 0.7, fbm(x * 0.06 + 3, z * 0.06 - 9));
    // (v3: the shared rule, `habitat.ts` wildGroundSnow, which the floor's lists read too.)
    const snow = wildV3() ? wildGroundSnow(s, x, z) : Math.max(w.polar * smoothstep(0.3, 1, s.land) * smoothstep(0.24, 0.08, s.temperature) * (0.4 + 0.6 * patches), s.ice);
    layers[i * 4] = Math.min(1, beach + w.desert * 1.1 + w.seashore * 0.6 * (1 - s.cliff) + (s.height < 0 ? s.reef : 0));
    layers[i * 4 + 1] = Math.min(1, w.wetland * smoothstep(0.2, 1, s.land) * (1 - beach) + s.estuary * (1 - smoothstep(0.4, 1.6, s.height)) * 0.8);
    layers[i * 4 + 2] = 0;
    layers[i * 4 + 3] = snow;
    const land = smoothstep(0.3, 1, s.land);
    layers2[i * 4] = (w.rainforest + w.woodland + w.mountains * 0.35 * (1 - smoothstep(34, 44, s.height))) * land * (1 - snow);
    layers2[i * 4 + 1] = (w.grassland + w.desert * 0.2 + w.mountains * 0.3) * land;
    if (open > 0) {
        layers2[i * 4] *= 1 - open;
        layers2[i * 4 + 1] = Math.min(1, layers2[i * 4 + 1] + open * land);
    }
    const lakeBank = smoothstep(lakeEdge(x, z) + 5, lakeEdge(x, z) + 0.5, Math.hypot(x - LAKE.x, z - LAKE.z));
    const craterBank = Math.max(smoothstep(4.5, 0.5, s.crater.shore), s.outlet && s.outlet.beyond < 0.5 ? smoothstep(s.outlet.width + 3.5, s.outlet.width + 0.5, s.outlet.d) : 0);
    layers2[i * 4 + 2] = Math.max(lakeBank, craterBank, smoothstep(s.riverHit.width + 4, s.riverHit.width + 0.5, s.river) * (s.inland > 3 ? 1 : 0), w.wetland * 0.6) * (1 - snow);
    if (meadow > 0) layers2[i * 4 + 1] = Math.max(layers2[i * 4 + 1], meadow * land);
    layers2[i * 4 + 3] = s.cliff;
    rock[i * 3 + 1] = Math.min(1, w.mountains * smoothstep(14, 30, s.height) + smoothstep(34, 48, s.height)) * (1 - w.polar * (1 - smoothstep(20, 30, s.height)));
    if (volcanic > 0.01) rock[i * 3 + 1] = Math.max(rock[i * 3 + 1] * (1 - meadow), volcanic * (1 - meadow) * 0.9);
    rock[i * 3 + 2] = s.fresh;
    // The water's depth map: depth (r, /12), reef (g), fresh (b), the river's flow (a: 0.5…1, its way downstream).
    const at = i * 4;
    const water = s.freshLevel !== null && s.fresh > 0.02 ? Math.max(s.freshLevel - s.height, 0) : Math.max(-s.height, 0);
    depth[at] = Math.min(255, Math.round((water / 12) * 255));
    depth[at + 1] = Math.round(s.reef * 255);
    depth[at + 2] = Math.round(s.fresh * 255);
    const inLake = Math.hypot(x - LAKE.x, z - LAKE.z) < lakeEdge(x, z) + 2;
    if (s.fresh > 0.02 && s.outlet && s.crater.shore > 1.5 && s.outlet.d < s.outlet.width + 1.5) {
        // p5: the crater lake's outlet runs to the falls' lip (south, a little west).
        let angle = Math.atan2(s.outlet.dz, s.outlet.dx);
        if (angle < 0) angle += Math.PI * 2;
        depth[at + 3] = angle <= Math.PI ? Math.round((0.5 + angle / (Math.PI * 2)) * 255) : 0;
    } else if (s.fresh > 0.02 && !inLake && s.river < s.riverHit.width + 1.5) {
        let angle = Math.atan2(s.riverHit.dz, s.riverHit.dx);
        if (angle < 0) angle += Math.PI * 2;
        // (The water decodes 0.5…1 as a flow; the river runs south, so its angle is in 0…π.)
        depth[at + 3] = angle <= Math.PI ? Math.round((0.5 + angle / (Math.PI * 2)) * 255) : 0;
    }
}

export function wildGroundArrays(): WildGround {
    const segments = WILD_SEGMENTS;
    const size = segments + 1;
    const count = size * size;
    const half = WILD_HALF;
    const segment = (half * 2) / segments;
    const positions = new Float32Array(count * 3);
    const uvs = new Float32Array(count * 2);
    for (let row = 0; row < size; row++) {
        for (let column = 0; column < size; column++) {
            const i = row * size + column;
            positions[i * 3] = column * segment - half;
            positions[i * 3 + 2] = row * segment - half;
            uvs[i * 2] = column / segments;
            uvs[i * 2 + 1] = 1 - row / segments;
        }
    }
    const index = new Uint32Array(segments * segments * 6);
    let k = 0;
    for (let row = 0; row < segments; row++) {
        for (let column = 0; column < segments; column++) {
            const a = column + size * row;
            const b = column + size * (row + 1);
            const c = column + 1 + size * (row + 1);
            const d = column + 1 + size * row;
            index[k++] = a;
            index[k++] = b;
            index[k++] = d;
            index[k++] = b;
            index[k++] = c;
            index[k++] = d;
        }
    }
    const colors = new Float32Array(count * 3);
    const layers = new Float32Array(count * 4);
    const layers2 = new Float32Array(count * 4);
    const rock = new Float32Array(count * 3);
    const depth = new Uint8Array(count * 4);
    const heights = new Float32Array(count);
    const freshLevels = new Float32Array(count);
    const samples: WildGroundSample[] = new Array(count);
    const tones = groundTones();
    const out = {colors, layers, layers2, rock, depth};
    const patch = arkPatch();
    if (patch) {
        patchedGround(patch, {size, segment, positions, heights, freshLevels, samples, tones, out});
    } else {
        for (let i = 0; i < count; i++) {
            const x = positions[i * 3];
            const z = positions[i * 3 + 2];
            const s = sampleWildGround(x, z);
            samples[i] = s;
            positions[i * 3 + 1] = s.height;
            heights[i] = s.height;
            freshLevels[i] = s.freshLevel ?? Number.NaN;
            shadeVertex(tones, s, x, z, i, out);
        }
    }
    // Scree at the foot of the steep faces, and ambient occlusion from the ground's own shape.
    for (let row = 0; row < size; row++) {
        for (let column = 0; column < size; column++) {
            const i = row * size + column;
            const l = heights[row * size + Math.max(column - 1, 0)];
            const r = heights[row * size + Math.min(column + 1, size - 1)];
            const u = heights[Math.max(row - 1, 0) * size + column];
            const d = heights[Math.min(row + 1, size - 1) * size + column];
            const slope = Math.hypot(r - l, d - u) / (2 * segment);
            rock[i * 3] = smoothstep(0.55, 1.05, slope) * Math.min(1, samples[i].weights.mountains * 1.5 + samples[i].cliff) * (1 - layers[i * 4 + 3]);
            let sum = 0;
            let n = 0;
            for (let dr = -3; dr <= 3; dr += 3) {
                for (let dc = -3; dc <= 3; dc += 3) {
                    const rr = row + dr;
                    const cc = column + dc;
                    if (rr < 0 || cc < 0 || rr >= size || cc >= size || (!dr && !dc)) continue;
                    sum += heights[rr * size + cc];
                    n++;
                }
            }
            const ao = 1 - Math.min(Math.max(sum / n - heights[i], 0) * 0.16, 0.38);
            colors[i * 3] *= ao;
            colors[i * 3 + 1] *= ao;
            colors[i * 3 + 2] *= ao;
        }
    }
    const normals = new Float32Array(count * 3);
    for (let t = 0; t < index.length; t += 3) {
        const vA = index[t] * 3;
        const vB = index[t + 1] * 3;
        const vC = index[t + 2] * 3;
        const cbx = positions[vC] - positions[vB];
        const cby = positions[vC + 1] - positions[vB + 1];
        const cbz = positions[vC + 2] - positions[vB + 2];
        const abx = positions[vA] - positions[vB];
        const aby = positions[vA + 1] - positions[vB + 1];
        const abz = positions[vA + 2] - positions[vB + 2];
        const nx = cby * abz - cbz * aby;
        const ny = cbz * abx - cbx * abz;
        const nz = cbx * aby - cby * abx;
        for (const v of [vA, vB, vC]) {
            normals[v] += nx;
            normals[v + 1] += ny;
            normals[v + 2] += nz;
        }
    }
    for (let i = 0; i < count; i++) {
        const l = Math.hypot(normals[i * 3], normals[i * 3 + 1], normals[i * 3 + 2]) || 1;
        normals[i * 3] /= l;
        normals[i * 3 + 1] /= l;
        normals[i * 3 + 2] /= l;
    }
    // The fresh water's surface under each vertex for the ground shader's bed (P2): its own level where it has one, else
    // its neighbours' (so the level stays the water's across the bank's triangles, where the fresh weight crosses 0.5),
    // else the fixed level (0: the sea's rule applies there anyway).
    const freshBed = new Float32Array(count);
    for (let row = 0; row < size; row++) {
        for (let column = 0; column < size; column++) {
            const i = row * size + column;
            let level = freshLevels[i];
            if (Number.isNaN(level)) {
                for (let dr = -1; dr <= 1; dr++) {
                    for (let dc = -1; dc <= 1; dc++) {
                        const rr = row + dr;
                        const cc = column + dc;
                        if (rr < 0 || cc < 0 || rr >= size || cc >= size) continue;
                        const near = freshLevels[rr * size + cc];
                        if (!Number.isNaN(near) && (Number.isNaN(level) || near > level)) level = near;
                    }
                }
            }
            freshBed[i] = Number.isNaN(level) ? 0 : level;
        }
    }
    return {size, positions, normals, uvs, index, colors, layers, layers2, rock, depth, freshLevels, freshBed};
}

/** REPLAY-FAST: outside the patch the ground is sampled every this many vertices (8.8 m), the rest between them. */
const PATCH_STRIDE = 8;
/** And it is sampled in full this many vertices past the patch's edge (the scree's and the shading's reach, and some). */
const PATCH_BORDER = 6;

/**
 * REPLAY-FAST (`world-patch.ts`): the replay page's ground, every vertex inside the patch (and a border round it) sampled
 * as the whole build samples it, the real ground (`realWildGround`, never the patch's open sea); outside it only every
 * `PATCH_STRIDE`th row and column, the vertices between them taken bilinearly from those four (their heights, colours,
 * layers and water), so the land past the patch is there and its shape the island's, drawn coarser, as the far view is.
 */
function patchedGround(patch: ArkPatch, a: {size: number; segment: number; positions: Float32Array; heights: Float32Array; freshLevels: Float32Array; samples: WildGroundSample[]; tones: GroundTones; out: ShadeOut}): void {
    const {size, segment, positions, heights, freshLevels, samples, tones, out} = a;
    const pad = PATCH_BORDER * segment;
    const last = size - 1;
    const onLattice = (k: number) => k % PATCH_STRIDE === 0 || k === last;
    const inside = (x: number, z: number) => x >= patch.x0 - pad && x <= patch.x1 + pad && z >= patch.z0 - pad && z <= patch.z1 + pad;
    const sampled = new Uint8Array(size * size);
    for (let row = 0; row < size; row++) {
        for (let column = 0; column < size; column++) {
            const i = row * size + column;
            const x = positions[i * 3];
            const z = positions[i * 3 + 2];
            if (!inside(x, z) && !(onLattice(row) && onLattice(column))) continue;
            const s = realWildGround(x, z);
            samples[i] = s;
            positions[i * 3 + 1] = s.height;
            heights[i] = s.height;
            freshLevels[i] = s.freshLevel ?? Number.NaN;
            shadeVertex(tones, s, x, z, i, out);
            sampled[i] = 1;
        }
    }
    const lower = (k: number) => Math.min(Math.floor(k / PATCH_STRIDE) * PATCH_STRIDE, last);
    const upper = (k: number) => Math.min(lower(k) + PATCH_STRIDE, last);
    const {colors, layers, layers2, rock, depth} = out;
    const blend = (array: Float32Array | Uint8Array, width: number, i: number, corners: number[], weights: number[], round: boolean) => {
        for (let c = 0; c < width; c++) {
            let v = 0;
            for (let k = 0; k < 4; k++) v += array[corners[k] * width + c] * weights[k];
            array[i * width + c] = round ? Math.round(v) : v;
        }
    };
    for (let row = 0; row < size; row++) {
        const r0 = lower(row);
        const r1 = upper(row);
        const tz = r1 > r0 ? (row - r0) / (r1 - r0) : 0;
        for (let column = 0; column < size; column++) {
            const i = row * size + column;
            if (sampled[i]) continue;
            const c0 = lower(column);
            const c1 = upper(column);
            const tx = c1 > c0 ? (column - c0) / (c1 - c0) : 0;
            const corners = [r0 * size + c0, r0 * size + c1, r1 * size + c0, r1 * size + c1];
            const weights = [(1 - tx) * (1 - tz), tx * (1 - tz), (1 - tx) * tz, tx * tz];
            let h = 0;
            for (let k = 0; k < 4; k++) h += heights[corners[k]] * weights[k];
            heights[i] = h;
            positions[i * 3 + 1] = h;
            // (Its water, its sample (the scree reads its weights): the nearest corner's.)
            const nearest = corners[(tx < 0.5 ? 0 : 1) + (tz < 0.5 ? 0 : 2)];
            freshLevels[i] = freshLevels[nearest];
            samples[i] = samples[nearest];
            blend(colors, 3, i, corners, weights, false);
            blend(layers, 4, i, corners, weights, false);
            blend(layers2, 4, i, corners, weights, false);
            blend(rock, 3, i, corners, weights, false);
            blend(depth, 4, i, corners, weights, true);
        }
    }
}

/** A block of the ground's vertices: columns `col0…col1` and rows `row0…row1` of the whole grid, both ends in. */
export type GroundRange = {col0: number; col1: number; row0: number; row1: number};

/**
 * WORLD-LAYOUT streaming (a): the ground's arrays for one block of vertices only, to the bit what `wildGroundArrays`
 * gives those vertices (a test: src/lib/ark-wild-ground-block.test.ts). It samples the block and a border of 3 (the
 * ambient occlusion's reach; the slope, the normals and the fresh bed reach 1), the border clamped to the island's
 * edge as the whole build's neighbours are, and sums each vertex's normal over the same triangles in the same order.
 * Its arrays are laid out `size` (the block's columns) to a row; `index` is empty (a tile makes its own).
 */
export function wildGroundBlock(range: GroundRange): WildGround & {rows: number} {
    const segments = WILD_SEGMENTS;
    const size = segments + 1;
    const half = WILD_HALF;
    const segment = (half * 2) / segments;
    const BORDER = 3;
    // The sampled region (block and border, inside the island's grid).
    const c0 = Math.max(range.col0 - BORDER, 0);
    const c1 = Math.min(range.col1 + BORDER, size - 1);
    const r0 = Math.max(range.row0 - BORDER, 0);
    const r1 = Math.min(range.row1 + BORDER, size - 1);
    const width = c1 - c0 + 1;
    const height = r1 - r0 + 1;
    const at = (row: number, column: number) => (row - r0) * width + (column - c0);
    const heights = new Float32Array(width * height);
    const levels = new Float32Array(width * height);
    const px = new Float32Array(width * height * 3);
    for (let row = r0; row <= r1; row++) {
        for (let column = c0; column <= c1; column++) {
            const j = at(row, column);
            px[j * 3] = column * segment - half;
            px[j * 3 + 2] = row * segment - half;
        }
    }
    // The block's own vertices, shaded; the border's only sampled for its height and fresh level.
    const columns = range.col1 - range.col0 + 1;
    const rows = range.row1 - range.row0 + 1;
    const count = columns * rows;
    const positions = new Float32Array(count * 3);
    const uvs = new Float32Array(count * 2);
    const colors = new Float32Array(count * 3);
    const layers = new Float32Array(count * 4);
    const layers2 = new Float32Array(count * 4);
    const rock = new Float32Array(count * 3);
    const depth = new Uint8Array(count * 4);
    const freshLevels = new Float32Array(count);
    const samples: WildGroundSample[] = new Array(count);
    const tones = groundTones();
    const out = {colors, layers, layers2, rock, depth};
    for (let row = r0; row <= r1; row++) {
        for (let column = c0; column <= c1; column++) {
            const j = at(row, column);
            const x = px[j * 3];
            const z = px[j * 3 + 2];
            // (The real ground, the replay page's patch or none: a tile is drawn as the ground's mesh is, `patchedGround`.)
            const s = realWildGround(x, z);
            heights[j] = s.height;
            px[j * 3 + 1] = s.height;
            levels[j] = s.freshLevel ?? Number.NaN;
            if (row < range.row0 || row > range.row1 || column < range.col0 || column > range.col1) continue;
            const i = (row - range.row0) * columns + (column - range.col0);
            samples[i] = s;
            positions[i * 3] = x;
            positions[i * 3 + 1] = s.height;
            positions[i * 3 + 2] = z;
            uvs[i * 2] = column / segments;
            uvs[i * 2 + 1] = 1 - row / segments;
            freshLevels[i] = levels[j];
            shadeVertex(tones, s, x, z, i, out);
        }
    }
    // Scree and ambient occlusion, as the whole build's (its neighbours clamped to the island's grid).
    for (let row = range.row0; row <= range.row1; row++) {
        for (let column = range.col0; column <= range.col1; column++) {
            const i = (row - range.row0) * columns + (column - range.col0);
            const l = heights[at(row, Math.max(column - 1, 0))];
            const r = heights[at(row, Math.min(column + 1, size - 1))];
            const u = heights[at(Math.max(row - 1, 0), column)];
            const d = heights[at(Math.min(row + 1, size - 1), column)];
            const slope = Math.hypot(r - l, d - u) / (2 * segment);
            rock[i * 3] = smoothstep(0.55, 1.05, slope) * Math.min(1, samples[i].weights.mountains * 1.5 + samples[i].cliff) * (1 - layers[i * 4 + 3]);
            let sum = 0;
            let n = 0;
            for (let dr = -3; dr <= 3; dr += 3) {
                for (let dc = -3; dc <= 3; dc += 3) {
                    const rr = row + dr;
                    const cc = column + dc;
                    if (rr < 0 || cc < 0 || rr >= size || cc >= size || (!dr && !dc)) continue;
                    sum += heights[at(rr, cc)];
                    n++;
                }
            }
            const ao = 1 - Math.min(Math.max(sum / n - heights[at(row, column)], 0) * 0.16, 0.38);
            colors[i * 3] *= ao;
            colors[i * 3 + 1] *= ao;
            colors[i * 3 + 2] *= ao;
        }
    }
    // Normals: the cells touching the block, in the whole index's order (row by row, two triangles a cell), each
    // triangle's (C - B) × (A - B) added in float32 to its corners, so every vertex sums the same terms in the same order.
    const sums = new Float32Array(width * height * 3);
    const add = (j: number, nx: number, ny: number, nz: number) => {
        sums[j * 3] += nx;
        sums[j * 3 + 1] += ny;
        sums[j * 3 + 2] += nz;
    };
    const triangle = (a: number, b: number, c: number) => {
        const vA = a * 3;
        const vB = b * 3;
        const vC = c * 3;
        const cbx = px[vC] - px[vB];
        const cby = px[vC + 1] - px[vB + 1];
        const cbz = px[vC + 2] - px[vB + 2];
        const abx = px[vA] - px[vB];
        const aby = px[vA + 1] - px[vB + 1];
        const abz = px[vA + 2] - px[vB + 2];
        const nx = cby * abz - cbz * aby;
        const ny = cbz * abx - cbx * abz;
        const nz = cbx * aby - cby * abx;
        add(a, nx, ny, nz);
        add(b, nx, ny, nz);
        add(c, nx, ny, nz);
    };
    for (let row = Math.max(range.row0 - 1, 0); row <= Math.min(range.row1, segments - 1); row++) {
        for (let column = Math.max(range.col0 - 1, 0); column <= Math.min(range.col1, segments - 1); column++) {
            const a = at(row, column);
            const b = at(row + 1, column);
            const c = at(row + 1, column + 1);
            const d = at(row, column + 1);
            triangle(a, b, d);
            triangle(b, c, d);
        }
    }
    const normals = new Float32Array(count * 3);
    const freshBed = new Float32Array(count);
    for (let row = range.row0; row <= range.row1; row++) {
        for (let column = range.col0; column <= range.col1; column++) {
            const i = (row - range.row0) * columns + (column - range.col0);
            const j = at(row, column);
            // (Normalised as the whole build's: in float32, as its array divides in place.)
            const sx = sums[j * 3];
            const sy = sums[j * 3 + 1];
            const sz = sums[j * 3 + 2];
            const length = Math.hypot(sx, sy, sz) || 1;
            normals[i * 3] = sx / length;
            normals[i * 3 + 1] = sy / length;
            normals[i * 3 + 2] = sz / length;
            let level = levels[j];
            if (Number.isNaN(level)) {
                for (let dr = -1; dr <= 1; dr++) {
                    for (let dc = -1; dc <= 1; dc++) {
                        const rr = row + dr;
                        const cc = column + dc;
                        if (rr < 0 || cc < 0 || rr >= size || cc >= size) continue;
                        const near = levels[at(rr, cc)];
                        if (!Number.isNaN(near) && (Number.isNaN(level) || near > level)) level = near;
                    }
                }
            }
            freshBed[i] = Number.isNaN(level) ? 0 : level;
        }
    }
    return {size: columns, rows, positions, normals, uvs, index: new Uint32Array(0), colors, layers, layers2, rock, depth, freshLevels, freshBed};
}
