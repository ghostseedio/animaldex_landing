/**
 * WORLD-ART: the hero landforms (the owner: "use tripo for any land maybe or where you think it could improve
 * graphics"; "i want map to feel big"). Tripo text-to-model meshes made into the rock library's files
 * (`scripts/ark-assets/tripo_rock.py`: vertex colours, foot at y 0, three LODs, in public/ark/assets/v1/rocks/), placed
 * over the whole island, pure (seeded by cell), and drawn instanced, each kind's near pieces at lod0 and the rest at lod1.
 *
 * The coordinator's ruling (2026-12-02: "the pieces read as dropped-in props"): they grow where the land would make
 * them, in groups, and belong to the ground under them.
 * - Sea stacks: groups of 2–4 of different heights off the cliffed points, each on a wave-cut platform with surf round it.
 * - Hoodoos: groups round a sandstone butte in the desert, banded ochre, buff and rust with a lighter cap.
 * - Glacier blocks: at the ice shelf's calving front, and bergy bits floating in the water off it (never inland).
 * - Termite mounds: a few tall rust-red ones in the savanna.
 * - Every land piece's foot takes the ground's colour and stands in an apron of scree or sand; smooth shading.
 *
 * `landformPieces()` lists every piece with its footprint radius and height, for WORLD-WILD's colliders.
 * The ice floes are the snow kit's (`art/snow-render.ts`), drawn from the same library files.
 *
 * x east, z south, y up, metres; v3 only.
 */

import {gridSteps} from "@/ark-scene/islands/wild/terrain-cache";
import {
    BufferAttribute, BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh,
    MeshBasicMaterial, MeshStandardMaterial, type PerspectiveCamera, Quaternion, Vector3
} from "three";
import {GLTFLoader} from "three/examples/jsm/loaders/GLTFLoader.js";
import {MeshoptDecoder} from "three/examples/jsm/libs/meshopt_decoder.module.js";
import type {ArkSceneModule, ArkSceneModuleContext} from "@/ark-scene/scene-modules";
import {ASSET_BASE} from "@/ark-scene/tree-pick";
import {gpuNodes, gpuPort} from "@/ark-scene/gpu/ports";
import {arkWildWorld} from "@/ark-scene/world";
import {onWildLayout, wildV3} from "@/ark-scene/islands/wild/layout";
import {sampleWildGround} from "@/ark-scene/islands/wild/ground";
import {habitatBandOf, type HabitatBand, wildGroundSnow} from "@/ark-scene/islands/wild/habitat";
import {hash} from "@/ark-scene/islands/wild/art/jungle-plants";
import kit from "@/ark-scene/islands/wild/art/landform-assets.json";
import {COVE, coveDistance} from "@/ark-scene/islands/wild/fields";
import {CRATER, outletAt} from "@/ark-scene/islands/wild/crater";
import {barrelCactusGeometry, grassTuftGeometry, nestGeometry, rubbleMaterial, sageLeafTexture, sandstoneColumnGeometry, sandstoneMaterial, scrubGeometry, scrubOf, type Scrub, skirtClearance, snagGeometry, talusGeometry, talusMatrix, talusOf, type TalusBlock, TALUS_VARIANTS, topDressingOf, type TopItem, type TopKind, yuccaGeometry} from "@/ark-scene/islands/wild/art/sandstone";

/** A library piece: its file id, its height as made (m), its footprint's half-width at that height (m). */
type KitAsset = {height: number; radius: number};
export const LANDFORM_ASSETS = (kit as unknown as {assets: Record<string, KitAsset>}).assets;

type Sample = ReturnType<typeof sampleWildGround>;

/** Scattered pieces: by band, how many a hectare, size range (a factor on the made size), sink, stretch (y) range. */
type Rule = {asset: string; bands: readonly HabitatBand[]; perHa: number; size: readonly [number, number]; sink: number; stretch?: readonly [number, number]; lie?: boolean; /** No scree apron (plants, logs). */ bare?: boolean; test?: (s: Sample, x: number, z: number) => boolean};
const RULES: readonly Rule[] = [
    {asset: "outcrop-a", bands: ["snowfield", "scree", "alpine", "tundra"], perHa: 2.5, size: [0.8, 1.6], sink: 0.25},
    {asset: "outcrop-b", bands: ["snowfield", "scree", "alpine", "polar_shore"], perHa: 2, size: [0.8, 1.5], sink: 0.25},
    {asset: "snow-boulder-a", bands: ["snowfield", "tundra", "polar_shore", "alpine"], perHa: 4, size: [0.6, 1.4], sink: 0.12},
    {asset: "lava-rock-a", bands: ["volcanic", "caldera"], perHa: 8, size: [0.6, 1.6], sink: 0.2},
    {asset: "termite-mound-a", bands: ["savanna"], perHa: 0.5, size: [1.2, 1.9], sink: 0.06, stretch: [1, 1.4]},
    // The jungle's hero plants (a few a hectare among WORLD-WILD's trees and this lane's understorey).
    {asset: "jungle-log-a", bands: ["jungle", "rainforest", "cloud_forest"], perHa: 0.8, size: [0.8, 1.25], sink: 0.2, bare: true},
    {asset: "jungle-roots-a", bands: ["jungle", "rainforest", "cloud_forest"], perHa: 1.2, size: [0.8, 1.2], sink: 0.05, bare: true},
    {asset: "travellers-palm-a", bands: ["jungle", "rainforest"], perHa: 1.4, size: [0.7, 1.1], sink: 0.02, bare: true},
    {asset: "driftwood-a", bands: ["seashore", "polar_shore"], perHa: 3, size: [1.6, 2.6], sink: 0.1, lie: true, test: (s) => s.height > 0.25 && s.height < 1.6}
];

/** The ground's colour under a piece by band (the foot and its apron take it): sRGB. */
const GROUND: Partial<Record<HabitatBand, string>> = {
    jungle: "#4b5a2e", rainforest: "#465a2c", cloud_forest: "#4f5f3a", desert: "#c89a5e", savanna: "#a7854f", grassland: "#8e8a58", dry_forest: "#8a7650", seashore: "#d4c29a", polar_shore: "#b4b8b0",
    tundra: "#8d9472", alpine: "#7f8768", scree: "#8b8681", volcanic: "#3e3835", caldera: "#4a443e", snowfield: "#e8eef4", glacier: "#e4ecf3",
    ice: "#e4ecf3", sea: "#3c3935", polar_sea: "#cfdbe6"
};
const SNOW = "#e8eef4";

/** How each kind is painted: its own vertex colours, sandstone strata, or one earth colour; how far up the foot blends. */
type Paint = {mode: 0 | 1 | 2; foot: number; body?: string; band?: string; cap?: string; /** Snow dusting its upward faces (0…1). */ snow?: number};
const PAINT: Record<string, Paint> = {
    "mesa-arch-a": {mode: 1, foot: 0.12, body: "#c88a4e", band: "#a2552f", cap: "#c9a36e"},
    "fjord-wall-a": {mode: 0, foot: 0.05, snow: 0.8},
    "jungle-log-a": {mode: 0, foot: 0.12},
    "jungle-roots-a": {mode: 0, foot: 0.05},
    "travellers-palm-a": {mode: 0, foot: 0},
    // (The crater rim's rock: dark grey-brown, snow dusting its tops; the coordinator, 2026-12-02.)
    "crater-crag-a": {mode: 2, foot: 0.2, body: "#6b6158", snow: 0.85},
    "crater-ridge-a": {mode: 2, foot: 0.25, body: "#6b6158", snow: 0.85},
    "butte-a": {mode: 1, foot: 0.08, body: "#c88a4e", band: "#a2552f", cap: "#e3c592"},
    "termite-mound-a": {mode: 2, foot: 0.1, body: "#a4532f"},
    "sea-stack-a": {mode: 0, foot: 0.06},
    "driftwood-a": {mode: 0, foot: 0},
    "glacier-block-a": {mode: 0, foot: 0.08},
    "glacier-block-b": {mode: 0, foot: 0.08}
};
const paintOf = (asset: string): Paint => PAINT[asset] ?? {mode: 0, foot: 0.16};

export type LandformPiece = {
    asset: string; x: number; y: number; z: number; yaw: number; scale: number; /** y scale on top of `scale`. */ stretch: number;
    radius: number; height: number; lie: boolean; /** Floating in the sea (a bergy bit): no collider wanted. */ float: boolean;
    /** The ground's colour at its foot (sRGB hex) and its apron ("scree", "platform" in the sea, or none). */ ground: string; apron: "scree" | "platform" | null;
};

function groundOf(s: Sample, x: number, z: number, band: HabitatBand | null): string {
    if (band && band !== "sea" && band !== "polar_sea" && wildGroundSnow(s, x, z) > 0.4) return SNOW;
    return (band && GROUND[band]) ?? "#8b8681";
}

const FJORD_WALLS = false;
let pieces: LandformPiece[] | null = null;
let talus: Array<{id: string; block: TalusBlock}> | null = null;

