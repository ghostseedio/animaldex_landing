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
import {readNowOrLater} from "@/ark-scene/model-files";
import {ARK_GROUND_TEXTURES} from "@/ark-scene/ground-textures";
import {ASSET_BASE} from "@/ark-scene/tree-assets";
import {generatedRockFile, generatedShape, rockAssetFor, rockAssetInfo, rockFoot, steepSink} from "@/ark-scene/rock-assets";
import {cachedRock} from "@/ark-scene/rock-shapes";
import {stretchedFace, type StretchedRock} from "@/ark-scene/grounding/contact";
import {floorAssetInfo, floorPlacements} from "@/ark-scene/floor-assets";
import {worldDecor} from "@/ark-scene/decor";
import {arkWorld} from "@/ark-scene/world";
import {behindSheet} from "@/ark-scene/islands/wild/falls";

const LEVELS = ["lod0", "lod1", "lod2"] as const;
type Level = typeof LEVELS[number];
type Instance = {x: number; y: number; z: number; matrix: Matrix4; tint: Color};

/** Rock above this height (m) carries a dusting of snow on its upward faces, full by `ROCK_DUST_FULL` (the high crags). */
export const ROCK_DUST_FROM = 20;
export const ROCK_DUST_FULL = 27;
/** On the bigger wild island (P3) the snow line is 25 m higher (52 m, `snow.ts` SNOW_LINE_V2): so is the rocks' dusting. */
const V2_DUST_RISE = 25;

/**
 * The rocks' material, shared by the asset rocks and the island's own rocks (`rock-shapes.ts`): one material for every
 * rock, so a crag high in the snow and a boulder by the sea draw in the same batches. High up, snow lies on the upward
 * faces by height (`ROCK_DUST_FROM`), in drifts that follow the rock's own grain.
 */
