/**
 * Lane PET-LOOK: drawing a cat or dog in the coat its photo showed (`ArkAnimal.look`, `pet-paint-code.ts`), on any of our
 * own cat and dog bodies, in those bodies' own materials only (`ARK_PET_PAINT`).
 *
 * Per animal nothing is uploaded: its look rides in the `arkVary` attribute it already has. Per body, one map (1024 x 1024,
 * made offline from its published skin and rig by scripts/pet-paint/bake.py, `public/ark/assets/v1/paint`): where each
 * part of the body is, the fur's own light and shade, a tabby's bars, and what keeps its skin (eyes, nose). The near, far
 * and rigged models of a body share one texture layout, so they share the map: a tuxedo is a tuxedo from across the field.
 *
 * A painted animal is not drawn before its body's map is here (`paintReady`): it is never seen in another animal's coat.
 */

import {Color, LinearFilter, NoColorSpace, TextureLoader, Vector4, type BufferGeometry, type InstancedBufferAttribute, type MeshStandardMaterial, type Texture} from "three";
import {ARK_VARY_ATTRIBUTE} from "@/ark-scene/ark-variation";
import {PAINT_BODIES} from "@/ark-scene/pet-paint-bodies";
import {PAINT_COLOUR_LIST, PAINT_COLOURS, paintVary} from "@/ark-scene/pet-paint-code";
import type {ArkPetLook} from "@/ark-scene/types";

export type PetPaintUniforms = {arkPaintMap: {value: Texture | null}; arkPaintColours: {value: Color[]}; arkPaintCat: {value: number}};

type Body = {uniforms: PetPaintUniforms; state: "coming" | "ready" | "none"; tries: number; again: number};
const bodies = new Map<string, Body>();
const COLOURS = {value: PAINT_COLOUR_LIST.map((name) => new Color(PAINT_COLOURS[name]))};

function load(slug: string, body: Body, base: string) {
    body.state = "coming";
    body.tries++;
    new TextureLoader().setCrossOrigin("anonymous").loadAsync(`${base}/paint/${slug}.${PAINT_BODIES[slug].map}.webp`).then(
        (texture) => {
            // Data, not colour: read as stored. No mipmaps: the map's four pictures and its small islands would run together.
            texture.colorSpace = NoColorSpace;
            texture.flipY = false;
            texture.generateMipmaps = false;
            texture.minFilter = LinearFilter;
            texture.magFilter = LinearFilter;
            texture.needsUpdate = true;
            body.uniforms.arkPaintMap.value = texture;
            body.state = "ready";
        },
        () => {
            body.state = "none";
            body.again = Date.now() + Math.min(2000 * 2 ** body.tries, 30_000);
        }
    );
}

/** The paint uniforms of a body's materials (one set a body, its levels share it), or null for a model that is never painted,
 *  or whose published version (`ModelLibrary.versionOf`) is not the one its map was made from. */
export function petPaintUniforms(slug: string, version: string | null, base: string): PetPaintUniforms | null {
    const spec = Object.hasOwn(PAINT_BODIES, slug) ? PAINT_BODIES[slug] : null;
    if (!spec || spec.model !== version) return null;
    let body = bodies.get(slug);
    if (!body) {
        body = {uniforms: {arkPaintMap: {value: null}, arkPaintColours: COLOURS, arkPaintCat: {value: slug.includes("cat") && slug !== "australian-cattle-dog" || slug === "british-shorthair" ? 1 : 0}}, state: "none", tries: 0, again: 0};
        bodies.set(slug, body);
    }
    return body.uniforms;
}

/**
 * Whether an animal of this look can be drawn now: its body's map is here (asked for on the first call, and again when it did
 * not come), or it needs none. A body whose version has moved on draws its own skin.
 */
export function paintReady(slug: string, look: ArkPetLook | null | undefined, version: string | null, base: string): boolean {
    if (!look || look.own || !petPaintUniforms(slug, version, base)) return true;
    const body = bodies.get(slug)!;
    if (body.state === "none" && Date.now() >= body.again) load(slug, body, base);
    return body.state === "ready";
}

/** Whether a body's map is on its way (a clip or a snap waits for it, as for a model). */
export function paintsLoading(): boolean {
    for (const body of bodies.values()) if (body.state === "coming") return true;
    return false;
}