/** Every hero piece on the island (v3; none on v2). */
export function landformPieces(): LandformPiece[] {
    if (pieces) return pieces;
    const steps = landformSteps();
    for (;;) {
        const step = steps.next();
        if (step.done) return step.value;
    }
}

/**
 * The same pieces, laid out with a pause between rows (ARK-SMOOTH: seconds of ground samples at a phone's speed, one task
 * while the Ark loaded): `runtime/prewarm.ts` takes it in slices. The same pieces in the same order.
 */
export function* landformSteps(): Generator<void, LandformPiece[]> {
    if (pieces) return pieces;
    if (!wildV3()) return [];
    // (The habitat bands read the slopes' 2 m grid: sampled in pieces first.)
    yield* gridSteps();
    const out: LandformPiece[] = [];
    const clear = (x: number, z: number, radius: number) => !out.some((p) => Math.hypot(p.x - x, p.z - z) < (p.radius + radius) * 0.85);
    // (Seated on the lowest ground under its footprint, sunk a share of its height: never floating.)
    const lowest = (x: number, z: number, r: number, h0: number) => {
        let low = h0;
        for (let q = 0; q < 6; q++) low = Math.min(low, sampleWildGround(x + Math.cos(q * 1.047) * r, z + Math.sin(q * 1.047) * r).height);
        return low;
    };
    const put = (asset: string, x: number, z: number, scale: number, stretch: number, sink: number, seed: number, opts: {lie?: boolean; float?: boolean; crest?: boolean; apron?: LandformPiece["apron"]; s?: Sample} = {}) => {
        const made = LANDFORM_ASSETS[asset];
        if (!made) return false;
        const lie = Boolean(opts.lie);
        const radius = (lie ? made.height / 2 : made.radius) * scale;
        if (!clear(x, z, radius)) return false;
        const s = opts.s ?? sampleWildGround(x, z);
        const height = (lie ? made.radius * 2 : made.height) * scale * stretch;
        const band = habitatBandOf(s, x, z);
        let y: number;
        if (opts.float) y = -0.62 * height;
        // (On a crest the footprint's lowest ground is down the slopes: seated on the crest itself.)
        else if (opts.crest) y = s.height - sink * height;
        else y = lowest(x, z, radius * 0.8, s.height) - sink * height + (lie ? made.radius * scale : 0);
        out.push({asset, x, y, z, yaw: hash(seed) * Math.PI * 2, scale, stretch, radius, height, lie, float: Boolean(opts.float), ground: groundOf(s, x, z, band), apron: opts.apron === undefined ? (lie || opts.float ? null : "scree") : opts.apron});
        return true;
    };

    // Sea stacks: off the cliffed points, groups of 2–4 of different heights, each on its wave-cut platform.
    if (LANDFORM_ASSETS["sea-stack-a"]) {
        const STEP = 36;
        for (let i = -26; i < 26; i++) {
            yield;
            for (let k = -26; k < 26; k++) {
                if (hash(i * 3.1 + k * 17.3 + 400) > 0.55) continue;
                const ax = (i + 0.2 + 0.6 * hash(i * 5.3 + k + 401)) * STEP;
                const az = (k + 0.2 + 0.6 * hash(i + k * 4.1 + 402)) * STEP;
                const s = sampleWildGround(ax, az);
                if (!(s.height < -1 && s.height > -9 && s.inland > -45 && s.inland < -6)) continue;
                let cliff = s.cliff;
                for (let q = 0; q < 8; q++) {
                    const t = sampleWildGround(ax + Math.cos(q * 0.785) * 26, az + Math.sin(q * 0.785) * 26);
                    if (t.inland > 0) cliff = Math.max(cliff, t.cliff, smoothstep01((t.height - 3) / 8));
                }
                if (cliff < 0.3) continue;
                const n = 2 + Math.floor(hash(i * 7.7 + k * 2.3 + 403) * 3);
                for (let c = 0; c < n; c++) {
                    const a = hash(i + k * 9.1 + c * 1.7 + 404) * Math.PI * 2;
                    const d = c === 0 ? 0 : 9 + 10 * hash(i * 2.2 + k + c + 405);
                    const x = ax + Math.cos(a) * d;
                    const z = az + Math.sin(a) * d;
                    const t = sampleWildGround(x, z);
                    if (t.height > -0.8 || t.height < -9) continue;
                    // (The first the tallest; the rest stumps and half-heights.)
                    const scale = (c === 0 ? 1.1 : 0.55) + 0.6 * hash(i * 1.3 + k * 3.9 + c + 406);
                    const stretch = (c === 0 ? 1 : 0.5) + 0.6 * hash(i * 6.1 + k * 0.7 + c + 407);
                    put("sea-stack-a", x, z, scale, stretch, 0.05, i * 31.7 + k * 3.1 + c, {apron: "platform", s: t});
                }
            }
        }
    }

    // Hoodoos round a butte: the desert's set pieces (the butte behind, the hoodoos in front on a scree apron).
    {
        const STEP = 80;
        for (let i = -12; i < 12; i++) {
            yield;
            for (let k = -12; k < 12; k++) {
                if (hash(i * 11.3 + k * 5.9 + 500) > 0.7) continue;
                const ax = (i + 0.25 + 0.5 * hash(i * 2.9 + k + 501)) * STEP;
                const az = (k + 0.25 + 0.5 * hash(i + k * 3.3 + 502)) * STEP;
                const s = sampleWildGround(ax, az);
                if (habitatBandOf(s, ax, az) !== "desert" || s.fresh > 0.2) continue;
                const face = hash(i * 4.4 + k * 1.1 + 503) * Math.PI * 2;
                put("butte-a", ax, az, 0.9 + 0.6 * hash(i + k * 7.3 + 504), 1.15 + 0.5 * hash(i * 9 + k + 505), 0.06, i * 13 + k * 7 + 1, {s});
                const n = 3 + Math.floor(hash(i * 3.7 + k * 8.1 + 506) * 3);
                for (let c = 0; c < n; c++) {
                    const a = face + (hash(i + k + c * 2.1 + 507) - 0.5) * 1.8;
                    const d = 26 + 22 * hash(i * 1.7 + k * 2.7 + c + 508);
                    const x = ax + Math.cos(a) * d;
                    const z = az + Math.sin(a) * d;
                    const t = sampleWildGround(x, z);
                    if (habitatBandOf(t, x, z) !== "desert" || t.fresh > 0.2) continue;
                    put("mesa-arch-a", x, z, 0.45 + 0.6 * hash(i * 5.5 + k + c + 509), 0.8 + 0.5 * hash(i + k * 5.5 + c + 510), 0.08, i * 7.3 + k * 2.9 + c * 1.9, {s: t});
                }
            }
        }
    }

    // The crater's rim: crags on its towers and saw-toothed ridges along its saddles, on the crest the ground makes
    // (found by walking out across it), none in the outlet's notch.
    if (LANDFORM_ASSETS["crater-crag-a"] && LANDFORM_ASSETS["crater-ridge-a"]) {
        const N = 30;
        for (let c = 0; c < N; c++) {
            yield;
            if (hash(c * 3.3 + 700) > 0.5) continue;
            const a = ((c + 0.6 * hash(c * 1.7 + 701)) / N) * Math.PI * 2;
            let best = -Infinity;
            let bx = 0;
            let bz = 0;
            let bs: Sample | null = null;
            for (let r = CRATER.rim - 14; r <= CRATER.rim + 12; r += 1) {
                const x = CRATER.x + Math.cos(a) * r;
                const z = CRATER.z + Math.sin(a) * r;
                const s = sampleWildGround(x, z);
                if (s.height > best) {
                    best = s.height;
                    bx = x;
                    bz = z;
                    bs = s;
                }
            }
            if (!bs || outletAt(bx, bz).d < 12 || bs.fresh > 0.2) continue;
            // (A tower where the crest stands above its neighbours; a ridge laid along it in the saddles.)
            const side = (d: number) => sampleWildGround(CRATER.x + Math.cos(a + d) * (CRATER.rim), CRATER.z + Math.sin(a + d) * (CRATER.rim)).height;
            const tower = best > Math.max(side(0.12), side(-0.12)) - 0.5;
            const seed = c * 7.9 + 702;
            if (tower) put("crater-crag-a", bx, bz, 1.2 + 0.6 * hash(seed), 0.8 + 0.4 * hash(seed + 1), 0.45, seed, {s: bs, crest: true});
            else {
                // (Its length, the mesh's x, along the crest: its yaw the rim's tangent, give or take.)
                if (put("crater-ridge-a", bx, bz, 0.9 + 0.5 * hash(seed), 0.9 + 0.4 * hash(seed + 1), 0.5, seed, {s: bs, crest: true})) out[out.length - 1].yaw = -a - Math.PI / 2 + (hash(seed + 2) - 0.5) * 0.5;
            }
        }
    }

    // The frozen inlet's side walls: sheer cliff faces on its steep slopes, each turned to look down its slope at the ice.
    // (Off: the inlet's slopes are too gentle for a sheer face; the slabs stood out from them like hanging curtains. The
    // asset is in the library for when the ground has the walls.)
    if (FJORD_WALLS && LANDFORM_ASSETS["fjord-wall-a"]) {
        const G = 7;
        const h = (x: number, z: number) => sampleWildGround(x, z).height;
        for (let i = Math.floor((COVE.x - COVE.rx * 1.8) / G); i < Math.ceil((COVE.x + COVE.rx * 1.8) / G); i++) {
            yield;
            for (let k = Math.floor((COVE.z - COVE.rz * 1.5) / G); k < Math.ceil((COVE.z + COVE.rz * 1.5) / G); k++) {
                const x = (i + hash(i * 3.9 + k * 1.1 + 800)) * G;
                const z = (k + hash(i * 0.7 + k * 5.3 + 801)) * G;
                const c = coveDistance(x, z);
                if (c < 0.85 || c > 1.45) continue;
                const s = sampleWildGround(x, z);
                if (s.inland < 1 || s.inland > 18 || s.height < 2) continue;
                const dx = h(x + 4, z) - h(x - 4, z);
                const dz = h(x, z + 4) - h(x, z - 4);
                const fall = Math.hypot(dx, dz) / 8;
                if (fall < 0.45) continue;
                // (Its face, the mesh's +z, down the slope.)
                const seed = i * 17.3 + k * 2.1 + 802;
                if (put("fjord-wall-a", x, z, 0.7 + 0.5 * hash(seed), 0.8 + 0.5 * hash(seed + 1), 0.25, seed, {s})) out[out.length - 1].yaw = Math.atan2(-dx, -dz) + (hash(seed + 2) - 0.5) * 0.3;
            }
        }
    }

    // Bergy bits: glacier blocks floating in the water at the ice shelf's front (only there: never on the shelf or the land).
    if (LANDFORM_ASSETS["glacier-block-a"]) {
        const STEP = 10;
        for (let i = -84; i < 84; i++) {
            yield;
            for (let k = -84; k < 0; k++) {
                if (hash(i * 2.7 + k * 9.7 + 600) > 0.5) continue;
                const x = (i + hash(i * 1.1 + k * 4.3 + 601)) * STEP;
                const z = (k + hash(i * 6.7 + k * 0.9 + 602)) * STEP;
                const s = sampleWildGround(x, z);
                if (s.height > -0.5 || s.ice > 0.2) continue;
                let near = false;
                for (let q = 0; q < 8 && !near; q++) near = sampleWildGround(x + Math.cos(q * 0.785) * 18, z + Math.sin(q * 0.785) * 18).ice > 0.5;
                if (!near) continue;
                put(hash(i + k + 603) < 0.6 ? "glacier-block-a" : "glacier-block-b", x, z, 0.3 + 0.5 * hash(i * 3 + k + 604), 0.7 + 0.4 * hash(i + k * 3 + 605), 0, i * 5.1 + k * 1.3, {float: true, s});
            }
        }
    }

    // The scattered pieces, by band.
    const STEP = 20;
    const area = (STEP * STEP) / 10000;
    for (let i = -45; i < 45; i++) {
        yield;
        for (let k = -45; k < 45; k++) {
            const cx = (i + 0.5) * STEP;
            const cz = (k + 0.5) * STEP;
            const s0 = sampleWildGround(cx, cz);
            const band0 = habitatBandOf(s0, cx, cz);
            if (!band0) continue;
            RULES.forEach((rule, r) => {
                if (!LANDFORM_ASSETS[rule.asset] || !rule.bands.includes(band0)) return;
                const expected = rule.perHa * area;
                const n = Math.floor(expected) + (hash(i * 13.1 + k * 7.7 + r * 3.3) < expected - Math.floor(expected) ? 1 : 0);
                for (let c = 0; c < n; c++) {
                    const x = (i + hash(i * 5.1 + k * 2.9 + r + c * 0.31)) * STEP;
                    const z = (k + hash(i * 3.7 + k * 6.3 + r + c * 0.53)) * STEP;
                    const s = sampleWildGround(x, z);
                    if (habitatBandOf(s, x, z) !== band0 || (rule.test && !rule.test(s, x, z))) continue;
                    if (s.fresh > 0.2 || s.height < 0.2) continue;
                    const scale = rule.size[0] + (rule.size[1] - rule.size[0]) * hash(i * 1.9 + k * 8.3 + r * 0.7 + c);
                    const stretch = rule.stretch ? rule.stretch[0] + (rule.stretch[1] - rule.stretch[0]) * hash(i * 4.1 + k * 0.3 + r + c) : 1;
                    put(rule.asset, x, z, scale, stretch, rule.sink, i + k * 0.37 + r * 1.3 + c, {lie: rule.lie, s, apron: rule.bare ? null : undefined});
                }
            });
        }
    }
    return (pieces ??= out);
}

