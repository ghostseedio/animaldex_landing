/**
 * WORLD-ART: the cold country, drawn (the owner: "i asked for a whole snow biome"). A scene module, v3's wild island
 * only, keyed by WORLD-WILD's cold bands (`art/snow-recipe.ts`), so it covers today's north coast and the polar land
 * they add alike:
 *
 * - the tundra's plants round the player (moss cushions, lichen, dwarf shrubs, cotton grass) and the treeline's
 *   krummholz, planted by 32 m tile, pure per tile, one instanced mesh a kind;
 * - pack ice: floes on the polar sea, thickest at the shore, bobbing (the whole sea's, built once);
 * - frozen ponds on the tundra's flat lows: glossy ice discs, a snow rim;
 * - falling snow round the camera, by how cold the ground under it is;
 * - the cold air: the jungle's haze shells (`art/jungle-render.ts`) in blue-white, and a cool tint.
 *
 * Draw calls: up to 11. Everything moving loops in the shared clock's 600 s window.
 */

import {BufferAttribute, BufferGeometry, Color, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, MultiplyBlending, NormalBlending, BackSide, type PerspectiveCamera, Points, Quaternion, ShaderMaterial, SphereGeometry, Vector3} from "three";
import type {ArkSceneModule, ArkSceneModuleContext} from "@/ark-scene/scene-modules";
import {GLTFLoader} from "three/examples/jsm/loaders/GLTFLoader.js";
import {MeshoptDecoder} from "three/examples/jsm/libs/meshopt_decoder.module.js";
import {ASSET_BASE} from "@/ark-scene/tree-pick";
import {LANDFORM_ASSETS} from "@/ark-scene/islands/wild/art/landforms";
import type {QualityTier} from "@/ark-scene/post";
import {ARK_DAYLIGHT, ARK_TIME} from "@/ark-scene/glsl";
import {arkWildWorld, fbm, smoothstep} from "@/ark-scene/world";
import {SNOW_LINE_V3} from "@/ark-scene/snow";
import {wildV3} from "@/ark-scene/islands/wild/layout";
import {gpuNodes, gpuObject, gpuPort} from "@/ark-scene/gpu/ports";
import {sampleWildGround} from "@/ark-scene/islands/wild/ground";
import {habitatBandOf, type HabitatBand, wildGroundSnow} from "@/ark-scene/islands/wild/habitat";
import {COLD_CELL, COLD_RECIPES, coldPlantsIn, type ColdPlant} from "@/ark-scene/islands/wild/art/snow-recipe";
import {corniceGeometry, driftGeometry, FLOE_VARIANTS, floeGeometry, SNOW_PLANT_KINDS, snowPlantGeometry, type SnowPlantKind} from "@/ark-scene/islands/wild/art/snow-plants";
import {Builder, hash} from "@/ark-scene/islands/wild/art/jungle-plants";
import {DIM_FRAGMENT, HAZE_FRAGMENT, HAZE_VERTEX, plantMaterial} from "@/ark-scene/islands/wild/art/jungle-render";

const WINDOW = 600;
const TILE = 32;
type TierSpec = {reach: number; keep: number; snow: number; haze: readonly number[]};
const TIERS: Record<QualityTier, TierSpec> = {
    high: {reach: 64, keep: 1, snow: 3200, haze: [6, 10, 15, 22, 31, 44, 60]},
    medium: {reach: 48, keep: 0.75, snow: 1800, haze: [8, 15, 26, 42]},
    low: {reach: 30, keep: 0.5, snow: 700, haze: [10, 28]}
};
const CAP: Record<SnowPlantKind, number> = {moss: 4200, lichen: 5200, shrub: 3200, cotton: 2200, krummholz: 900, tussock: 4000, heather: 3200};
const SNOW_BOX = 40;
/** Floes this wide (m, radius) and over are Tripo's plates; under it the kit's own brash and pancakes. */
const TRIPO_FLOE_FROM = 1.9;
const TRIPO_FLOES = ["floe-a", "floe-b", "floe-c"] as const;

// MARK: - Falling snow

