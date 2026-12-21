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
 * Draw calls: high and medium 12, low 6 (four plant kinds, the vines, the shafts); high and medium up to 7 more, each
 * kind's far level past FAR_FROM (LOOK, 12-05: half the blades' segments; an empty kind is not drawn). Instances: as many as the reach holds
 * (the caps below), their matrices rewritten when the camera has moved 4 m (a few hundred microseconds).
 */

import {AdditiveBlending, BackSide, BufferAttribute, BufferGeometry, Color, CylinderGeometry, DoubleSide, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, MultiplyBlending, NormalBlending, type PerspectiveCamera, Quaternion, ShaderMaterial, SphereGeometry, UniformsLib, UniformsUtils, Vector3} from "three";
import type {ArkSceneModule, ArkSceneModuleContext} from "@/ark-scene/scene-modules";
import {gpuNodes, gpuPort} from "@/ark-scene/gpu/ports";
import type {QualityTier} from "@/ark-scene/post";
import {ARK_DAYLIGHT, ARK_SUN, ARK_TIME, NOISE_GLSL} from "@/ark-scene/glsl";
import {ARK_NEAR_CONE, ARK_NEAR_FADE, ARK_NEAR_FADE_CLIP, ARK_NEAR_FADE_PARS} from "@/ark-scene/near-fade";
import {arkWildWorld} from "@/ark-scene/world";
import {wildV3} from "@/ark-scene/islands/wild/layout";
// (REPLAY-FAST: the real ground, the replay page's patch or none (`world-patch.ts`): a replay with jungle in its frame keeps
// the whole jungle, whose art is drawn tree by tree with caps over the whole band, so it reads the whole band's ground.)
import {realWildGround as sampleWildGround} from "@/ark-scene/islands/wild/ground";
import {habitatBandOf, type HabitatBand} from "@/ark-scene/islands/wild/habitat";
import {jungleStranglers, jungleTrees, wildJungle} from "@/ark-scene/islands/wild/jungle";
import {BAND_RECIPES, JUNGLE_PLANT_KINDS, PLANT_CELL, plantsIn, type JunglePlantKind, type PlantPlacement} from "@/ark-scene/islands/wild/art/jungle-recipe";
import {epiphyteGeometry, plantGeometry} from "@/ark-scene/islands/wild/art/jungle-plants";
import {lianaLinks, treeHolds, vineCurtains} from "@/ark-scene/islands/wild/art/lianas";
import {BUTTRESS_FINS, stranglerGeometry, buttressGeometry, crownGeometry, jungleCrowns, jungleFeet, jungleFillers, mossSleeveGeometry, umbrellaGeometry, vineLeavesGeometry} from "@/ark-scene/islands/wild/art/canopy-kit";
import manifest from "@/ark-scene/assets-manifest.json";

const ASSETS = (manifest as unknown as {assets: Record<string, {height: number; trunk_radius?: number}>}).assets;

/** The shared clock's window: every moving pattern loops a whole number of times in it. */
const WINDOW = 600;
const TILE = 32;
/** The ring round the camera drawn at the recipe's whole density (m). */
const NEAR_RING = 26;
/** Vines are drawn this much thicker than their girth (a 9 cm liana is a hair at 20 m; the travel data keeps the real one). */
const VINE_DRAWN = 2.2;

/** Past this (m) a plant is drawn at its far level (`plantGeometry` lod 1), on the tiers with `far`. */
const FAR_FROM = 24;