function smoothstep01(t: number): number {
    const c = Math.min(1, Math.max(0, t));
    return c * c * (3 - 2 * c);
}

onWildLayout(() => {
    pieces = null;
    talus = null;
});

/** Smooth normals that keep the meshes' per-triangle colours: each corner takes the mean of the faces at its point. */
export function smoothNormals(geometry: BufferGeometry): void {
    const pos = geometry.getAttribute("position");
    const index = geometry.getIndex();
    const tri = index ? index.count / 3 : pos.count / 3;
    const corner = (t: number, c: number) => (index ? index.getX(t * 3 + c) : t * 3 + c);
    const key = (v: number) => `${Math.round(pos.getX(v) * 500)},${Math.round(pos.getY(v) * 500)},${Math.round(pos.getZ(v) * 500)}`;
    const sum = new Map<string, Vector3>();
    const a = new Vector3();
    const b = new Vector3();
    const c = new Vector3();
    for (let t = 0; t < tri; t++) {
        const v0 = corner(t, 0);
        const v1 = corner(t, 1);
        const v2 = corner(t, 2);
        a.fromBufferAttribute(pos, v0);
        b.fromBufferAttribute(pos, v1).sub(a);
        c.fromBufferAttribute(pos, v2).sub(a);
        const n = b.cross(c);
        for (const v of [v0, v1, v2]) {
            const k = key(v);
            (sum.get(k) ?? sum.set(k, new Vector3()).get(k)!).add(n);
        }
    }
    // (ARK-SLOW 12-21, the story films' "black blocks": where the faces at a point cancel out (a thin leaf drawn as two
    // coincident sheets back to back: the traveller's palm's fans) their sum is the zero vector, normalize left it zero,
    // and the GPU's normalize of it is NaN: a NaN pixel beside the lens that the bloom spread into black rectangles. Such
    // a corner takes its own face's normal instead, and a corner of a degenerate face points up.)
    const own = new Float32Array(pos.count * 3);
    for (let t = 0; t < tri; t++) {
        const v0 = corner(t, 0);
        a.fromBufferAttribute(pos, v0);
        b.fromBufferAttribute(pos, corner(t, 1)).sub(a);
        c.fromBufferAttribute(pos, corner(t, 2)).sub(a);
        const n = b.cross(c);
        const l = n.length();
        for (const v of [v0, corner(t, 1), corner(t, 2)]) {
            if (own[v * 3] !== 0 || own[v * 3 + 1] !== 0 || own[v * 3 + 2] !== 0 || l < 1e-12) continue;
            own[v * 3] = n.x / l;
            own[v * 3 + 1] = n.y / l;
            own[v * 3 + 2] = n.z / l;
        }
    }
    const out = new Float32Array(pos.count * 3);
    for (let v = 0; v < pos.count; v++) {
        const n = sum.get(key(v));
        if (!n) continue;
        if (n.lengthSq() < 1e-16) {
            const ox = own[v * 3], oy = own[v * 3 + 1], oz = own[v * 3 + 2];
            // (Into the scratch vector: the sum is shared by every corner at the point.)
            if (ox === 0 && oy === 0 && oz === 0) a.set(0, 1, 0);
            else a.set(ox, oy, oz);
        } else a.copy(n).normalize();
        out[v * 3] = a.x;
        out[v * 3 + 1] = a.y;
        out[v * 3 + 2] = a.z;
    }
    geometry.setAttribute("normal", new BufferAttribute(out, 3));
}

/** The mean brightness of a mesh's vertex colours (the paint keeps their detail relative to it). */
function meanLuma(geometry: BufferGeometry): number {
    const color = geometry.getAttribute("color");
    if (!color) return 0.5;
    let sum = 0;
    for (let v = 0; v < color.count; v++) sum += 0.299 * color.getX(v) + 0.587 * color.getY(v) + 0.114 * color.getZ(v);
    return Math.max(0.05, sum / color.count);
}

/**
 * The procedural columns (the owner, 2026-12-02, of the Tripo sea stacks on the live Ark: "the stacks look hideous" —
 * decimated, Tripo's stacked-boulder meshes fell apart into loose chunks with gaps): ONE continuous closed surface,
 * ring over ring, so no LOD can show a pile. Horizontal strata (each bed its own radius: ledges and small overhangs),
 * the outline wandering a little bed to bed, a green cap (stacks) or a wide caprock on a neck (hoodoos). Metres, foot
 * at y 0; the wave-cut notch and the wet foot are the shader's (by the world's sea level, per instance).
 */
