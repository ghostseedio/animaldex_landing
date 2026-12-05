/**
 * WEBGPU: the scene's shared shader values as TSL uniform nodes, one each, uploaded once a render (a port reads these,
 * never its own copy). Each mirrors the `{value}` object the WebGL shaders read (`glsl.ts`, `air.ts`, `grade-low.ts`,
 * `near-fade.ts`), which the scene's code goes on writing as before.
 */
import {uniform, uniformArray} from "three/tsl";
import {Color, Vector2, Vector3, Vector4} from "three/webgpu";
import {ARK_DAYLIGHT, ARK_ENV, ARK_GLINT, ARK_LIGHTNING, ARK_RIM, ARK_SKY_HORIZON, ARK_SKY_ZENITH, ARK_SUN, ARK_TIME, ARK_WIND} from "@/ark-scene/glsl";
import {ARK_AIR} from "@/ark-scene/air";
import {ARK_LOW_GRADE} from "@/ark-scene/grade-low";
import {ARK_NEAR_CONE, ARK_NEAR_FADE} from "@/ark-scene/near-fade";

type Src<T> = {value: T};

/** A float uniform node read from `src.value` at each render. */
function floatOf(src: Src<number>) {
    return uniform(src.value).onRenderUpdate(() => src.value);
}
/** A vector/colour uniform node kept equal to `src.value` (copied at each render: the scene may replace or mutate it). */
function copyOf<T extends Vector2 | Vector3 | Vector4 | Color>(src: Src<T>, make: () => T) {
    const value = make();
    return uniform(value).onRenderUpdate(() => {
        (value as {copy: (v: T) => unknown}).copy(src.value);
        return value;
    });
}
/** A vec4 array uniform node over a Float32Array the scene writes (`length / 4` vec4s). */
function vec4ArrayOf(src: Src<Float32Array>) {
    const n = src.value.length / 4;
    const vectors = Array.from({length: n}, () => new Vector4());
    const node = uniformArray(vectors, "vec4");
    // (Refreshed from the scene's array each time three updates the node, before it uploads it: its own update kept.)
    const own = node as unknown as {update: (frame: unknown) => unknown};
    const upload = own.update.bind(node);
    own.update = (frame) => {
        const a = src.value;
        for (let i = 0; i < n; i++) vectors[i].set(a[i * 4], a[i * 4 + 1], a[i * 4 + 2], a[i * 4 + 3]);
        return upload(frame);
    };
    return node;
}

/** `ARK_TIME` (s). */
export const arkTime = floatOf(ARK_TIME);
/** `ARK_DAYLIGHT` (0 night … 1 day). */
export const arkDaylight = floatOf(ARK_DAYLIGHT);
/** `ARK_SUN`: the direction to the sun (world, unit). */
export const arkSun = copyOf(ARK_SUN, () => new Vector3());
/** `ARK_WIND` (xz). */
export const arkWind = copyOf(ARK_WIND, () => new Vector2());
export const arkSkyHorizon = copyOf(ARK_SKY_HORIZON, () => new Color());
export const arkSkyZenith = copyOf(ARK_SKY_ZENITH, () => new Color());
export const arkGlint = copyOf(ARK_GLINT, () => new Color());
export const arkRim = copyOf(ARK_RIM, () => new Color());
export const arkLightning = copyOf(ARK_LIGHTNING, () => new Vector4());
/** `ARK_ENV.*`. */
export const arkEnv = {
    seaLevel: floatOf(ARK_ENV.seaLevel),
    wetness: floatOf(ARK_ENV.wetness),
    snow: floatOf(ARK_ENV.snow),
    wind: floatOf(ARK_ENV.wind),
    storm: floatOf(ARK_ENV.storm),
    cloud: floatOf(ARK_ENV.cloud),
    rain: floatOf(ARK_ENV.rain),
    rainbow: floatOf(ARK_ENV.rainbow),
    puddles: floatOf(ARK_ENV.puddles)
};
/** `ARK_NEAR_FADE` / `ARK_NEAR_CONE` (`near-fade.ts`). */
export const arkNearFade = copyOf(ARK_NEAR_FADE, () => new Vector2());
export const arkNearCone = copyOf(ARK_NEAR_CONE, () => new Vector3());
/** `ARK_AIR` (aerial perspective, 8 vec4) and `ARK_LOW_GRADE` (the low tier's grade, 3 vec4). */
export const arkAir = vec4ArrayOf(ARK_AIR);
export const arkLowGrade = vec4ArrayOf(ARK_LOW_GRADE);

/**
 * The sun light's direction (world, toward the light) and its colour × intensity (as the WebGL shaders'
 * `directionalLights[0]`), for a look shaded by the sun itself (leaves lit through, glints): kept by the core from the
 * scene's sun light at each render (`core.ts`).
 */
export const sunDirectionWorld = uniform(new Vector3(0, 1, 0));
export const sunColour = uniform(new Color(1, 1, 1));
