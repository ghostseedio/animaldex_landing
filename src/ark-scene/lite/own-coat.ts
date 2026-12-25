/**
 * A plain cat's or dog's own coat (`ArkAnimal.coat`) on Ark Lite's stage: the colours the 3D Ark draws it in
 * (`pet-coat-colour.ts`), laid over its kind's own skin. From this near the skin's fur has to stay, and its eyes, nose and
 * mouth, which are painted in it; so the skin gives the light and shade, and where the white lies comes from the body itself,
 * not from the 3D Ark's small map (its many islands bleed into each other: white specks along the back).
 */

import {Color, Vector4, type Box3, type MeshStandardMaterial} from "three";
import {coatDraw, COAT_SLUGS} from "@/ark-scene/pet-coat-colour";
import type {ArkCoat} from "@/ark-scene/types";

/** Each kind's skin: its fur's middle light (linear), and how much of the skin's own strokes a coat keeps (a tabby's bars less). */
const SKINS: Readonly<Record<string, {light: number; strokes: number}>> = {"domestic-cat": {light: 0.353, strokes: 0.5}, "domestic-dog": {light: 0.458, strokes: 0.8}};

/** Its place on the body at rest: feet to ears, tail to nose. */
const VERTEX = `
vArkFurAt = clamp((position.yz - arkFurBox.xy) / max(arkFurBox.zw, vec2(1e-4)), 0.0, 1.0);`;

const FRAGMENT_DECLARATIONS = `
varying vec2 vArkFurAt;
uniform vec3 arkFur;
uniform vec3 arkFurSecond;
uniform vec4 arkFurSkin;
const vec3 ARK_FUR_LIGHT = vec3(0.2126, 0.7152, 0.0722);
// How early a place on it is white, 0 to 1 (belly, paws, chest and muzzle first, the back last): the rule the 3D Ark's map was
// made by, evened out over the skin in fifths, so a white of 0.3 is about 0.3 of the coat.
float arkFurWhite(float h, float z) {
    float head = clamp((z - 0.72) / 0.12, 0.0, 1.0);
    float muzzle = clamp((z - 0.86) / 0.08, 0.0, 1.0) * clamp((0.82 - h) / 0.15, 0.0, 1.0);
    float chest = clamp((z - 0.62) / 0.12, 0.0, 1.0) * clamp((0.62 - h) / 0.2, 0.0, 1.0) * (1.0 - head);
    float s = 0.45 * (1.0 - h) + 0.45 * clamp((0.28 - h) / 0.18, 0.0, 1.0) + 0.35 * chest + 0.4 * muzzle - 0.35 * clamp((h - 0.45) / 0.2, 0.0, 1.0) - 0.2 * head * (1.0 - muzzle);
    return 0.2 * (clamp((s + 0.55) / 0.333, 0.0, 1.0) + clamp((s + 0.217) / 0.297, 0.0, 1.0) + clamp((s - 0.08) / 0.2, 0.0, 1.0) + clamp((s - 0.28) / 0.165, 0.0, 1.0) + clamp((s - 0.445) / 0.655, 0.0, 1.0));
}`;

const FRAGMENT = `
{
    vec3 skin = diffuseColor.rgb;
    float light = dot(skin, ARK_FUR_LIGHT) / arkFurSkin.x;
    float shade = 1.0 + (min(light, 1.5) - 1.0) * arkFurSkin.y;
    float rank = arkFurWhite(vArkFurAt.x, vArkFurAt.y);
    float mine = dot(arkFur, ARK_FUR_LIGHT);
    float second = dot(arkFurSecond, ARK_FUR_LIGHT) > mine * 2.0 + 0.03
        ? smoothstep(0.5, 0.68, rank) * (1.0 - smoothstep(0.42, 0.56, vArkFurAt.x)) * 0.9 // a black-and-tan's points
        : smoothstep(0.5, 0.85, vArkFurAt.x) * 0.6; // a darker saddle
    // (No coat of its own to lay over a ginger: its kind's skin is one.)
    vec3 fur = arkFurSkin.w > 0.5 ? skin : mix(arkFur, arkFurSecond, second) * shade;
    // The line between wavers with the fur, as no coat is cut straight.
    float white = arkFurSkin.z > 0.02 ? smoothstep(-0.05, 0.05, rank - 1.0 + arkFurSkin.z + (light - 1.0) * 0.05) : 0.0;
    fur = mix(fur, vec3(0.74, 0.70, 0.62) * min(1.0, max(mine, 0.55) / 0.70) * (0.65 + 0.35 * min(light, 1.3)), white);
    // Its eyes, nose and mouth: the skin's own, the dark places of the face (never brighter than a black coat round them).
    float face = smoothstep(0.81, 0.86, vArkFurAt.y) * (1.0 - smoothstep(0.14, 0.36, light));
    diffuseColor.rgb = mix(fur, skin * min(1.0, mine * 1.4 / max(dot(skin, ARK_FUR_LIGHT), 1e-4)), face);
}`;

/** The animal in its own colours, in a material of its own; as its kind when it has none, or is another kind. */
export function wearOwnCoat(material: MeshStandardMaterial, slug: string, coat: ArkCoat | null | undefined, {min, max}: Pick<Box3, "min" | "max">): boolean {
    const skin = SKINS[slug];
    if (!coat || !skin || !COAT_SLUGS.has(slug)) return false;
    const draw = coatDraw(coat);
    const linear = ([r, g, b]: [number, number, number]) => new Color(`rgb(${r}, ${g}, ${b})`);
    const uniforms = {
        arkFur: {value: linear(draw.base)},
        arkFurSecond: {value: linear(draw.second)},
        arkFurSkin: {value: new Vector4(skin.light, skin.strokes, draw.white, draw.keep ? 1 : 0)},
        arkFurBox: {value: new Vector4(min.y, min.z, max.y - min.y, max.z - min.z)}
    };
    material.customProgramCacheKey = () => "ark-own-coat";
    material.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, uniforms);
        shader.vertexShader = shader.vertexShader
            .replace("#include <common>", "#include <common>\nvarying vec2 vArkFurAt;\nuniform vec4 arkFurBox;")
            .replace("#include <begin_vertex>", `#include <begin_vertex>${VERTEX}`);
        shader.fragmentShader = shader.fragmentShader
            .replace("#include <common>", `#include <common>${FRAGMENT_DECLARATIONS}`)
            .replace("#include <map_fragment>", `#include <map_fragment>${FRAGMENT}`);
    };
    return true;
}