export const COLUMN_KINDS = {
    "sea-stack-a": {kind: "stack" as const, height: 24, radius: 6},
    "mesa-arch-a": {kind: "hoodoo" as const, height: 12, radius: 2.6},
    "butte-a": {kind: "butte" as const, height: 26, radius: 19}
};
export const COLUMN_VARIANTS = 3;
/** A sandstone column's fallen blocks, each by its id (`landform:talus:<piece>:<k>`, the walkers' rock and its collider). */
export function columnTalus(): Array<{id: string; block: TalusBlock}> {
    if (talus) return talus;
    const out: Array<{id: string; block: TalusBlock}> = [];
    const sandstone = landformPieces()
        .map((p, n) => ({p, n, column: COLUMN_KINDS[p.asset as keyof typeof COLUMN_KINDS]}))
        .filter(({p, column}) => column && column.kind !== "stack" && !p.float) as Array<{p: LandformPiece; n: number; column: {kind: "butte" | "hoodoo"}}>;
    const clear = sandstone.map(({p, column}) => ({p, reach: (column.kind === "butte" ? 19 * 1.9 : 2.6 * 1.9) * p.scale, out: skirtClearance(column.kind, columnVariantOf(p), p)}));
    for (const {p, n, column} of sandstone) {
        talusOf(column.kind, columnVariantOf(p), p, (x, z) => sampleWildGround(x, z).height).forEach((block, k) => {
            // (Never under a column's skirt, its own or a neighbour's: a hoodoo stands in its butte's.)
            const half = Math.hypot(block.sx, block.sz) * 0.5;
            if (clear.some((c) => Math.hypot(block.x - c.p.x, block.z - c.p.z) < c.reach + half && c.out(block.x, block.z) < half)) return;
            out.push({id: `landform:talus:${n}:${k}`, block});
        });
    }
    return (talus = out);
}

/** SURFACES 12-04: what lies and grows on the sandstone columns' tops (`topDressingOf`; drawn only, all of it low). */
export function columnTops(): TopItem[] {
    const out: TopItem[] = [];
    for (const p of landformPieces()) {
        const column = COLUMN_KINDS[p.asset as keyof typeof COLUMN_KINDS];
        if (column && column.kind !== "stack" && !p.float) out.push(...topDressingOf(column.kind, columnVariantOf(p), p));
    }
    return out;
}

/** The scrub on the sandstone columns' ledges and tops (drawn only: nothing to collide with). */
function columnScrub(): Scrub[] {
    const out: Scrub[] = [];
    for (const p of landformPieces()) {
        const column = COLUMN_KINDS[p.asset as keyof typeof COLUMN_KINDS];
        if (column && column.kind !== "stack" && !p.float) out.push(...scrubOf(column.kind, columnVariantOf(p), p));
    }
    return out;
}

/** Which of its kind's variants a column piece is drawn as (by its place). */
export function columnVariantOf(p: Pick<LandformPiece, "x" | "z">): number {
    return Math.floor(hash(p.x * 0.131 + p.z * 0.717) * COLUMN_VARIANTS);
}
// (The pieces' sizes, and so WORLD-WILD's colliders, follow the columns, not the Tripo files they replace.)
for (const [id, c] of Object.entries(COLUMN_KINDS)) LANDFORM_ASSETS[id] = {height: c.height, radius: c.radius};

/**
 * A column's geometry, `lod` 0 its finest (drawn near, and the walkers' surface: `collide/rock-surfaces.ts`), 1 its far
 * level. The buttes and hoodoos are banded sandstone (`sandstone.ts`, the owner 2026-12-03); the sea stacks as below.
 */
export function columnGeometry(kind: "stack" | "hoodoo" | "butte", variant: number, lod: 0 | 1 = 0): BufferGeometry {
    if (kind !== "stack") return sandstoneColumnGeometry(kind, variant, lod);
    const H = kind === "stack" ? 24 : kind === "butte" ? 26 : 12;
    const R = kind === "stack" ? 6 : kind === "butte" ? 19 : 2.6;
    const N = kind === "stack" ? 22 : kind === "butte" ? 30 : 16;
    const h = (n: number) => hash(variant * 97.1 + n * 1.618 + (kind === "stack" ? 0 : 50));
    const ph2 = h(1) * 6.28;
    const ph3 = h(2) * 6.28;
    const ph5 = h(3) * 6.28;
    // (The column's own outline: a lumpy round, two or three lobes, the same all the way up but wandering bed to bed.)
    const shape = (k: number, drift: number) => {
        const a = (k / N) * Math.PI * 2;
        // (Vertical gullies, the same down the whole face: the weather's, not a pile's.)
        const gully = 0.06 * Math.pow(Math.abs(Math.sin(7 * a + ph5 * 1.7)), 3);
        return 1 + 0.16 * Math.sin(2 * a + ph2 + drift) + 0.1 * Math.sin(3 * a + ph3 - drift * 0.7) + 0.05 * Math.sin(5 * a + ph5) + 0.04 * (hash(variant * 13 + k * 3.7) - 0.5) - gully;
    };
    const profile = (t: number): number => {
        if (kind === "stack") return 1 - 0.22 * t + 0.06 * Math.sin(t * 9 + h(4) * 6);
        // (A butte: a talus apron, then near-vertical cliff beds to a flat top.)
        if (kind === "butte") return t < 0.22 ? 1.3 - 1.25 * t : 1.02 - 0.1 * t;
        // (A hoodoo: a broad foot, narrowing to a neck under its caprock.)
        if (t < 0.12) return 1 - 1.6 * t;
        if (t < 0.78) return 0.8 - 0.45 * ((t - 0.12) / 0.66);
        return 0.35;
    };
    const rock = [new Color("#82786b"), new Color("#7a7064"), new Color("#887e71"), new Color("#776d62")];
    const green = new Color("#6d8a3a");
    const moss = new Color("#7b8f4c");
    const pale = new Color("#e2d2b0");
    type Ring = {y: number; r: number; drift: number; colour: Color; lip?: boolean};
    const rings: Ring[] = [];
    // (Buried a little below its foot: the seat's sink never shows an open bottom.)
    rings.push({y: -3, r: profile(0) * 1.05, drift: 0, colour: rock[0]});
    let y = 0;
    let bed = 0;
    const capAt = kind === "stack" ? H - 0.6 : kind === "butte" ? H - 1.2 : H * 0.8;
    while (y < capAt - 0.3) {
        const thick = Math.min(kind === "stack" ? 1.4 + 2.4 * h(10 + bed) : kind === "butte" ? 1.6 + 2.6 * h(10 + bed) : 0.8 + 1.2 * h(10 + bed), capAt - y);
        const t0 = y / H;
        const t1 = (y + thick) / H;
        const jitter = 1 + 0.1 * (h(30 + bed) - 0.5);
        const drift = 0.35 * Math.sin(bed * 1.3 + h(5) * 6);
        const colour = rock[(bed + variant) % rock.length];
        // (Each bed: its foot a touch in from the one below, its top: a ledge or an overhang where the next starts.)
        rings.push({y: y + 0.12, r: profile(t0) * jitter * 0.96, drift, colour});
        // (A bed bulges a little at its middle: weathered, not turned.)
        rings.push({y: y + thick * 0.5, r: profile((t0 + t1) / 2) * jitter * 1.02, drift: drift + 0.15, colour});
        rings.push({y: y + thick - 0.08, r: profile(t1) * jitter, drift, colour, lip: true});
        y += thick;
        bed++;
    }
    if (kind === "stack") {
        // The cap: grass and moss over the top, a shallow dome.
        const top = rings[rings.length - 1];
        rings.push({y: H - 0.3, r: top.r * 0.97, drift: top.drift, colour: moss});
        rings.push({y: H + 0.35, r: top.r * 0.72, drift: top.drift, colour: green});
        rings.push({y: H + 0.7, r: top.r * 0.35, drift: top.drift, colour: green});
    } else if (kind === "butte") {
        // The caprock: a pale rim a touch proud, a flat top.
        const top = rings[rings.length - 1];
        rings.push({y: H - 1.0, r: top.r * 1.02, drift: top.drift, colour: pale});
        rings.push({y: H, r: top.r * 1.0, drift: top.drift, colour: pale});
        rings.push({y: H + 0.1, r: top.r * 0.8, drift: top.drift, colour: pale});
    } else {
        // The caprock: a wide pale slab over the neck.
        rings.push({y: H * 0.8 + 0.05, r: 0.6, drift: 0.2, colour: pale});
        rings.push({y: H * 0.86, r: 0.92, drift: 0.2, colour: pale});
        rings.push({y: H * 0.93, r: 0.88, drift: 0.25, colour: pale});
        rings.push({y: H * 0.95, r: 0.6, drift: 0.25, colour: pale});
    }
    const positions: number[] = [];
    const colors: number[] = [];
    const indices: number[] = [];
    const c = new Color();
    rings.forEach((ring) => {
        for (let k = 0; k < N; k++) {
            const a = (k / N) * Math.PI * 2;
            const r = R * ring.r * shape(k, ring.drift);
            positions.push(Math.cos(a) * r, ring.y, Math.sin(a) * r);
            c.copy(ring.colour).multiplyScalar(0.9 + 0.2 * hash(variant * 7 + k * 1.9 + ring.y * 0.37));
            // (A bed's top lip a little lighter: the ledges read.)
            if (ring.lip) c.multiplyScalar(1.04);
            colors.push(c.r, c.g, c.b);
        }
    });
    for (let j = 0; j < rings.length - 1; j++) {
        for (let k = 0; k < N; k++) {
            const a = j * N + k;
            const b = j * N + ((k + 1) % N);
            indices.push(a, b + N, b, a, a + N, b + N);
        }
    }
    // (Closed on top: a fan to the middle.)
    const last = rings[rings.length - 1];
    const centre = positions.length / 3;
    positions.push(0, last.y + (kind === "stack" ? 0.15 : 0.02), 0);
    colors.push(last.colour.r, last.colour.g, last.colour.b);
    for (let k = 0; k < N; k++) indices.push((rings.length - 1) * N + k, centre, (rings.length - 1) * N + ((k + 1) % N));
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
    geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return geometry;
}