const SNOW_VERTEX = /* glsl */ `
attribute vec3 aSeed;
uniform float uTime;
uniform vec3 uCam;
uniform float uSize;
varying float vFade;
void main() {
    // Seeds in a ${SNOW_BOX} m box round the camera, falling 15 boxes a window (about 1 m/s), drifting on whole cycles.
    vec3 p = aSeed;
    p.y -= uTime * ${(15 / WINDOW).toFixed(6)};
    p.x += 0.06 * sin(uTime * ${((2 * Math.PI * 40) / WINDOW).toFixed(6)} + aSeed.z * 6.28) + uTime * ${(2 / WINDOW).toFixed(6)};
    p.z += 0.05 * sin(uTime * ${((2 * Math.PI * 31) / WINDOW).toFixed(6)} + aSeed.x * 6.28);
    // (Wrapped round the camera: the box moves with it, the flakes stay put in the world.)
    vec3 world = uCam + (fract(p - uCam / ${SNOW_BOX}.0) - 0.5) * ${SNOW_BOX}.0;
    vec4 mv = viewMatrix * vec4(world, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = clamp(uSize / max(-mv.z, 0.5), 1.0, 9.0);
    vFade = 1.0 - smoothstep(${(SNOW_BOX * 0.3).toFixed(1)}, ${(SNOW_BOX * 0.5).toFixed(1)}, length(world - uCam));
}
`;
const SNOW_FRAGMENT = /* glsl */ `
uniform float uStrength;
uniform float uDaylight;
varying float vFade;
void main() {
    vec2 d = gl_PointCoord - 0.5;
    float a = smoothstep(0.5, 0.2, length(d)) * vFade * uStrength;
    if (a < 0.01) discard;
    gl_FragColor = vec4(vec3(0.92, 0.95, 1.0) * (0.25 + 0.75 * uDaylight), a * 0.85);
    #include <colorspace_fragment>
}
`;

/** A frozen pond's disc: radius 1, 14 ragged corners, clear grey-blue ice in the middle, a white snow rim. */
function pondGeometry(): BufferGeometry {
    const b = new Builder();
    const clear = new Color("#4f7184");
    const ice = new Color("#7c9aab");
    const crack = new Color("#3c5868");
    const shard = new Color("#c4d3dc");
    const n = 18;
    const corner = (k: number, r: number, jag = 0): [number, number, number] => {
        const a = (k / n) * Math.PI * 2;
        const rr = r * (0.82 + 0.26 * hash(k * 3.7 + 1)) * (1 + jag * (hash(k * 9.1 + r * 5) - 0.5));
        return [Math.cos(a) * rr, 0, Math.sin(a) * rr];
    };
    for (let k = 0; k < n; k++) {
        // (Dark clear ice in the middle, a crack in one wedge of three.)
        const c = k % 3 === 0 ? crack : ice;
        b.tri([0, 0, 0], corner(k + 1, 0.8), corner(k, 0.8), clear, c, ice, 0, 0, 0);
        // The cracked edge: broken pale shards, jagged, a little proud.
        const o0 = corner(k, 1.08, 0.5);
        const o1 = corner(k + 1, 1.08, 0.5);
        o0[1] = o1[1] = 0.02;
        b.tri(corner(k, 0.8), corner(k + 1, 0.8), o1, ice, ice, shard, 0, 0, 0);
        b.tri(corner(k, 0.8), o1, o0, ice, shard, k % 2 ? shard : crack, 0, 0, 0);
    }
    return b.geometry();
}