const draws = new WeakMap<ArkPetLook, [number, number, number]>();

/** After `setVary` and `setCoat` (and before `setVaryPower`): instance `index` wears its look. A no-op without one. */
export function setPaint(geometry: BufferGeometry, index: number, slug: string, look: ArkPetLook | null | undefined) {
    if (!look || !Object.hasOwn(PAINT_BODIES, slug)) return;
    const attribute = geometry.getAttribute(ARK_VARY_ATTRIBUTE) as InstancedBufferAttribute | undefined;
    if (!attribute || index >= attribute.count) return;
    if (look.own) {
        // Its body's own colours as they are: no turn of hue away from its photo.
        attribute.setXYZ(index, 0, 1, 1);
    } else {
        let packed = draws.get(look);
        if (!packed) {
            packed = paintVary(look);
            draws.set(look, packed);
        }
        attribute.setXYZ(index, packed[0], packed[1], packed[2]);
    }
    attribute.needsUpdate = true;
}

const VERTEX_DECLARATIONS = `
#ifdef ARK_PET_PAINT
// (colours, pattern and the first parts, the other parts in two): twelve bits each, so a fragment's float holds them.
varying vec4 vArkPaint;
#endif`;

const VERTEX = `
#ifdef ARK_PET_PAINT
vArkPaint = vec4(-1.0);
if (arkVary.z < 0.0 && abs(arkVary.x - floor(arkVary.x + 0.5)) < 0.02) {
    float arkPaintZ = -arkVary.z - 1.0;
    vArkPaint = vec4(floor(arkVary.y / 4096.0), mod(arkVary.y, 4096.0), floor(arkPaintZ / 4096.0), mod(arkPaintZ, 4096.0));
}
#endif`;

/** The paint itself; also written in TSL (`gpu/webgpu/ports/look/pet-paint.ts`): the two change together. */
const FRAGMENT_DECLARATIONS = `
#ifdef ARK_PET_PAINT
varying vec4 vArkPaint;
uniform sampler2D arkPaintMap;
uniform vec3 arkPaintColours[16];
uniform float arkPaintCat;
// The colour of part i (0-3) of four packed parts at 'shift' (1, 256), and in a how much of it is the main coat.
vec4 arkPaintPart(float four, float i, vec3 main, vec3 second, vec3 third) {
    float code = mod(floor(four / pow(4.0, 3.0 - i) + 0.001), 4.0);
    if (code < 0.5) return vec4(main, 1.0);
    if (code < 1.5) return vec4(second, 0.0);
    if (code < 2.5) return vec4(third, 0.0);
    return vec4(arkPaintColours[4], 0.0);
}
#endif`;