/** A kind's material: its paint, its foot blending into the ground colour carried by each instance (`aFoot`). */
function landformMaterial(paint: Paint, made: number, luma: number, notch = 0): MeshStandardMaterial {
    const material = new MeshStandardMaterial({vertexColors: true, roughness: 0.88, metalness: 0});
    const uniforms = {
        uNotch: {value: notch}, uMode: {value: paint.mode}, uFootH: {value: paint.foot}, uMade: {value: made}, uLuma: {value: luma},
        uSnow: {value: paint.snow ?? 0}, uBody: {value: new Color(paint.body ?? "#888888")}, uBand: {value: new Color(paint.band ?? paint.body ?? "#888888")}, uCap: {value: new Color(paint.cap ?? paint.body ?? "#888888")}
    };
    material.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, uniforms);
        shader.vertexShader = shader.vertexShader
            .replace("#include <common>", "#include <common>\nattribute vec4 aFoot;\nuniform float uMade, uNotch;\nvarying vec4 vFoot;\nvarying float vH;\nvarying float vUp;\nvarying float vWorldY;")
            .replace("#include <begin_vertex>", "#include <begin_vertex>\nvFoot = aFoot;\nvH = position.y / uMade;\nvec3 arkUpN = mat3(modelMatrix) * mat3(instanceMatrix) * objectNormal;\nvUp = dot(arkUpN, arkUpN) > 1e-12 ? normalize(arkUpN).y : 1.0;\nvWorldY = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).y;\n/* (The wave-cut notch at the sea's level, on the stacks.) */\ntransformed.xz *= 1.0 - uNotch * 0.26 * smoothstep(-0.8, 0.2, vWorldY) * (1.0 - smoothstep(0.9, 2.4, vWorldY));");
        shader.fragmentShader = shader.fragmentShader
            .replace(
                "#include <common>",
                "#include <common>\nuniform float uMode, uFootH, uMade, uLuma, uSnow, uNotch;\nuniform vec3 uBody, uBand, uCap;\nvarying vec4 vFoot;\nvarying float vH;\nvarying float vUp;\nvarying float vWorldY;"
            )
            .replace(
                "#include <color_fragment>",
                `#include <color_fragment>
                {
                    float lum = dot(vColor.rgb, vec3(0.299, 0.587, 0.114));
                    float detail = clamp(0.55 + 0.45 * lum / uLuma, 0.35, 1.5);
                    vec3 body = diffuseColor.rgb;
                    if (uMode > 0.5 && uMode < 1.5) {
                        // (Sandstone: horizontal beds of ochre and rust, a lighter caprock.)
                        float w = vH * uMade;
                        float beds = 0.5 + 0.5 * sin(w * 0.9 + 1.6 * sin(w * 0.23 + 1.0) + 0.6 * sin(w * 3.1));
                        vec3 c = mix(uBody, uBand, 0.75 * smoothstep(0.7, 0.97, beds));
                        c = mix(c, uCap, smoothstep(0.84, 0.93, vH));
                        body = c * detail;
                    } else if (uMode > 1.5) {
                        body = uBody * detail;
                    }
                    float f = (1.0 - smoothstep(0.0, max(uFootH, 0.001), vH)) * step(0.0005, uFootH) * vFoot.a;
                    body = mix(body, vec3(0.88, 0.91, 0.94), uSnow * smoothstep(0.5, 0.78, vUp));
                    // (The wet foot: dark below the spray line.)
                    body *= mix(1.0, 0.58, uNotch * (1.0 - smoothstep(0.3, 2.6, vWorldY)));
                    diffuseColor.rgb = mix(body, vFoot.rgb, f * 0.85);
                }`
            );
    };
    material.customProgramCacheKey = () => "ark-landform-v3";
    return gpuPort("look:landform", material, {uniforms});
}