export function createSnowModule(context: ArkSceneModuleContext): ArkSceneModule {
    const root = new Group();
    root.name = "wild-snow-art";
    const on = arkWildWorld() && wildV3();
    let tier = TIERS[context.tier];
    let enabled = true;
    const meshes: Array<InstancedMesh | Mesh | Points> = [];

    const bandCells = new Map<number, HabitatBand | null>();
    const cellKey = (i: number, k: number) => (i + 4096) * 8192 + (k + 4096);
    const bandAt = (x: number, z: number): HabitatBand | null => {
        const i = Math.floor(x / COLD_CELL);
        const k = Math.floor(z / COLD_CELL);
        const key = cellKey(i, k);
        let band = bandCells.get(key);
        if (band === undefined) {
            const cx = (i + 0.5) * COLD_CELL;
            const cz = (k + 0.5) * COLD_CELL;
            band = habitatBandOf(sampleWildGround(cx, cz), cx, cz);
            bandCells.set(key, band);
        }
        return band;
    };
    // (Plants only where the ground is bare: the tundra's snow lies in patches, the ground shader's own rule,
    // `render/ground.ts`; nothing over the mountains' snow line.)
    const open = (x: number, z: number): boolean => {
        const s = sampleWildGround(x, z);
        if (s.height < 0.3 || s.fresh > 0.2 || s.riverHit.d < s.riverHit.width + 0.8 || s.height > SNOW_LINE_V3.north - 6) return false;
        const snow = wildGroundSnow(s, x, z);
        return smoothstep(0.22, 0.6, snow) < 0.3;
    };

    // The plants.
    const material = plantMaterial();
    const plants = new Map<SnowPlantKind, InstancedMesh>();
    for (const kind of SNOW_PLANT_KINDS) {
        const mesh = new InstancedMesh(snowPlantGeometry(kind), material, CAP[kind]);
        mesh.name = `snow-plant:${kind}`;
        mesh.count = 0;
        mesh.frustumCulled = false;
        mesh.receiveShadow = true;
        plants.set(kind, mesh);
        meshes.push(mesh);
    }

    // The floes and the ponds: placed once over the whole island (pure: seeded by cell).
    const floeMaterial = new MeshStandardMaterial({vertexColors: true, roughness: 0.35, metalness: 0});
    floeMaterial.customProgramCacheKey = () => "ark-snow-floe";
    floeMaterial.onBeforeCompile = (shader) => {
        shader.uniforms.uSnowTime = ARK_TIME;
        shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nuniform float uSnowTime;").replace(
            "#include <begin_vertex>",
            `#include <begin_vertex>
            #ifdef USE_INSTANCING
            float ph = instanceMatrix[3].x * 0.21 + instanceMatrix[3].z * 0.17;
            // (A floe rides the swell: up and down and a slight roll, a whole number of times a window.)
            // (And drifts slowly round a little loop of its own, a metre or so.)
            vec3 driftBy = vec3(0.9 * sin(uSnowTime * ${((2 * Math.PI * 3) / WINDOW).toFixed(6)} + ph), 0.0, 0.7 * cos(uSnowTime * ${((2 * Math.PI * 2) / WINDOW).toFixed(6)} + ph * 0.7));
            transformed += inverse(mat3(instanceMatrix)) * driftBy;
            transformed.y += 0.05 * sin(uSnowTime * ${((2 * Math.PI * 70) / WINDOW).toFixed(6)} + ph) + 0.03 * transformed.x * sin(uSnowTime * ${((2 * Math.PI * 55) / WINDOW).toFixed(6)} + ph * 1.3);
            #endif`
        );
    };
    // (The node renderer's floe: the same swell in TSL, shaded in place.)
    gpuPort("look:snow-floe", floeMaterial);
    const floes: Array<{x: number; z: number; r: number; yaw: number; v: number}> = [];
    const slush: Array<{x: number; z: number; r: number; yaw: number}> = [];
    const ponds: Array<{x: number; y: number; z: number; r: number; yaw: number}> = [];
    if (on) {
        // Pack ice: candidates on a 3 m lattice, each a size drawn mostly small (brash, pancakes) and now and then big,
        // kept by a density that is thickest at the shore, thinning seaward, and broken into bands by open leads (a
        // low-frequency field across the shore); then laid biggest first, none overlapping.
        const STEP = 3;
        const cand: Array<{x: number; z: number; r: number; yaw: number; v: number}> = [];
        // (A 12 m pre-pass: only the cells with cold sea round them are sampled finely.)
        const coarse = new Map<number, boolean>();
        const coldSea = (ci: number, ck: number): boolean => {
            const key = cellKey(ci, ck);
            let ok = coarse.get(key);
            if (ok === undefined) {
                const cx = (ci + 0.5) * 12;
                const cz = (ck + 0.5) * 12;
                const s = sampleWildGround(cx, cz);
                const band = s.height < 2 && s.temperature < 0.6 ? habitatBandOf(s, cx, cz) : null;
                ok = Boolean(band && (COLD_RECIPES[band]?.floesPerHa || band === "polar_shore"));
                coarse.set(key, ok);
            }
            return ok;
        };
        for (let i = -270; i < 270; i++) {
            for (let k = -270; k < 270; k++) {
                const ci = Math.floor((i * STEP) / 12);
                const ck = Math.floor((k * STEP) / 12);
                if (!coldSea(ci, ck) && !coldSea(ci + 1, ck) && !coldSea(ci, ck + 1) && !coldSea(ci - 1, ck) && !coldSea(ci, ck - 1)) continue;
                const x = (i + 0.1 + 0.8 * hash(i * 7.1 + k * 3.3)) * STEP;
                const z = (k + 0.1 + 0.8 * hash(i * 2.9 + k * 8.7)) * STEP;
                const keep = hash(i * 1.3 + k * 9.1);
                const s = sampleWildGround(x, z);
                if (s.height > -0.4 || s.temperature > 0.55) continue;
                const band = habitatBandOf(s, x, z);
                if (!band || !COLD_RECIPES[band]?.floesPerHa) continue;
                // (Jammed in bands: inside a band every candidate tries and the overlap pass packs them; the leads open.)
                const shore = Math.min(Math.max(1 + s.inland / 90, 0.1), 1);
                const lead = smoothstep(0.36, 0.46, fbm(x * 0.022 + 4.1, z * 0.05 - 2.7));
                if (keep > Math.min(2.2 * shore * lead, 1)) continue;
                const u = hash(i * 4.4 + k * 0.7);
                const r = 0.45 + 0.9 * u + 4.2 * u ** 9;
                // (The kit's small brash and pancakes only a few, in the bands with the slush.)
                if (r < 1 && (hash(i * 2.7 + k * 3.1) > 0.3 || lead < 0.8)) continue;
                cand.push({x, z, r, yaw: hash(i + k * 0.13) * 6.28, v: r > 1 ? 2 + Math.floor(hash(i * 0.7 + k) * (FLOE_VARIANTS - 2)) : Math.floor(hash(i * 0.9 + k * 1.7) * FLOE_VARIANTS)});
            }
        }
        cand.sort((a, b) => b.r - a.r);
        const taken = new Map<string, Array<{x: number; z: number; r: number}>>();
        for (const f of cand) {
            const ci = Math.floor(f.x / 10);
            const ck = Math.floor(f.z / 10);
            let clash = false;
            for (let a = ci - 1; a <= ci + 1 && !clash; a++) for (let c = ck - 1; c <= ck + 1 && !clash; c++) for (const o of taken.get(`${a},${c}`) ?? []) if (Math.hypot(o.x - f.x, o.z - f.z) < (o.r + f.r) * 1.02) clash = true;
            if (clash) {
                // (A jammed band's gaps fill with slush and brash.)
                if (hash(f.x * 0.7 + f.z * 1.3) < 0.45) slush.push({x: f.x, z: f.z, r: f.r * 1.4, yaw: f.yaw});
                continue;
            }
            if (f.r > 1.2 && [0, 1, 2, 3].some((q) => sampleWildGround(f.x + Math.cos(q * 1.57) * f.r * 1.1, f.z + Math.sin(q * 1.57) * f.r * 1.1).height > -0.3)) continue;
            (taken.get(`${ci},${ck}`) ?? taken.set(`${ci},${ck}`, []).get(`${ci},${ck}`)!).push(f);
            floes.push(f);
        }
        const PSTEP = 16;
        for (let i = -50; i < 50; i++) {
            for (let k = -50; k < 50; k++) {
                const x = (i + 0.25 + 0.5 * hash(i * 5.3 + k * 1.1)) * PSTEP;
                const z = (k + 0.25 + 0.5 * hash(i * 1.7 + k * 6.1)) * PSTEP;
                const s = sampleWildGround(x, z);
                if (s.height < 0.4 || s.temperature > 0.55) continue;
                const band = habitatBandOf(s, x, z);
                const per = band ? COLD_RECIPES[band]?.pondsPerHa : undefined;
                if (!per || hash(i * 9.7 + k * 2.3) > per * (PSTEP * PSTEP / 10000)) continue;
                const r = 2 + 3 * hash(i * 0.3 + k * 4.9);
                const rim = Array.from({length: 8}, (_, q) => sampleWildGround(x + Math.cos(q * 0.785) * r, z + Math.sin(q * 0.785) * r).height);
                // (Only on flat ground: a pond lies level.)
                if (Math.max(...rim, s.height) - Math.min(...rim, s.height) > 0.5) continue;
                ponds.push({x, y: Math.min(...rim, s.height) + 0.06, z, r, yaw: hash(i + k) * 6.28});
            }
        }
    }
    // Drifts and cornices on the snow (the ground's snow layer, or over the snow line on gentle ground), whole island.
    const snowyAt = (x: number, z: number): number => {
        const s = sampleWildGround(x, z);
        if (s.height < 0.2) return 0;
        const layer = wildGroundSnow(s, x, z);
        return Math.max(smoothstep(0.22, 0.6, layer), smoothstep(SNOW_LINE_V3.north - 2, SNOW_LINE_V3.north + 8, s.height));
    };
    const DRIFTS = false;
    const drifts: Array<{x: number; y: number; z: number; len: number; yaw: number}> = [];
    const cornices: Array<{x: number; y: number; z: number; len: number; yaw: number}> = [];
    if (on) {
        const DSTEP = 7;
        for (let i = -120; i < 120; i++) {
            for (let k = -120; k < 120; k++) {
                const x = (i + 0.2 + 0.6 * hash(i * 3.9 + k * 7.7)) * DSTEP;
                const z = (k + 0.2 + 0.6 * hash(i * 6.1 + k * 2.3)) * DSTEP;
                if (hash(i * 0.37 + k * 5.3) > 0.55) continue;
                const s = sampleWildGround(x, z);
                if (s.height < 0.5 || (s.temperature > 0.3 && s.height < SNOW_LINE_V3.north - 4)) continue;
                if (snowyAt(x, z) < 0.9 || snowyAt(x + 4, z + 4) < 0.9 || snowyAt(x - 4, z - 4) < 0.9) continue;
                const len = 3 + 9 * hash(i * 2.2 + k * 1.1) ** 2;
                // (Laid along the wind, from the north: its tail to the south, a little wandering.)
                const yaw = (hash(i + k * 0.71) - 0.5) * 0.5;
                const tail = sampleWildGround(x + Math.sin(yaw) * len * 0.7, z + Math.cos(yaw) * len * 0.7).height;
                const head = sampleWildGround(x - Math.sin(yaw) * len * 0.3, z - Math.cos(yaw) * len * 0.3).height;
                if (Math.abs(tail - head) > len * 0.35) continue;
                // (The drifts are off: from above their lee read as dark swooshes on the snow; the coordinator, 2026-12-02: remove them. The ground's sastrugi carry the wind.)
                if (DRIFTS) drifts.push({x, y: Math.min(s.height, tail, head) - 0.02, z, len, yaw});
                // A cornice where the ground drops away steeply to the south (the lee) from a snowy crest.
                const lee = sampleWildGround(x, z + 4).height;
                const back = sampleWildGround(x, z - 3).height;
                if (s.height - lee > 2.4 && Math.abs(s.height - back) < 1.2) cornices.push({x, y: s.height - 0.1, z: z + 0.2, len: 4 + 4 * hash(i * 9.1 + k), yaw: (hash(i * 1.7 + k) - 0.5) * 0.3});
            }
        }
    }
    const snowMaterial = new MeshStandardMaterial({vertexColors: true, roughness: 0.7, metalness: 0});
    snowMaterial.customProgramCacheKey = () => "ark-snow-drift";
    const driftMesh = new InstancedMesh(driftGeometry(), snowMaterial, Math.max(drifts.length, 1));
    driftMesh.name = "snow-drifts";
    const corniceMesh = new InstancedMesh(corniceGeometry(), snowMaterial, Math.max(cornices.length, 1));
    corniceMesh.name = "snow-cornices";
    {
        const mm = new Matrix4();
        const qq = new Quaternion();
        const yAxis = new Vector3(0, 1, 0);
        drifts.forEach((d, n) => {
            mm.compose(new Vector3(d.x, d.y, d.z), qq.setFromAxisAngle(yAxis, d.yaw), new Vector3(d.len, d.len * (0.7 + 0.4 * hash(n)), d.len));
            driftMesh.setMatrixAt(n, mm);
        });
        cornices.forEach((c, n) => {
            mm.compose(new Vector3(c.x, c.y, c.z), qq.setFromAxisAngle(yAxis, c.yaw), new Vector3(c.len, 2.2, 2.2));
            corniceMesh.setMatrixAt(n, mm);
        });
        driftMesh.count = drifts.length;
        corniceMesh.count = cornices.length;
        for (const mesh of [driftMesh, corniceMesh]) {
            mesh.computeBoundingSphere();
            mesh.receiveShadow = true;
            mesh.castShadow = true;
            meshes.push(mesh);
        }
    }

    const floeMeshes = Array.from({length: FLOE_VARIANTS}, (_, v) => v).map((v) => {
        const mesh = new InstancedMesh(floeGeometry(v), floeMaterial, Math.max(floes.filter((f) => f.v === v).length, 1));
        mesh.name = `snow-floes-${v}`;
        mesh.receiveShadow = true;
        meshes.push(mesh);
        return mesh;
    });
    {
        const m = new Matrix4();
        const q = new Quaternion();
        const up = new Vector3(0, 1, 0);
        const counts = new Array(FLOE_VARIANTS).fill(0);
        for (const f of floes) {
            if (f.r >= TRIPO_FLOE_FROM) continue;
            // (Thickness by size: brash rides low, a big floe stands higher.)
            m.compose(new Vector3(f.x, 0, f.z), q.setFromAxisAngle(up, f.yaw), new Vector3(f.r, 0.6 + 0.25 * Math.min(f.r, 3), f.r));
            floeMeshes[f.v].setMatrixAt(counts[f.v]++, m);
        }
        floeMeshes.forEach((mesh, v) => {
            mesh.count = counts[v];
            mesh.computeBoundingSphere();
        });
    }
    // The big floes: Tripo's broken plates (the rock library's floe-a/b/c), flat tops and real thickness, a quarter of it
    // over the water; built when their files are in.
    const big = floes.filter((f) => f.r >= TRIPO_FLOE_FROM);
    if (on && big.length) {
        const loader = new GLTFLoader();
        loader.setMeshoptDecoder(MeshoptDecoder);
        TRIPO_FLOES.forEach((asset, v) => {
            const made = LANDFORM_ASSETS[asset];
            const mine = big.filter((f) => (f.v + Math.floor(f.r * 3)) % TRIPO_FLOES.length === v);
            if (!made || !mine.length) return;
            void loader.loadAsync(`${ASSET_BASE}/rocks/${asset}.lod1.glb`).then((gltf) => {
                let geometry: BufferGeometry | null = null;
                gltf.scene.traverse((o) => {
                    if (!geometry && (o as Mesh).isMesh) geometry = (o as Mesh).geometry as BufferGeometry;
                });
                if (!geometry) return;
                const mesh = new InstancedMesh(geometry, floeMaterial, mine.length);
                const mm = new Matrix4();
                const qq = new Quaternion();
                mine.forEach((f, n) => {
                    const sxz = f.r / made.radius;
                    const sy = Math.min(sxz, 0.9 + 0.3 * hash(f.x));
                    // (Stretched one way or the other: the plates' square outlines read as tiles otherwise.)
                    mm.compose(new Vector3(f.x, -0.75 * made.height * sy, f.z), qq.setFromAxisAngle(new Vector3(0, 1, 0), f.yaw), new Vector3(sxz * (0.6 + 0.6 * hash(f.z * 1.3)), sy, sxz * (0.6 + 0.6 * hash(f.x * 0.7 + 2))));
                    mesh.setMatrixAt(n, mm);
                });
                mesh.name = `snow-floes:${asset}`;
                mesh.receiveShadow = true;
                mesh.computeBoundingSphere();
                root.add(mesh);
                meshes.push(mesh);
            }).catch(() => undefined);
        });
    }
    // Slush between the jammed floes: flat grey-white patches lying on the water.
    const slushMaterial = new MeshStandardMaterial({color: new Color("#cfd9de"), roughness: 0.6, metalness: 0, transparent: true, opacity: 0.55, depthWrite: false});
    slushMaterial.customProgramCacheKey = () => "ark-snow-slush";
    const slushMesh = new InstancedMesh(pondGeometry(), slushMaterial, Math.max(slush.length, 1));
    slushMesh.name = "snow-slush";
    {
        const mm = new Matrix4();
        const qq = new Quaternion();
        slush.forEach((f, n) => {
            mm.compose(new Vector3(f.x, 0.03, f.z), qq.setFromAxisAngle(new Vector3(0, 1, 0), f.yaw), new Vector3(f.r, 1, f.r));
            slushMesh.setMatrixAt(n, mm);
        });
        slushMesh.count = slush.length;
        slushMesh.computeBoundingSphere();
        slushMesh.renderOrder = 2;
    }
    meshes.push(slushMesh);

    // (Not a mirror: glossy ice under a white sky read as a white oval.)
    const pondMaterial = new MeshStandardMaterial({vertexColors: true, roughness: 0.45, metalness: 0, envMapIntensity: 0.25});
    pondMaterial.customProgramCacheKey = () => "ark-snow-pond";
    const pondMesh = new InstancedMesh(pondGeometry(), pondMaterial, Math.max(ponds.length, 1));
    pondMesh.name = "snow-ponds";
    pondMesh.receiveShadow = true;
    {
        const m = new Matrix4();
        const q = new Quaternion();
        ponds.forEach((p, n) => {
            m.compose(new Vector3(p.x, p.y, p.z), q.setFromAxisAngle(new Vector3(0, 1, 0), p.yaw), new Vector3(p.r, 1, p.r));
            pondMesh.setMatrixAt(n, m);
        });
        pondMesh.count = ponds.length;
        pondMesh.computeBoundingSphere();
    }
    meshes.push(pondMesh);

    // Falling snow.
    const snowGeometry = new BufferGeometry();
    const seeds = new Float32Array(TIERS.high.snow * 3);
    for (let i = 0; i < seeds.length; i++) seeds[i] = hash(i * 1.618 + 77);
    snowGeometry.setAttribute("position", new BufferAttribute(new Float32Array(TIERS.high.snow * 3), 3));
    snowGeometry.setAttribute("aSeed", new BufferAttribute(seeds, 3));
    const snowUniforms = {uTime: ARK_TIME, uCam: {value: new Vector3()}, uSize: {value: 40}, uStrength: {value: 0}, uDaylight: ARK_DAYLIGHT};
    const flakes = new Points(snowGeometry, new ShaderMaterial({vertexShader: SNOW_VERTEX, fragmentShader: SNOW_FRAGMENT, uniforms: snowUniforms, transparent: true, depthWrite: false, blending: NormalBlending}));
    flakes.name = "snow-falling";
    flakes.frustumCulled = false;
    flakes.renderOrder = 7;
    flakes.visible = false;
    // (The node renderer draws it as instanced quads on the same arrays; `snowGeometry` is what is updated.)
    const snow = gpuObject("look:snow-falling", flakes);
    snow.userData.gtaoSkip = true;
    meshes.push(snow);

    // The cold air.
    const hazeUniforms = {uDaylight: ARK_DAYLIGHT, uStrength: {value: 0}, uEyeHeight: {value: 1.6}, uAlpha: {value: 0.05}, uDay: {value: new Vector3(0.78, 0.85, 0.93)}, uNight: {value: new Vector3(0.03, 0.04, 0.07)}, uSky: {value: 1}};
    const shell = new SphereGeometry(1, 20, 12);
    const haze = new InstancedMesh(shell, gpuPort("look:jungle-haze", new ShaderMaterial({vertexShader: HAZE_VERTEX, fragmentShader: HAZE_FRAGMENT, uniforms: hazeUniforms, transparent: true, depthWrite: false, side: BackSide, blending: NormalBlending})), TIERS.high.haze.length);
    haze.name = "snow-air";
    haze.count = 0;
    haze.frustumCulled = false;
    haze.renderOrder = 4;
    haze.userData.gtaoSkip = true;
    const tint = new Mesh(shell, gpuPort("look:jungle-dim", new ShaderMaterial({vertexShader: HAZE_VERTEX, fragmentShader: DIM_FRAGMENT, uniforms: {uStrength: hazeUniforms.uStrength, uEyeHeight: hazeUniforms.uEyeHeight, uTint: {value: new Vector3(0.94, 0.97, 1.0)}}, transparent: true, depthWrite: false, side: BackSide, blending: MultiplyBlending})));
    tint.name = "snow-tint";
    tint.frustumCulled = false;
    // (WebGL sorts it against the air's shells by their depths, a near tie; the node renderer sorts an InstancedMesh by
    // its own place, not its instances', so there it is pinned before the shells, WebGL's order in the cold country.)
    tint.renderOrder = gpuNodes() ? 3.5 : 4;
    tint.userData.gtaoSkip = true;
    tint.visible = false;
    meshes.push(haze, tint);

    if (on) {
        for (const m of meshes) root.add(m);
        context.scene.add(root);
    }

    // Plant tiles.
    type Planted = ColdPlant & {y: number; roll: number};
    const tiles = new Map<number, Planted[]>();
    let fresh = 0;
    let pending = false;
    const tileOf = (i: number, k: number): Planted[] => {
        const key = cellKey(i, k);
        let list = tiles.get(key);
        if (!list && fresh >= 3) {
            pending = true;
            return [];
        }
        if (!list) {
            fresh++;
            list = coldPlantsIn(i * TILE, k * TILE, (i + 1) * TILE, (k + 1) * TILE, bandAt, open).map((p, n) => ({...p, y: sampleWildGround(p.x, p.z).height - 0.03, roll: hash(p.x * 3.1 + p.z * 7.7 + n * 0.01)}));
            tiles.set(key, list);
        }
        return list;
    };
    const m = new Matrix4();
    const q = new Quaternion();
    const pos = new Vector3();
    const scl = new Vector3();
    const up = new Vector3(0, 1, 0);
    const last = new Vector3(Infinity, 0, Infinity);
    let lastReach = 0;
    const refresh = (eye: Vector3) => {
        const R = tier.reach;
        fresh = 0;
        pending = false;
        const counts = new Map<SnowPlantKind, number>();
        for (let i = Math.floor((eye.x - R) / TILE); i <= Math.floor((eye.x + R) / TILE); i++) {
            for (let k = Math.floor((eye.z - R) / TILE); k <= Math.floor((eye.z + R) / TILE); k++) {
                const dx = Math.max(i * TILE - eye.x, 0, eye.x - (i + 1) * TILE);
                const dz = Math.max(k * TILE - eye.z, 0, eye.z - (k + 1) * TILE);
                if (dx * dx + dz * dz > R * R) continue;
                for (const p of tileOf(i, k)) {
                    const d2 = (p.x - eye.x) ** 2 + (p.z - eye.z) ** 2;
                    if (d2 > R * R) continue;
                    // (Whole within 22 m, thinning to a third at the reach.)
                    if (p.roll > tier.keep * (1 - 0.65 * Math.min(Math.max((Math.sqrt(d2) - 22) / Math.max(R - 22, 1), 0), 1))) continue;
                    const n = counts.get(p.kind) ?? 0;
                    if (n >= CAP[p.kind]) continue;
                    m.compose(pos.set(p.x, p.y, p.z), q.setFromAxisAngle(up, p.yaw), scl.setScalar(p.scale));
                    plants.get(p.kind)!.setMatrixAt(n, m);
                    counts.set(p.kind, n + 1);
                }
            }
        }
        plants.forEach((mesh, kind) => {
            mesh.count = counts.get(kind) ?? 0;
            mesh.instanceMatrix.needsUpdate = true;
        });
        for (const key of Array.from(tiles.keys())) {
            const i = Math.floor(key / 8192) - 4096;
            const k = (key % 8192) - 4096;
            if (Math.hypot((i + 0.5) * TILE - eye.x, (k + 0.5) * TILE - eye.z) > R + TILE * 2) tiles.delete(key);
        }
    };

    // How cold the air round the camera is (eased).
    let cold = 0;
    let lastElapsed = 0;
    const coldAt = (eye: Vector3, foot: number): {air: number; snow: number} => {
        let air = 0;
        let fall = 0;
        for (let k = 0; k < 5; k++) {
            const a = (k / 4) * Math.PI * 2;
            const r = k === 4 ? 0 : 14;
            const band = bandAt(eye.x + Math.cos(a) * r, eye.z + Math.sin(a) * r);
            const recipe = band ? COLD_RECIPES[band] : undefined;
            air += (recipe?.air ?? 0) / 5;
            fall += (recipe?.snowfall ?? 0) / 5;
        }
        const high = 1 - Math.min(Math.max((eye.y - foot - 40) / 80, 0), 1);
        return {air: air * high, snow: fall * high};
    };
    let snowShare = 0;

    return {
        name: "wild-snow-art",
        root,
        setTier: (next, lite) => {
            tier = TIERS[lite ? "low" : next];
            last.set(Infinity, 0, Infinity);
        },
        setShadows: () => {},
        setSnapshot: () => {},
        setHours: () => {},
        setEnabled: (next) => {
            enabled = next;
            root.visible = next;
        },
        setReducedMotion: () => {},
        step: (elapsed: number, camera: PerspectiveCamera, target?: Vector3) => {
            if (!on || !enabled) return;
            const dt = Math.min(Math.max(elapsed - lastElapsed, 0), 0.25);
            lastElapsed = elapsed;
            const eye = camera.position;
            const foot = sampleWildGround(eye.x, eye.z).height;
            const want = coldAt(eye, foot);
            cold += (want.air - cold) * Math.min(dt * 1.5, 1);
            snowShare += (want.snow - snowShare) * Math.min(dt * 1.5, 1);
            if (cold < 0.01 && want.air < 0.01) cold = 0;
            // (Thin, and only near the ground: from the air the cold country stays clear and blue, the coordinator, 2026-12-02.)
            hazeUniforms.uStrength.value = cold * smoothstep(60, 15, eye.y - foot);
            hazeUniforms.uEyeHeight.value = Math.max(eye.y - foot, 0.3);
            hazeUniforms.uAlpha.value = 1 - Math.pow(1 - 0.1, 1 / tier.haze.length);
            const shells = cold > 0 ? tier.haze : [];
            shells.forEach((r, k) => {
                m.compose(eye, q.identity(), scl.setScalar(r));
                haze.setMatrixAt(k, m);
            });
            haze.count = shells.length;
            haze.instanceMatrix.needsUpdate = true;
            tint.visible = cold > 0;
            tint.position.copy(eye);
            tint.scale.setScalar(1.2);
            snow.visible = snowShare > 0.02;
            snowUniforms.uStrength.value = snowShare;
            snowUniforms.uCam.value.copy(eye);
            snowUniforms.uSize.value = (0.07 * context.renderer.domElement.height) / (2 * Math.tan((camera.fov * Math.PI) / 360));
            snowGeometry.setDrawRange(0, tier.snow);
            const centre = target && eye.distanceToSquared(target) < 80 * 80 ? target : eye;
            if (!pending && lastReach === tier.reach && (centre.x - last.x) ** 2 + (centre.z - last.z) ** 2 < 16) return;
            lastReach = tier.reach;
            last.copy(centre);
            refresh(centre);
        },
        dispose: () => {
            for (const mesh of meshes) {
                mesh.geometry.dispose();
                (mesh.material as MeshStandardMaterial).dispose();
            }
            root.removeFromParent();
        }
    };
}

