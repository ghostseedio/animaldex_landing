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

import {
    BufferAttribute, BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh,
    MeshBasicMaterial, MeshStandardMaterial, type PerspectiveCamera, Quaternion, Vector3
} from "three";
import {GLTFLoader} from "three/examples/jsm/loaders/GLTFLoader.js";
import {MeshoptDecoder} from "three/examples/jsm/libs/meshopt_decoder.module.js";
import type {ArkSceneModule, ArkSceneModuleContext} from "@/ark-scene/scene-modules";
import {ASSET_BASE} from "@/ark-scene/tree-pick";
import {arkWildWorld} from "@/ark-scene/world";
import {onWildLayout, wildV3} from "@/ark-scene/islands/wild/layout";
import {sampleWildGround} from "@/ark-scene/islands/wild/ground";
import {habitatBandOf, type HabitatBand, wildGroundSnow} from "@/ark-scene/islands/wild/habitat";
import {hash} from "@/ark-scene/islands/wild/art/jungle-plants";
import kit from "@/ark-scene/islands/wild/art/landform-assets.json";

/** A library piece: its file id, its height as made (m), its footprint's half-width at that height (m). */
type KitAsset = {height: number; radius: number};
export const LANDFORM_ASSETS = (kit as unknown as {assets: Record<string, KitAsset>}).assets;

type Sample = ReturnType<typeof sampleWildGround>;

/** Scattered pieces: by band, how many a hectare, size range (a factor on the made size), sink, stretch (y) range. */
type Rule = {asset: string; bands: readonly HabitatBand[]; perHa: number; size: readonly [number, number]; sink: number; stretch?: readonly [number, number]; lie?: boolean; test?: (s: Sample, x: number, z: number) => boolean};
const RULES: readonly Rule[] = [
    {asset: "outcrop-a", bands: ["snowfield", "scree", "alpine", "tundra"], perHa: 2.5, size: [0.8, 1.6], sink: 0.25},
    {asset: "outcrop-b", bands: ["snowfield", "scree", "alpine", "polar_shore"], perHa: 2, size: [0.8, 1.5], sink: 0.25},
    {asset: "snow-boulder-a", bands: ["snowfield", "tundra", "polar_shore", "alpine"], perHa: 4, size: [0.6, 1.4], sink: 0.12},
    // (The ice shelf's calving front: the shelf's own edge, open water within 10 m.)
    {asset: "glacier-block-a", bands: ["ice", "glacier"], perHa: 40, size: [0.6, 1.2], sink: 0.12, test: (_s, x, z) => openWaterNear(x, z, 14)},
    {asset: "glacier-block-b", bands: ["ice", "glacier"], perHa: 20, size: [0.6, 1.1], sink: 0.12, test: (_s, x, z) => openWaterNear(x, z, 14)},
    {asset: "lava-rock-a", bands: ["volcanic", "caldera"], perHa: 8, size: [0.6, 1.6], sink: 0.2},
    {asset: "termite-mound-a", bands: ["savanna"], perHa: 0.5, size: [1.2, 1.9], sink: 0.06, stretch: [1, 1.4]},
    {asset: "driftwood-a", bands: ["seashore", "polar_shore"], perHa: 3, size: [1.6, 2.6], sink: 0.1, lie: true, test: (s) => s.height > 0.25 && s.height < 1.6}
];

/** The ground's colour under a piece by band (the foot and its apron take it): sRGB. */
const GROUND: Partial<Record<HabitatBand, string>> = {
    desert: "#c89a5e", savanna: "#a7854f", grassland: "#8e8a58", dry_forest: "#8a7650", seashore: "#d4c29a", polar_shore: "#b4b8b0",
    tundra: "#8d9472", alpine: "#7f8768", scree: "#8b8681", volcanic: "#3e3835", caldera: "#4a443e", snowfield: "#e8eef4", glacier: "#e4ecf3",
    ice: "#e4ecf3", sea: "#3c3935", polar_sea: "#cfdbe6"
};
const SNOW = "#e8eef4";