/** The apron: a low irregular cone of scree or sand under a piece (centre 1, rim 0), vertex-shaded speckle. */
function apronGeometry(): BufferGeometry {
    const SEG = 28;
    const RINGS = [0, 0.45, 0.7, 0.88, 1];
    const LIFT = [1, 0.85, 0.45, 0.15, -0.05];
    const positions: number[] = [];
    const colors: number[] = [];
    const indices: number[] = [];
    positions.push(0, 1, 0);
    colors.push(1, 1, 1, 1);
    for (let r = 1; r < RINGS.length; r++) {
        for (let s = 0; s < SEG; s++) {
            const a = (s / SEG) * Math.PI * 2;
            const wob = 1 + 0.16 * Math.sin(a * 3 + 1.3) + 0.1 * Math.sin(a * 7 + 0.4) + 0.06 * (hash(s * 3.1 + r) - 0.5);
            const rr = RINGS[r] * (r === RINGS.length - 1 ? wob : 0.5 + 0.5 * wob);
            positions.push(Math.cos(a) * rr, LIFT[r] + 0.08 * (hash(s * 7.7 + r * 1.3) - 0.5), Math.sin(a) * rr);
            const shade = 0.82 + 0.26 * hash(s * 1.7 + r * 9.1);
            colors.push(shade, shade, shade, r >= RINGS.length - 2 ? (r === RINGS.length - 1 ? 0 : 0.55) : 1);
        }
    }
    const ring = (r: number, s: number) => 1 + (r - 1) * SEG + (s % SEG);
    for (let s = 0; s < SEG; s++) indices.push(0, ring(1, s + 1), ring(1, s));
    for (let r = 1; r < RINGS.length - 1; r++) {
        for (let s = 0; s < SEG; s++) {
            indices.push(ring(r, s), ring(r, s + 1), ring(r + 1, s + 1));
            indices.push(ring(r, s), ring(r + 1, s + 1), ring(r + 1, s));
        }
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
    geometry.setAttribute("color", new Float32BufferAttribute(colors, 4));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return geometry;
}

/** The surf round a stack: a ring from r 0.85 to 1.6 (uv.x round, uv.y out). */
function foamGeometry(): BufferGeometry {
    const SEG = 40;
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    for (let s = 0; s <= SEG; s++) {
        const a = (s / SEG) * Math.PI * 2;
        for (const [r, v] of [[0.85, 0], [1.15, 0.45], [1.6, 1]] as const) {
            positions.push(Math.cos(a) * r, 0, Math.sin(a) * r);
            uvs.push(s / SEG, v);
        }
    }
    for (let s = 0; s < SEG; s++) {
        for (let j = 0; j < 2; j++) {
            const a = s * 3 + j;
            const b = (s + 1) * 3 + j;
            indices.push(a, b, b + 1, a, b + 1, a + 1);
        }
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
    geometry.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    return geometry;
}

/**
 * The ice shelf's front: a sheer wall along the shelf's edge where it meets open water (the ground's `ice` at 0.5,
 * traced by marching squares over the cove), a white snow lip over blue-banded ice going down under the water. The
 * ground's own shelf is WORLD-WILD's; this is its face.
 */
export function iceFrontGeometry(): BufferGeometry | null {
    if (!wildV3()) return null;
    const G = 1.5;
    const x0 = COVE.x - COVE.rx * 2;
    const z0 = COVE.z - COVE.rz * 1.6;
    const nx = Math.ceil((COVE.rx * 4) / G);
    const nz = Math.ceil((COVE.rz * 3.2) / G);
    const ice: number[] = [];
    for (let k = 0; k <= nz; k++) for (let i = 0; i <= nx; i++) ice.push(sampleWildGround(x0 + i * G, z0 + k * G).ice - 0.5);
    const v = (i: number, k: number) => ice[k * (nx + 1) + i];
    const positions: number[] = [];
    const colors: number[] = [];
    const lip = new Color("#f2f6f9");
    const pale = new Color("#a9d8ea");
    const deep = new Color("#3d8db6");
    const c = new Color();
    const ROWS = 9;
    const wallSeg = (ax: number, az: number, bx: number, bz: number) => {
        // (The water side: across the segment, toward the lower ice.)
        let nxv = bz - az;
        let nzv = -(bx - ax);
        const len = Math.hypot(nxv, nzv) || 1;
        nxv /= len;
        nzv /= len;
        const mx = (ax + bx) / 2;
        const mz = (az + bz) / 2;
        if (sampleWildGround(mx + nxv * 2, mz + nzv * 2).ice > sampleWildGround(mx - nxv * 2, mz - nzv * 2).ice) {
            nxv = -nxv;
            nzv = -nzv;
        }
        const water = sampleWildGround(mx + nxv * 3.5, mz + nzv * 3.5);
        if (water.height > -0.2) return;
        const top = sampleWildGround(mx - nxv * 1.4, mz - nzv * 1.4).height + 0.03;
        if (top < 0.3) return;
        const bottom = -3;
        const out = 0.1;
        const seg = hash(mx * 0.37 + mz * 1.3);
        for (let r = 0; r < ROWS; r++) {
            const y0 = top - ((top - bottom) * r) / ROWS;
            const y1 = top - ((top - bottom) * (r + 1)) / ROWS;
            const colour = (y: number, u: number) => {
                const d = top - y;
                if (d < 0.3) return c.copy(lip);
                // (Blue bands, deeper blue below, a vertical streak a segment.)
                const band = 0.5 + 0.5 * Math.sin(y * 3.1 + 0.8 * Math.sin(u * 0.4));
                c.copy(pale).lerp(deep, Math.min(1, 0.3 + 0.4 * band + 0.3 * Math.max(0, -y) / 3 + 0.05 * seg));
                return c;
            };
            const ua = ax * 0.7 + az * 0.3;
            const ub = bx * 0.7 + bz * 0.3;
            // (Leaning out a little at the top: the front overhangs where it calves.)
            const lean = (y: number) => out + 0.05 * Math.max(0, y);
            const pa0 = [ax + nxv * lean(y0), y0, az + nzv * lean(y0)];
            const pb0 = [bx + nxv * lean(y0), y0, bz + nzv * lean(y0)];
            const pa1 = [ax + nxv * lean(y1), y1, az + nzv * lean(y1)];
            const pb1 = [bx + nxv * lean(y1), y1, bz + nzv * lean(y1)];
            const ca0 = colour(y0, ua).toArray();
            const cb0 = colour(y0, ub).toArray();
            const ca1 = colour(y1, ua).toArray();
            const cb1 = colour(y1, ub).toArray();
            positions.push(...pa0, ...pb1, ...pb0, ...pa0, ...pa1, ...pb1);
            colors.push(...ca0, ...cb1, ...cb0, ...ca0, ...ca1, ...cb1);
        }
    };
    const lerp = (a: number, b: number) => a / (a - b);
    for (let k = 0; k < nz; k++) {
        for (let i = 0; i < nx; i++) {
            const a = v(i, k);
            const b = v(i + 1, k);
            const d = v(i + 1, k + 1);
            const e = v(i, k + 1);
            const pts: Array<[number, number]> = [];
            if (a > 0 !== b > 0) pts.push([x0 + (i + lerp(a, b)) * G, z0 + k * G]);
            if (b > 0 !== d > 0) pts.push([x0 + (i + 1) * G, z0 + (k + lerp(b, d)) * G]);
            if (d > 0 !== e > 0) pts.push([x0 + (i + 1 - lerp(d, e)) * G, z0 + (k + 1) * G]);
            if (e > 0 !== a > 0) pts.push([x0 + i * G, z0 + (k + 1 - lerp(e, a)) * G]);
            if (pts.length >= 2) wallSeg(pts[0][0], pts[0][1], pts[1][0], pts[1][1]);
            if (pts.length === 4) wallSeg(pts[2][0], pts[2][1], pts[3][0], pts[3][1]);
        }
    }
    if (!positions.length) return null;
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
    geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
    geometry.computeVertexNormals();
    return geometry;
}

const NEAR = 70;
/** The canyon scrub drawn as its full crown within this (m; binned every 8 m the eye moves, so always within 24 m). */
const SCRUB_NEAR = 32;
/** The sandstone's colours (Monument Valley's): ochre, rust, a pale buff cap. */
const SANDSTONE = {body: "#c27440", band: "#963f22", cap: "#e0bf8a"};
const lieTurn = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), Math.PI / 2);

