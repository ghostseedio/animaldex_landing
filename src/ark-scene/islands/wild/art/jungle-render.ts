/**
 * WORLD-ART: the jungle, drawn (the owner: "doesn't show jungle its like a forest"). A scene module, v3's wild island
 * only. The trees are WORLD-WILD's (the seeding, `jungle.ts`); this draws what makes them a rainforest:
 *
 * - the ground plants of the band's recipe (`art/jungle-recipe.ts` plantsIn, `art/jungle-plants.ts`): elephant ears,
 *   monsteras, dense ferns, tree ferns, bananas, heliconias, understorey palms; planted by 32 m tile round the camera
 *   (pure per tile: any tile, any order, the same plants), one instanced mesh a kind, the nearest within the tier's
 *   reach; their leaves bend in the wind, glossy, a little shaded (the canopy's dimness);
 * - epiphytes (bromeliads) on the nearby trees' limbs;
 * - the lianas slung between crowns (`art/lianas.ts`, the vines ARBOREAL's swingers follow) and the hanging vines:
 *   instanced tube segments;
 * - light shafts down through the treefall gaps and the thinner canopy, lit by the hour's sun;
 * - faint mist low over the floor.
 *
 * Draw calls: high and medium 12, low 6 (four plant kinds, the vines, the shafts). Instances: as many as the reach holds
 * (the caps below), their matrices rewritten when the camera has moved 4 m (a few hundred microseconds).
 */

import {AdditiveBlending, BackSide, BufferAttribute, BufferGeometry, Color, CylinderGeometry, DoubleSide, Group, InstancedBufferAttribute, InstancedBufferGeometry, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, MultiplyBlending, NormalBlending, type PerspectiveCamera, Quaternion, ShaderMaterial, SphereGeometry, UniformsLib, UniformsUtils, Vector3} from "three";
import type {ArkSceneModule, ArkSceneModuleContext} from "@/ark-scene/scene-modules";
import type {QualityTier} from "@/ark-scene/post";
import {ARK_DAYLIGHT, ARK_SUN, ARK_TIME, NOISE_GLSL} from "@/ark-scene/glsl";
import {arkWildWorld} from "@/ark-scene/world";
import {wildV3} from "@/ark-scene/islands/wild/layout";
import {sampleWildGround} from "@/ark-scene/islands/wild/ground";
import {habitatBandOf, type HabitatBand} from "@/ark-scene/islands/wild/habitat";
import {jungleTrees, wildJungle} from "@/ark-scene/islands/wild/jungle";
import {BAND_RECIPES, JUNGLE_PLANT_KINDS, PLANT_CELL, plantsIn, type JunglePlantKind, type PlantPlacement} from "@/ark-scene/islands/wild/art/jungle-recipe";
import {epiphyteGeometry, plantGeometry} from "@/ark-scene/islands/wild/art/jungle-plants";
import {lianaLinks, treeHolds, vineCurtains} from "@/ark-scene/islands/wild/art/lianas";
import manifest from "@/ark-scene/assets-manifest.json";

const ASSETS = (manifest as unknown as {assets: Record<string, {height: number; trunk_radius?: number}>}).assets;

/** The shared clock's window: every moving pattern loops a whole number of times in it. */
const WINDOW = 600;
const TILE = 32;
/** The ring round the camera drawn at the recipe's whole density (m). */
const NEAR_RING = 26;
/** Vines are drawn this much thicker than their girth (a 9 cm liana is a hair at 20 m; the travel data keeps the real one). */
const VINE_DRAWN = 2.2;