/** How each kind is painted: its own vertex colours, sandstone strata, or one earth colour; how far up the foot blends. */
type Paint = {mode: 0 | 1 | 2; foot: number; body?: string; band?: string; cap?: string};
const PAINT: Record<string, Paint> = {
    "mesa-arch-a": {mode: 1, foot: 0.12, body: "#c88a4e", band: "#a2552f", cap: "#e3c592"},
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

function openWaterNear(x: number, z: number, d: number): boolean {
    for (let q = 0; q < 8; q++) {
        const s = sampleWildGround(x + Math.cos(q * 0.785) * d, z + Math.sin(q * 0.785) * d);
        if (s.height < -0.3 && s.ice < 0.3) return true;
    }
    return false;
}

function groundOf(s: Sample, x: number, z: number, band: HabitatBand | null): string {
    if (band && band !== "sea" && band !== "polar_sea" && wildGroundSnow(s, x, z) > 0.4) return SNOW;
    return (band && GROUND[band]) ?? "#8b8681";
}

let pieces: LandformPiece[] | null = null;

/** Every hero piece on the island (v3; none on v2). */
export function landformPieces(): LandformPiece[] {
    if (pieces) return pieces;
    if (!wildV3()) return [];
    const out: LandformPiece[] = [];
    const clear = (x: number, z: number, radius: number) => !out.some((p) => Math.hypot(p.x - x, p.z - z) < (p.radius + radius) * 0.85);
    // (Seated on the lowest ground under its footprint, sunk a share of its height: never floating.)
    const lowest = (x: number, z: number, r: number, h0: number) => {
        let low = h0;
        for (let q = 0; q < 6; q++) low = Math.min(low, sampleWildGround(x + Math.cos(q * 1.047) * r, z + Math.sin(q * 1.047) * r).height);
        return low;
    };
    const put = (asset: string, x: number, z: number, scale: number, stretch: number, sink: number, seed: number, opts: {lie?: boolean; float?: boolean; apron?: LandformPiece["apron"]; s?: Sample} = {}) => {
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
        else y = lowest(x, z, radius * 0.8, s.height) - sink * height + (lie ? made.radius * scale : 0);
        out.push({asset, x, y, z, yaw: hash(seed) * Math.PI * 2, scale, stretch, radius, height, lie, float: Boolean(opts.float), ground: groundOf(s, x, z, band), apron: opts.apron === undefined ? (lie || opts.float ? null : "scree") : opts.apron});
        return true;
    };

    // Sea stacks: off the cliffed points, groups of 2–4 of different heights, each on its wave-cut platform.
    if (LANDFORM_ASSETS["sea-stack-a"]) {
        const STEP = 36;
        for (let i = -26; i < 26; i++) {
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

    // Bergy bits: glacier blocks floating in the sea off the ice shelf.
    if (LANDFORM_ASSETS["glacier-block-a"]) {
        const STEP = 14;
        for (let i = -60; i < 60; i++) {
            for (let k = -60; k < 0; k++) {
                if (hash(i * 2.7 + k * 9.7 + 600) > 0.35) continue;
                const x = (i + hash(i * 1.1 + k * 4.3 + 601)) * STEP;
                const z = (k + hash(i * 6.7 + k * 0.9 + 602)) * STEP;
                const s = sampleWildGround(x, z);
                if (s.height > -0.5 || s.ice > 0.2) continue;
                let near = false;
                for (let q = 0; q < 8 && !near; q++) near = sampleWildGround(x + Math.cos(q * 0.785) * 40, z + Math.sin(q * 0.785) * 40).ice > 0.3;
                if (!near) continue;
                put(hash(i + k + 603) < 0.6 ? "glacier-block-a" : "glacier-block-b", x, z, 0.3 + 0.5 * hash(i * 3 + k + 604), 0.7 + 0.4 * hash(i + k * 3 + 605), 0, i * 5.1 + k * 1.3, {float: true, s});
            }
        }
    }

    // The scattered pieces, by band.
    const STEP = 20;
    const area = (STEP * STEP) / 10000;
    for (let i = -45; i < 45; i++) {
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
                    put(rule.asset, x, z, scale, stretch, rule.sink, i + k * 0.37 + r * 1.3 + c, {lie: rule.lie, s});
                }
            });
        }
    }
    return (pieces = out);
}

function smoothstep01(t: number): number {
    const c = Math.min(1, Math.max(0, t));
    return c * c * (3 - 2 * c);
}

onWildLayout(() => {
    pieces = null;
});

