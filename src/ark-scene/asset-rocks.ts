/**
 * The asset lane's rocks in the scene (graphics pass, batch 5): every decor
 * rock drawn as its library rock (`rock-assets.ts` picks which and places it),
 * instanced per rock and detail level, re-sorted as the camera moves. The
 * procedural rocks stand in until these load. Batch 6: the same instancing
 * draws the forest floor set (`floor-assets.ts`: litter, twigs, cones, logs).
 *
 * The material keeps the assets' own colours (moss, barnacles, weathering)
 * and adds the place: a fine rock grain from the ground's CC0 rock texture,
 * lichen on the dry upper faces, a dark glossy band where the sea wets them
 * and a pale salt line above it.
 */

import {BufferAttribute, BufferGeometry, Color, DoubleSide, FrontSide, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Quaternion, Raycaster, Vector3} from "three";
import type {RockMesh} from "@/ark-scene/rock-shapes";
import {GLTFLoader} from "three/examples/jsm/loaders/GLTFLoader.js";
import {MeshoptDecoder} from "three/examples/jsm/libs/meshopt_decoder.module.js";
import {ARK_ENV, NOISE_GLSL} from "@/ark-scene/glsl";
import {gpuPort} from "@/ark-scene/gpu/ports";
import {readNowOrLater} from "@/ark-scene/model-files";
import {ARK_GROUND_TEXTURES} from "@/ark-scene/ground-textures";
import {ASSET_BASE} from "@/ark-scene/tree-assets";
import {drawnDecorRock, generatedRockFile, placementMatrix, rockAssetFor, rockAssetInfo} from "@/ark-scene/rock-assets";
import {cachedRock} from "@/ark-scene/rock-shapes";
import {stretchedFace, type StretchedRock} from "@/ark-scene/grounding/contact";
import {floorAssetInfo, floorPlacements} from "@/ark-scene/floor-assets";
import {logMaterial} from "@/ark-scene/log-material";
import {ARK_NEAR_CONE, ARK_NEAR_FADE, ARK_NEAR_FADE_CLIP, ARK_NEAR_FADE_PARS} from "@/ark-scene/near-fade";
import {worldDecor} from "@/ark-scene/decor";
import {arkWildWorld, sampleGround} from "@/ark-scene/world";
import {wildV3} from "@/ark-scene/islands/wild/layout";
import {behindSheet} from "@/ark-scene/islands/wild/falls";
import {holdTransform} from "@/ark-scene/held-transform";
import {BoundsFold, instanceSpheres, uploadRange} from "@/ark-scene/streaming/bounds";

const LEVELS = ["lod0", "lod1", "lod2"] as const;
/** Every instance's colour before its first tint (what `setColorAt` fills a new colour list with). */
const WHITE = new Color(1, 1, 1);
type Level = typeof LEVELS[number];
type Instance = {x: number; y: number; z: number; matrix: Matrix4; tint: Color};
/**
 * PERF 12-04: each instance's distance level (0, 1, 2 by d0 and d1) as last worked out, how far the camera may travel
 * before it could change (its distance to the nearer of d0 and d1: a camera that has travelled less cannot have crossed
 * either), and the camera's travel then.
 */
type RockNear = {raw: Int8Array; slack: Float64Array; travelled: Float64Array; d0: number; d1: number};
/**
 * PERF 12-04: the drawn test by place (`Streamer.placeKey`): a point's key, valid while `version()` is the same, and
 * whether a key's chunk is drawn now; the same answers as the `drawn(x, z)` it stands for, without finding the chunk.
 */
export type DrawnPlaces = {key: (x: number, z: number) => number; version: () => number; drawn: (key: number) => boolean};

/** Rock above this height (m) carries a dusting of snow on its upward faces, full by `ROCK_DUST_FULL` (the high crags). */
export const ROCK_DUST_FROM = 20;
export const ROCK_DUST_FULL = 27;
/** On the bigger wild island (P3) the snow line is 25 m higher (52 m, `snow.ts` SNOW_LINE_V2): so is the rocks' dusting. */
const V2_DUST_RISE = 25;
/** v3 (snow.ts SNOW_LINE_V3: 48 m north, 64 m south): the dusting from 50 m, between the two faces' lines. */
const V3_DUST_RISE = 30;

/**
 * The rocks' material, shared by the asset rocks and the island's own rocks (`rock-shapes.ts`): one material for every
 * rock, so a crag high in the snow and a boulder by the sea draw in the same batches. High up, snow lies on the upward
 * faces by height (`ROCK_DUST_FROM`), in drifts that follow the rock's own grain.
 */