type TierSpec = {reach: number; keep: number; kinds: readonly JunglePlantKind[]; epiphytes: boolean; mist: number; vines: number; shafts: number; haze: readonly number[]};
const TIERS: Record<QualityTier, TierSpec> = {
    high: {reach: 72, keep: 1, kinds: JUNGLE_PLANT_KINDS, epiphytes: true, mist: 90, vines: 60, shafts: 26, haze: [5, 9, 14, 21, 30, 44]},
    medium: {reach: 52, keep: 0.75, kinds: JUNGLE_PLANT_KINDS, epiphytes: true, mist: 50, vines: 45, shafts: 18, haze: [6, 12, 21, 34]},
    low: {reach: 34, keep: 0.55, kinds: ["alocasia", "fern", "tree-fern", "banana"], epiphytes: false, mist: 0, vines: 32, shafts: 10, haze: [8, 20]}
};
/** Instances a kind may draw at most (the high tier's reach, its densest stretch, with room). */
const CAP: Record<JunglePlantKind, number> = {alocasia: 2600, monstera: 1500, fern: 6000, "tree-fern": 400, banana: 600, heliconia: 700, palmlet: 700};
const EPIPHYTE_CAP = 1400;
const SEGMENT_CAP = 9000;

function hash(n: number): number {
    const s = Math.sin(n * 91.345 + 47.853) * 43758.5453;
    return s - Math.floor(s);
}

// MARK: - Materials

/** The plants' material: vertex colours, glossy, two-sided, its leaves bending by `aBend`, shaded by the canopy. */
function plantMaterial(): MeshStandardMaterial {
    const material = new MeshStandardMaterial({vertexColors: true, roughness: 0.42, metalness: 0, side: DoubleSide});
    material.customProgramCacheKey = () => "ark-jungle-plant";
    material.onBeforeCompile = (shader) => {
        shader.uniforms.uJungleTime = ARK_TIME;
        shader.uniforms.uDaylight = ARK_DAYLIGHT;
        shader.vertexShader = shader.vertexShader
            .replace("#include <common>", "#include <common>\nattribute float aBend;\nuniform float uJungleTime;")
            .replace(
                "#include <begin_vertex>",
                `#include <begin_vertex>
                {
                    // (Each plant out of step with its neighbours, by where it stands.)
                    #ifdef USE_INSTANCING
                    float ph = instanceMatrix[3].x * 0.37 + instanceMatrix[3].z * 0.23;
                    #else
                    float ph = 0.0;
                    #endif
                    float sw = sin(uJungleTime * ${((2 * Math.PI * 140) / WINDOW).toFixed(6)} + ph) * 0.65 + sin(uJungleTime * ${((2 * Math.PI * 330) / WINDOW).toFixed(6)} + ph * 1.7) * 0.35;
                    float b2 = aBend * aBend;
                    transformed.x += sw * b2 * 0.07;
                    transformed.z += cos(uJungleTime * ${((2 * Math.PI * 110) / WINDOW).toFixed(6)} + ph) * b2 * 0.05;
                    transformed.y -= abs(sw) * aBend * 0.02;
                }`
            );
        shader.fragmentShader = shader.fragmentShader
            .replace("#include <common>", "#include <common>\nuniform float uDaylight;")
            .replace(
                "#include <emissivemap_fragment>",
                `#include <emissivemap_fragment>
                // The canopy's dimness (the floor is lit by what gets through) and a leaf's glow where light comes through it.
                diffuseColor.rgb *= 0.82;
                totalEmissiveRadiance += diffuseColor.rgb * 0.07 * uDaylight;`
            );
    };
    return material;
}

/** A vine segment: a unit tube along +y (0 … 1), four-sided, open. */
function segmentGeometry(): BufferGeometry {
    const g = new CylinderGeometry(0.5, 0.5, 1, 4, 1, true);
    g.translate(0, 0.5, 0);
    g.deleteAttribute("uv");
    return g;
}

// MARK: - Shafts and mist

const SHAFT_VERTEX = /* glsl */ `
uniform vec3 uSun;
varying float vAlong;
varying float vAround;
varying vec3 vWorld;
#include <fog_pars_vertex>
void main() {
    vAlong = position.y;
    vAround = atan(position.x, position.z);
    vec4 world = modelMatrix * instanceMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    vec4 mvPosition = viewMatrix * world;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
}
`;