/** Smooth normals that keep the meshes' per-triangle colours: each corner takes the mean of the faces at its point. */
function smoothNormals(geometry: BufferGeometry): void {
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
    const out = new Float32Array(pos.count * 3);
    for (let v = 0; v < pos.count; v++) {
        const n = sum.get(key(v));
        if (!n) continue;
        a.copy(n).normalize();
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

/** A kind's material: its paint, its foot blending into the ground colour carried by each instance (`aFoot`). */
function landformMaterial(paint: Paint, made: number, luma: number): MeshStandardMaterial {
    const material = new MeshStandardMaterial({vertexColors: true, roughness: 0.88, metalness: 0});
    const uniforms = {
        uMode: {value: paint.mode}, uFootH: {value: paint.foot}, uMade: {value: made}, uLuma: {value: luma},
        uBody: {value: new Color(paint.body ?? "#888888")}, uBand: {value: new Color(paint.band ?? paint.body ?? "#888888")}, uCap: {value: new Color(paint.cap ?? paint.body ?? "#888888")}
    };
    material.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, uniforms);
        shader.vertexShader = shader.vertexShader
            .replace("#include <common>", "#include <common>\nattribute vec4 aFoot;\nuniform float uMade;\nvarying vec4 vFoot;\nvarying float vH;")
            .replace("#include <begin_vertex>", "#include <begin_vertex>\nvFoot = aFoot;\nvH = position.y / uMade;");
        shader.fragmentShader = shader.fragmentShader
            .replace(
                "#include <common>",
                "#include <common>\nuniform float uMode, uFootH, uMade, uLuma;\nuniform vec3 uBody, uBand, uCap;\nvarying vec4 vFoot;\nvarying float vH;"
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
                    diffuseColor.rgb = mix(body, vFoot.rgb, f * 0.85);
                }`
            );
    };
    material.customProgramCacheKey = () => "ark-landform-v2";
    return material;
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

const NEAR = 70;
const lieTurn = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), Math.PI / 2);

/** The landforms' scene module: one instanced mesh a kind and LOD, the lod0 ones round the camera; aprons and surf. */
export function createLandformModule(context: ArkSceneModuleContext): ArkSceneModule {
    const root = new Group();
    root.name = "wild-landforms";
    const on = arkWildWorld() && wildV3();
    const list = on ? landformPieces() : [];
    type Kind = {near: InstancedMesh | null; far: InstancedMesh | null; material: MeshStandardMaterial | null; pieces: LandformPiece[]};
    const kinds = new Map<string, Kind>();
    for (const p of list) (kinds.get(p.asset) ?? kinds.set(p.asset, {near: null, far: null, material: null, pieces: []}).get(p.asset)!).pieces.push(p);
    const m = new Matrix4();
    const q = new Quaternion();
    const up = new Vector3(0, 1, 0);
    const at = new Vector3();
    const size = new Vector3();
    const tint = new Color();
    const last = new Vector3(Infinity, 0, Infinity);
    const place = (eye: Vector3) => {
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
                diffuseColor.a *= edge * (0.35 + 0.5 * lace) * (0.55 + 0.45 * surge);
                #include <alphatest_fragment>`
            );
    };
    foamMaterial.customProgramCacheKey = () => "ark-landform-foam";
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
            const top = platform ? 0.18 : p.y + Math.min(0.14 * p.height, 2.2) + (p.lie ? 0 : 0.1);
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
        kinds.forEach((kind, asset) => {
            void Promise.all([geometryOf(`${ASSET_BASE}/rocks/${asset}.lod0.glb`), geometryOf(`${ASSET_BASE}/rocks/${asset}.lod1.glb`)])
                .then(([near, far]) => {
                    if (!near || !far) return;
                    const count = kind.pieces.length;
                    for (const g of [near, far]) {
                        smoothNormals(g);
                        g.setAttribute("aFoot", new InstancedBufferAttribute(new Float32Array(count * 4), 4));
                    }
                    kind.material = landformMaterial(paintOf(asset), LANDFORM_ASSETS[asset]?.height ?? 1, meanLuma(near));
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
            foam?.geometry.dispose();
            apronMaterial.dispose();
            foamMaterial.dispose();
            root.removeFromParent();
        }
    };
}