export function rockMaterial(): MeshStandardMaterial {
    const material = new MeshStandardMaterial({vertexColors: true, roughness: 0.9, metalness: 0});
    const uniforms = {groundAlbedo: ARK_GROUND_TEXTURES.albedo, groundReady: ARK_GROUND_TEXTURES.ready, envSeaLevel: ARK_ENV.seaLevel, envWetness: ARK_ENV.wetness};
    const rise = arkWildWorld() ? (wildV3() ? V3_DUST_RISE : V2_DUST_RISE) : 0;
    material.customProgramCacheKey = () => (rise ? `ark-asset-rock-2-dust${ROCK_DUST_FROM + rise}` : "ark-asset-rock-2");
    material.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, uniforms);
        shader.vertexShader = shader.vertexShader
            .replace("#include <common>", "#include <common>\nvarying vec3 vRockW;\nvarying vec3 vRockN;")
            .replace("#include <worldpos_vertex>", `#include <worldpos_vertex>
#ifdef USE_INSTANCING
vRockW = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
vRockN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * objectNormal);
#else
vRockW = (modelMatrix * vec4(transformed, 1.0)).xyz;
vRockN = normalize(mat3(modelMatrix) * objectNormal);
#endif`);
        shader.fragmentShader = shader.fragmentShader
            .replace("#include <common>", `#include <common>
varying vec3 vRockW;
varying vec3 vRockN;
uniform highp sampler2DArray groundAlbedo;
uniform float groundReady;
uniform float envSeaLevel;
uniform float envWetness;
${NOISE_GLSL}
float rockWet = 0.0;`)
            .replace("#include <color_fragment>", `#include <color_fragment>
{
    vec3 w = vRockW;
    vec3 n = normalize(vRockN);
    // The assets' stone reads near black in the scene's light: lifted toward a weathered grey.
    vec3 c = diffuseColor.rgb * 1.45 + 0.012;
    // A fine grain (the ground's rock texture, three ways, greyed) over the asset's own colours.
    if (groundReady > 0.5) {
        vec3 k = pow(abs(n), vec3(4.0));
        k /= (k.x + k.y + k.z);
        float s = 0.9;
        vec3 t = texture(groundAlbedo, vec3(w.zy * s, 5.0)).rgb * k.x + texture(groundAlbedo, vec3(w.xz * s, 5.0)).rgb * k.y + texture(groundAlbedo, vec3(w.xy * s, 5.0)).rgb * k.z;
        c *= mix(1.0, dot(t / vec3(0.227, 0.144, 0.08), vec3(0.3333)), 0.45);
    }
    float h = w.y - envSeaLevel;
    // Lichen on the dry faces that look up or out: grey-green crusts and a few orange ones, in patches.
    float dry = smoothstep(0.7, 1.4, h);
    float lichen = smoothstep(0.55, 0.72, arkFbm(w.xz * 2.3 + w.y * 1.7)) * smoothstep(-0.1, 0.5, n.y) * dry;
    float orange = step(0.78, arkNoise(w.xz * 0.9 + w.y));
    c = mix(c, mix(vec3(0.42, 0.44, 0.33), vec3(0.62, 0.33, 0.1), orange) * (0.8 + 0.3 * arkNoise(w.xz * 9.0)), lichen * 0.55);
    // The sea's mark: dark and wet up to the swash, a pale salt line above it.
    float wet = 1.0 - smoothstep(0.15, 0.6, h);
    c *= mix(1.0, 0.66, wet);
    c = mix(c, c * 1.3 + 0.03, smoothstep(0.55, 0.62, h) * (1.0 - smoothstep(0.62, 0.8, h)) * 0.55);
    rockWet = max(wet, envWetness * 0.7);
    c *= mix(1.0, 0.72, envWetness * (1.0 - wet));
    // High up, snow lying on the ledges and tops, in drifts that follow the rock's own grain.
    // Only the flatter tops and ledges hold it, in patches; the faces stay rock (a dusted crag, not a white one).
    float snowy = smoothstep(${(ROCK_DUST_FROM + rise).toFixed(1)}, ${(ROCK_DUST_FULL + rise).toFixed(1)}, w.y) * smoothstep(0.68, 0.92, n.y) * smoothstep(0.42, 0.62, arkFbm(w.xz * 1.7 + w.y * 0.6));
    c = mix(c, vec3(0.86, 0.88, 0.9), clamp(snowy * 0.9, 0.0, 0.9));
    diffuseColor.rgb = c;
}`)
            .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>