const SHAFT_FRAGMENT = /* glsl */ `
uniform float uDaylight;
uniform float uTime;
uniform vec3 uSun;
varying float vAlong;
varying float vAround;
varying vec3 vWorld;
#include <fog_pars_fragment>
${NOISE_GLSL}
void main() {
    // Bright where it comes through the canopy, fading to the floor; streaked by the leaves it came through; dust drifting.
    float fall = smoothstep(0.0, 0.25, vAlong) * (0.35 + 0.65 * vAlong);
    float streaks = 0.55 + 0.45 * arkNoise(vec2(vAround * 3.0, vAlong * 1.5));
    float drift = 0.85 + 0.15 * sin(uTime * ${((2 * Math.PI * 30) / WINDOW).toFixed(6)} + vWorld.x * 0.3 + vWorld.z * 0.2);
    float sunUp = smoothstep(0.08, 0.35, uSun.y) * uDaylight;
    float a = fall * streaks * drift * sunUp * 0.11;
    if (a < 0.002) discard;
    gl_FragColor = vec4(vec3(1.0, 0.96, 0.82) * a, a);
    #include <colorspace_fragment>
    #include <fog_fragment>
}
`;

const MIST_VERTEX = /* glsl */ `
attribute vec4 aSeed;
uniform float uTime;
varying vec2 vCorner;
varying float vAlpha;
#include <fog_pars_vertex>
void main() {
    // A slow bank of mist a metre or two over the floor, drifting and breathing; thinner close to the eye.
    vec3 centre = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
    float t = uTime * ${((2 * Math.PI * 6) / WINDOW).toFixed(6)} + aSeed.x * 6.28;
    centre += vec3(sin(t) * 1.6, 0.6 + 0.5 * aSeed.y + 0.25 * sin(t * 1.7), cos(t * 0.8) * 1.6);
    float size = 3.5 + 4.0 * aSeed.z;
    float seen = distance(centre, cameraPosition);
    vAlpha = (0.55 + 0.45 * sin(t * 2.0 + aSeed.w * 6.28)) * smoothstep(size * 0.4, size * 1.8, seen);
    vCorner = position.xy;
    vec4 mvPosition = viewMatrix * vec4(centre, 1.0);
    mvPosition.xy += position.xy * vec2(size * 1.6, size * 0.55);
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
}
`;

const MIST_FRAGMENT = /* glsl */ `
uniform float uDaylight;
varying vec2 vCorner;
varying float vAlpha;
#include <fog_pars_fragment>
void main() {
    float r = length(vCorner);
    if (r > 1.0) discard;
    float a = exp(-r * r * 3.0) * vAlpha * 0.075;
    vec3 lit = mix(vec3(0.12, 0.15, 0.15), vec3(0.78, 0.84, 0.8), uDaylight);
    gl_FragColor = vec4(lit, a);
    #include <colorspace_fragment>
    #include <fog_fragment>
}
`;

// MARK: - The module

// MARK: - The humid air

/**
 * The air inside: thin shells round the camera, each a sphere seen from within, drawn where the scene lies beyond it,
 * so what is far stands behind more of them (a humid haze that thickens with distance: a trunk 40 m off half gone into
 * green-grey), and one close shell that dims everything (the floor's light under a closed canopy). Their strength
 * follows how deep in the jungle and how far under its canopy the camera is: nothing over the treetops or outside.
 */
const HAZE_VERTEX = /* glsl */ `
void main() {
    gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
}
`;
const HAZE_FRAGMENT = /* glsl */ `
uniform float uDaylight;
uniform float uStrength;
void main() {
    vec3 day = vec3(0.30, 0.38, 0.29);
    vec3 night = vec3(0.012, 0.018, 0.016);
    gl_FragColor = vec4(mix(night, day, uDaylight), 0.12 * uStrength);
    #include <colorspace_fragment>
}
`;
const DIM_FRAGMENT = /* glsl */ `
uniform float uStrength;
void main() {
    // (Multiplied over what is drawn: green kept a little more than red and blue.)
    gl_FragColor = vec4(mix(vec3(1.0), vec3(0.7, 0.78, 0.7), uStrength), 1.0);
}
`;