const FRAGMENT = `
#ifdef ARK_PET_PAINT
#ifdef USE_MAP
if (vArkPaint.x > -0.5) {
    vec2 pu = clamp(vMapUv, vec2(0.001), vec2(0.999)) * 0.5;
    vec4 fur = texture2D(arkPaintMap, pu);
    vec4 headAt = texture2D(arkPaintMap, pu + vec2(0.5, 0.0));
    vec4 bodyAt = texture2D(arkPaintMap, pu + vec2(0.0, 0.5));
    vec4 marks = texture2D(arkPaintMap, pu + vec2(0.5, 0.5));
    // (Every A is stored 1 - 0.75 x: colours under a clear pixel do not survive every decoder.)
    fur.a = clamp((1.0 - fur.a) / 0.75, 0.0, 1.0);
    headAt.a = clamp((1.0 - headAt.a) / 0.75, 0.0, 1.0);
    bodyAt.a = clamp((1.0 - bodyAt.a) / 0.75, 0.0, 1.0);
    marks.a = clamp((1.0 - marks.a) / 0.75, 0.0, 1.0);
    vec4 k = floor(vArkPaint + 0.5);
    vec3 pMain = arkPaintColours[int(floor(k.x / 256.0))];
    vec3 pSecond = arkPaintColours[int(mod(floor(k.x / 16.0), 16.0))];
    vec3 pThird = arkPaintColours[int(mod(k.x, 16.0))];
    float pattern = floor(k.y / 256.0);
    float four0 = mod(k.y, 256.0);
    float four1 = floor(k.z / 16.0);
    float four2 = mod(k.z, 16.0) * 16.0 + floor(k.w / 256.0);
    float four3 = mod(k.w, 256.0);
    // Fur never meets in a straight line: every edge wanders with the body's own patches and mottle.
    float e = (fur.b - 0.5) * 0.16 + (marks.r - 0.5) * 0.10;
    float along = bodyAt.r;
    float up = bodyAt.g;
    vec4 c = arkPaintPart(four0, 0.0, pMain, pSecond, pThird);
    c = mix(c, arkPaintPart(four0, 1.0, pMain, pSecond, pThird), 1.0 - smoothstep(0.58, 0.68, up + e));
    c = mix(c, arkPaintPart(four1, 0.0, pMain, pSecond, pThird), smoothstep(0.80, 0.86, along + e * 0.7));
    c = mix(c, arkPaintPart(four0, 2.0, pMain, pSecond, pThird), 1.0 - smoothstep(0.18, 0.25, up + e * 0.8 + marks.a * 0.6));
    c = mix(c, arkPaintPart(four0, 3.0, pMain, pSecond, pThird), smoothstep(0.76, 0.83, along + e * 0.5) * (1.0 - smoothstep(0.44, 0.51, up + e * 0.8 + marks.a * 0.4)));
    float hind = step(along, 0.5);
    c = mix(c, arkPaintPart(mix(four2, four3, hind), mix(2.0, 0.0, hind), pMain, pSecond, pThird), smoothstep(0.10, 0.22, bodyAt.b + e * 0.6));
    c = mix(c, arkPaintPart(mix(four2, four3, hind), mix(3.0, 1.0, hind), pMain, pSecond, pThird), smoothstep(0.70, 0.75, bodyAt.b + e * 0.5));
    c = mix(c, arkPaintPart(four3, 2.0, pMain, pSecond, pThird), smoothstep(0.05, 0.14, bodyAt.a));
    c = mix(c, arkPaintPart(four3, 3.0, pMain, pSecond, pThird), smoothstep(0.74, 0.80, bodyAt.a + e * 0.4));
    c = mix(c, arkPaintPart(four1, 3.0, pMain, pSecond, pThird), smoothstep(0.12, 0.34, headAt.b));
    c = mix(c, arkPaintPart(four2, 0.0, pMain, pSecond, pThird), smoothstep(0.66, 0.74, headAt.b + e * 0.4));
    c = mix(c, arkPaintPart(four2, 1.0, pMain, pSecond, pThird), smoothstep(0.35, 0.6, headAt.a));
    float blazeCode = mod(floor(four1 / 4.0), 4.0);
    float faceCode = mod(four1, 4.0);
    if (abs(blazeCode - faceCode) > 0.5) c = mix(c, arkPaintPart(four1, 2.0, pMain, pSecond, pThird), smoothstep(0.80, 0.86, headAt.g + e * 0.3) * (1.0 - smoothstep(0.4, 0.7, headAt.a)));
    c = mix(c, arkPaintPart(four1, 1.0, pMain, pSecond, pThird), smoothstep(0.34, 0.46, min(headAt.r, 0.8) + e * 0.3));
    // The pattern, on the main coat only.
    vec3 own = c.rgb;
    bool two = distance(pSecond, pMain) > 0.01;
    vec3 dark = two ? pSecond : pMain * 0.42;
    if (pattern > 0.5 && pattern < 2.5) own = mix(own, dark, smoothstep(0.38, 0.72, fur.g) * (pattern < 1.5 ? 0.72 : 0.30));
    else if (pattern > 2.5 && pattern < 3.5) own = mix(own, dark, smoothstep(0.80, 0.86, marks.b));
    else if (pattern > 3.5 && pattern < 4.5) own = mix(own, dark, smoothstep(0.50, 0.80, marks.g) * 0.55);
    else if (pattern > 4.5 && pattern < 5.5) own = mix(own, dark, smoothstep(0.60, 0.68, marks.r * 0.6 + fur.b * 0.4));
    else if (pattern > 5.5 && pattern < 6.5) own = mix(own, pSecond, smoothstep(0.46, 0.60, marks.r * 0.62 + marks.b * 0.24 + fur.b * 0.14));
    else if (pattern > 6.5) {
        if (two) own = mix(own, pSecond, 1.0 - smoothstep(0.36, 0.40, fur.b + (marks.r - 0.5) * 0.08));
        own = mix(own, arkPaintColours[4], smoothstep(0.66, 0.70, fur.b + (marks.r - 0.5) * 0.08));
    }
    c.rgb = mix(c.rgb, own, c.a);
    // The fur's own light and shade; light fur is never lit past its own colour by much.
    float py = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722));
    float pl = fur.r * 2.0;
    c.rgb *= pl > 1.0 ? min(pl, mix(1.5, 1.12, smoothstep(0.15, 0.45, py))) : pl;
    // The nose's leather: a dog's dark (a brown dog's brown), a pale or ginger cat's pink.
    vec3 leather = arkPaintCat > 0.5 ? mix(vec3(0.03, 0.025, 0.024), vec3(0.42, 0.20, 0.16), smoothstep(0.12, 0.2, dot(pMain, vec3(0.2126, 0.7152, 0.0722)))) : distance(pMain, arkPaintColours[5]) < 0.01 ? vec3(0.055, 0.03, 0.02) : vec3(0.018, 0.016, 0.016);
    c.rgb = mix(c.rgb, leather, smoothstep(0.86, 0.95, headAt.r));
    arkPaintLid = c.rgb;
    diffuseColor.rgb = mix(c.rgb, diffuseColor.rgb, fur.a);
    arkPaintSheen = (1.0 - smoothstep(0.02, 0.06, py)) * (1.0 - fur.a);
}
#endif
#endif`;

