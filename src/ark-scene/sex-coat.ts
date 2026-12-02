/**
 * Lane BAKEOFF (coordinator 70, 2026-12-01): a sex's own coat on the same mesh, and a train's feather sheen.
 *
 * A peahen is grey-brown with a metallic green lower neck, a white face and belly and a short brown tail: not a dull
 * blue peacock. Her kind's model has a second albedo map beside its near model, `<version>.female.jpg` (the same UVs:
 * bakeoff/birdcoat.py), and the near and rig materials of a kind listed in `SEX_COATS` sample it for the instances that
 * are female. Which instances: the train's fold already marks a hen (antler-cycle.ts `trainCode`: the antler channel's
 * "none" on a train), so the shader reads her from that channel: no new attribute, no second mesh, no extra draw. Until
 * the map arrives (or with none published) she wears the male's map, as before. The far level takes it too (lane
 * STRUGGLE, 2026-12-03): export_ark's far model is reprojected onto the near model's own UV layout and embeds the same
 * texture, so the same female map fits it.
 * A kind with no train or antlers (the red kangaroo: rusty-red males, blue-grey "blue flier" females, bakeoff/roocoat.py)
 * is marked through the same channel: `trainCode` gives her the "none" code, which on such a kind folds nothing.
 *
 * A displayed train's cards have their own strip at the bottom of the texture (bakeoff/trainpaint.py): from `top` to
 * `back` the fronts, below `back` the backs. Fragments in that strip get a view-angle iridescent sheen (green to gold to
 * blue as the angle turns, on the fronts) and light through the vanes when the sun is behind the fan (so a backlit fan
 * glows green-gold instead of going black). A few instructions in that material's fragment shader; nothing else.
 */

import {SRGBColorSpace, Texture, TextureLoader, Vector4} from "three";

/** The kinds whose model has a female map beside its near model. */
export const SEX_COATS: ReadonlySet<string> = new Set([
    "indian-peafowl",
    "red-kangaroo",
    // Lane STRUGGLE (coordinator 70, 2026-12-03): hens painted on each live model's own mesh and UVs (the lane's
    // hencoat.py, ~/AnimalDex-work/struggle/coats), each judged on a still beside its male. (Not the green peahen:
    // she is near his colours, and the train's fold already shows her; a map changed little.)
    "mallard",
    "king-eider",
    "wood-duck",
    "mandarin-duck",
    "harlequin-duck",
    "common-pheasant",
    "silver-pheasant",
    "golden-pheasant",
    "red-junglefowl",
    "northern-cardinal",
    "great-frigatebird",
    "magnificent-frigatebird",
    "wilsons-bird-of-paradise",
    "king-bird-of-paradise",
    "blue-bird-of-paradise",
    "greater-bird-of-paradise",
    "lesser-bird-of-paradise",
    "raggiana-bird-of-paradise",
    "superb-bird-of-paradise"
]);

/** The feather strip of a kind's texture: v from `top` (fronts) and `back` (backs), the sheen and the light through. */
export type FeatherStrip = {top: number; back: number; sheen: number; through: number};
export const FEATHER_STRIPS: Readonly<Record<string, FeatherStrip>> = {
    "indian-peafowl": {top: 0.8, back: 0.95, sheen: 0.4, through: 0.6}
};

export type SexCoatUniforms = {arkSexMap: {value: Texture | null}; arkSexReady: {value: number}};
const loaded = new Map<string, SexCoatUniforms>();

/** The female map's file beside the near model (`<modelBase>/<slug>/<version>.female.jpg`). */
export function sexCoatUrl(modelBase: string, slug: string, version: string): string {
    return `${modelBase.replace(/\/+$/, "")}/${encodeURIComponent(slug)}/${version}.female.jpg`;
}

/** The near (or rig) material's uniforms for its kind's female map, or null: no such map (every other kind). */
export function sexCoatUniforms(slug: string, version: string | null, modelBase: string): SexCoatUniforms | null {
    if (!SEX_COATS.has(slug) || !version) return null;
    const key = `${slug}:${version}`;
    let uniforms = loaded.get(key);
    if (!uniforms) {
        const made: SexCoatUniforms = {arkSexMap: {value: null}, arkSexReady: {value: 0}};
        uniforms = made;
        loaded.set(key, made);
        if (typeof window !== "undefined") {
            new TextureLoader().setCrossOrigin("anonymous").loadAsync(sexCoatUrl(modelBase, slug, version)).then(
                (texture) => {
                    // As the near model's own map: colour, glTF's orientation.
                    texture.colorSpace = SRGBColorSpace;
                    texture.flipY = false;
                    texture.needsUpdate = true;
                    made.arkSexMap.value = texture;
                    made.arkSexReady.value = 1;
                },
                () => undefined // (No map: she wears the male's.)
            );
        }
    }
    return uniforms;
}

/** The feather strip's uniform (top, sheen, light through, back), or null for a kind without one. */
export function featherUniform(slug: string): Vector4 | null {
    const strip = FEATHER_STRIPS[slug];
    return strip ? new Vector4(strip.top, strip.sheen, strip.through, strip.back) : null;
}

/** Fragment, right after map_fragment: her own map instead of the male's. */
export const SEX_COAT_FRAGMENT = `
#if defined(ARK_SEX_COAT) && defined(USE_MAP) && defined(ARK_LOOK)
if (vArkHen > 0.5 && arkSexReady > 0.5) diffuseColor.rgb = diffuse * texture2D(arkSexMap, vMapUv).rgb;
#endif
`;

/** Fragment, after lights_fragment_begin: the train's sheen and the light through its vanes. */
export const FEATHER_LIGHT = `
#if defined(ARK_FEATHER) && defined(USE_MAP) && NUM_DIR_LIGHTS > 0
if (vMapUv.y > arkFeather.x) {
    vec3 arkFl = directLight.direction;
    vec3 arkFv = geometryViewDir;
    float arkFnl = dot(normal, arkFl);
    float arkFnv = saturate(dot(normal, arkFv));
    float arkFront = vMapUv.y < arkFeather.w ? 1.0 : 0.0;
    // Structural colour: the hue turns with the angle (a thin film's cosine bands), held near the feather's own colour.
    vec3 arkIri = mix(0.5 + 0.5 * cos(6.2832 * (vec3(0.0, 0.33, 0.67) + arkFnv * 1.4 + 0.12)), diffuseColor.rgb * 2.2, 0.55);
    float arkSpec = pow(saturate(dot(normal, normalize(arkFl + arkFv))), 22.0);
    reflectedLight.directSpecular += directLight.color * arkIri * (arkSpec * 1.2 + 0.12 * pow(1.0 - arkFnv, 2.0)) * arkFeather.y * saturate(arkFnl + 0.35) * arkFront;
    // The sun behind the fan: light through the vanes, warmer green-gold than the face (the drab backs let less through).
    reflectedLight.directDiffuse += directLight.color * diffuseColor.rgb * vec3(0.9, 1.1, 0.5) * saturate(-arkFnl) * arkFeather.z * mix(0.3, 1.0, arkFront);
}
#endif
`;
