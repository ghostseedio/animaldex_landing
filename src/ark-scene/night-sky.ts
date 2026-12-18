/**
 * The night sky (lane LOOK brief 3 item 1, coordinator 70, 2026-12-04): stars as points, of many brightnesses and a few
 * colours, turning about the pole with the hour and the season; the Milky Way's band with its dust lanes; the moon in its
 * real phase (`moonAt` on the world's clock), its lit side toward the sun under the horizon, the dark side showing only
 * earthshine. A bright moon washes the faint stars and the Milky Way out; a moonless clear night shows the most. Stars
 * fade before the sky's own colour at dawn, and cloud hides them (the cover over the whole sky, the cloud dome where it
 * is thick).
 *
 * The moon stays where the night's light comes from (`ark-daylight.ts`: opposite the sun, 38° up), so the shadows and an
 * animal's lit side agree with the moon seen; only its phase is the real one.
 *
 * One dome fragment, drawn only at night, on every tier: two hashed star layers, a value-noise band (only near the band),
 * the moon's sums only on its disc.
 */

import {Matrix3, Matrix4, Vector3} from "three";
import {sunAzimuth, sunElevation} from "@/lib/ark-daylight";

const DAY_MS = 86_400_000;
const YEAR_DAYS = 365.2422;

/** A direction from the scene's elevation and azimuth (degrees), as `lighting.ts` places the sun. */
function directionAt(elevation: number, azimuth: number): Vector3 {
    return new Vector3().setFromSphericalCoords(1, ((90 - elevation) * Math.PI) / 180, (azimuth * Math.PI) / 180);
}

/**
 * The celestial pole: the sun's day peaks at 58° (`sunElevation`), so the island is at about 32° north, the pole 32° up,
 * opposite the noon sun's azimuth.
 */
export const SKY_POLE = directionAt(90 - 58, sunAzimuth(12) + 180).normalize();

/** The sky turns as the sun does: the sense of the turn about the pole, from the sun's own path before and after noon. */
const TURN_SENSE = Math.sign(new Vector3().crossVectors(directionAt(sunElevation(11), sunAzimuth(11)), directionAt(sunElevation(13), sunAzimuth(13))).dot(SKY_POLE)) || 1;

/** The share of the year at a world time (0 … 1), for the stars' turn by season. */
export function yearShare(ms: number): number {
    const days = ms / DAY_MS;
    return (((days % YEAR_DAYS) + YEAR_DAYS) % YEAR_DAYS) / YEAR_DAYS;
}

/**
 * The rotation from a direction in the scene to the same direction among the fixed stars, at this hour of a day this far
 * through the year (sidereal time: the stars come round once a day and once more over a year).
 */
export function starFrameAt(hours: number, year: number, target = new Matrix3()): Matrix3 {
    const turn = 2 * Math.PI * (hours / 24 + year);
    return target.setFromMatrix4(new Matrix4().makeRotationAxis(SKY_POLE, -TURN_SENSE * turn));
}

/**
 * How lit the moon's disc is at a point of it (u toward the sun, v across, both -1 … 1 over the disc) in this phase
 * (0 new, 0.5 full): the sun's light on the sphere's side we see, with a narrow terminator (the moon looks flat-lit).
 */
export function moonLitAt(u: number, v: number, phase: number): number {
    const z = Math.sqrt(Math.max(1 - u * u - v * v, 0));
    const angle = 2 * Math.PI * phase;
    const facing = u * Math.abs(Math.sin(angle)) - z * Math.cos(angle);
    const t = Math.min(Math.max((facing + 0.03) / 0.1, 0), 1);
    return t * t * (3 - 2 * t);
}

