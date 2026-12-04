/**
 * Lane LOOK, item 6 (coordinator 70, 2026-12-04, taken by PERF; the owner: "gorgeous sunsets... how do they do it in
 * typical games?"): light shafts, the high tier only. A low sun seen through trees, smoke or mist throws visible rays.
 *
 * Screen-space, as games do it (a radial blur toward the sun, after Mitchell, "Volumetric Light Scattering as a
 * Post-Process", GPU Gems 3 ch. 13): each pixel marches toward the sun's place on the screen, gathering the bright sky
 * it passes (the sun's disc, the lit haze and clouds round it), each step a little less, and adds what it gathered. What
 * stands dark against the sky (a trunk, a branch, a ridge, the plume) gathers nothing, so the rays come between them.
 * Their colour is the sky's own round the sun, so they follow the hour: gold at golden hour, orange at sunset.
 *
 * Only while the sun is low (`sunLow`: none at noon, none once it has set) and on or near the screen (`shaftsFor`); the
 * pass is off otherwise, so most of the day it costs nothing. One full-screen pass of 24 taps on the high tier only.
 */
import {Vector3, type Camera} from "three";

/** 0…1 how much a sun at this elevation (radians above the horizon) throws rays: from just risen to about 25° up. */
export function sunLow(elevation: number): number {
    const deg = (elevation * 180) / Math.PI;
    const smooth = (t: number) => {
        const c = Math.min(Math.max(t, 0), 1);
        return c * c * (3 - 2 * c);
    };
    // (Up from a degree below the horizon (its glow still over it) to 2° up; down from 18° to none at 32°.)
    return smooth((deg + 1) / 3) * smooth((32 - deg) / 14);
}

const scratch = new Vector3();

/** The sun's own elevation (degrees; `lighting.ts` sets it): `ARK_SUN` is the moon's direction once the sun is down. */
export const SHAFT_SUN = {elevation: 90};

/**
 * Where the sun is on the screen (uv 0…1, may be off it) and how strong its rays are now (0: off): its height, and
 * whether it is in front of the camera and near enough the picture for its rays to cross it.
 */
export function shaftsFor(camera: Camera, sun: Vector3, aspect: number): {x: number; y: number; strength: number} {
    // (The light up is the moon's once the sun is 2° under: no rays from it.)
    if (SHAFT_SUN.elevation < -1.5) return {x: 0.5, y: 0.5, strength: 0};
    const low = sunLow(Math.asin(Math.min(Math.max(sun.y, -1), 1)));
    if (low <= 0) return {x: 0.5, y: 0.5, strength: 0};
    const far = camera.position.clone().addScaledVector(sun, 1000);
    // (Behind the camera: no rays across the picture.)
    camera.getWorldDirection(scratch);
    const facing = scratch.dot(sun);
    if (facing <= 0.05) return {x: 0.5, y: 0.5, strength: 0};
    scratch.copy(far).project(camera);
    const x = scratch.x * 0.5 + 0.5;
    const y = scratch.y * 0.5 + 0.5;
    // (Off the picture by more than about its width: the rays would only brighten a corner.)
    const off = Math.max(Math.abs((x - 0.5) * aspect), Math.abs(y - 0.5)) - 0.5;
    const near = Math.min(Math.max(1 - off / 0.6, 0), 1);
    return {x, y, strength: low * near * Math.min(facing / 0.35, 1)};
}

/** The pass: 24 taps toward the sun, the bright sky gathered and added (a screen blend, never past white). */
export const LightShaftShader = {
    uniforms: {
        tDiffuse: {value: null},
        sun: {value: [0.5, 0.5]},
        strength: {value: 0},
        aspect: {value: 1}
    },
    vertexShader: `
varying vec2 vUv;
void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,
    fragmentShader: `
uniform sampler2D tDiffuse;
uniform vec2 sun;
uniform float strength;
uniform float aspect;
varying vec2 vUv;
const int TAPS = 24;
void main() {
    vec4 base = texture2D(tDiffuse, vUv);
    vec2 step = (vUv - sun) * (0.92 / float(TAPS));
    // (A per-pixel start within the first step: the taps' banding becomes a fine grain.)
    float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    vec2 uv = vUv - step * n;
    float weight = 1.0;
    vec3 gathered = vec3(0.0);
    for (int i = 0; i < TAPS; i++) {
        uv -= step;
        vec3 s = texture2D(tDiffuse, clamp(uv, 0.0, 1.0)).rgb;
        float l = dot(s, vec3(0.2126, 0.7152, 0.0722));
        gathered += s * smoothstep(0.62, 0.95, l) * weight;
        weight *= 0.94;
    }
    gathered /= float(TAPS);
    // (Strongest round the sun, fading across the picture.)
    vec2 d = (vUv - sun) * vec2(aspect, 1.0);
    float round = exp(-dot(d, d) * 1.6);
    vec3 rays = gathered * strength * round * 1.8;
    gl_FragColor = vec4(base.rgb + rays * (1.0 - base.rgb), base.a);
}`
};