export function createJungleModule(context: ArkSceneModuleContext): ArkSceneModule {
    const root = new Group();
    root.name = "wild-jungle-art";
    const on = arkWildWorld() && wildV3() && Boolean(BAND_RECIPES.jungle);
    let tier: TierSpec = TIERS[context.tier];
    let enabled = true;
    const meshes: Array<InstancedMesh | Mesh> = [];
    const plants = new Map<JunglePlantKind, InstancedMesh>();
    const material = plantMaterial();
    if (on) {
        for (const kind of JUNGLE_PLANT_KINDS) {
            const mesh = new InstancedMesh(plantGeometry(kind), material, CAP[kind]);
            mesh.count = 0;
            mesh.name = `jungle-plant:${kind}`;
            mesh.frustumCulled = false;
            mesh.receiveShadow = true;
            plants.set(kind, mesh);
            meshes.push(mesh);
            root.add(mesh);
        }
    }
    const epiphytes = new InstancedMesh(epiphyteGeometry(), material, EPIPHYTE_CAP);
    epiphytes.count = 0;
    epiphytes.name = "jungle-epiphytes";
    epiphytes.frustumCulled = false;
    const vineMaterial = new MeshStandardMaterial({color: new Color("#4a4530"), roughness: 0.85, metalness: 0});
    vineMaterial.customProgramCacheKey = () => "ark-jungle-vine";
    const vines = new InstancedMesh(segmentGeometry(), vineMaterial, SEGMENT_CAP);
    vines.count = 0;
    vines.name = "jungle-vines";
    vines.frustumCulled = false;
    vines.receiveShadow = true;

    // Shafts: open cones, a unit tall (0 floor … 1 canopy), leaning toward the sun.
    const shaftGeometry = new CylinderGeometry(0.5, 0.75, 1, 10, 1, true);
    shaftGeometry.translate(0, 0.5, 0);
    const shaftUniforms = {...UniformsUtils.clone(UniformsLib.fog), uDaylight: ARK_DAYLIGHT, uTime: ARK_TIME, uSun: ARK_SUN};
    const shaftMaterial = new ShaderMaterial({vertexShader: SHAFT_VERTEX, fragmentShader: SHAFT_FRAGMENT, uniforms: shaftUniforms, transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide, fog: true});
    const shafts = new InstancedMesh(shaftGeometry, shaftMaterial, 40);
    shafts.count = 0;
    shafts.name = "jungle-shafts";
    shafts.frustumCulled = false;
    shafts.renderOrder = 6;
    shafts.userData.gtaoSkip = true;

    // Mist: soft quads.
    const mistGeometry = new InstancedBufferGeometry();
    mistGeometry.setAttribute("position", new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    mistGeometry.setIndex([0, 1, 2, 0, 2, 3]);
    const mistSeeds = new Float32Array(TIERS.high.mist * 4);
    for (let i = 0; i < mistSeeds.length; i++) mistSeeds[i] = hash(i + 900);
    mistGeometry.setAttribute("aSeed", new InstancedBufferAttribute(mistSeeds, 4));
    const mistMaterial = new ShaderMaterial({vertexShader: MIST_VERTEX, fragmentShader: MIST_FRAGMENT, uniforms: {...UniformsUtils.clone(UniformsLib.fog), uDaylight: ARK_DAYLIGHT, uTime: ARK_TIME}, transparent: true, depthWrite: false, blending: NormalBlending, fog: true});
    const mist = new InstancedMesh(mistGeometry as unknown as BufferGeometry, mistMaterial, TIERS.high.mist);
    mist.count = 0;
    mist.name = "jungle-mist";
    mist.frustumCulled = false;
    mist.renderOrder = 5;
    mist.userData.gtaoSkip = true;

    const hazeUniforms = {uDaylight: ARK_DAYLIGHT, uStrength: {value: 0}};
    const hazeGeometry = new SphereGeometry(1, 20, 12);
    const haze = new InstancedMesh(hazeGeometry, new ShaderMaterial({vertexShader: HAZE_VERTEX, fragmentShader: HAZE_FRAGMENT, uniforms: hazeUniforms, transparent: true, depthWrite: false, side: BackSide, blending: NormalBlending}), TIERS.high.haze.length);
    haze.count = 0;
    haze.name = "jungle-haze";
    haze.frustumCulled = false;
    haze.renderOrder = 4;
    haze.userData.gtaoSkip = true;
    const dim = new Mesh(hazeGeometry, new ShaderMaterial({vertexShader: HAZE_VERTEX.replace(" * instanceMatrix", ""), fragmentShader: DIM_FRAGMENT, uniforms: {uStrength: hazeUniforms.uStrength}, transparent: true, depthWrite: false, side: BackSide, blending: MultiplyBlending}));
    dim.name = "jungle-dim";
    dim.frustumCulled = false;
    dim.renderOrder = 4;
    dim.userData.gtaoSkip = true;
    dim.visible = false;
    // How deep in the jungle the camera stands (eased: walking in, the air thickens over a second or two).
    let inside = 0;
    const insideAt = (eye: Vector3, foot: number): number => {
        let n = 0;
        for (let k = 0; k < 5; k++) {
            const a = (k / 4) * Math.PI * 2;
            const r = k === 4 ? 0 : 9;
            if (bandAt(eye.x + Math.cos(a) * r, eye.z + Math.sin(a) * r) === "jungle") n++;
        }
        // (Under the canopy: full to 12 m over the floor, none by 30 m.)
        const over = eye.y - foot;
        return (n / 5) * (1 - Math.min(Math.max((over - 12) / 18, 0), 1));
    };
    const updateAir = (eye: Vector3, dt: number) => {
        const target = insideAt(eye, sampleWildGround(eye.x, eye.z).height);
        inside += (target - inside) * Math.min(dt * 1.5, 1);
        if (inside < 0.01) inside = target < 0.01 ? 0 : inside;
        hazeUniforms.uStrength.value = inside;
        const shells = inside > 0 ? tier.haze : [];
        shells.forEach((r, k) => {
            m.compose(eye, q.identity(), scl.setScalar(r));
            haze.setMatrixAt(k, m);
        });
        haze.count = shells.length;
        haze.instanceMatrix.needsUpdate = true;
        dim.visible = inside > 0;
        dim.position.copy(eye);
        dim.scale.setScalar(1.2);
    };

    if (on) {
        for (const m of [epiphytes, vines, shafts, mist, haze, dim]) {
            meshes.push(m);
            root.add(m);
        }
        context.scene.add(root);
    }

    // The ground's answers, cached by 4 m cell (the band) and by point (open ground).
    const bandCells = new Map<number, HabitatBand | null>();
    const cellKey = (i: number, k: number) => (i + 4096) * 8192 + (k + 4096);
    const bandAt = (x: number, z: number): HabitatBand | null => {
        const i = Math.floor(x / PLANT_CELL);
        const k = Math.floor(z / PLANT_CELL);
        const key = cellKey(i, k);
        let band = bandCells.get(key);
        if (band === undefined) {
            const cx = (i + 0.5) * PLANT_CELL;
            const cz = (k + 0.5) * PLANT_CELL;
            band = habitatBandOf(sampleWildGround(cx, cz), cx, cz);
            bandCells.set(key, band);
        }
        return band;
    };
    // Trunks by 8 m cell (the jungle's own: most of the band's), for the plants to keep clear of.
    const trunks = new Map<number, Array<[number, number, number]>>();
    if (on) {
        for (const t of jungleTrees()) {
            const r = (ASSETS[t.asset ?? ""]?.trunk_radius ?? 0.4) * t.scale * (t.asset?.startsWith("kapok") ? 2.2 : 1);
            const key = cellKey(Math.floor(t.x / 8), Math.floor(t.z / 8));
            (trunks.get(key) ?? trunks.set(key, []).get(key)!).push([t.x, t.z, r]);
        }
    }
    const open = (x: number, z: number, r: number): boolean => {
        for (let i = Math.floor(x / 8) - 1; i <= Math.floor(x / 8) + 1; i++) for (let k = Math.floor(z / 8) - 1; k <= Math.floor(z / 8) + 1; k++) for (const [tx, tz, tr] of trunks.get(cellKey(i, k)) ?? []) if (Math.hypot(x - tx, z - tz) < tr + r + 0.25) return false;
        const s = sampleWildGround(x, z);
        if (s.height < 0.4 || s.fresh > 0.2 || s.riverHit.d < s.riverHit.width + 1.2) return false;
        return true;
    };

    // Tiles of planted plants (with their ground heights), made as the camera comes near, dropped far behind it.
    type Planted = PlantPlacement & {y: number; roll: number};
    const tiles = new Map<number, Planted[]>();
    // (At most three new tiles a frame: walking into the jungle plants it over a few frames, not in one 100 ms hitch.)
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
            list = plantsIn(i * TILE, k * TILE, (i + 1) * TILE, (k + 1) * TILE, bandAt, open).map((p, n) => ({...p, y: sampleWildGround(p.x, p.z).height - 0.04, roll: hash(p.x * 3.1 + p.z * 7.7 + n * 0.01)}));
            tiles.set(key, list);
        }
        return list;
    };

    // The vines' segments (static: built once), and the shafts' places (the gaps, then thin canopy by a seeded scatter).
    type Segment = {x: number; y: number; z: number; m: Matrix4};
    let segments: Segment[] | null = null;
    const up = new Vector3(0, 1, 0);
    const buildSegments = (): Segment[] => {
        const out: Segment[] = [];
        const q = new Quaternion();
        const dir = new Vector3();
        const add = (ax: number, ay: number, az: number, bx: number, by: number, bz: number, girth: number) => {
            dir.set(bx - ax, by - ay, bz - az);
            const length = dir.length();
            if (length < 1e-3) return;
            q.setFromUnitVectors(up, dir.normalize());
            out.push({x: (ax + bx) / 2, y: (ay + by) / 2, z: (az + bz) / 2, m: new Matrix4().compose(new Vector3(ax, ay, az), q, new Vector3(girth, length, girth))});
        };
        for (const link of lianaLinks()) {
            for (let k = 0; k + 2 < link.points.length; k += 2) add(link.points[k].x, link.points[k].y, link.points[k].z, link.points[k + 2].x, link.points[k + 2].y, link.points[k + 2].z, link.girth * VINE_DRAWN);
            const n = link.points.length - 1;
            if (n % 2) add(link.points[n - 1].x, link.points[n - 1].y, link.points[n - 1].z, link.points[n].x, link.points[n].y, link.points[n].z, link.girth * VINE_DRAWN);
        }
        curtainLoop: for (const c of vineCurtains()) {
            let y = c.y;
            let x = c.x;
            let z = c.z;
            for (let s = 0; s < 6; s++) {
                const step = c.length / 6;
                const nx = x + (hash(c.x + s) - 0.5) * 0.25;
                const nz = z + (hash(c.z + s) - 0.5) * 0.25;
                add(x, y, z, nx, y - step, nz, c.girth * VINE_DRAWN);
                x = nx;
                z = nz;
                y -= step;
                if (out.length >= SEGMENT_CAP * 4) break curtainLoop;
            }
        }
        return out;
    };
    const shaftSpots = (): Array<{x: number; z: number; r: number}> => {
        const out = wildJungle().gaps.map((g) => ({x: g.x, z: g.z, r: Math.max(g.r * 0.8, 1.6)}));
        // (And the gaps' smaller kin: by a seeded scatter over the jungle trees, between a tree and its neighbour.)
        const trees = jungleTrees();
        for (let j = 0; j < trees.length; j += 23) out.push({x: trees[j].x + 4 * (hash(j) - 0.5) + 3, z: trees[j].z + 4 * (hash(j + 1) - 0.5), r: 0.6 + 0.6 * hash(j + 2)});
        return out;
    };
    let shaftList: Array<{x: number; z: number; r: number}> | null = null;
    const treeEpiphytes = new Map<number, Array<{x: number; y: number; z: number; s: number; yaw: number}>>();

    // MARK: rewriting the instances

    const m = new Matrix4();
    const q = new Quaternion();
    const pos = new Vector3();
    const scl = new Vector3();
    const last = new Vector3(Infinity, 0, Infinity);
    let lastTier = "";
    let lastElapsed = 0;
    const refresh = (eye: Vector3) => {
        const R = tier.reach;
        fresh = 0;
        pending = false;
        const counts = new Map<JunglePlantKind, number>();
        for (let i = Math.floor((eye.x - R) / TILE); i <= Math.floor((eye.x + R) / TILE); i++) {
            for (let k = Math.floor((eye.z - R) / TILE); k <= Math.floor((eye.z + R) / TILE); k++) {
                // (A tile wholly out of the reach is not planted.)
                const dx = Math.max(i * TILE - eye.x, 0, eye.x - (i + 1) * TILE);
                const dz = Math.max(k * TILE - eye.z, 0, eye.z - (k + 1) * TILE);
                if (dx * dx + dz * dz > R * R) continue;
                for (const p of tileOf(i, k)) {
                    if (p.roll > tier.keep || !tier.kinds.includes(p.kind)) continue;
                    const d2 = (p.x - eye.x) ** 2 + (p.z - eye.z) ** 2;
                    if (d2 > R * R) continue;
                    // (The near ring whole, the rest thinning to a third at the reach, the small ferns faster.)
                    if (d2 > NEAR_RING * NEAR_RING && p.roll > tier.keep * (1 - (p.kind === "fern" ? 0.8 : 0.65) * Math.min((Math.sqrt(d2) - NEAR_RING) / Math.max(R - NEAR_RING, 1), 1))) continue;
                    const n = counts.get(p.kind) ?? 0;
                    if (n >= CAP[p.kind]) continue;
                    q.setFromAxisAngle(up, p.yaw);
                    m.compose(pos.set(p.x, p.y, p.z), q, scl.setScalar(p.scale));
                    plants.get(p.kind)!.setMatrixAt(n, m);
                    counts.set(p.kind, n + 1);
                }
            }
        }
        for (const [kind, mesh] of Array.from(plants)) {
            mesh.count = counts.get(kind) ?? 0;
            mesh.instanceMatrix.needsUpdate = true;
        }
        // Tiles far behind are dropped (the cache never holds more than the reach's ring and a tile).
        for (const key of Array.from(tiles.keys())) {
            const i = Math.floor(key / 8192) - 4096;
            const k = (key % 8192) - 4096;
            if (Math.hypot((i + 0.5) * TILE - eye.x, (k + 0.5) * TILE - eye.z) > R + TILE * 2) tiles.delete(key);
        }
        // Epiphytes on the near trees' limbs.
        let e = 0;
        if (tier.epiphytes) {
            const trees = jungleTrees();
            const per = BAND_RECIPES.jungle!.epiphytesPerTree;
            for (let j = 0; j < trees.length && e < EPIPHYTE_CAP; j++) {
                const t = trees[j];
                if ((t.x - eye.x) ** 2 + (t.z - eye.z) ** 2 > (R * 0.8) ** 2 || t.kind === "palm") continue;
                let list = treeEpiphytes.get(j);
                if (!list) {
                    const holds = treeHolds(j).filter((h) => h.tag === "branch" || h.tag === "limb");
                    list = [];
                    for (let k = 0; k < Math.min(per, holds.length); k++) {
                        const h = holds[Math.floor(hash(j * 13 + k) * holds.length)];
                        list.push({x: h.position.x, y: h.position.y - 0.05, z: h.position.z, s: 0.7 + 0.6 * hash(j + k * 7), yaw: hash(j * 3 + k) * 6.28});
                    }
                    treeEpiphytes.set(j, list);
                }
                for (const p of list) {
                    if (e >= EPIPHYTE_CAP) break;
                    q.setFromAxisAngle(up, p.yaw);
                    m.compose(pos.set(p.x, p.y, p.z), q, scl.setScalar(p.s));
                    epiphytes.setMatrixAt(e++, m);
                }
            }
        }
        epiphytes.count = e;
        epiphytes.instanceMatrix.needsUpdate = true;
        // Vines within their reach.
        segments ??= buildSegments();
        let v = 0;
        const VR = tier.vines;
        for (const s of segments) {
            if (v >= SEGMENT_CAP) break;
            if ((s.x - eye.x) ** 2 + (s.z - eye.z) ** 2 > VR * VR) continue;
            vines.setMatrixAt(v++, s.m);
        }
        vines.count = v;
        vines.instanceMatrix.needsUpdate = true;
        // Shafts: the nearest spots, each a cone from the canopy's height to the floor, leaning to the sun.
        shaftList ??= shaftSpots();
        const near = shaftList.filter((s) => (s.x - eye.x) ** 2 + (s.z - eye.z) ** 2 < (R * 1.2) ** 2).slice(0, tier.shafts);
        const sun = new Vector3(ARK_SUN.value.x, Math.max(ARK_SUN.value.y, 0.25), ARK_SUN.value.z).normalize();
        q.setFromUnitVectors(up, sun);
        near.forEach((s, k) => {
            const foot = sampleWildGround(s.x, s.z).height;
            const h = 16;
            m.compose(pos.set(s.x, foot, s.z), q, scl.set(s.r * 2, h / Math.max(sun.y, 0.25), s.r * 2));
            shafts.setMatrixAt(k, m);
        });
        shafts.count = near.length;
        shafts.instanceMatrix.needsUpdate = true;
        // Mist: banks seeded over the jungle round the camera, on the ground.
        let n = 0;
        for (let k = 0; k < tier.mist; k++) {
            const a = hash(k + 1300) * Math.PI * 2;
            const d = 6 + (R * 0.9 - 6) * Math.sqrt(hash(k + 1400));
            // (On a fixed lattice of 6 m so the banks stay put while the camera moves through them.)
            const x = Math.round((eye.x + Math.cos(a) * d) / 6) * 6;
            const z = Math.round((eye.z + Math.sin(a) * d) / 6) * 6;
            if (bandAt(x, z) !== "jungle") continue;
            m.compose(pos.set(x, sampleWildGround(x, z).height, z), q.identity(), scl.setScalar(1));
            mist.setMatrixAt(n++, m);
        }
        mist.count = n;
        mist.instanceMatrix.needsUpdate = true;
    };

    return {
        name: "wild-jungle-art",
        root,
        setTier: (next, lite) => {
            tier = TIERS[lite ? "low" : next];
            last.set(Infinity, 0, Infinity);
        },
        setShadows: (shadows) => {
            plants.forEach((mesh) => (mesh.castShadow = false));
            vines.castShadow = shadows;
        },
        setSnapshot: () => {},
        setHours: () => {
            last.set(Infinity, 0, Infinity);
        },
        setEnabled: (next) => {
            enabled = next;
            root.visible = next;
        },
        setReducedMotion: () => {},
        step: (elapsed: number, camera: PerspectiveCamera, target?: Vector3) => {
            if (!on || !enabled) return;
            updateAir(camera.position, Math.min(Math.max(elapsed - lastElapsed, 0), 0.25));
            lastElapsed = elapsed;
            // (The plants round what the camera looks at, the player, while it is near: looking into the jungle
            // from outside, half a ring round the camera would be the meadow behind it.)
            const eye = target && camera.position.distanceToSquared(target) < 80 * 80 ? target : camera.position;
            const key = `${tier.reach}`;
            // (Rewritten when the camera has moved 4 m, or the tier changed: a few hundred microseconds.)
            if (!pending && key === lastTier && (eye.x - last.x) ** 2 + (eye.z - last.z) ** 2 < 16) return;
            lastTier = key;
            last.copy(eye);
            refresh(eye);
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