export const NIGHT_FRAGMENT = `
uniform vec3 horizon;
uniform vec3 zenith;
uniform float night;
uniform float arkTime;
uniform vec3 moonDirection;
uniform vec3 realSun;
uniform float moonPhase;
uniform float moonLight;
uniform float cover;
uniform mat3 starFrame;
varying vec3 vDirection;
float starHash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
vec3 starHash3(vec3 p) { return fract(sin(vec3(dot(p, vec3(127.1, 311.7, 74.7)), dot(p, vec3(269.5, 183.3, 246.1)), dot(p, vec3(113.5, 271.9, 124.6)))) * 43758.5453); }
float skyNoise(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = mix(mix(starHash(i), starHash(i + vec3(1.0, 0.0, 0.0)), f.x), mix(starHash(i + vec3(0.0, 1.0, 0.0)), starHash(i + vec3(1.0, 1.0, 0.0)), f.x), f.y);
    float b = mix(mix(starHash(i + vec3(0.0, 0.0, 1.0)), starHash(i + vec3(1.0, 0.0, 1.0)), f.x), mix(starHash(i + vec3(0.0, 1.0, 1.0)), starHash(i + vec3(1.0, 1.0, 1.0)), f.x), f.y);
    return mix(a, b, f.z);
}
// One layer of stars: in a share of the cells of a grid on the sky, a point at a jittered place, most of them faint, a few
// bright and a little larger, white to blue or orange; each twinkles a little.
vec3 starLayer(vec3 s, float scale, float share, float sharpness, float gain) {
    vec3 q = s * scale;
    vec3 cell = floor(q);
    vec3 h = starHash3(cell);
    if (h.x >= share) return vec3(0.0);
    float u = 1.0 - h.x / share;
    float bright = 0.1 + 0.45 * u * u + 2.4 * pow(u, 14.0);
    vec3 centre = cell + 0.28 + 0.44 * starHash3(cell + 17.0);
    vec3 off = q - centre;
    float point = exp(-dot(off, off) * sharpness / (0.7 + 0.3 * bright));
    vec3 tint = h.z < 0.5 ? mix(vec3(1.0, 0.72, 0.5), vec3(1.0), h.z * 2.0) : mix(vec3(1.0), vec3(0.7, 0.82, 1.0), h.z * 2.0 - 1.0);
    float twinkle = 0.78 + 0.22 * sin(arkTime * (2.0 + h.y * 5.0) + h.z * 60.0);
    return mix(vec3(1.0), tint, 0.55) * point * bright * twinkle * gain;
}
void main() {
    vec3 d = normalize(vDirection);
    float up = clamp(d.y, 0.0, 1.0);
    vec3 colour = mix(horizon, zenith, pow(up, 0.55));
    vec3 moon = normalize(moonDirection);
    float m = dot(d, moon);
    // What lets the stars through: the night deep enough (they go before the sky's colour at dawn), the sky clear, the
    // moon's light (a full moon washes the faint ones out, the Milky Way most), the air near the horizon, the moon's glare.
    float dark = smoothstep(0.55, 0.97, night) * (1.0 - smoothstep(0.25, 0.85, cover)) * smoothstep(0.0, 0.22, d.y);
    dark *= 1.0 - 0.9 * moonLight * pow(max(m, 0.0), 30.0);
    if (dark > 0.002) {
        vec3 s = starFrame * d;
        float band = dot(s, normalize(vec3(0.32, 0.81, 0.49)));
        float near = exp(-band * band * 28.0);
        float field = 0.012 + 0.05 * near;
        vec3 stars = starLayer(s, 150.0, 0.03, 70.0, 1.3) * (1.25 - 0.55 * moonLight);
        stars += starLayer(s, 380.0, field, 32.0, 0.45) * (1.2 - 0.9 * moonLight);
        colour += stars * dark;
        if (near > 0.02) {
            // The Milky Way: a glow along the band, brightest toward its core, mottled, split by a dark rift of dust.
            vec3 core = normalize(vec3(0.84, -0.12, -0.53));
            float bulge = exp(-dot(s - core, s - core) * 3.0);
            float mottle = 0.55 * skyNoise(s * 6.0) + 0.3 * skyNoise(s * 15.0) + 0.15 * skyNoise(s * 34.0);
            // (GPU-BLACK: the square as a product: pow() of a negative base is a NaN on an NVIDIA GPU.)
            float riftD = band - 0.06 * (skyNoise(s * 4.0) - 0.5);
            float rift = 1.0 - 0.75 * exp(-riftD * riftD * 900.0) * smoothstep(0.35, 0.75, mottle + 0.3 * bulge);
            float glow = near * (0.25 + 0.95 * mottle * mottle) * (1.0 + 1.6 * bulge) * rift;
            colour += mix(vec3(0.62, 0.68, 0.85), vec3(0.95, 0.85, 0.7), bulge) * glow * 0.085 * dark * (1.0 - 0.85 * moonLight);
        }
    }
    // The moon: its disc in the real phase, lit toward the sun, the dark side only earthshine (it still hides the stars),
    // seas and a bright crater on its face; a glow round it as bright as the phase.
    float disc = 0.0;
    if (m > 0.999) {
        float radius = 0.0332;
        vec3 toSun = realSun - dot(realSun, moon) * moon;
        vec3 down = vec3(0.0, -1.0, 0.0) + moon.y * moon;
        vec3 e1 = normalize(toSun + 0.05 * down);
        vec3 e2 = cross(moon, e1);
        float u = dot(d, e1) / radius;
        float v = dot(d, e2) / radius;
        float r = sqrt(u * u + v * v);
        disc = 1.0 - smoothstep(0.97, 1.0, r);
        if (disc > 0.0) {
            float z = sqrt(max(1.0 - r * r, 0.0));
            float angle = 6.283185307 * moonPhase;
            float lit = smoothstep(-0.03, 0.07, u * abs(sin(angle)) - z * cos(angle));
            // The face as seen from the island, north up: the seas.
            vec3 east = normalize(cross(vec3(0.0, 1.0, 0.0), moon));
            vec2 f = vec2(dot(d, east), dot(d, cross(moon, east))) / radius;
            float seas = 0.0;
            seas += exp(-dot(f - vec2(-0.28, 0.42), f - vec2(-0.28, 0.42)) * 22.0);
            seas += exp(-dot(f - vec2(0.18, 0.38), f - vec2(0.18, 0.38)) * 40.0);
            seas += exp(-dot(f - vec2(0.3, 0.1), f - vec2(0.3, 0.1)) * 30.0);
            seas += exp(-dot(f - vec2(0.66, 0.3), f - vec2(0.66, 0.3)) * 90.0);
            seas += exp(-dot((f - vec2(-0.55, 0.0)) * vec2(1.0, 0.6), (f - vec2(-0.55, 0.0)) * vec2(1.0, 0.6)) * 9.0);
            seas += exp(-dot(f - vec2(-0.15, -0.38), f - vec2(-0.15, -0.38)) * 45.0);
            seas += exp(-dot(f - vec2(0.55, -0.12), f - vec2(0.55, -0.12)) * 60.0);
            float face = (1.0 - 0.38 * min(seas, 1.0)) * (0.9 + 0.2 * skyNoise(vec3(f * 9.0, 3.0)));
            face += 0.35 * exp(-dot(f - vec2(-0.1, -0.72), f - vec2(-0.1, -0.72)) * 600.0);
            vec3 surface = vec3(1.0, 0.96, 0.88) * 1.25 * face * lit + (colour * 0.8 + vec3(0.03, 0.035, 0.05) * face * (1.0 - moonLight)) * (1.0 - lit);
            colour = mix(colour, surface, disc);
        }
    }
    colour += (vec3(0.55, 0.65, 0.9) * pow(max(m, 0.0), 220.0) * 0.35 + vec3(0.3, 0.38, 0.6) * pow(max(m, 0.0), 12.0) * 0.08) * (0.05 + 0.95 * moonLight * moonLight) * (1.0 - 0.8 * disc);
    gl_FragColor = vec4(colour, night);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
}`;