type TierSpec = {reach: number; keep: number; kinds: readonly JunglePlantKind[]; epiphytes: boolean; mist: number; vines: number; shafts: number; haze: readonly number[]; far: boolean};
const TIERS: Record<QualityTier, TierSpec> = {
    high: {reach: 72, keep: 1, kinds: JUNGLE_PLANT_KINDS, epiphytes: true, mist: 90, vines: 60, shafts: 26, haze: [4, 6, 8.5, 11.5, 15, 19.5, 25, 32, 41, 52], far: true},
    medium: {reach: 52, keep: 0.75, kinds: JUNGLE_PLANT_KINDS, epiphytes: true, mist: 50, vines: 45, shafts: 18, haze: [5, 8, 12, 18, 26, 38], far: true},
    low: {reach: 34, keep: 0.55, kinds: ["alocasia", "fern", "tree-fern", "banana"], epiphytes: false, mist: 0, vines: 32, shafts: 10, haze: [7, 14, 26], far: false}
};
/** Instances a kind may draw at most (the high tier's reach, its densest stretch, with room). */
const CAP: Record<JunglePlantKind, number> = {alocasia: 3400, monstera: 2400, fern: 6000, "tree-fern": 1000, banana: 1300, heliconia: 1300, palmlet: 1600};
const EPIPHYTE_CAP = 1400;
/** Leafy vine metres drawn at most, and trunk feet (moss sleeves, buttresses). */
const LEAF_CAP = 7000;
const FOOT_CAP = 600;
const SEGMENT_CAP = 9000;

function hash(n: number): number {
    const s = Math.sin(n * 91.345 + 47.853) * 43758.5453;
    return s - Math.floor(s);
}

// MARK: - Materials

/** The plants' material: vertex colours, glossy, two-sided, its leaves bending by `aBend`, shaded by the canopy. */
/** LONGFORM-1 (film stages only, `tales-entry.ts`): rounds kept clear of the jungle's ground plants (a set's marks: an
 * elephant ear beside the lens filled the picture). Empty everywhere else. */
let jungleClearings: Array<{x: number; z: number; r: number}> = [];
export function setJungleClearings(rounds: Array<{x: number; z: number; r: number}>): void {
    jungleClearings = rounds;
}