/** The landforms' scene module: one instanced mesh a kind and LOD, the lod0 ones round the camera; aprons and surf. */
export function createLandformModule(context: ArkSceneModuleContext): ArkSceneModule {
    const root = new Group();
    root.name = "wild-landforms";
    const on = arkWildWorld() && wildV3();
    const list = on ? landformPieces() : [];
    type Kind = {near: InstancedMesh | null; far: InstancedMesh | null; material: MeshStandardMaterial | null; pieces: LandformPiece[]};
    const kinds = new Map<string, Kind>();
    // (A column kind in its variants: each piece's by its place.)
    const keyOf = (p: LandformPiece) => (p.asset in COLUMN_KINDS ? `${p.asset}#${columnVariantOf(p)}` : p.asset);
    for (const p of list) {
        const key = keyOf(p);
        (kinds.get(key) ?? kinds.set(key, {near: null, far: null, material: null, pieces: []}).get(key)!).pieces.push(p);
    }
    const m = new Matrix4();
    const q = new Quaternion();
    const up = new Vector3(0, 1, 0);
    const at = new Vector3();
    const size = new Vector3();
    const tint = new Color();
    const last = new Vector3(Infinity, 0, Infinity);
    /** The scrub near the eye drawn as its full crown, the rest as the far one (each kept in its bush's order). */
    const placeScrub = (eye: Vector3) => {
        if (!scrub || !scrubFar) return;
        const nearM = scrub.instanceMatrix.array as Float32Array;
        const farM = scrubFar.instanceMatrix.array as Float32Array;
        const nearC = scrub.instanceColor!.array as Float32Array;
        const farC = scrubFar.instanceColor!.array as Float32Array;
        let n = 0;
        let f = 0;
        for (let i = 0; i < scrubAt.length / 2; i++) {
            const near = (scrubAt[i * 2] - eye.x) ** 2 + (scrubAt[i * 2 + 1] - eye.z) ** 2 < SCRUB_NEAR * SCRUB_NEAR;
            const k = near ? n++ : f++;
            (near ? nearM : farM).set(scrubMatrices.subarray(i * 16, i * 16 + 16), k * 16);
            (near ? nearC : farC).set(scrubColours.subarray(i * 3, i * 3 + 3), k * 3);
        }
        scrub.count = n;
        scrubFar.count = f;
        for (const mesh of [scrub, scrubFar]) {
            mesh.instanceMatrix.needsUpdate = true;
            mesh.instanceColor!.needsUpdate = true;
            mesh.computeBoundingSphere();
        }
    };
    const place = (eye: Vector3) => {
        placeScrub(eye);
        kinds.forEach((kind) => {
            if (!kind.near || !kind.far) return;
            let n = 0;
            let f = 0;
            const footNear = kind.near.geometry.getAttribute("aFoot") as InstancedBufferAttribute;
            const footFar = kind.far.geometry.getAttribute("aFoot") as InstancedBufferAttribute;
            for (const p of kind.pieces) {
                q.setFromAxisAngle(up, p.yaw);
                // (A piece laid down: tipped over about x, its foot at its place.)
                if (p.lie) q.multiply(lieTurn);
                m.compose(at.set(p.x, p.y, p.z), q, p.lie ? size.setScalar(p.scale) : size.set(p.scale, p.scale * p.stretch, p.scale));
                tint.set(p.ground);
                const near = (p.x - eye.x) ** 2 + (p.z - eye.z) ** 2 < (NEAR + p.radius) ** 2;
                const i = near ? n++ : f++;
                (near ? kind.near : kind.far).setMatrixAt(i, m);
                (near ? footNear : footFar).setXYZW(i, tint.r, tint.g, tint.b, p.float ? 0 : 1);
            }
            kind.near.count = n;
            kind.far.count = f;
            for (const [mesh, foot] of [[kind.near, footNear], [kind.far, footFar]] as const) {
                mesh.instanceMatrix.needsUpdate = true;
                foot.needsUpdate = true;
                mesh.computeBoundingSphere();
            }
        });
    };

    // The aprons (scree and sand round the land pieces; the wave-cut platforms round the stacks) and the surf.
    // (Its rim fades out by dithering, a scree stipple into the ground: no disc edge.)
    const apronMaterial = new MeshStandardMaterial({vertexColors: true, roughness: 1, metalness: 0, alphaHash: true});
    const foamTime = {value: 0};
    const foamMaterial = new MeshBasicMaterial({color: 0xffffff, transparent: true, depthWrite: false, side: DoubleSide});
    foamMaterial.onBeforeCompile = (shader) => {
        shader.uniforms.uTime = foamTime;
        shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vFoam;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvFoam = uv;");
        shader.fragmentShader = shader.fragmentShader
            .replace("#include <common>", "#include <common>\nuniform float uTime;\nvarying vec2 vFoam;")
            .replace(
                "#include <alphatest_fragment>",
                `float a6 = vFoam.x * 6.2832;
                float surge = 0.5 + 0.5 * sin(uTime * 0.9 - vFoam.y * 5.0 + sin(a6 * 3.0) * 1.5);
                float lace = 0.5 + 0.5 * sin(a6 * 23.0 + sin(a6 * 7.0 + uTime * 0.6) * 2.0 + vFoam.y * 9.0);
                float edge = smoothstep(0.0, 0.12, vFoam.y) * (1.0 - smoothstep(0.35 + 0.35 * surge, 1.0, vFoam.y));
                diffuseColor.a *= 0.55 * edge * (0.2 + 0.8 * lace * lace) * (0.5 + 0.5 * surge);
                #include <alphatest_fragment>`
            );
    };
    foamMaterial.customProgramCacheKey = () => "ark-landform-foam";
    gpuPort("look:landform-foam", foamMaterial, {time: foamTime});
    const aproned = list.filter((p) => p.apron);
    const stacks = list.filter((p) => p.apron === "platform");
    let aprons: InstancedMesh | null = null;
    let foam: InstancedMesh | null = null;
    if (on && aproned.length) {
        aprons = new InstancedMesh(apronGeometry(), apronMaterial, aproned.length);
        aprons.name = "landform:aprons";
        aprons.receiveShadow = true;
        aproned.forEach((p, i) => {
            const platform = p.apron === "platform";
            const r = p.radius * (platform ? 2.1 : 1.65);
            // (Its rim on the lowest ground round it, its middle up the piece's foot: draped, not floating.)
            let low = platform ? -0.6 : Infinity;
            if (!platform) for (let k = 0; k < 8; k++) low = Math.min(low, sampleWildGround(p.x + Math.cos(k * 0.785) * r, p.z + Math.sin(k * 0.785) * r).height);
            const top = platform ? 0.04 : p.y + Math.min(0.14 * p.height, 2.2) + (p.lie ? 0 : 0.1);
            m.compose(at.set(p.x, low - 0.1, p.z), q.setFromAxisAngle(up, p.yaw * 1.7), size.set(r, Math.max(0.2, top - low + 0.1), r));
            aprons!.setMatrixAt(i, m);
            aprons!.setColorAt(i, tint.set(platform ? "#4a4540" : p.ground).multiplyScalar(platform ? 1 : 0.92));
        });
        root.add(aprons);
    }
    if (on && stacks.length) {
        foam = new InstancedMesh(foamGeometry(), foamMaterial, stacks.length);
        foam.name = "landform:surf";
        foam.renderOrder = 2;
        stacks.forEach((p, i) => {
            m.compose(at.set(p.x, 0.06, p.z), q.setFromAxisAngle(up, p.yaw), size.setScalar(p.radius * 1.05));
            foam!.setMatrixAt(i, m);
        });
        root.add(foam);
    }

    // The sandstone columns' fallen blocks (solid: `columnTalus`) and the scrub on their ledges and tops.
    const talusMeshes: InstancedMesh[] = [];
    let talusMaterial: MeshStandardMaterial | null = null;
    let scrub: InstancedMesh | null = null;
    // (LOOK 12-05, coordinator 70: past about 25 m the far crown, `scrubGeometry(1)`; binned with the pieces, `placeScrub`.)
    let scrubFar: InstancedMesh | null = null;
    let scrubAt: Float32Array = new Float32Array(0);
    let scrubMatrices: Float32Array = new Float32Array(0);
    let scrubColours: Float32Array = new Float32Array(0);
    // (LOOK 12-05: foliage normals and the crown's shade in vertex colour, `scrubGeometry`; no longer flat-shaded.)
    const scrubMaterial = new MeshStandardMaterial({roughness: 1, metalness: 0, vertexColors: true});
    // (Its leaves: a fine dapple of lit and shaded leaf clusters in world space, fading out with distance before it can
    // shimmer; a little silver where they face up. Cheap: one hash noise in the fragment shader.)
    scrubMaterial.onBeforeCompile = (shader) => {
        shader.vertexShader = shader.vertexShader
            .replace("#include <common>", "#include <common>\nvarying vec3 vScrubWorld;\nvarying float vScrubUp;")
            .replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\nvec4 scrubW = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\nscrubW = instanceMatrix * scrubW;\n#endif\nscrubW = modelMatrix * scrubW;\nvScrubWorld = scrubW.xyz;\nvScrubUp = normalize(mat3(modelMatrix) * objectNormal).y;");
        shader.fragmentShader = shader.fragmentShader
            .replace("#include <common>", "#include <common>\nvarying vec3 vScrubWorld;\nvarying float vScrubUp;\nfloat scrubHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }\nfloat scrubNoise(vec3 x) { vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(scrubHash(i), scrubHash(i + vec3(1, 0, 0)), f.x), mix(scrubHash(i + vec3(0, 1, 0)), scrubHash(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(scrubHash(i + vec3(0, 0, 1)), scrubHash(i + vec3(1, 0, 1)), f.x), mix(scrubHash(i + vec3(0, 1, 1)), scrubHash(i + vec3(1, 1, 1)), f.x), f.y), f.z); }")
            .replace("#include <color_fragment>", "#include <color_fragment>\nfloat scrubFar = clamp(length(vScrubWorld - cameraPosition) / 30.0, 0.0, 1.0);\nfloat leaf = scrubNoise(vScrubWorld * 46.0) * 0.55 + scrubNoise(vScrubWorld * 14.0) * 0.45;\ndiffuseColor.rgb *= mix(0.58 + 0.75 * leaf, 1.0, scrubFar);\ndiffuseColor.rgb += vec3(0.05, 0.05, 0.045) * smoothstep(0.55, 0.85, leaf) * max(vScrubUp, 0.0) * (1.0 - scrubFar);")
            // (Pale, hairy leaves pass and scatter light: a little of their own colour always, so a crown against the
            // sun or in a cliff's shade is a dark grey-green, never a black lump.)
            .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * 0.09;");
    };
    scrubMaterial.customProgramCacheKey = () => "ark-canyon-scrub";
    gpuPort("look:scrub", scrubMaterial);
    // (LOOK 12-06, the node build's near sagebrush: its leaves alpha-cut cards of `sageLeafTexture`, both faces lit, the
    // bark at the texture's white corner; the far crown keeps the solid material.)
    let scrubNearMaterial = scrubMaterial;
    if (gpuNodes()) {
        scrubNearMaterial = new MeshStandardMaterial({roughness: 1, metalness: 0, vertexColors: true, side: DoubleSide, map: sageLeafTexture(), alphaTest: 0.42});
        gpuPort("look:scrub", scrubNearMaterial);
    }
    const topMaterial = new MeshStandardMaterial({roughness: 1, metalness: 0, flatShading: true, side: DoubleSide});
    const topMeshes: InstancedMesh[] = [];
    if (on) {
        const blocks = columnTalus();
        if (blocks.length) {
            // (SMALL-FIXES 2026-12-19: weathered rock drawn for a block seen close, not the butte's bed paint, which was one flat
            // peach tone a face. No foot blend: a block lies on the scree, it does not grow from it.)
            talusMaterial = rubbleMaterial();
            for (let v = 0; v < TALUS_VARIANTS; v++) {
                const mine = blocks.filter((b) => b.block.variant === v);
                if (!mine.length) continue;
                const geometry = talusGeometry(v);
                const mesh = new InstancedMesh(geometry, talusMaterial, mine.length);
                mesh.name = "landform:talus";
                mesh.castShadow = true;
                mesh.receiveShadow = true;
                mine.forEach((b, i) => mesh.setMatrixAt(i, talusMatrix(b.block, m)));
                mesh.computeBoundingSphere();
                talusMeshes.push(mesh);
                root.add(mesh);
            }
        }
        const bushes = columnScrub();
        if (bushes.length) {
            scrub = new InstancedMesh(scrubGeometry(), scrubNearMaterial, bushes.length);
            scrub.name = "canyon-scrub";
            scrub.castShadow = false;
            scrub.receiveShadow = true;
            scrubFar = new InstancedMesh(scrubGeometry(1), scrubMaterial, bushes.length);
            scrubFar.name = "canyon-scrub-far";
            scrubFar.castShadow = false;
            scrubFar.receiveShadow = true;
            scrubFar.count = 0;
            scrubAt = new Float32Array(bushes.length * 2);
            bushes.forEach((b, i) => {
                // (LOOK 12-05: a rounded crown as wide as it is high or a little lower, not a tall cone; each a little
                // wider one way than the other.)
                const flat = b.top ? 0.8 + 0.35 * b.tint : 0.65 + 0.4 * b.tint;
                m.compose(at.set(b.x, b.y, b.z), q.setFromAxisAngle(up, b.tint * 6.28), size.set(b.s * (0.9 + 0.25 * ((b.tint * 7.3) % 1)), b.s * flat, b.s));
                scrub!.setMatrixAt(i, m);
                // (The top's sagebrush silvery grey-green and blackbrush a dark grey-green, the ledges' olive: SURFACES 12-04;
                // LOOK 12-05: lighter, the crown's shade now in the geometry's own colour.)
                scrub!.setColorAt(i, b.top ? (b.tint < 0.3 ? tint.set("#6d6f58").lerp(new Color("#7d7c62"), b.tint / 0.3) : tint.set("#9aa088").lerp(new Color("#b3b49a"), (b.tint - 0.3) / 0.7)) : tint.set("#69703e").lerp(new Color("#8d8550"), b.tint));
            });
            bushes.forEach((b, i) => {
                scrubAt[i * 2] = b.x;
                scrubAt[i * 2 + 1] = b.z;
            });
            scrubMatrices = (scrub.instanceMatrix.array as Float32Array).slice();
            scrubColours = (scrub.instanceColor!.array as Float32Array).slice();
            scrubFar.setColorAt(0, tint);
            scrub.computeBoundingSphere();
            root.add(scrub, scrubFar);
        }
        // SURFACES 12-04: the tops' grasses, cacti, yuccas, stones, rim slabs, a snag and a nest (`columnTops`).
        const items = columnTops();
        const tilt = new Quaternion();
        const xAxis = new Vector3(1, 0, 0);
        const painted: Partial<Record<TopKind, {geometry: () => BufferGeometry; from: string; to: string}>> = {
            grass: {geometry: grassTuftGeometry, from: "#9c8a55", to: "#c4b27a"},
            cactus: {geometry: barrelCactusGeometry, from: "#55703f", to: "#6f8a4c"},
            yucca: {geometry: yuccaGeometry, from: "#66744a", to: "#8f9a68"},
            snag: {geometry: snagGeometry, from: "#7d766a", to: "#9a9286"},
            nest: {geometry: nestGeometry, from: "#4f3d29", to: "#6e5536"}
        };
        for (const [kindOf, paint] of Object.entries(painted) as Array<[TopKind, NonNullable<(typeof painted)[TopKind]>]>) {
            const mine = items.filter((it) => it.kind === kindOf);
            if (!mine.length) continue;
            const mesh = new InstancedMesh(paint.geometry(), topMaterial, mine.length);
            mesh.name = `canyon-top:${kindOf}`;
            mesh.castShadow = kindOf === "snag" || kindOf === "cactus" || kindOf === "yucca";
            mesh.receiveShadow = true;
            mine.forEach((it, i) => {
                m.compose(at.set(it.x, it.y, it.z), q.setFromAxisAngle(up, it.yaw), size.set(it.s, it.s * it.sy, it.s));
                mesh.setMatrixAt(i, m);
                mesh.setColorAt(i, tint.set(paint.from).lerp(new Color(paint.to), it.tint));
            });
            mesh.computeBoundingSphere();
            topMeshes.push(mesh);
            root.add(mesh);
        }
        // (The stones and the rim's slabs: the fallen blocks' own shapes and paint, small.)
        const rocks = items.filter((it) => it.kind === "stone" || it.kind === "slab");
        if (rocks.length) {
            talusMaterial ??= rubbleMaterial();
            for (let v = 0; v < TALUS_VARIANTS; v++) {
                const mine = rocks.filter((_, i) => i % TALUS_VARIANTS === v);
                if (!mine.length) continue;
                const geometry = talusGeometry(v);
                const mesh = new InstancedMesh(geometry, talusMaterial, mine.length);
                mesh.name = "canyon-top:stones";
                mesh.castShadow = false;
                mesh.receiveShadow = true;
                mine.forEach((it, i) => {
                    q.setFromAxisAngle(up, it.yaw).multiply(tilt.setFromAxisAngle(xAxis, it.tilt));
                    m.compose(at.set(it.x, it.y, it.z), q, size.set(it.s, it.s * it.sy, it.s * (it.kind === "slab" ? 0.7 : 0.85)));
                    mesh.setMatrixAt(i, m);
                });
                mesh.computeBoundingSphere();
                topMeshes.push(mesh);
                root.add(mesh);
            }
        }
    }

    const frontGeometry = on ? iceFrontGeometry() : null;
    const frontMaterial = new MeshStandardMaterial({vertexColors: true, roughness: 0.35, metalness: 0, side: DoubleSide});
    if (frontGeometry) {
        const front = new Mesh(frontGeometry, frontMaterial);
        front.name = "landform:ice-front";
        front.receiveShadow = true;
        front.castShadow = true;
        root.add(front);
        context.scene.add(root);
    }

    if (on && list.length) {
        const loader = new GLTFLoader();
        loader.setMeshoptDecoder(MeshoptDecoder);
        const geometryOf = async (url: string): Promise<BufferGeometry | null> => {
            const gltf = await loader.loadAsync(url);
            let geometry: BufferGeometry | null = null;
            gltf.scene.traverse((object) => {
                if (!geometry && (object as Mesh).isMesh) geometry = (object as Mesh).geometry as BufferGeometry;
            });
            return geometry;
        };
        kinds.forEach((kind, key) => {
            const [asset, variant] = key.split("#");
            const column = COLUMN_KINDS[asset as keyof typeof COLUMN_KINDS];
            // (The columns are built here, one geometry near and far; the rest are the library's files, lod0 and lod1.)
            const geometries: Promise<[BufferGeometry | null, BufferGeometry | null]> = column
                ? Promise.resolve([columnGeometry(column.kind, Number(variant), 0), columnGeometry(column.kind, Number(variant), column.kind === "stack" ? 0 : 1)] as [BufferGeometry, BufferGeometry])
                : Promise.all([geometryOf(`${ASSET_BASE}/rocks/${asset}.lod0.glb`), geometryOf(`${ASSET_BASE}/rocks/${asset}.lod1.glb`)]);
            void geometries
                .then(([near, far]) => {
                    if (!near || !far) return;
                    const count = kind.pieces.length;
                    for (const g of [near, far]) {
                        if (!column) smoothNormals(g);
                        g.setAttribute("aFoot", new InstancedBufferAttribute(new Float32Array(count * 4), 4));
                    }
                    const paint = paintOf(asset);
                    kind.material =
                        column && column.kind !== "stack"
                            ? sandstoneMaterial(SANDSTONE, column.height, paint.foot)
                            : landformMaterial(paint, LANDFORM_ASSETS[asset]?.height ?? 1, meanLuma(near), column?.kind === "stack" ? 1 : 0);
                    kind.near = new InstancedMesh(near, kind.material, count);
                    kind.far = new InstancedMesh(far, kind.material, count);
                    for (const mesh of [kind.near, kind.far]) {
                        mesh.name = `landform:${asset}`;
                        mesh.castShadow = true;
                        mesh.receiveShadow = true;
                        root.add(mesh);
                    }
                    last.set(Infinity, 0, Infinity);
                })
                .catch(() => undefined);
        });
        context.scene.add(root);
    }
    return {
        name: "wild-landforms",
        root,
        setTier: () => {},
        setShadows: (shadows) => {
            for (const mesh of talusMeshes) mesh.castShadow = shadows;
            for (const mesh of topMeshes) if (/snag|cactus|yucca/.test(mesh.name)) mesh.castShadow = shadows;
            kinds.forEach((kind) => {
                if (kind.near) kind.near.castShadow = shadows;
                if (kind.far) kind.far.castShadow = shadows;
            });
        },
        setSnapshot: () => {},
        setHours: () => {},
        setEnabled: (next) => {
            root.visible = next;
        },
        setReducedMotion: () => {},
        step: (elapsed: number, camera: PerspectiveCamera) => {
            if (!on || !list.length) return;
            foamTime.value = elapsed;
            const eye = camera.position;
            if ((eye.x - last.x) ** 2 + (eye.z - last.z) ** 2 < 64) return;
            last.copy(eye);
            place(eye);
        },
        dispose: () => {
            kinds.forEach((kind) => {
                kind.near?.geometry.dispose();
                kind.far?.geometry.dispose();
                kind.material?.dispose();
            });
            aprons?.geometry.dispose();
            for (const mesh of talusMeshes) mesh.geometry.dispose();
            talusMaterial?.dispose();
            scrub?.geometry.dispose();
            scrubFar?.geometry.dispose();
            scrubMaterial.dispose();
            if (scrubNearMaterial !== scrubMaterial) scrubNearMaterial.dispose();
            for (const mesh of topMeshes) mesh.geometry.dispose();
            topMaterial.dispose();
            frontGeometry?.dispose();
            frontMaterial.dispose();
            foam?.geometry.dispose();
            apronMaterial.dispose();
            foamMaterial.dispose();
            root.removeFromParent();
        }
    };
}