roughnessFactor = mix(roughnessFactor, 0.28, rockWet);`);
    };
    // (WEBGPU: the node renderer's look, `gpu/webgpu/ports/surfaces/rock.ts`; WebGL: as above.)
    return gpuPort("surfaces:rock", material, {dustFrom: ROCK_DUST_FROM + rise, dustFull: ROCK_DUST_FULL + rise});
}

/** A rock made in code (`rock-shapes.ts`) as three.js geometry: position, normal, colour. */
export function rockGeometry(mesh: RockMesh): BufferGeometry {
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(mesh.positions, 3));
    geometry.setAttribute("normal", new BufferAttribute(mesh.normals, 3));
    geometry.setAttribute("color", new BufferAttribute(mesh.colors, 3));
    geometry.setIndex(new BufferAttribute(mesh.index, 1));
    geometry.computeBoundingSphere();
    return geometry;
}

type AssetInfo = {lod_distances: [number, number, number]; lods: Array<{level: string; file: string; doubleSided: boolean}>; /** A rock's (`rockAssetInfo`); a plant's may have none. */ bounds?: {min: number[]; max: number[]}};
export type AssetPlacement = {id: string; x: number; y: number; z: number; yaw: number; scale: number; up?: [number, number, number]; shade?: number; /** A colour over the asset's own (sRGB hex), times `shade`. */ tint?: string; /** Drawn reached down to its ground (`rock-assets.ts` rockFoot): the stretch k and the shape's top (its own units). */ foot?: {k: number; top: number}};

/**
 * Library assets placed many times: instanced per asset and detail level (lod0, lod1, lod2), re-sorted as the camera
 * moves, culled against the view by the bounds of what each level draws. Far levels cast no shadow.
 */
export class AssetInstances {
    readonly group = holdTransform(new Group());
    /** Ready once every needed asset is loaded. */
    ready = false;
    /** Per asset: its instances, its meshes per level, and (mobile performance lane) each instance's level as last written. */
    /** ARK-CONTACT: the rocks drawn reached down to their ground, by 8 m cell. */
    private readonly stretched = new Map<number, Array<StretchedRock & {reach: number}>>();

    /**
     * ARK-CONTACT (decision 447, the mangrove crab over its rock): an attach point on a rock face as the rock is drawn
     * (`grounding/contact.ts` stretchedFace) into `out`, or null where no rock there is drawn reached down.
     */
    drawnFace<T extends {x: number; y: number; z: number; nx: number; ny: number; nz: number; tx: number; ty: number; tz: number}>(point: T, out: T): T | null {
        // (Round 3: the point the map made, on the rock as it is drawn: the attach rows and the server's positions were
        // made with the rock seated on the terrain then, and the scene seats it on the drawn ground now; the mangrove
        // crab's point was 9 cm over its rock's face. Cast once along the point's normal at the rock instance drawn
        // there, kept by the point.)
        const cast = this.castFace(point, out);
        if (cast !== undefined) return cast;
        if (!this.stretched.size) return null;
        let best: (StretchedRock & {reach: number}) | null = null;
        let least = Infinity;
        const cx = Math.floor(point.x / 8);
        const cz = Math.floor(point.z / 8);
        for (let a = -1; a <= 1; a++)
            for (let b = -1; b <= 1; b++)
                for (const rock of this.stretched.get(stretchKey(cx + a, cz + b)) ?? []) {
                    const d = Math.hypot(point.x - rock.x, point.y - rock.y, point.z - rock.z);
                    if (d < rock.reach && d < least) {
                        least = d;
                        best = rock;
                    }
                }
        return best ? (stretchedFace(point, best, out) as T) : null;
    }

    /** Round 3: every instance by 8 m cell, for `castFace`. */
    private readonly cells = new Map<number, Array<{asset: string; index: number; reach: number}>>();
    private readonly faceCache = new Map<string, {x: number; y: number; z: number; nx: number; ny: number; nz: number} | null>();
    private readonly caster = new Raycaster();
    private readonly castMesh = new Mesh();

    /**
     * The drawn surface of the rock instance nearest `point` along its normal (within 40 cm), into `out`; null when the
     * rock there is drawn and that face is not within reach (kept as made); undefined when no rock there is drawn yet.
     */
    private castFace<T extends {x: number; y: number; z: number; nx: number; ny: number; nz: number; tx: number; ty: number; tz: number}>(point: T, out: T): T | null | undefined {
        const key = `${Math.round(point.x * 1000)},${Math.round(point.y * 1000)},${Math.round(point.z * 1000)}`;
        let found = this.faceCache.get(key);
        if (found === undefined) {
            let best: {asset: string; index: number; reach: number} | null = null;
            let least = Infinity;
            const cx = Math.floor(point.x / 8);
            const cz = Math.floor(point.z / 8);
            for (let a = -1; a <= 1; a++)
                for (let b = -1; b <= 1; b++)
                    for (const at of this.cells.get(stretchKey(cx + a, cz + b)) ?? []) {
                        const it = this.byAsset.get(at.asset)!.instances[at.index];
                        const d = Math.hypot(point.x - it.x, point.y - it.y, point.z - it.z);
                        if (d < at.reach && d < least) {
                            least = d;
                            best = at;
                        }
                    }
            if (!best) return undefined;
            const entry = this.byAsset.get(best.asset)!;
            const geometry = (entry.meshes.lod0 ?? entry.meshes.lod1)?.geometry;
            if (!geometry) return undefined;
            const mesh = this.castMesh;
            mesh.geometry = geometry;
            mesh.material = (entry.meshes.lod0 ?? entry.meshes.lod1)!.material;
            mesh.matrixWorld.copy(entry.instances[best.index].matrix);
            const n = castNormal.set(point.nx, point.ny, point.nz).normalize();
            const REACH = 0.4;
            this.caster.set(castFrom.set(point.x, point.y, point.z).addScaledVector(n, REACH), castDown.copy(n).negate());
            this.caster.near = 0;
            this.caster.far = REACH * 2;
            const hits = this.caster.intersectObject(mesh, false);
            // The drawn surface nearest the point made (it may be in front of it or behind it).
            let hit = null;
            for (const h of hits) if (!hit || Math.abs(h.distance - REACH) < Math.abs(hit.distance - REACH)) hit = h;
            if (hit && hit.face) {
                const normal = castNormal.copy(hit.face.normal).transformDirection(mesh.matrixWorld);
                // (A face turned away from the point's own way is the rock's inside seen through a gap: kept as made.)
                found = normal.dot(n) > 0.2 ? {x: hit.point.x, y: hit.point.y, z: hit.point.z, nx: normal.x, ny: normal.y, nz: normal.z} : null;
            } else found = null;
            if (this.faceCache.size > 4096) this.faceCache.clear();
            this.faceCache.set(key, found);
        }
        if (!found) return null;
        out.x = found.x;
        out.y = found.y;
        out.z = found.z;
        out.nx = found.nx;
        out.ny = found.ny;
        out.nz = found.nz;
        // Its way along the face: the made one, laid in the drawn face.
        const t = castTangent.set(point.tx, point.ty, point.tz);
        t.addScaledVector(castNormal.set(found.nx, found.ny, found.nz), -t.dot(castNormal));
        if (t.lengthSq() > 1e-10) t.normalize();
        else t.set(point.tx, point.ty, point.tz);
        out.tx = t.x;
        out.ty = t.y;
        out.tz = t.z;
        return out;
    }

    private readonly belowCache = new Map<string, number | null>();

    /**
     * ARK-CONTACT (the owner, 2026-11-21: "a golden tortoise beetle is hovering above a daisy"): the highest drawn surface
     * of these instances straight under a point, from `up` over it to `down` under it (its world height), or null where
     * none is drawn there. Each instance as placed (its own scale and turn). Kept by the point (5 mm).
     */
    surfaceBelow(x: number, y: number, z: number, up: number, down: number): number | null {
        const key = `${Math.round(x * 200)},${Math.round(y * 200)},${Math.round(z * 200)},${up},${down}`;
        const known = this.belowCache.get(key);
        if (known !== undefined) return known;
        let best: number | null = null;
        const cx = Math.floor(x / 8);
        const cz = Math.floor(z / 8);
        for (let a = -1; a <= 1; a++)
            for (let b = -1; b <= 1; b++)
                for (const at of this.cells.get(stretchKey(cx + a, cz + b)) ?? []) {
                    const entry = this.byAsset.get(at.asset)!;
                    const it = entry.instances[at.index];
                    if (Math.hypot(x - it.x, z - it.z) > at.reach) continue;
                    const geometry = (entry.meshes.lod0 ?? entry.meshes.lod1)?.geometry;
                    if (!geometry) continue;
                    const mesh = this.castMesh;
                    mesh.geometry = geometry;
                    mesh.material = this.insideMaterial;
                    mesh.matrixWorld.copy(it.matrix);
                    this.caster.set(castFrom.set(x, y + up, z), castDown.set(0, -1, 0));
                    this.caster.near = 0;
                    this.caster.far = up + down;
                    const hit = this.caster.intersectObject(mesh, false)[0];
                    if (hit && (best === null || hit.point.y > best)) best = hit.point.y;
                }
        if (this.belowCache.size > 8192) this.belowCache.clear();
        this.belowCache.set(key, best);
        return best;
    }

    private readonly insideCache = new Map<string, number>();
    private readonly insideMaterial = new MeshStandardMaterial({side: DoubleSide});

    /**
     * ARK-CONTACT (the owner, 2026-11-21: "shield bugs and stink bugs are inside a rock"): how far a point is inside a
     * drawn rock (m, to the rock's surface straight above it), 0 outside every rock. A ray up from the point through
     * the rock instances within reach: its first crossing leaving a rock (the face turned the ray's way) is the rock's
     * top over the point. Kept by the point (2 cm).
     */
    insideRock(x: number, y: number, z: number): number {
        const key = `${Math.round(x * 50)},${Math.round(y * 50)},${Math.round(z * 50)}`;
        const known = this.insideCache.get(key);
        if (known !== undefined) return known;
        let depth = 0;
        const cx = Math.floor(x / 8);
        const cz = Math.floor(z / 8);
        for (let a = -1; a <= 1; a++)
            for (let b = -1; b <= 1; b++)
                for (const at of this.cells.get(stretchKey(cx + a, cz + b)) ?? []) {
                    const entry = this.byAsset.get(at.asset)!;
                    const it = entry.instances[at.index];
                    if (Math.hypot(x - it.x, z - it.z) > at.reach) continue;
                    const geometry = (entry.meshes.lod0 ?? entry.meshes.lod1)?.geometry;
                    if (!geometry) continue;
                    const mesh = this.castMesh;
                    mesh.geometry = geometry;
                    mesh.material = this.insideMaterial;
                    mesh.matrixWorld.copy(it.matrix);
                    this.caster.set(castFrom.set(x, y, z), castDown.set(0, 1, 0));
                    this.caster.near = 0;
                    this.caster.far = at.reach * 2 + 1;
                    const hit = this.caster.intersectObject(mesh, false)[0];
                    if (!hit?.face) continue;
                    const up = castNormal.copy(hit.face.normal).transformDirection(mesh.matrixWorld).y;
                    if (up > 0.05) depth = Math.max(depth, hit.distance);
                }
        if (this.insideCache.size > 8192) this.insideCache.clear();
        this.insideCache.set(key, depth);
        return depth;
    }

    private readonly byAsset = new Map<string, {instances: Instance[]; meshes: Partial<Record<Level, InstancedMesh>>; distances: [number, number, number]; info: AssetInfo; levels?: Int8Array; near?: RockNear; keys?: {of: DrawnPlaces; version: number; keys: Float64Array}; written?: RockWritten}>();
    private reach = 1;
    private shadows = true;
    private lastAt = new Vector3(Infinity, 0, 0);
    private framesSince = 0;

    constructor(placements: AssetPlacement[], infoFor: (id: string) => AssetInfo, private readonly materials: {front: MeshStandardMaterial; double: MeshStandardMaterial}, base = ASSET_BASE, private readonly kind = "asset") {
        const rotation = new Quaternion();
        const upVector = new Vector3();
        for (const placed of placements) {
            let entry = this.byAsset.get(placed.id);
            if (!entry) {
                const info = infoFor(placed.id);
                entry = {instances: [], meshes: {}, distances: info.lod_distances, info};
                this.byAsset.set(placed.id, entry);
            }
            const matrix = placementMatrix(placed, new Matrix4(), rotation);
            const foot = placed.foot && placed.foot.k > 1 ? placed.foot : null;
            // ARK-CONTACT: kept, to put what sits on its faces on the rock as drawn (`drawnFace`).
            if (foot) {
                const up = upVector.set(0, 1, 0).applyQuaternion(rotation);
                const b = infoFor(placed.id).bounds ?? {min: [0, 0, 0], max: [2, 2, 2]};
                const reach = Math.hypot(b.max[0] - b.min[0], (b.max[1] - b.min[1]) * foot.k, b.max[2] - b.min[2]) * placed.scale;
                const rock: StretchedRock & {reach: number} = {x: placed.x, y: placed.y, z: placed.z, ux: up.x, uy: up.y, uz: up.z, scale: placed.scale, top: foot.top, k: foot.k, reach};
                const key = stretchCell(placed.x, placed.z);
                const list = this.stretched.get(key);
                if (list) list.push(rock);
                else this.stretched.set(key, [rock]);
            }
            const shade = placed.shade ?? 1;
            {
                const b = infoFor(placed.id).bounds;
                const reach = b ? Math.hypot(b.max[0] - b.min[0], (b.max[1] - b.min[1]) * (foot?.k ?? 1), b.max[2] - b.min[2]) * placed.scale : 4 * placed.scale;
                const key = stretchCell(placed.x, placed.z);
                const at = {asset: placed.id, index: entry.instances.length, reach};
                const list = this.cells.get(key);
                if (list) list.push(at);
                else this.cells.set(key, [at]);
            }
            entry.instances.push({x: placed.x, y: placed.y, z: placed.z, matrix, tint: placed.tint ? new Color(placed.tint).multiplyScalar(shade) : new Color(shade, shade, shade)});
        }
        void this.load(base.replace(/\/+$/, ""));
    }

    /** The materials one asset draws with (the floor's logs have their own, `logMaterial`). */
    protected materialsFor(_id: string): {front: MeshStandardMaterial; double: MeshStandardMaterial} {
        return this.materials;
    }

    private async load(base: string) {
        const loader = new GLTFLoader();
        loader.setMeshoptDecoder(MeshoptDecoder);
        const jobs: Array<Promise<void>> = [];
        this.byAsset.forEach((entry, id) => {
            const materials = this.materialsFor(id);
            for (const lod of entry.info.lods) {
                const level = lod.level as Level;
                if (!LEVELS.includes(level)) continue;
                // A rock made here (rock-assets.ts "gen:…"): its mesh is built, not loaded.
                const made = generatedRockFile(lod.file);
                const read = (): Promise<BufferGeometry | null> =>
                    made
                        ? Promise.resolve(rockGeometry(cachedRock(made.style, made.variant, made.detail, true)))
                        : loader.loadAsync(`${base}/${lod.file}`).then((gltf) => {
                              let found: BufferGeometry | null = null;
                              gltf.scene.traverse((object) => {
                                  if (!found && (object as Mesh).isMesh) found = (object as Mesh).geometry as BufferGeometry;
                              });
                              return found;
                          });
                // (A file that only failed to arrive is read again in the background, and the set takes over then.)
                jobs.push(readNowOrLater(`${this.kind} ${lod.file}`, read, (geometry, late) => {
                    if (!geometry) return;
                    // The library's flowers and lily pads carry morph targets (their own sway) that this instancing does not
                    // draw (the bigger wild island's ground plants on the floor, P3): drawn at rest.
                    if (Object.keys(geometry.morphAttributes).length) geometry.morphAttributes = {};
                    const mesh = new InstancedMesh(geometry, lod.doubleSided ? materials.double : materials.front, entry.instances.length);
                    // (Its colours made now, white, as `setColorAt` would make them: the shaders warmed before its first draw are the
                    // ones it draws with. Made at the first tint, the shared material's coloured program was compiled in that frame. PERF 12-05.)
                    mesh.setColorAt(0, WHITE);
                    mesh.count = 0;
                    // Culled against the view by the bounds of the instances drawn at this level (set in update).
                    mesh.frustumCulled = true;
                    mesh.castShadow = this.shadows && level !== "lod2";
                    mesh.receiveShadow = true;
                    mesh.userData.kind = this.kind;
                    entry.meshes[level] = mesh;
                    holdTransform(mesh); // (Placed by its instances only. PERF 12-04.)
                    this.group.add(mesh);
                    if (late) this.settle();
                }));
            }
        });
        await Promise.all(jobs);
        this.settle();
    }

    /** Only take over when every asset can be drawn (a missing set keeps what stood in). */
    private settle() {
        let complete = true;
        this.byAsset.forEach((entry) => {
            if (!LEVELS.some((level) => entry.meshes[level])) complete = false;
        });
        this.ready = complete && this.byAsset.size > 0;
        this.lastAt.set(Infinity, 0, 0);
    }

    /** The tier: how far each level reaches and whether the near levels cast shadows. */
    setTier(reach: number, shadows: boolean) {
        this.reach = reach;
        this.shadows = shadows;
        this.byAsset.forEach((entry) => {
            for (const level of LEVELS) {
                const mesh = entry.meshes[level];
                // Far levels' shadows fall outside the shadow map's reach anyway.
                if (mesh) mesh.castShadow = shadows && level !== "lod2";
            }
        });
        this.lastAt.set(Infinity, 0, 0);
    }

    /** Part B (docs/ark/streaming.md): whether a point's chunk is drawn (null: everywhere). */
    private drawnAt: ((x: number, z: number) => boolean) | null = null;
    private drawnPlaces: DrawnPlaces | null = null;
    /** `places`: the same test by place (PERF 12-04), used instead of `drawn` when given. */
    setDrawn(drawn: ((x: number, z: number) => boolean) | null, places: DrawnPlaces | null = null) {
        this.drawnAt = drawn;
        this.drawnPlaces = drawn ? places : null;
        this.lastAt.set(Infinity, 0, 0);
    }
    /** PERF 12-04: the camera's path length so far (m), summed at every `update`. */
    private travel = 0;
    private readonly lastCamera = new Vector3(Infinity, 0, 0);

    /** Re-sort the levels when the camera has moved (or every half second). */
    update(camera: Vector3) {
        if (Number.isFinite(this.lastCamera.x)) this.travel += camera.distanceTo(this.lastCamera);
        this.lastCamera.copy(camera);
        if (!this.ready) return;
        this.framesSince++;
        if (camera.distanceToSquared(this.lastAt) < 2.25 && this.framesSince < 30) return;
        this.framesSince = 0;
        // (Asked to lay everything out again: a new tier, new chunks drawn, or the first time.)
        const forced = !Number.isFinite(this.lastAt.x);
        this.lastAt.copy(camera);
        this.byAsset.forEach((entry) => {
            // Full detail a little further than the asset asks on the lower tiers, never below lod2 far away.
            const d0 = entry.distances[0] * Math.max(this.reach, 0.5);
            const d1 = entry.distances[1] * Math.max(this.reach, 0.5);
            // Mobile performance lane: each instance's level first; when none moved to another (the camera moved a little,
            // or nothing for half a second), what was written last time stands, exactly: nothing is written or uploaded.
            const levels = (entry.levels ??= new Int8Array(entry.instances.length).fill(-2));
            // (PERF 12-04: the same levels with less asked. An instance's chunk found once while the islands are the same
            // (`DrawnPlaces`), and its distance worked out again only once the camera has travelled far enough for its
            // level to change: finding every rock's chunk and distance at every pass was most of a drag's scenery time.)
            const count = entry.instances.length;
            const places = this.drawnPlaces;
            let keys: Float64Array | null = null;
            if (places) {
                const version = places.version();
                if (!entry.keys || entry.keys.of !== places || entry.keys.version !== version) {
                    const made = new Float64Array(count);
                    for (let i = 0; i < count; i++) made[i] = places.key(entry.instances[i].x, entry.instances[i].z);
                    entry.keys = {of: places, version, keys: made};
                }
                keys = entry.keys.keys;
            }
            let near = entry.near;
            // (PERF audit 12-04: kept through new chunks drawn: a level is the distance's alone, and the slack holds however
            // long ago it was worked out. Only a new reach starts it again.)
            if (!near || near.d0 !== d0 || near.d1 !== d1) near = entry.near = {raw: new Int8Array(count).fill(-1), slack: new Float64Array(count), travelled: new Float64Array(count), d0, d1};
            let moved = forced;
            for (let i = 0; i < count; i++) {
                const instance = entry.instances[i];
                let index = -1;
                if (!this.drawnAt || (keys ? places!.drawn(keys[i]) : this.drawnAt(instance.x, instance.z))) {
                    let raw = near.raw[i];
                    // (A margin over the travel for the sums' rounding: asked again a hair early, never late.)
                    if (raw < 0 || this.travel - near.travelled[i] + 1e-6 >= near.slack[i]) {
                        const d = Math.hypot(instance.x - camera.x, instance.y - camera.y, instance.z - camera.z);
                        raw = near.raw[i] = d < d0 ? 0 : d < d1 ? 1 : 2;
                        near.slack[i] = Math.min(Math.abs(d - d0), Math.abs(d - d1));
                        near.travelled[i] = this.travel;
                    }
                    index = raw;
                    while (index < LEVELS.length - 1 && !entry.meshes[LEVELS[index]]) index++;
                    while (index > 0 && !entry.meshes[LEVELS[index]]) index--;
                    if (!entry.meshes[LEVELS[index]]) index = -1;
                }
                if (levels[i] !== index) {
                    levels[i] = index;
                    moved = true;
                }
            }
            if (!moved) return;
            // (PERF audit 12-04: each level's list is written and uploaded from its first slot that changed (the lists keep
            // the instances' order, so the slots before it hold the same rocks), not at all when none did, and its bounds
            // folded on from there (`streaming/bounds.ts`): the same buffers and the same sphere as writing them whole.)
            const written = (entry.written ??= {matrices: rockMatrices(entry.instances), next: {lod0: new Int32Array(count), lod1: new Int32Array(count), lod2: new Int32Array(count)}, levels: {}});
            const counts: Record<Level, number> = {lod0: 0, lod1: 0, lod2: 0};
            for (let i = 0; i < count; i++) {
                const index = levels[i];
                if (index < 0) continue;
                const level = LEVELS[index];
                written.next[level][counts[level]++] = i;
            }
            for (const level of LEVELS) {
                const mesh = entry.meshes[level];
                if (!mesh) continue;
                const n = counts[level];
                const next = written.next[level];
                let was = written.levels[level];
                if (!was || was.mesh !== mesh) was = written.levels[level] = {mesh, slots: new Int32Array(count), n: -1, spheres: null, bounds: new BoundsFold(count)};
                let first = 0;
                if (was.n >= 0) {
                    const same = Math.min(n, was.n);
                    while (first < same && next[first] === was.slots[first]) first++;
                }
                mesh.count = n;
                mesh.visible = n > 0;
                if (first === n && n === was.n) continue;
                for (let k = first; k < n; k++) {
                    const instance = entry.instances[next[k]];
                    mesh.setMatrixAt(k, instance.matrix);
                    mesh.setColorAt(k, instance.tint);
                }
                was.slots.set(next.subarray(0, n));
                was.n = n;
                if (n > first) {
                    uploadRange(mesh.instanceMatrix, first * 16, (n - first) * 16);
                    if (mesh.instanceColor) uploadRange(mesh.instanceColor, first * 3, (n - first) * 3);
                }
                if (!mesh.visible) continue;
                if (!was.spheres) {
                    was.spheres = instanceSpheres(mesh.geometry, written.matrices, count);
                    was.bounds.reset();
                }
                was.bounds.fold(mesh, was.spheres, was.slots, first, n);
            }
        });
    }

    dispose() {
        this.byAsset.forEach((entry) => {
            for (const level of LEVELS) {
                const mesh = entry.meshes[level];
                if (!mesh) continue;
                mesh.geometry.dispose();
                mesh.dispose();
            }
        });
        this.materials.front.dispose();
        if (this.materials.double !== this.materials.front) this.materials.double.dispose();
    }
}

/** What a rock set's levels hold now (PERF audit 12-04): each level's slots, and its bounds' fold. */
type RockWritten = {
    /** The instances' matrices as the buffers hold them (32-bit). */
    matrices: Float32Array;
    next: Record<Level, Int32Array>;
    levels: Partial<Record<Level, {mesh: InstancedMesh; slots: Int32Array; n: number; spheres: Float64Array | null; bounds: BoundsFold}>>;
};

function rockMatrices(instances: ReadonlyArray<{matrix: Matrix4}>): Float32Array {
    const out = new Float32Array(instances.length * 16);
    instances.forEach((instance, i) => instance.matrix.toArray(out, i * 16));
    return out;
}

const castNormal = new Vector3();
const castFrom = new Vector3();
const castDown = new Vector3();
const castTangent = new Vector3();
const stretchKey = (cx: number, cz: number) => (cx + 4096) * 8192 + (cz + 4096);
const stretchCell = (x: number, z: number) => stretchKey(Math.floor(x / 8), Math.floor(z / 8));

/** v3's desert boulders: sandstone over the rock's grey (brightened by the shade: the grey multiplies it). */
const SANDSTONE = ["#c89a5e", "#b07a48"] as const;

/** Every decor rock as its asset rock (batch 5). */
export class AssetRocks extends AssetInstances {
    /** Rocks drawn set down into a steep slope (`steepSink`), by 8 m cell of their place: where made, how far down, their reach. */
    private readonly sunk = new Map<number, Array<{x: number; y: number; z: number; sink: number; reach: number}>>();

    constructor(base = ASSET_BASE) {
        const placements: AssetPlacement[] = [];
        const sunk: Array<{x: number; y: number; z: number; sink: number; reach: number}> = [];
        const frac = (value: number) => value - Math.floor(value);
        for (const item of worldDecor()) {
            const placed = rockAssetFor(item);
            if (!placed) continue;
            // p4 (waterfall): a rock behind the falls' sheet is left undrawn (it poked through the water); its lists keep it.
            if (arkWildWorld() && behindSheet(placed.x, placed.y + 0.5 * placed.scale, placed.z, 0.8 * placed.scale)) continue;
            const {drawn, foot} = drawnDecorRock(placed);
            if (placed.y - drawn.y > 0.01) {
                const b = rockAssetInfo(placed.id).bounds;
                sunk.push({x: placed.x, y: placed.y, z: placed.z, sink: placed.y - drawn.y, reach: Math.hypot(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]) * placed.scale * 0.6});
            }
            // (WORLD-LAYOUT v3, the coordinator 2026-12-02: the desert's boulders sandstone, not grey.)
            const sand = wildV3() && ((sampleGround(item.x, item.z) as {weights?: Record<string, number>}).weights?.desert ?? 0) > 0.5;
            const tint = sand ? (frac(item.x * 1.37 + item.z * 0.71) < 0.5 ? SANDSTONE[0] : SANDSTONE[1]) : undefined;
            placements.push({...drawn, shade: (sand ? 1.45 : 1) * (0.92 + 0.16 * frac(item.x * 5.17 + item.z * 2.93)), foot, ...(tint ? {tint} : {})});
        }
        const material = rockMaterial();
        super(placements, rockAssetInfo, {front: material, double: material}, base, "asset-rock");
        for (const rock of sunk) {
            const key = stretchCell(rock.x, rock.z);
            const list = this.sunk.get(key);
            if (list) list.push(rock);
            else this.sunk.set(key, [rock]);
        }
    }

    /**
     * Lane SURFACES (resume14 item 3, ARK-FOOD's seat audit: a hermit crab and a periwinkle 1.35 and 1.56 m over their
     * shore rocks): a rock on a steep slope is drawn set down into it (`rock-assets.ts` steepSink: their two rocks 1.33
     * and 1.52 m), and the map's points on it (the sampler's, `rockAttachPoints`) are the rock's as placed, which the
     * cast along the point's normal (40 cm) never reaches. A point on such a rock goes down with it first, then onto
     * its face as drawn. Only the drawing: the map's points, and so v2, unchanged.
     */
    override drawnFace<T extends {x: number; y: number; z: number; nx: number; ny: number; nz: number; tx: number; ty: number; tz: number}>(point: T, out: T): T | null {
        const sink = this.sinkAt(point.x, point.y, point.z);
        if (sink <= 0) return super.drawnFace(point, out);
        const down = {...point, y: point.y - sink};
        return super.drawnFace(down, out) ?? Object.assign(out, down);
    }

    /** How far the rock a point made on was drawn set down (m): the nearest sunk rock within its reach, else 0. */
    private sinkAt(x: number, y: number, z: number): number {
        if (!this.sunk.size) return 0;
        let sink = 0;
        let least = Infinity;
        const cx = Math.floor(x / 8);
        const cz = Math.floor(z / 8);
        for (let a = -1; a <= 1; a++)
            for (let b = -1; b <= 1; b++)
                for (const rock of this.sunk.get(stretchKey(cx + a, cz + b)) ?? []) {
                    const d = Math.hypot(x - rock.x, y - rock.y, z - rock.z);
                    if (d < rock.reach && d < least) {
                        least = d;
                        sink = rock.sink;
                    }
                }
        return sink;
    }
}

/**
 * The forest floor's litter, twigs and cones (batch 6), and on the wild island its ground plants (ferns, flowers, sedge,
 * moss, grass clumps: `decor-v2.ts` wildFloorPlants): the assets' own colours, a little darker in the shade of the woods.
 * (The logs have their own material, `logMaterial`.)
 * ARK-SLOW (12-21, the story films' "black blocks"): with the camera low in the v3 undergrowth a fern or a flower beside
 * the lens filled the picture with a flat green or dark shard. They dissolve in the near fade as the leaf cards and the
 * trees do (`near-fade.ts`); everything at or beyond what the camera looks at is drawn as before.
 */
function floorMaterial(doubleSided: boolean): MeshStandardMaterial {
    const material = new MeshStandardMaterial({vertexColors: true, roughness: 0.95, metalness: 0, side: doubleSided ? DoubleSide : FrontSide});
    material.customProgramCacheKey = () => `ark-asset-floor-${doubleSided ? 2 : 1}-nf`;
    // (What the near fade dissolves is not in a shot's way: `runtime/sight.ts`.)
    material.userData.arkNearFade = true;
    material.onBeforeCompile = (shader) => {
        shader.uniforms.arkNearFade = ARK_NEAR_FADE;
        shader.uniforms.arkNearCone = ARK_NEAR_CONE;
        shader.fragmentShader = shader.fragmentShader
            .replace("#include <common>", `#include <common>${ARK_NEAR_FADE_PARS}`)
            .replace("#include <clipping_planes_fragment>", `#include <clipping_planes_fragment>${ARK_NEAR_FADE_CLIP}`);
    };
    return material;
}

export class AssetFloor extends AssetInstances {
    // (Made on first use: the base constructor starts loading, and asks for it, before a field here is set.)
    private logs?: MeshStandardMaterial;

    protected override materialsFor(id: string): {front: MeshStandardMaterial; double: MeshStandardMaterial} {
        if (!id.startsWith("log-")) return super.materialsFor(id);
        this.logs ??= logMaterial();
        return {front: this.logs, double: this.logs};
    }

    /**
     * `share`: the part of the litter, twigs and cones drawn (WORLD-LAYOUT's heap pass: v3 on the low tier draws half;
     * the logs always, for what stands on them). Picked by place, so the same ones on every such device.
     */
    constructor(base = ASSET_BASE, share = 1) {
        const frac = (value: number) => value - Math.floor(value);
        const placements = floorPlacements()
            .filter((p) => share >= 1 || p.id.startsWith("log-") || frac(Math.sin(p.x * 12.9898 + p.z * 78.233) * 43758.5453) < share)
            .map((p) => ({...p, shade: 0.9 + 0.2 * frac(p.x * 3.7 + p.z * 1.9)}));
        super(placements, floorAssetInfo, {front: floorMaterial(false), double: floorMaterial(true)}, base, "asset-floor");
    }
}