export function rockMaterial(): MeshStandardMaterial {
    const material = new MeshStandardMaterial({vertexColors: true, roughness: 0.9, metalness: 0});
    const uniforms = {groundAlbedo: ARK_GROUND_TEXTURES.albedo, groundReady: ARK_GROUND_TEXTURES.ready, envSeaLevel: ARK_ENV.seaLevel, envWetness: ARK_ENV.wetness};
    const rise = arkWorld() === "v2" ? V2_DUST_RISE : 0;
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
    return material;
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
export type AssetPlacement = {id: string; x: number; y: number; z: number; yaw: number; scale: number; up?: [number, number, number]; shade?: number; /** Drawn reached down to its ground (`rock-assets.ts` rockFoot): the stretch k and the shape's top (its own units). */ foot?: {k: number; top: number}};

/**
 * Library assets placed many times: instanced per asset and detail level (lod0, lod1, lod2), re-sorted as the camera
 * moves, culled against the view by the bounds of what each level draws. Far levels cast no shadow.
 */
export class AssetInstances {
    readonly group = new Group();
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

    private readonly byAsset = new Map<string, {instances: Instance[]; meshes: Partial<Record<Level, InstancedMesh>>; distances: [number, number, number]; info: AssetInfo; levels?: Int8Array}>();
    private reach = 1;
    private shadows = true;
    private lastAt = new Vector3(Infinity, 0, 0);
    private framesSince = 0;

    constructor(placements: AssetPlacement[], infoFor: (id: string) => AssetInfo, private readonly materials: {front: MeshStandardMaterial; double: MeshStandardMaterial}, base = ASSET_BASE, private readonly kind = "asset") {
        const rotation = new Quaternion();
        const turn = new Quaternion();
        const yAxis = new Vector3(0, 1, 0);
        const upVector = new Vector3();
        const at = new Vector3();
        const size = new Vector3();
        const lift = new Vector3();
        for (const placed of placements) {
            let entry = this.byAsset.get(placed.id);
            if (!entry) {
                const info = infoFor(placed.id);
                entry = {instances: [], meshes: {}, distances: info.lod_distances, info};
                this.byAsset.set(placed.id, entry);
            }
            if (placed.up) rotation.setFromUnitVectors(yAxis, upVector.set(placed.up[0], placed.up[1], placed.up[2])).multiply(turn.setFromAxisAngle(yAxis, placed.yaw));
            else rotation.setFromAxisAngle(yAxis, placed.yaw);
            // A rock reached down to its ground (p4): stretched along its up about its top, so its top stays where it is.
            const foot = placed.foot && placed.foot.k > 1 ? placed.foot : null;
            at.set(0, foot ? foot.top * placed.scale * (1 - foot.k) : 0, 0).applyQuaternion(rotation).add(lift.set(placed.x, placed.y, placed.z));
            const matrix = new Matrix4().compose(at, rotation, size.set(placed.scale, placed.scale * (foot?.k ?? 1), placed.scale));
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
            entry.instances.push({x: placed.x, y: placed.y, z: placed.z, matrix, tint: new Color(shade, shade, shade)});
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
                    mesh.count = 0;
                    // Culled against the view by the bounds of the instances drawn at this level (set in update).
                    mesh.frustumCulled = true;
                    mesh.castShadow = this.shadows && level !== "lod2";
                    mesh.receiveShadow = true;
                    mesh.userData.kind = this.kind;
                    entry.meshes[level] = mesh;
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
    setDrawn(drawn: ((x: number, z: number) => boolean) | null) {
        this.drawnAt = drawn;
        this.lastAt.set(Infinity, 0, 0);
    }

    /** Re-sort the levels when the camera has moved (or every half second). */
    update(camera: Vector3) {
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
            let moved = forced;
            for (let i = 0; i < entry.instances.length; i++) {
                const instance = entry.instances[i];
                let index = -1;
                if (!this.drawnAt || this.drawnAt(instance.x, instance.z)) {
                    const d = Math.hypot(instance.x - camera.x, instance.y - camera.y, instance.z - camera.z);
                    index = d < d0 ? 0 : d < d1 ? 1 : 2;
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
            const counts: Record<Level, number> = {lod0: 0, lod1: 0, lod2: 0};
            for (let i = 0; i < entry.instances.length; i++) {
                const index = levels[i];
                if (index < 0) continue;
                const instance = entry.instances[i];
                const mesh = entry.meshes[LEVELS[index]]!;
                mesh.setMatrixAt(counts[LEVELS[index]], instance.matrix);
                mesh.setColorAt(counts[LEVELS[index]], instance.tint);
                counts[LEVELS[index]]++;
            }
            for (const level of LEVELS) {
                const mesh = entry.meshes[level];
                if (!mesh) continue;
                mesh.count = counts[level];
                mesh.visible = counts[level] > 0;
                mesh.instanceMatrix.needsUpdate = true;
                if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
                if (mesh.visible) mesh.computeBoundingSphere();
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

const castNormal = new Vector3();
const castFrom = new Vector3();
const castDown = new Vector3();
const castTangent = new Vector3();
const stretchKey = (cx: number, cz: number) => (cx + 4096) * 8192 + (cz + 4096);
const stretchCell = (x: number, z: number) => stretchKey(Math.floor(x / 8), Math.floor(z / 8));

/** Every decor rock as its asset rock (batch 5). */
export class AssetRocks extends AssetInstances {
    constructor(base = ASSET_BASE) {
        const placements: AssetPlacement[] = [];
        const frac = (value: number) => value - Math.floor(value);
        for (const item of worldDecor()) {
            const placed = rockAssetFor(item);
            if (!placed) continue;
            // p4 (waterfall): a rock behind the falls' sheet is left undrawn (it poked through the water); its lists keep it.
            if (arkWorld() === "v2" && behindSheet(placed.x, placed.y + 0.5 * placed.scale, placed.z, 0.8 * placed.scale)) continue;
            // p4: a rock made here on a steep face, reached down to its ground (the bigger wild island's mountain).
            const shape = arkWorld() === "v2" ? generatedShape(placed.id) : null;
            // (ark-world: on a steep slope it is drawn set down into it, half buried at 50 degrees: `rock-assets.ts` steepSink.)
            const sunk = arkWorld() === "v2" ? steepSink(placed.x, placed.z, placed.scale, rockAssetInfo(placed.id).bounds.max[1]) : 0;
            const drawn = sunk > 0.01 ? {...placed, y: placed.y - sunk} : placed;
            const foot = shape ? {k: rockFoot({...shape, x: drawn.x, y: drawn.y, z: drawn.z, yaw: drawn.yaw, up: drawn.up ?? [0, 1, 0], scale: drawn.scale}), top: rockAssetInfo(drawn.id).bounds.max[1]} : undefined;
            placements.push({...drawn, shade: 0.92 + 0.16 * frac(item.x * 5.17 + item.z * 2.93), foot});
        }
        const material = rockMaterial();
        super(placements, rockAssetInfo, {front: material, double: material}, base, "asset-rock");
    }
}

/** The forest floor's litter, logs, twigs and cones (batch 6): the assets' own colours, a little darker in the shade of the woods. */
function floorMaterial(doubleSided: boolean): MeshStandardMaterial {
    const material = new MeshStandardMaterial({vertexColors: true, roughness: 0.95, metalness: 0, side: doubleSided ? DoubleSide : FrontSide});
    material.customProgramCacheKey = () => `ark-asset-floor-${doubleSided ? 2 : 1}`;
    return material;
}

/**
 * The fallen logs' material (the owner, 2026-11-30: the logs "reskinned"): the asset's own colours, and close up the
 * surface the trees' bark has (`asset-trees.ts`): furrows along the grain with cracks across them and lichen flecks, as
 * colour and as relief on the shading normal; the moss (the asset's green) as lumpy cushions with yellow-green tips; the
 * rotten logs' exposed wood (the asset's orange) crumbly and fibrous. In the log's own frame: it lies along x, so the
 * grain runs along x and "round" is the angle of the normal about it. Fades out by 14 m (the lod1 hand-over is at 10).
 */
function logMaterial(): MeshStandardMaterial {
    const material = new MeshStandardMaterial({vertexColors: true, roughness: 0.95, metalness: 0});
    material.customProgramCacheKey = () => "ark-asset-log-1";
    material.onBeforeCompile = (shader) => {
        shader.vertexShader = shader.vertexShader
            .replace("#include <common>", "#include <common>\nvarying vec3 vLogP;\nvarying vec3 vLogN;")
            .replace("#include <begin_vertex>", "#include <begin_vertex>\nvLogP = position;\nvLogN = normal;");
        shader.fragmentShader = shader.fragmentShader
            .replace("#include <common>", `#include <common>
varying vec3 vLogP;
varying vec3 vLogN;
${NOISE_GLSL}
float logH = 0.0;
float logNear = 0.0;`)
            .replace("#include <color_fragment>", `#include <color_fragment>
{
    vec3 n = normalize(vLogN);
    vec3 q = vLogP;
    logNear = 1.0 - smoothstep(6.0, 14.0, length(vViewPosition));
    // Round the log (by the normal, so the lumps and the bend do not matter) and along it.
    float round_ = atan(n.z, n.y);
    float side = 1.0 - smoothstep(0.55, 0.85, abs(n.x));
    vec3 c = diffuseColor.rgb;
    float moss = clamp((c.g - max(c.r, c.b)) * 9.0, 0.0, 1.0);
    float wood = clamp((c.r - c.g * 1.25) * 7.0, 0.0, 1.0) * (1.0 - moss);
    // Bark: furrows along the grain, finer ones in them, a few cracks across.
    vec2 g = vec2(round_ * 2.2, q.x);
    float furrows = arkNoise(vec2(g.x * 6.0, g.y * 1.6));
    float fine = arkNoise(vec2(g.x * 19.0, g.y * 5.0));
    float cracks = smoothstep(0.8, 0.94, arkNoise(vec2(g.x * 3.0, g.y * 9.0)));
    float bark = furrows * 0.65 + fine * 0.35 - cracks * 0.6;
    // Moss cushions: clumps with tips catching the light.
    float clump = arkFbm(q.xz * 15.0 + q.y * 9.0);
    // Rotten wood: soft fibres along the grain, crumbled pits.
    float fibre = arkNoise(vec2(g.x * 40.0, g.y * 3.0));
    float pits = smoothstep(0.62, 0.78, arkNoise(q.xz * 22.0 + q.y * 17.0));
    logH = side * mix(mix(bark, clump * 1.6, moss), fibre * 0.6 - pits, wood);
    vec3 barkC = c * (0.68 + 0.72 * clamp(bark, 0.0, 1.0));
    float lichen = smoothstep(0.82, 0.92, arkNoise(q.xz * 30.0 + round_ * 11.0)) * smoothstep(0.35, 0.7, arkNoise(vec2(round_ * 3.0, q.x * 1.3)));
    barkC = mix(barkC, vec3(0.42, 0.46, 0.36), lichen * 0.55 * (1.0 - moss));
    vec3 mossC = c * (0.5 + 0.9 * clump) + vec3(0.06, 0.07, 0.0) * smoothstep(0.6, 0.8, clump);
    vec3 woodC = c * (0.6 + 0.5 * fibre) * (1.0 - 0.45 * pits);
    vec3 near_ = mix(mix(barkC, mossC, moss), woodC, wood);
    diffuseColor.rgb = mix(c, near_, logNear * side);
}`)
            .replace("#include <lights_fragment_begin>", `{
    // The relief as a bump on the shading normal (three's surface-gradient method), as the trees' bark.
    vec3 bdx = dFdx(-vViewPosition);
    vec3 bdy = dFdy(-vViewPosition);
    vec3 r1 = cross(bdy, normal);
    vec3 r2 = cross(normal, bdx);
    float det = dot(bdx, r1);
    vec3 grad = sign(det) * (dFdx(logH) * r1 + dFdy(logH) * r2) * 0.03;
    normal = normalize(mix(normal, normalize(abs(det) * normal - grad), logNear));
}
#include <lights_fragment_begin>`);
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

    constructor(base = ASSET_BASE) {
        const frac = (value: number) => value - Math.floor(value);
        const placements = floorPlacements().map((p) => ({...p, shade: 0.9 + 0.2 * frac(p.x * 3.7 + p.z * 1.9)}));
        super(placements, floorAssetInfo, {front: floorMaterial(false), double: floorMaterial(true)}, base, "asset-floor");
    }
}
