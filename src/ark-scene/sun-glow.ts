/**
 * Lane LOOK, item 3 (coordinator 70, 2026-12-04): the sun's glow, the bright light the air scatters around a low sun, as
 * games and photographs show it: a soft hot core in the sun's own colour, a halo round it redder than the disc, largest and
 * reddest on the horizon. Kept small: the sky shader's own haze is the wide glow (a wider one only whitened the sky).
 *
 * One quad facing the eye, far out toward the real sun (`daylightAt`'s elevation and azimuth), drawn additively behind
 * everything nearer (depth tested, no depth written), so a ridge or an animal in front of the sun stands against it and is
 * never washed over. No texture, no fog, one draw: on every tier. On high the post chain's bloom takes its core further at
 * a low sun (`SUN_GLOW.bloom`, read by `post.ts`). The air in front of the land carries the same glow (`air.ts`'s sun lobe).
 * Off with the sun 3° under the horizon, and taken away by cloud.
 */

import {AdditiveBlending, Color, Mesh, PlaneGeometry, ShaderMaterial, Vector3} from "three";
import type {ArkDaylight} from "@/lib/ark-daylight";
import {gpuPort} from "@/ark-scene/gpu/ports";

/** How far out the glow is drawn (m): past the land, inside the camera's far plane (9 km). */
export const SUN_GLOW_DISTANCE = 4000;

/** Shared with the post chain: how much more bloom a low sun asks for (0-1). */
export const SUN_GLOW = {bloom: 0};

const smooth = (a: number, b: number, x: number) => {
    const t = Math.min(Math.max((x - a) / (b - a), 0), 1);
    return t * t * (3 - 2 * t);
};

export type ArkSunGlow = {
    /** Linear rgb at the core (0: no glow). */
    colour: [number, number, number];
    /** The halo's reach, as the tangent of its angle from the sun. */
    reach: number;
    /** Linear rgb of the halo at its centre. */
    halo: [number, number, number];
    /** The bloom asked of the post chain (0-1). */
    bloom: number;
};

/** The glow for an hour and the weather's cloud (0-1). */
export function sunGlowAt(day: ArkDaylight, cloud = 0): ArkSunGlow {
    const e = day.elevation;
    const up = smooth(-3, 0.5, e);
    // A low sun's light comes through the most air: the glow is widest and brightest on the horizon, small at noon (the sky
    // shader's own disc and haze are most of a high sun).
    const low = 1 - smooth(4, 35, e);
    const clear = 1 - 0.9 * smooth(0.25, 0.85, cloud);
    const strength = up * (0.22 + 0.78 * low) * clear;
    const light = new Color(day.light.color);
    // The core is the light's own colour; the halo round it is the scattered light, redder than the disc, the more so the
    // lower the sun (so it reads as a coloured glow in the sky, never a white blot over it).
    const k = strength * 0.45;
    const core: [number, number, number] = [light.r * k, light.g * k, light.b * k];
    const h = 0.2 * strength;
    const halo: [number, number, number] = [light.r * h, light.g * h * (1 - 0.45 * low), light.b * h * (1 - 0.85 * low)];
    const on = strength > 0.001;
    return {
        colour: on ? core : [0, 0, 0],
        halo: on ? halo : [0, 0, 0],
        reach: Math.tan(((4 + 7 * low) * Math.PI) / 180),
        bloom: up * smooth(10, 1, e) * clear
    };
}

const VERTEX = `
uniform vec3 glowDirection;
uniform float glowReach;
varying vec2 vGlow;
void main() {
    vGlow = position.xy;
    vec4 centre = viewMatrix * vec4(cameraPosition + glowDirection * ${SUN_GLOW_DISTANCE.toFixed(1)}, 1.0);
    centre.xy += position.xy * glowReach * ${SUN_GLOW_DISTANCE.toFixed(1)};
    gl_Position = projectionMatrix * centre;
}`;

const FRAGMENT = `
uniform vec3 glowColour;
uniform vec3 glowHalo;
varying vec2 vGlow;
void main() {
    float r = length(vGlow);
    if (r >= 1.0) discard;
    // The core: a tight hot spot round the sun's disc; the halo: wide and soft, falling to nothing at its edge.
    float core = exp(-r * r * 90.0) + 0.3 * exp(-r * r * 12.0);
    vec3 glow = glowColour * core + glowHalo * pow(1.0 - r, 3.0);
    #ifdef TONE_MAPPING
    // (Straight to the screen, on the low tier, it is tone mapped alone and added after the sky's own: as much would be
    // near white there. A third of it is about what the post chain's linear sum shows.)
    glow *= 0.35;
    #endif
    gl_FragColor = vec4(glow, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
}`;

export class ArkSunGlowMesh {
    readonly mesh: Mesh;
    private readonly material: ShaderMaterial;

    constructor() {
        this.material = gpuPort("look:sun-glow", new ShaderMaterial({
            vertexShader: VERTEX,
            fragmentShader: FRAGMENT,
            uniforms: {glowDirection: {value: new Vector3(0, 1, 0)}, glowReach: {value: 0.2}, glowColour: {value: new Color(0, 0, 0)}, glowHalo: {value: new Color(0, 0, 0)}},
            blending: AdditiveBlending,
            transparent: true,
            depthWrite: false,
            depthTest: true,
            fog: false
        }), {distance: SUN_GLOW_DISTANCE});
        this.mesh = new Mesh(new PlaneGeometry(2, 2), this.material);
        this.mesh.frustumCulled = false;
        // After the sky and its clouds (-10, -8), before the water and everything see-through that is nearer.
        this.mesh.renderOrder = -7;
        this.mesh.visible = false;
        this.mesh.name = "ark-sun-glow";
    }

    /** Sets the glow for the hour (`sunDirection`: unit, toward the sun). Hidden when there is none, or under the sea. */
    set(glow: ArkSunGlow | null, sunDirection: Vector3) {
        // (Development: __arkGlowOff for a before and after in one page.)
        if (process.env.NODE_ENV !== "production" && (globalThis as {__arkGlowOff?: boolean}).__arkGlowOff === true) glow = null;
        const on = !!glow && glow.colour[0] + glow.colour[1] + glow.colour[2] > 0.001;
        this.mesh.visible = on;
        SUN_GLOW.bloom = on && glow ? glow.bloom : 0;
        if (!on || !glow) return;
        const u = this.material.uniforms;
        (u.glowDirection.value as Vector3).copy(sunDirection).normalize();
        u.glowReach.value = glow.reach;
        (u.glowHalo.value as Color).setRGB(glow.halo[0], glow.halo[1], glow.halo[2]);
        (u.glowColour.value as Color).setRGB(glow.colour[0], glow.colour[1], glow.colour[2]);
    }

    dispose() {
        this.mesh.geometry.dispose();
        this.material.dispose();
    }
}