export function plantMaterial(): MeshStandardMaterial {
    const material = new MeshStandardMaterial({vertexColors: true, roughness: 0.42, metalness: 0, side: DoubleSide});
    material.customProgramCacheKey = () => "ark-jungle-plant-5";
    // ARK-SLOW (12-21, the story films' "black blocks"): a plant's broad leaf beside a low camera filled the picture with
    // flat green; the plants dissolve in the near fade as the leaf cards and the trees do (`near-fade.ts`).
    material.userData.arkNearFade = true;
    material.onBeforeCompile = (shader) => {
        shader.uniforms.uJungleTime = ARK_TIME;
        shader.uniforms.uDaylight = ARK_DAYLIGHT;
        shader.uniforms.arkNearFade = ARK_NEAR_FADE;
        shader.uniforms.arkNearCone = ARK_NEAR_CONE;
        shader.vertexShader = shader.vertexShader
            .replace("#include <common>", "#include <common>\nattribute float aBend;\nattribute float aStem;\nuniform float uJungleTime;\nvarying vec4 vBark;")
            // (LOOK 12-05: a stem's bark by where it stands in the world, and its height above its foot.)
            .replace(
                "#include <worldpos_vertex>",
                `#include <worldpos_vertex>
                {
                    // (Round the stem by the plant's own x/z, up it by the world's height, each plant offset by where it stands.)
                    vec4 barkW = vec4(transformed, 1.0);
                    float barkSeed = 0.0;
                    #ifdef USE_INSTANCING
                    barkW = instanceMatrix * barkW;
                    barkSeed = fract(instanceMatrix[3].x * 0.137 + instanceMatrix[3].z * 0.291) * 40.0;
                    #endif
                    barkW = modelMatrix * barkW;
                    vBark = vec4(position.x, barkW.y + barkSeed, position.z, aStem > 0.5 ? abs(position.y) + 0.001 : 0.0);
                }`
            )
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
            .replace("#include <common>", `#include <common>\nuniform float uDaylight;\nvarying vec4 vBark;\n${NOISE_GLSL}${ARK_NEAR_FADE_PARS}`)
            .replace("#include <clipping_planes_fragment>", `#include <clipping_planes_fragment>${ARK_NEAR_FADE_CLIP}`)
            // LOOK (12-05, the coordinator: "flat brown with no bark"): on a stem (vBark.w, its height above its foot),
            // vertical fissures (noise stretched up the trunk), pale lichen patches, and a darker, damper foot.
            .replace(
                "#include <color_fragment>",
                `#include <color_fragment>
                if (vBark.w > 0.0) {
                    // About twenty bark ridges round a stem: ridged noise stretched up it, the cracks where it crosses the middle.
                    float bu = atan(vBark.z, vBark.x) * 3.5;
                    float bv = vBark.y;
                    float crack = abs(arkNoise(vec2(bu, bv * 0.7)) - 0.5) * 2.0;
                    float crack2 = abs(arkNoise(vec2(bu * 2.3 + 3.0, bv * 2.5)) - 0.5) * 2.0;
                    diffuseColor.rgb *= 1.0 - 0.65 * smoothstep(0.2, 0.03, crack) - 0.3 * smoothstep(0.14, 0.02, crack2);
                    // The plates between them: lighter and darker.
                    diffuseColor.rgb *= 0.8 + 0.45 * arkNoise(vec2(bu * 0.9 + 7.0, bv * 3.0));
                    // Pale grey-green lichen in patches, none in the wet foot.
                    float lichen = smoothstep(0.69, 0.76, arkNoise(vec2(bu * 0.6, bv * 3.0) + 5.0) * 0.75 + arkNoise(vec2(bu * 2.6, bv * 11.0)) * 0.25) * smoothstep(0.25, 0.9, vBark.w);
                    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.24, 0.28, 0.16), lichen * 0.55);
                    // The foot: darker and damp.
                    diffuseColor.rgb *= mix(0.5, 1.0, smoothstep(0.0, 0.7, vBark.w));
                }`
            )
            // LOOK (12-05): the leaves' normals are foliage normals (`jungle-plants.ts` Builder), the same on both faces:
            // the back's is not flipped, so a leaf seen from below is lit as the plant is (it went black).
            .replace(
                "#include <normal_fragment_begin>",
                `#include <normal_fragment_begin>
                #ifdef DOUBLE_SIDED
                normal *= faceDirection;
                #endif`
            )
            .replace(
                "#include <emissivemap_fragment>",
                `#include <emissivemap_fragment>
                // The canopy's dimness (the floor is lit by what gets through) and a leaf's glow where light comes through it:
                // a little whichever way it is seen, much more seen against the sun (LOOK, 12-05).
                diffuseColor.rgb *= 0.82;
                // (And the sky's light from the gaps and the floor's bounce, most on the edges turned from the eye: a
                // stem is lit round, never a void, LOOK 12-05.)
                float rim = 1.0 - abs(dot(normal, normalize(vViewPosition)));
                totalEmissiveRadiance += diffuseColor.rgb * uDaylight * (0.1 + 0.2 * rim * rim);
                #if NUM_DIR_LIGHTS > 0
                {
                    float back = max(dot(-normalize(vViewPosition), directionalLights[0].direction), 0.0);
                    totalEmissiveRadiance += diffuseColor.rgb * directionalLights[0].color * (0.03 + 0.35 * pow(back, 4.0));
                }
                #endif`
            );
    };
    return gpuPort("look:foliage", material);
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
export const HAZE_VERTEX = /* glsl */ `
uniform float uEyeHeight;
varying float vUp;
varying float vLine;
void main() {
    #ifdef USE_INSTANCING
    float radius = length(instanceMatrix[0].xyz);
    // (Each shell's radius wanders ±25 % with the direction, its own way: where it meets the ground is a soft wavy
    // seam among the others', not a ring.)
    vec3 p = position * (1.0 + 0.25 * sin(dot(position, vec3(3.1, 2.3, 2.7)) + radius * 1.7) * sin(dot(position, vec3(-1.9, 3.7, 1.3)) + radius * 0.9));
    gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(p, 1.0);
    #else
    float radius = length(modelMatrix[0].xyz);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    #endif
    // (A unit sphere round the eye: its position is the view's direction. Where the shell meets level ground, at
    // the angle the eye's height over its radius makes, the shell fades in instead of starting at a line.)
    vUp = position.y;
    vLine = -uEyeHeight / radius;
}
`;
const HAZE_RAMP = /* glsl */ `
float hazeRamp() {
    return smoothstep(vLine, vLine * 0.4, vUp);
}
`;
export const HAZE_FRAGMENT = /* glsl */ `
uniform float uSky;
uniform vec3 uDay;
uniform vec3 uNight;
uniform float uDaylight;
uniform float uStrength;
uniform float uAlpha;
varying float vUp;
varying float vLine;
${HAZE_RAMP}
void main() {
    gl_FragColor = vec4(mix(uNight, uDay, uDaylight), uAlpha * uStrength * hazeRamp() * (1.0 - uSky * smoothstep(0.02, 0.25, vUp)));
    #include <colorspace_fragment>
}
`;
export const DIM_FRAGMENT = /* glsl */ `
uniform vec3 uTint;
uniform float uStrength;
varying float vUp;
varying float vLine;
${HAZE_RAMP}
void main() {
    // (Multiplied over what is drawn: green kept a little more than red and blue.)
    gl_FragColor = vec4(mix(vec3(1.0), uTint, uStrength * hazeRamp()), 1.0);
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
    // LOOK (12-05): each kind's far level past FAR_FROM (high and medium; low's reach is short, its plants all near).
    const plantsFar = new Map<JunglePlantKind, InstancedMesh>();
    const material = plantMaterial();
    if (on) {
        for (const kind of JUNGLE_PLANT_KINDS) {
            for (const lod of [0, 1] as const) {
                const mesh = new InstancedMesh(plantGeometry(kind, lod), material, CAP[kind]);
                mesh.count = 0;
                mesh.visible = false;
                mesh.name = lod ? `jungle-plant-far:${kind}` : `jungle-plant:${kind}`;
                mesh.frustumCulled = false;
                mesh.receiveShadow = true;
                (lod ? plantsFar : plants).set(kind, mesh);
                meshes.push(mesh);
                root.add(mesh);
            }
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

    // The canopy: every broadleaf crown and the sub-canopy's fillers (the whole jungle, not a reach: it is the jungle
    // seen from the air), their poles, the kapoks' umbrellas; built once.
    const crownMaterial = new MeshStandardMaterial({vertexColors: true, roughness: 0.78, metalness: 0});
    crownMaterial.customProgramCacheKey = () => "ark-jungle-crown";
    const crownList = on ? jungleCrowns() : [];
    const fillerList = on ? jungleFillers() : [];
    const roundCount = crownList.filter((c) => !c.umbrella).length + fillerList.length;
    const crownsNear = crownGeometry(5, 9);
    const crownsFar = crownGeometry(3, 6);
    const crownMesh = new InstancedMesh(context.tier === "low" ? crownsFar : crownsNear, crownMaterial, Math.max(roundCount, 1));
    crownMesh.name = "jungle-crowns";
    const umbrellaMesh = new InstancedMesh(umbrellaGeometry(context.tier === "low" ? 6 : 9), crownMaterial, Math.max(crownList.length - roundCount + fillerList.length, 1));
    umbrellaMesh.name = "jungle-umbrellas";
    const poleMaterial = new MeshStandardMaterial({color: new Color("#8a8070"), roughness: 0.9, metalness: 0});
    const poles = new InstancedMesh(segmentGeometry(), poleMaterial, Math.max(fillerList.length, 1));
    poles.name = "jungle-poles";
    {
        const colour = new Color();
        const mm = new Matrix4();
        const qq = new Quaternion();
        const at = new Vector3();
        const sc = new Vector3();
        const yAxis = new Vector3(0, 1, 0);
        let r = 0;
        let u = 0;
        for (const c of crownList) {
            const mesh = c.umbrella ? umbrellaMesh : crownMesh;
            const n = c.umbrella ? u++ : r++;
            mm.compose(at.set(c.x, c.y, c.z), qq.setFromAxisAngle(yAxis, c.yaw), sc.set(c.rx, c.ry, c.rx));
            mesh.setMatrixAt(n, mm);
            mesh.setColorAt(n, colour.setHex(c.colour));
        }
        fillerList.forEach((f, k) => {
            mm.compose(at.set(f.x, f.y, f.z), qq.setFromAxisAngle(yAxis, f.yaw), sc.set(f.r, f.r * 0.8, f.r));
            crownMesh.setMatrixAt(r, mm);
            crownMesh.setColorAt(r++, colour.setHex(f.colour));
            mm.compose(at.set(f.x, f.foot - 0.3, f.z), qq.identity(), sc.set(0.16 + 0.06 * hash(k), f.y - f.foot + 0.8, 0.16 + 0.06 * hash(k)));
            poles.setMatrixAt(k, mm);
        });
        crownMesh.count = r;
        umbrellaMesh.count = u;
        poles.count = fillerList.length;
        for (const mesh of [crownMesh, umbrellaMesh, poles]) {
            mesh.computeBoundingSphere();
            mesh.receiveShadow = true;
        }
    }

    // The strangler figs (WORLD-WILD's `jungleStranglers`: the tall trees they grow on), the whole jungle's, built once.
    const stranglerHosts = on ? jungleStranglers() : [];
    const stranglers = new InstancedMesh(stranglerGeometry(), new MeshStandardMaterial({vertexColors: true, roughness: 0.9, metalness: 0}), Math.max(stranglerHosts.length, 1));
    stranglers.name = "jungle-stranglers";
    {
        const trees = jungleTrees();
        const mm = new Matrix4();
        const qq = new Quaternion();
        stranglerHosts.forEach((j, n) => {
            const t = trees[j];
            const a = ASSETS[t.asset ?? ""] ?? {height: 20, trunk_radius: 0.5};
            const r = (a.trunk_radius ?? 0.5) * t.scale;
            mm.compose(new Vector3(t.x, t.y, t.z), qq.setFromAxisAngle(new Vector3(0, 1, 0), hash(j) * 6.28), new Vector3(r * 1.5, a.height * t.scale * 0.6, r * 1.5));
            stranglers.setMatrixAt(n, mm);
        });
        stranglers.count = stranglerHosts.length;
        stranglers.computeBoundingSphere();
        stranglers.receiveShadow = true;
    }

    // Trunk feet near the camera: moss sleeves and buttress fins.
    const woodMaterial = new MeshStandardMaterial({vertexColors: true, roughness: 0.92, metalness: 0, side: DoubleSide});
    woodMaterial.customProgramCacheKey = () => "ark-jungle-wood";
    const sleeves = new InstancedMesh(mossSleeveGeometry(), woodMaterial, FOOT_CAP);
    sleeves.name = "jungle-moss";
    sleeves.count = 0;
    sleeves.frustumCulled = false;
    sleeves.receiveShadow = true;
    const buttresses = new InstancedMesh(buttressGeometry(BUTTRESS_FINS), woodMaterial, FOOT_CAP);
    buttresses.name = "jungle-buttresses";
    buttresses.count = 0;
    buttresses.frustumCulled = false;
    buttresses.receiveShadow = true;
    // The curtains' leafy metres (the plants' material: they sway).
    const leafy = new InstancedMesh(vineLeavesGeometry(), material, LEAF_CAP);
    leafy.name = "jungle-vine-leaves";
    leafy.count = 0;
    leafy.frustumCulled = false;

    // Shafts: open cones, a unit tall (0 floor … 1 canopy), leaning toward the sun.
    const shaftGeometry = new CylinderGeometry(0.5, 0.75, 1, 10, 1, true);
    shaftGeometry.translate(0, 0.5, 0);
    const shaftUniforms = {...UniformsUtils.clone(UniformsLib.fog), uDaylight: ARK_DAYLIGHT, uTime: ARK_TIME, uSun: ARK_SUN};
    const shaftMaterial = gpuPort("look:jungle-shafts", new ShaderMaterial({vertexShader: SHAFT_VERTEX, fragmentShader: SHAFT_FRAGMENT, uniforms: shaftUniforms, transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide, fog: true}));
    const shafts = new InstancedMesh(shaftGeometry, shaftMaterial, 40);
    shafts.count = 0;
    shafts.name = "jungle-shafts";
    shafts.frustumCulled = false;
    shafts.renderOrder = 6;
    shafts.userData.gtaoSkip = true;

    // Mist: soft quads (a plain geometry under the InstancedMesh, its seeds per instance: WebGPU draws an
    // InstancedBufferGeometry by its own instanceCount, not the mesh's).
    const mistGeometry = new BufferGeometry();
    mistGeometry.setAttribute("position", new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    mistGeometry.setIndex([0, 1, 2, 0, 2, 3]);
    const mistSeeds = new Float32Array(TIERS.high.mist * 4);
    for (let i = 0; i < mistSeeds.length; i++) mistSeeds[i] = hash(i + 900);
    mistGeometry.setAttribute("aSeed", new InstancedBufferAttribute(mistSeeds, 4));
    const mistMaterial = gpuPort("look:jungle-mist", new ShaderMaterial({vertexShader: MIST_VERTEX, fragmentShader: MIST_FRAGMENT, uniforms: {...UniformsUtils.clone(UniformsLib.fog), uDaylight: ARK_DAYLIGHT, uTime: ARK_TIME}, transparent: true, depthWrite: false, blending: NormalBlending, fog: true}));
    const mist = new InstancedMesh(mistGeometry, mistMaterial, TIERS.high.mist);
    mist.count = 0;
    mist.name = "jungle-mist";
    mist.frustumCulled = false;
    mist.renderOrder = 5;
    mist.userData.gtaoSkip = true;

    const hazeUniforms = {uDaylight: ARK_DAYLIGHT, uStrength: {value: 0}, uEyeHeight: {value: 1.6}, uAlpha: {value: 0.06}, uDay: {value: new Vector3(0.3, 0.38, 0.29)}, uNight: {value: new Vector3(0.012, 0.018, 0.016)}, uSky: {value: 0}};
    const hazeGeometry = new SphereGeometry(1, 20, 12);
    const haze = new InstancedMesh(hazeGeometry, gpuPort("look:jungle-haze", new ShaderMaterial({vertexShader: HAZE_VERTEX, fragmentShader: HAZE_FRAGMENT, uniforms: hazeUniforms, transparent: true, depthWrite: false, side: BackSide, blending: NormalBlending})), TIERS.high.haze.length);
    haze.count = 0;
    haze.name = "jungle-haze";
    haze.frustumCulled = false;
    haze.renderOrder = 4;
    haze.userData.gtaoSkip = true;
    const dim = new Mesh(hazeGeometry, gpuPort("look:jungle-dim", new ShaderMaterial({vertexShader: HAZE_VERTEX, fragmentShader: DIM_FRAGMENT, uniforms: {uStrength: hazeUniforms.uStrength, uEyeHeight: hazeUniforms.uEyeHeight, uTint: {value: new Vector3(0.7, 0.78, 0.7)}}, transparent: true, depthWrite: false, side: BackSide, blending: MultiplyBlending})));
    dim.name = "jungle-dim";
    dim.frustumCulled = false;
    // (WebGL sorts it against the haze shells by their depths, a near tie that falls either way with the view; the node
    // renderer sorts an InstancedMesh by its own place, not its instances', so there it is pinned after the shells,
    // WebGL's usual order. WebGL keeps its own sort.)
    dim.renderOrder = gpuNodes() ? 4.5 : 4;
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
        const foot = sampleWildGround(eye.x, eye.z).height;
        hazeUniforms.uEyeHeight.value = Math.max(eye.y - foot, 0.3);
        const target = insideAt(eye, foot);
        inside += (target - inside) * Math.min(dt * 1.5, 1);
        if (inside < 0.01) inside = target < 0.01 ? 0 : inside;
        hazeUniforms.uStrength.value = inside;
        const shells = inside > 0 ? tier.haze : [];
        // (The same haze at the far end whatever the shell count: each one's share of it.)
        hazeUniforms.uAlpha.value = 1 - Math.pow(1 - 0.5, 1 / Math.max(tier.haze.length, 1));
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
        for (const m of [epiphytes, vines, shafts, mist, haze, dim, crownMesh, umbrellaMesh, poles, sleeves, buttresses, leafy, stranglers]) {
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
        for (const c of jungleClearings) if (Math.hypot(x - c.x, z - c.z) < c.r + r) return false;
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
    let leafSegments: Segment[] = [];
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
        const leaves: Segment[] = [];
        curtainLoop: for (const c of vineCurtains()) {
            let y = c.y;
            let x = c.x;
            let z = c.z;
            // (Its leaves: a leafy metre at each metre down it, turned by a die; the last one shortened.)
            for (let d = 0; d < c.length && leaves.length < LEAF_CAP * 4; d += 1) {
                const len = Math.min(1, c.length - d);
                leaves.push({x: c.x, y: c.y - d, z: c.z, m: new Matrix4().compose(new Vector3(c.x, c.y - d, c.z), new Quaternion().setFromAxisAngle(up, hash(c.x * 3 + d) * 6.28), new Vector3(1, len, 1))});
            }
            for (let s = 0; s < 6; s++) {
                const step = c.length / 6;
                const nx = x + (hash(c.x + s) - 0.5) * 0.25;
                const nz = z + (hash(c.z + s) - 0.5) * 0.25;
                add(x, y, z, nx, y - step, nz, c.girth * VINE_DRAWN * 1.6);
                x = nx;
                z = nz;
                y -= step;
                if (out.length >= SEGMENT_CAP * 4) break curtainLoop;
            }
        }
        leafSegments = leaves;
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
        const farCounts = new Map<JunglePlantKind, number>();
        const farFrom = tier.far ? FAR_FROM * FAR_FROM : Infinity;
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
                    const far = d2 > farFrom;
                    const into = far ? farCounts : counts;
                    const n = into.get(p.kind) ?? 0;
                    if (n >= CAP[p.kind]) continue;
                    q.setFromAxisAngle(up, p.yaw);
                    m.compose(pos.set(p.x, p.y, p.z), q, scl.setScalar(p.scale));
                    (far ? plantsFar : plants).get(p.kind)!.setMatrixAt(n, m);
                    into.set(p.kind, n + 1);
                }
            }
        }
        for (const [list, from] of [[plants, counts], [plantsFar, farCounts]] as const) {
            for (const [kind, mesh] of Array.from(list)) {
                mesh.count = from.get(kind) ?? 0;
                // (An empty kind is not drawn at all: no draw call.)
                mesh.visible = mesh.count > 0;
                mesh.instanceMatrix.needsUpdate = true;
            }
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
        let lf = 0;
        for (const s of leafSegments) {
            if (lf >= LEAF_CAP) break;
            if ((s.x - eye.x) ** 2 + (s.z - eye.z) ** 2 > VR * VR) continue;
            leafy.setMatrixAt(lf++, s.m);
        }
        leafy.count = lf;
        leafy.instanceMatrix.needsUpdate = true;
        // Trunk feet within the vines' reach.
        let ms = 0;
        let bt = 0;
        for (const f of jungleFeet()) {
            if ((f.x - eye.x) ** 2 + (f.z - eye.z) ** 2 > VR * VR) continue;
            q.setFromAxisAngle(up, f.yaw);
            if (ms < FOOT_CAP) {
                m.compose(pos.set(f.x, f.y - 0.2, f.z), q, scl.set(f.r, f.moss, f.r));
                sleeves.setMatrixAt(ms++, m);
            }
            if (f.buttress && bt < FOOT_CAP) {
                m.compose(pos.set(f.x, f.y, f.z), q, scl.setScalar(f.r));
                buttresses.setMatrixAt(bt++, m);
            }
        }
        sleeves.count = ms;
        sleeves.instanceMatrix.needsUpdate = true;
        buttresses.count = bt;
        buttresses.instanceMatrix.needsUpdate = true;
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
            crownMesh.geometry = lite || next === "low" ? crownsFar : crownsNear;
            last.set(Infinity, 0, Infinity);
        },
        setShadows: (shadows) => {
            plants.forEach((mesh) => (mesh.castShadow = false));
            vines.castShadow = shadows;
            crownMesh.castShadow = shadows;
            umbrellaMesh.castShadow = shadows;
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
            crownsNear.dispose();
            crownsFar.dispose();
            for (const mesh of meshes) {
                mesh.geometry.dispose();
                (mesh.material as MeshStandardMaterial).dispose();
            }
            root.removeFromParent();
        }
    };
}