const ROUGHNESS = `
#ifdef ARK_PET_PAINT
roughnessFactor = mix(roughnessFactor, min(roughnessFactor, 0.55), arkPaintSheen);
#endif`;

/**
 * The paint on a material of its own (the Lite page's one arriving animal, `lite/arrival-stage.ts`): no instances there, so
 * the look rides in a uniform. Resolves once the map is in; false when it cannot be had.
 */
export async function paintMaterial(material: MeshStandardMaterial, slug: string, look: ArkPetLook | null | undefined, version: string | null, base: string): Promise<boolean> {
    if (!look || look.own) return true;
    const uniforms = petPaintUniforms(slug, version, base);
    if (!uniforms) return false;
    for (let go = 0; go < 240 && !paintReady(slug, look, version, base); go++) await new Promise((resolve) => setTimeout(resolve, 100));
    if (!uniforms.arkPaintMap.value) return false;
    const [, y, z] = paintVary(look);
    const pack = {value: new Vector4(Math.floor(y / 4096), y % 4096, Math.floor((-z - 1) / 4096), (-z - 1) % 4096)};
    material.defines = {...material.defines, ARK_PET_PAINT: ""};
    material.onBeforeCompile = (shader) => {
        paintShader(shader, uniforms);
        shader.uniforms.arkPaintPack = pack;
        shader.vertexShader = shader.vertexShader.replace(VERTEX, "\nvArkPaint = arkPaintPack;").replace(VERTEX_DECLARATIONS, "\nvarying vec4 vArkPaint;\nuniform vec4 arkPaintPack;");
    };
    material.customProgramCacheKey = () => "ark-pet-paint-lite";
    return true;
}

/** Add the paint to a body's shader (inside `onBeforeCompile`, right after `coatShader`). A no-op unless ARK_PET_PAINT is defined. */
export function paintShader(shader: {vertexShader: string; fragmentShader: string; uniforms: Record<string, {value: unknown}>}, uniforms: PetPaintUniforms | null) {
    if (!uniforms) return;
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
        .replace("#include <common>", `#include <common>${VERTEX_DECLARATIONS}`)
        .replace("#include <begin_vertex>", `#include <begin_vertex>${VERTEX}`);
    shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", `#include <common>${FRAGMENT_DECLARATIONS}`)
        .replace("#include <map_fragment>", `#include <map_fragment>\nfloat arkPaintSheen = 0.0;\nvec3 arkPaintLid = vec3(0.0);${FRAGMENT}`)
        .replace("#include <lights_physical_fragment>", `${ROUGHNESS}\n#include <lights_physical_fragment>`);
}
