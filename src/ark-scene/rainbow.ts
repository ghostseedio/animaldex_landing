/**
 * The rainbow after rain (lane LOOK brief 3 item 3, coordinator 70, 2026-12-04): the island clock's `weather.rainbow`
 * (rain just passed, the sky clearing, the sun 4–42° up: `ark-clock.ts`) drawn opposite the sun: the primary bow 40.5–42.4°
 * round the antisolar point, red outside; the sky inside it a little brighter; Alexander's dark band; the fainter secondary
 * at 50–53.5°, its colours the other way round. In the sun's own colour (a sunset's bow is red-gold), only against what is
 * far (it is drawn 4 km out, so the land and the sea nearer hide it; it meets the horizon).
 *
 * One ring in the plane square to the antisolar direction (only the bows' pixels shaded), added over the sky; drawn only
 * while there is a bow. Every tier.
 */

import {AdditiveBlending, Color, Mesh, RingGeometry, ShaderMaterial, Vector3} from "three";
import {gpuPort} from "@/ark-scene/gpu/ports";

const DISTANCE = 4000;
/** The ring drawn: from the brighter sky inside the bow (28°) to the secondary's outer edge (54°) and a little more. */
const INNER = Math.tan((27.5 * Math.PI) / 180);
const OUTER = Math.tan((54.6 * Math.PI) / 180) / Math.cos(Math.PI / 128);

/** How strong the bow is: the weather's, with the sun between 4° and 42° up (the bow's top at 42° less the sun's height). */
export function rainbowAt(weatherRainbow: number, sunElevation: number): number {
    const smooth = (a: number, b: number, x: number) => {
        const t = Math.min(Math.max((x - a) / (b - a), 0), 1);
        return t * t * (3 - 2 * t);
    };
    return Math.min(Math.max(weatherRainbow, 0), 1) * smooth(3, 6, sunElevation) * (1 - smooth(36, 42, sunElevation));
}

/** The colour of the bow at an angle (degrees) from the antisolar point, before the sun's colour and the strength. */
export function rainbowColourAt(angle: number): [number, number, number] {
    const band = (t: number) => {
        if (t <= 0 || t >= 1) return [0, 0, 0] as [number, number, number];
        // Violet (t 0) to red (t 1): a hue wheel from 0.75 down to 0; soft at both edges.
        const hue = 0.75 * (1 - t);
        const channel = (k: number) => Math.min(Math.max(Math.abs((((hue + k) % 1) + 1) % 1 * 6 - 3) - 1, 0), 1);
        const w = Math.min(t / 0.2, 1) * Math.min((1 - t) / 0.2, 1);
        return [channel(0) * w, channel(2 / 3) * w, channel(1 / 3) * w] as [number, number, number];
    };
    const primary = band((angle - 40.3) / 2.3);
    const secondary = band(1 - (angle - 50.2) / 3.4).map((c) => c * 0.4);
    return [0, 1, 2].map((i) => primary[i] + secondary[i]) as [number, number, number];
}

const VERTEX = `
uniform vec3 bowCentre;
varying vec3 vToward;
void main() {
    vec3 side = normalize(abs(bowCentre.y) < 0.99 ? cross(bowCentre, vec3(0.0, 1.0, 0.0)) : vec3(1.0, 0.0, 0.0));
    vec3 up = cross(side, bowCentre);
    vToward = (bowCentre + side * position.x + up * position.y) * ${DISTANCE.toFixed(1)};
    gl_Position = projectionMatrix * viewMatrix * vec4(cameraPosition + vToward, 1.0);
}`;

const FRAGMENT = `
uniform vec3 bowCentre;
uniform vec3 bowColour;
uniform float bowStrength;
varying vec3 vToward;
vec3 bowBand(float t) {
    if (t <= 0.0 || t >= 1.0) return vec3(0.0);
    float hue = 0.75 * (1.0 - t);
    vec3 rgb = clamp(abs(fract(hue + vec3(0.0, 2.0 / 3.0, 1.0 / 3.0)) * 6.0 - 3.0) - 1.0, 0.0, 1.0);
    return rgb * min(t / 0.2, 1.0) * min((1.0 - t) / 0.2, 1.0);
}
void main() {
    float angle = degrees(acos(clamp(dot(normalize(vToward), bowCentre), -1.0, 1.0)));
    if (angle > 54.0 || angle < 28.0) discard;
    vec3 bow = bowBand((angle - 40.3) / 2.3) + 0.4 * bowBand(1.0 - (angle - 50.2) / 3.4);
    // A little pastel (the drops' sizes blur the colours), the sky inside the bow a little brighter, the dark band dark.
    bow = mix(bow, vec3(dot(bow, vec3(0.33))), 0.12);
    bow += vec3(0.07) * smoothstep(28.0, 40.5, angle) * (1.0 - smoothstep(40.5, 41.2, angle));
    vec3 glow = bow * bowColour * bowStrength;
    #ifdef TONE_MAPPING
    glow *= 0.5;
    #endif
    gl_FragColor = vec4(glow, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
}`;

export class ArkRainbowMesh {
    readonly mesh: Mesh;
    private readonly material: ShaderMaterial;

    constructor() {
        this.material = gpuPort("look:rainbow", new ShaderMaterial({
            vertexShader: VERTEX,
            fragmentShader: FRAGMENT,
            uniforms: {bowCentre: {value: new Vector3(0, -1, 0)}, bowColour: {value: new Color(1, 1, 1)}, bowStrength: {value: 0}},
            blending: AdditiveBlending,
            transparent: true,
            depthWrite: false,
            depthTest: true,
            fog: false
        }), {distance: DISTANCE});
        this.mesh = new Mesh(new RingGeometry(INNER, OUTER, 128, 1), this.material);
        this.mesh.frustumCulled = false;
        // With the sun's glow: after the sky and its clouds, before the water and everything see-through that is nearer.
        this.mesh.renderOrder = -7;
        this.mesh.visible = false;
        this.mesh.name = "ark-rainbow";
    }

    /**
     * The bow for this moment: `strength` from `rainbowAt`, `sunDirection` toward the sun (unit), `sunColour` the sun's
     * light (linear). Hidden with none, or under the sea.
     */
    set(strength: number, sunDirection: Vector3, sunColour: Color) {
        this.mesh.visible = strength > 0.003;
        if (!this.mesh.visible) return;
        const u = this.material.uniforms;
        (u.bowCentre.value as Vector3).copy(sunDirection).normalize().negate();
        u.bowStrength.value = strength * 0.95;
        (u.bowColour.value as Color).copy(sunColour);
    }

    dispose() {
        this.mesh.geometry.dispose();
        this.material.dispose();
    }
}
