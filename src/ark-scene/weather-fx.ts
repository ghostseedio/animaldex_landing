/**
 * The weather you can see (liveliness wiring), from the shared clock's
 * weather (`ark-clock.ts` `weatherAt`, or a pinned environment):
 *
 * - rain: streaks round the camera, slanted by the wind, a few pixels wide
 *   whatever the screen (so they read on a phone), more of them the harder
 *   it rains; rings where the drops hit the water near what the camera
 *   looks at;
 * - fog and rain haze: the scene's fog drawn in closer and greyer;
 * - lightning in a storm: a flash of the whole picture (`lightningAt`);
 * - wind: leaves and bits blown past near the camera when it is strong.
 *
 * Every particle moves in its shader from the shared clock (`ARK_TIME`) in a
 * box that follows the camera: nothing is updated per drop on the CPU, and
 * where a drop is is a pure function of the time and its seed. One draw call
 * each; at the low tier fewer drops, no leaves; with reduced motion no
 * streaks (the haze stays). Visual only.
 */

import {gpuPort} from "@/ark-scene/gpu/ports";
import {islandWaterNow, waterLevelAt} from "@/ark-scene/water-level";
import {
    Color,
    DataTexture,
    DoubleSide,
    FloatType,
    NearestFilter,
    RGFormat,
    Group,
    InstancedBufferAttribute,
    InstancedBufferGeometry,
    Mesh,
    PlaneGeometry,
    ShaderMaterial,
    Vector2,
    Vector3,
    type Fog,
    type PerspectiveCamera,
    type WebGLRenderer
} from "three";
import {ARK_DAYLIGHT, ARK_LIGHTNING, ARK_TIME} from "@/ark-scene/glsl";
import {keepFrameAlpha} from "@/ark-scene/traces";
import type {QualityTier} from "@/ark-scene/post";

/** What the effects read each frame (the clock's weather, or the pinned environment). */
export type WeatherFxInput = {
    rain: number;
    wind: number;
    windDirection: number;
    fog: number;
    storm: number;
    /** 0–1 this frame's lightning (`lightningAt`). */
    lightning: number;
    /** Where this frame's flash is (`lightningPlace`: the thunder's bearing and distance); none, overhead and near. */
    lightningPlace?: {bearing: number; distanceKm: number} | null;
    seaLevel: number;
    underwater: boolean;
    /** The drawn ground's height (m): rain rings only where water lies over it, never on the grass. */
    groundAt?: (x: number, z: number) => number;
    /**
     * The environment layer (lane ark-env-scene, `drought.ts` droughtWeather): dust in the air over ground in a drought, 0-1:
     * a warm haze that closes the fog in a little. Absent or 0 (always, with the app switch `ark_environment` off): as before.
     */
    dust?: number;
    /** The environment layer: a wildfire's smoke at the view, 0-1 (`wildfire-scene.ts` fireWeather): a grey-brown haze. Absent or 0: as before. */
    smoke?: number;
};

/** The water mask's cells across the ring box (each about 1 m). */
const MASK_CELLS = 48;

const TIER_DROPS: Record<QualityTier, number> = {high: 8000, medium: 4800, low: 2600};
const TIER_RINGS: Record<QualityTier, number> = {high: 900, medium: 560, low: 220};
const TIER_LEAVES: Record<QualityTier, number> = {high: 220, medium: 140, low: 0};

/** The rain's box round the camera (m): wide and deep, as tall as it is wide. */
const RAIN_BOX = new Vector3(34, 26, 34);
const RING_BOX = 46;
const LEAF_BOX = new Vector3(30, 12, 30);

function seeds(count: number, salt: number): Float32Array {
    // A fixed sequence (no Math.random): every viewer's drop n starts in the same place.
    const out = new Float32Array(count * 4);
    let h = 2166136261 ^ salt;
    const next = () => {
        h ^= h << 13;
        h ^= h >>> 17;
        h ^= h << 5;
        return ((h >>> 0) % 1000003) / 1000003;
    };
    for (let i = 0; i < out.length; i++) out[i] = next();
    return out;
}

const RAIN_VERTEX = `
attribute vec4 drop;
uniform float arkTime;
uniform vec3 box;
uniform vec3 centre;
uniform vec2 wind;
uniform float fall;
uniform float streak;
uniform float amount;
uniform vec2 resolution;
uniform float pixelWidth;
varying float vAlpha;
varying float vAlong;
void main() {
    // Thin the rain: a drop shows only while its seed is under the amount.
    float shown = step(drop.w, amount);
    vec3 v = vec3(wind.x, -fall * (0.85 + 0.3 * drop.w), wind.y);
    vec3 p = drop.xyz * box + v * arkTime;
    // Wrapped into the box round the camera: an endless rain that follows it.
    vec3 local = mod(p - centre + box * 0.5, box) - box * 0.5;
    vec3 head = centre + local;
    vec3 tail = head - normalize(v) * streak * (0.7 + 0.6 * drop.w);
    vec4 a = projectionMatrix * viewMatrix * vec4(head, 1.0);
    vec4 b = projectionMatrix * viewMatrix * vec4(tail, 1.0);
    vec4 here = mix(a, b, position.y);
    vec2 dir = normalize((b.xy / max(b.w, 0.001) - a.xy / max(a.w, 0.001)) * resolution + vec2(1e-5, 0.0));
    // pixelWidth device pixels across, whatever the distance (NDC spans 2 for the whole buffer).
    vec2 side = vec2(-dir.y, dir.x) * 2.0 * pixelWidth / resolution * here.w;
    here.xy += side * position.x;
    gl_Position = here;
    // (Never cut by the near plane, which stands metres out from a whole view: the rain is round the camera.)
    gl_Position.z = max(gl_Position.z, -gl_Position.w * 0.999);
    float d = length(local);
    // Faint right at the lens and toward the box's edge, so the box never shows.
    vAlpha = shown * smoothstep(0.6, 2.2, d) * (1.0 - smoothstep(box.x * 0.32, box.x * 0.5, length(local.xz))) * (1.0 - smoothstep(box.y * 0.3, box.y * 0.5, abs(local.y)));
    vAlong = position.y;
}`;

const RAIN_FRAGMENT = `
uniform vec3 tint;
uniform float opacity;
uniform float daylight;
varying float vAlpha;
varying float vAlong;
void main() {
    float a = vAlpha * opacity * (1.0 - vAlong * 0.75);
    if (a < 0.004) discard;
    gl_FragColor = vec4(tint * mix(0.3, 1.0, daylight), a);
    #include <colorspace_fragment>
}`;

const RING_VERTEX = `
attribute vec4 drop;
uniform float arkTime;
uniform vec2 centre;
uniform float boxSize;
uniform float seaLevel;
uniform float amount;
uniform sampler2D waterMask;
uniform vec2 maskOrigin;
varying vec2 vUv;
varying float vAge;
varying float vShown;
void main() {
    // Each ring repeats on its own beat; where it lands moves with each beat (a pure function of the time).
    float period = 0.55 + drop.z * 0.6;
    float beat = floor(arkTime / period + drop.w * 7.0);
    float age = fract(arkTime / period + drop.w * 7.0);
    vec2 jitter = fract(vec2(sin(beat * 12.9898 + drop.x * 78.233), sin(beat * 39.346 + drop.y * 11.135)) * 43758.5453);
    vec2 p = (fract(drop.xy + jitter * 0.37) - 0.5) * boxSize;
    vec2 world = centre + mod(p - centre + boxSize * 0.5, boxSize) - boxSize * 0.5;
    float size = 0.22 + 0.34 * drop.z;
    // (The owner, 2026-12-01: "rain that falls on grass ripples as if it's the surface": the water under each drop, from
    // the mask the CPU builds round the box: r 1 where water lies over the ground, g that water's own level, so a ring
    // never lands on a bank or the grass beside a pond, and sits on a river or pond at its own height.)
    vec2 muv = (world - maskOrigin) / boxSize + 0.5;
    vec2 mask = texture2D(waterMask, clamp(muv, 0.0, 1.0)).rg;
    float wet = step(0.5, mask.r) * step(0.0, muv.x) * step(muv.x, 1.0) * step(0.0, muv.y) * step(muv.y, 1.0);
    vec3 at = vec3(world.x + position.x * size, mix(seaLevel, mask.g, wet) + 0.012, world.y + position.y * size);
    gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);
    vUv = position.xy;
    vAge = age;
    vShown = wet * step(drop.w, amount) * (1.0 - smoothstep(boxSize * 0.3, boxSize * 0.5, length(world - centre)));
}`;

const RING_FRAGMENT = `
uniform float daylight;
uniform float opacity;
varying vec2 vUv;
varying float vAge;
varying float vShown;
void main() {
    float r = length(vUv) * 2.0;
    float edge = vAge;
    // A drop's hit (the owner, 2026-11-30: rain "should be hitting and splashing off the surface"): a bright splash spot
    // at first, then two rings spreading out behind it.
    float ring = (1.0 - smoothstep(0.0, 0.16, abs(r - edge))) * (1.0 - vAge) * (1.0 - vAge);
    ring += 0.6 * (1.0 - smoothstep(0.0, 0.14, abs(r - edge * 0.55))) * (1.0 - vAge) * (1.0 - vAge);
    ring += 1.4 * (1.0 - smoothstep(0.0, 0.12, r)) * (1.0 - smoothstep(0.0, 0.18, vAge));
    float a = ring * vShown * opacity;
    if (a < 0.004) discard;
    gl_FragColor = vec4(vec3(0.86, 0.92, 0.96) * mix(0.35, 1.0, daylight), a);
    #include <colorspace_fragment>
}`;

const LEAF_VERTEX = `
attribute vec4 drop;
uniform float arkTime;
uniform vec3 box;
uniform vec3 centre;
uniform vec2 wind;
uniform float amount;
varying float vAlpha;
varying vec3 vTint;
varying vec2 vUv;
void main() {
    vec3 v = vec3(wind.x, 0.0, wind.y) * (0.7 + 0.6 * drop.w);
    float t = arkTime + drop.w * 40.0;
    // Gusting along, fluttering up and down.
    vec3 p = drop.xyz * box + v * t + vec3(sin(t * 1.7 + drop.x * 9.0), sin(t * 2.3 + drop.y * 7.0) * 0.6, cos(t * 1.3 + drop.z * 5.0)) * 0.6;
    vec3 local = mod(p - centre + box * 0.5, box) - box * 0.5;
    local.y = local.y * 0.5 + box.y * 0.1;
    vec3 world = centre + local;
    float spin = t * (2.0 + drop.w * 4.0);
    vec2 q = position.xy * (0.05 + drop.z * 0.05);
    q = vec2(q.x * cos(spin) - q.y * sin(spin), (q.x * sin(spin) + q.y * cos(spin)) * abs(cos(spin * 0.7)));
    vec4 view = viewMatrix * vec4(world, 1.0);
    view.xy += q;
    gl_Position = projectionMatrix * view;
    vAlpha = step(drop.w, amount) * (1.0 - smoothstep(box.x * 0.32, box.x * 0.5, length(local.xz))) * smoothstep(1.0, 3.0, -view.z);
    vTint = mix(vec3(0.33, 0.42, 0.18), vec3(0.55, 0.38, 0.17), drop.y);
    vUv = position.xy;
}`;

const LEAF_FRAGMENT = `
uniform float daylight;
varying float vAlpha;
varying vec3 vTint;
varying vec2 vUv;
void main() {
    float leaf = 1.0 - smoothstep(0.35, 0.5, length(vUv * vec2(1.0, 1.8)));
    float a = leaf * vAlpha;
    if (a < 0.05) discard;
    gl_FragColor = vec4(vTint * mix(0.3, 1.0, daylight), a);
    #include <colorspace_fragment>
}`;

function instanced(base: PlaneGeometry | InstancedBufferGeometry, count: number, salt: number): InstancedBufferGeometry {
    const geometry = new InstancedBufferGeometry();
    geometry.index = base.index;
    geometry.setAttribute("position", base.getAttribute("position"));
    geometry.setAttribute("drop", new InstancedBufferAttribute(seeds(count, salt), 4));
    geometry.instanceCount = count;
    return geometry;
}

export class WeatherFx {
    readonly root = new Group();
    private readonly rain: Mesh;
    private readonly rings: Mesh;
    private readonly maskData = new Float32Array(MASK_CELLS * MASK_CELLS * 2);
    private readonly mask = (() => {
        const t = new DataTexture(this.maskData, MASK_CELLS, MASK_CELLS, RGFormat, FloatType);
        t.magFilter = NearestFilter;
        t.minFilter = NearestFilter;
        t.needsUpdate = true;
        return t;
    })();
    private maskAt = {x: 1e9, z: 1e9, sea: NaN, built: -1};
    /** The mask's cells for its centre: the ground's height and the cell's own water level (NaN: the sea's), `buildMask`. */
    private readonly maskCells = {water: null as ReturnType<typeof islandWaterNow>, x: Number.NaN, z: Number.NaN, ground: undefined as WeatherFxInput["groundAt"] | undefined, own: new Float64Array(MASK_CELLS * MASK_CELLS), height: new Float64Array(MASK_CELLS * MASK_CELLS)};
    private readonly leaves: Mesh;
    private readonly rainMaterial: ShaderMaterial;
    private readonly ringMaterial: ShaderMaterial;
    private readonly leafMaterial: ShaderMaterial;
    private readonly fogNear: number;
    private readonly fogFar: number;
    private readonly baseExposure: number;
    private tier: QualityTier;
    private lite = false;
    private reducedMotion = false;
    private readonly grey = new Color("#8f969c");
    private readonly fogColour = new Color();
    private readonly dustColour = new Color();
    private readonly smokeColour = new Color();
    /** This frame's rain, haze and flash (for stats and tests). */
    readonly now = {rain: 0, haze: 0, flash: 0, drops: 0};

    constructor(tier: QualityTier, fog: Fog, renderer: WebGLRenderer) {
        this.tier = tier;
        this.fogNear = fog.near;
        this.fogFar = fog.far;
        this.baseExposure = renderer.toneMappingExposure;
        // A streak: a quad from its head (y 0) to its tail (y 1), widened across in pixels.
        const streak = new PlaneGeometry(1, 1);
        streak.translate(0, 0.5, 0);
        this.rainMaterial = gpuPort("calls:rain", keepFrameAlpha(new ShaderMaterial({
            vertexShader: RAIN_VERTEX,
            fragmentShader: RAIN_FRAGMENT,
            uniforms: {
                arkTime: ARK_TIME,
                daylight: ARK_DAYLIGHT,
                box: {value: RAIN_BOX.clone()},
                centre: {value: new Vector3()},
                wind: {value: new Vector2()},
                fall: {value: 9},
                streak: {value: 0.55},
                amount: {value: 0},
                resolution: {value: new Vector2(800, 600)},
                pixelWidth: {value: 1.6},
                tint: {value: new Color("#c9d4dc")},
                opacity: {value: 0.5}
            },
            transparent: true,
            depthWrite: false,
            side: DoubleSide
        })));
        this.rain = new Mesh(instanced(streak, TIER_DROPS.high, 11), this.rainMaterial);
        this.rain.frustumCulled = false;
        this.rain.renderOrder = 6;
        const ring = new PlaneGeometry(1, 1);
        this.ringMaterial = gpuPort("calls:rain-ripples", keepFrameAlpha(new ShaderMaterial({
            vertexShader: RING_VERTEX,
            fragmentShader: RING_FRAGMENT,
            uniforms: {arkTime: ARK_TIME, daylight: ARK_DAYLIGHT, centre: {value: new Vector2()}, boxSize: {value: RING_BOX}, seaLevel: {value: 0}, amount: {value: 0}, opacity: {value: 0.55}, waterMask: {value: this.mask}, maskOrigin: {value: new Vector2(1e9, 1e9)}},
            transparent: true,
            depthWrite: false,
            side: DoubleSide
        }), true));
        // Flat on the water: the quad's x and y are the world's x and z.
        this.rings = new Mesh(instanced(ring, TIER_RINGS.high, 23), this.ringMaterial);
        this.rings.frustumCulled = false;
        // (After the water's surfaces (2): drawn in the same pass, the water was laid over them.)
        this.rings.renderOrder = 3;
        const leaf = new PlaneGeometry(1, 1);
        this.leafMaterial = gpuPort("calls:wind-leaves", keepFrameAlpha(new ShaderMaterial({
            vertexShader: LEAF_VERTEX,
            fragmentShader: LEAF_FRAGMENT,
            uniforms: {arkTime: ARK_TIME, daylight: ARK_DAYLIGHT, box: {value: LEAF_BOX.clone()}, centre: {value: new Vector3()}, wind: {value: new Vector2()}, amount: {value: 0}},
            transparent: true,
            depthWrite: false,
            side: DoubleSide
        })));
        this.leaves = new Mesh(instanced(leaf, TIER_LEAVES.high, 37), this.leafMaterial);
        this.leaves.frustumCulled = false;
        this.root.add(this.rain, this.rings, this.leaves);
        this.setTier(tier, false);
    }

    setTier(tier: QualityTier, lite: boolean) {
        this.tier = tier;
        this.lite = lite;
        (this.rain.geometry as InstancedBufferGeometry).instanceCount = Math.round(TIER_DROPS[tier] * (lite ? 0.6 : 1));
        (this.rings.geometry as InstancedBufferGeometry).instanceCount = Math.round(TIER_RINGS[tier] * (lite ? 0.6 : 1));
        (this.leaves.geometry as InstancedBufferGeometry).instanceCount = lite ? 0 : TIER_LEAVES[tier];
    }

    setReducedMotion(reduced: boolean) {
        this.reducedMotion = reduced;
    }

    /** Every frame: the weather now, the camera, what it looks at, the fog to draw in, the renderer's exposure for a flash. */
    update(input: WeatherFxInput, camera: PerspectiveCamera, target: Vector3, fog: Fog | null, horizon: Color, renderer: WebGLRenderer, width: number, height: number) {
        const rain = Math.min(Math.max(input.rain, 0), 1);
        const wind = Math.min(Math.max(input.wind, 0), 1);
        const dirX = Math.cos(input.windDirection);
        const dirZ = Math.sin(input.windDirection);
        // Rain: on while it rains, in the air (not seen from under the water), and not with reduced motion.
        const showRain = rain > 0.02 && !input.underwater && !this.reducedMotion;
        this.rain.visible = showRain;
        if (showRain) {
            const u = this.rainMaterial.uniforms;
            (u.centre.value as Vector3).copy(camera.position);
            const push = 1.5 + 7 * wind;
            (u.wind.value as Vector2).set(dirX * push, dirZ * push);
            u.amount.value = 0.12 + 0.88 * rain;
            u.fall.value = 8 + 3 * rain;
            u.streak.value = 0.5 + 0.6 * rain;
            u.opacity.value = 0.38 + 0.34 * rain;
            // In the drawing buffer's pixels: about 1.5 CSS pixels wide on any screen, so the streaks read on a phone too.
            const ratio = renderer.getPixelRatio();
            (u.resolution.value as Vector2).set(Math.max(width * ratio, 1), Math.max(height * ratio, 1));
            u.pixelWidth.value = 1.5 * ratio;
        }
        // Rings where it hits the water, round what the camera looks at (and under the camera when close).
        const showRings = rain > 0.05 && !input.underwater && !this.reducedMotion;
        this.rings.visible = showRings;
        if (showRings) {
            const u = this.ringMaterial.uniforms;
            const close = camera.position.distanceTo(target) < 40;
            (u.centre.value as Vector2).set(close ? (target.x + camera.position.x) / 2 : target.x, close ? (target.z + camera.position.z) / 2 : target.z);
            // (On the water the camera looks at: the sea's, or a lake's, the river's or a town pond's own surface; the owner,
            // 2026-11-30: rain fell on a pond without a mark on it, the rings were all at the sea's level under the ground.)
            const centre = u.centre.value as Vector2;
            u.seaLevel.value = waterLevelAt(centre.x, centre.y, input.seaLevel);
            this.buildMask(centre.x, centre.y, input);
            u.amount.value = 0.1 + 0.9 * rain;
            u.opacity.value = 0.55 + 0.4 * rain;
        }
        // Leaves on a strong wind (never at the low tier or in the lighter view).
        // (Only near the ground: leaves round a camera high over the island would be in the sky.)
        const showLeaves = wind > 0.5 && !input.underwater && !this.reducedMotion && !this.lite && this.tier !== "low" && camera.position.y - target.y < 24;
        this.leaves.visible = showLeaves;
        if (showLeaves) {
            const u = this.leafMaterial.uniforms;
            (u.centre.value as Vector3).copy(camera.position);
            const push = 2 + 9 * wind;
            (u.wind.value as Vector2).set(dirX * push, dirZ * push);
            u.amount.value = Math.min((wind - 0.5) * 1.6, 1);
        }
        // Haze: fog, and rain thickening the air; greyer as it closes in. (The underwater fog is the scene's own.)
        const haze = Math.min(Math.max(Math.max(input.fog, 0.55 * rain + 0.35 * input.storm), 0), 1);
        if (fog && !input.underwater) {
            // Steep at first: even a shower greys the middle distance.
            const thick = Math.sqrt(haze);
            // The weather closes the fog in (to 8 and 170 m at its thickest), but never past what still shows the ground
            // looked at as a shape in the haze: half to three quarters of the way to the fog's colour there, by how
            // thick it is. The distances were set for a world seen from 260 m; from the two islands' whole views (560
            // to 900 m) heavy rain hid the far island and a storm or a fog left a blank grey picture, about 40 minutes
            // a day. (Read back through the fog itself: the edge haze, `streaming/haze.ts`, moves what is set here.)
            const reach = camera.position.distanceTo(target);
            const most = 0.5 + 0.25 * haze;
            if (this.closeFog(fog, thick, reach) > most) {
                let clear = 0;
                let closed = thick;
                for (let i = 0; i < 7; i++) {
                    const mid = (clear + closed) / 2;
                    if (this.closeFog(fog, mid, reach) > most) closed = mid;
                    else clear = mid;
                }
                this.closeFog(fog, clear, reach);
            }
            // (The weather's grey by the hour's light: at night a day-bright grey fog stood lighter than the land.)
            this.fogColour.copy(this.grey).multiplyScalar(Math.min(Math.max(ARK_DAYLIGHT.value, 0.2), 1));
            this.fogColour.lerpColors(horizon, this.fogColour, 0.45 * haze);
            fog.color.copy(this.fogColour);
            // The environment layer: dust over dry ground (drought), a warm haze, never so thick the ground looked at is lost.
            const dustOnly = Math.min(Math.max(input.dust ?? 0, 0), 1);
            const smoke = Math.min(Math.max(input.smoke ?? 0, 0), 1);
            const dust = Math.max(dustOnly, smoke);
            if (dust > 0.001) {
                const near = fog.near;
                const far = fog.far;
                for (let k = 1; k >= 0; k -= 0.25) {
                    fog.near = near * (1 - 0.85 * dust * k);
                    fog.far = far * (1 - 0.8 * dust * k);
                    if ((reach - fog.near) / Math.max(fog.far - fog.near, 1) <= 0.4 || k <= 0) break;
                }
                this.dustColour.setRGB(0.8, 0.64, 0.42).multiplyScalar(Math.min(Math.max(ARK_DAYLIGHT.value, 0.2), 1));
                // (A fire's smoke: grey-brown, darker; mixed with any dust by how much of each.)
                if (smoke > 0.001) this.dustColour.lerp(this.smokeColour.setRGB(0.4, 0.36, 0.33).multiplyScalar(Math.min(Math.max(ARK_DAYLIGHT.value, 0.15), 1)), smoke / (smoke + dustOnly));
                fog.color.lerp(this.dustColour, 0.55 * dust);
            }
        }
        // Lightning (no flash with reduced motion): the cloud lit where it struck (LOOK brief 3: `ARK_LIGHTNING`, at the
        // thunder's bearing, the cloud base 2 km up: a far flash low on the horizon, a near one high and wide), and the
        // whole picture flashes, a far one much less.
        // (Development: `__arkFlash` holds one flash for a still.)
        const held = process.env.NODE_ENV !== "production" ? (globalThis as {__arkFlash?: {strength: number; bearing: number; distanceKm: number}}).__arkFlash : undefined;
        const flash = this.reducedMotion ? 0 : Math.min(Math.max(held?.strength ?? input.lightning, 0), 1);
        const place = held ?? input.lightningPlace ?? null;
        const near = place ? Math.min(Math.max(1.8 / place.distanceKm, 0.2), 1) : 1;
        if (flash > 0 && !input.underwater) {
            const km = place?.distanceKm ?? 1;
            const up = Math.atan2(2, km);
            const bearing = place?.bearing ?? 0;
            ARK_LIGHTNING.value.set(Math.sin(bearing) * Math.cos(up), Math.sin(up), Math.cos(bearing) * Math.cos(up), flash);
        } else ARK_LIGHTNING.value.w = 0;
        // Under rain the day is duller (the sun's own dimming is the lighting's, by the cloud); a flash lights it all.
        const dull = Math.min(0.32 * rain + 0.12 * input.storm, 0.38);
        renderer.toneMappingExposure = this.baseExposure * (1 - dull) * (1 + 1.6 * flash * (0.3 + 0.7 * near));
        this.now.rain = showRain ? rain : 0;
        this.now.haze = haze;
        this.now.flash = flash;
        this.now.drops = showRain ? Math.round((this.rain.geometry as InstancedBufferGeometry).instanceCount * (0.12 + 0.88 * rain)) : 0;
    }

    /** The fog closed in by `t` (0 the clear weather's, 1 the thickest: 8 to 170 m); returns how veiled a point `reach` m off then is, 0–1. */
    private closeFog(fog: Fog, t: number, reach: number): number {
        fog.near = this.fogNear + (8 - this.fogNear) * t;
        fog.far = this.fogFar + (170 - this.fogFar) * t;
        return (reach - fog.near) / Math.max(fog.far - fog.near, 1);
    }

    /**
     * The water under the ring box (rebuilt when its centre has moved a metre or the sea's level changed, at most four
     * times a second): r 1 where the water's surface is 3 cm or more over the drawn ground, g that surface's height.
     */
    private buildMask(cx: number, cz: number, input: WeatherFxInput) {
        const was = this.maskAt;
        const now = performance.now();
        const moved = Math.hypot(cx - was.x, cz - was.z);
        if (moved < 1 && was.sea === input.seaLevel) return;
        if (now - was.built < 250 && moved < RING_BOX * 0.25) return;
        const ground = input.groundAt;
        const cell = RING_BOX / MASK_CELLS;
        const x0 = cx - RING_BOX / 2 + cell / 2;
        const z0 = cz - RING_BOX / 2 + cell / 2;
        // PERF 12-05 (mid phone, a storm: a ~55 ms task every 2 s): each cell's ground and own water (a lake's, the river's,
        // a pond's; NaN: the sea's) kept for this centre, so the tide's steps (the sea's level alone) sample nothing again.
        const cells = this.maskCells;
        // (And again when an island's water comes or goes, `setIslandWater`: the town's ground comes and goes with it.)
        const water = islandWaterNow();
        const fresh = cells.x !== cx || cells.z !== cz || cells.ground !== ground || cells.water !== water;
        if (fresh) {
            cells.water = water;
            cells.x = cx;
            cells.z = cz;
            cells.ground = ground;
        }
        for (let j = 0; j < MASK_CELLS; j++) {
            for (let i = 0; i < MASK_CELLS; i++) {
                const c = j * MASK_CELLS + i;
                if (fresh) {
                    const x = x0 + i * cell;
                    const z = z0 + j * cell;
                    cells.own[c] = waterLevelAt(x, z, Number.NaN);
                    cells.height[c] = ground ? ground(x, z) : Number.NaN;
                }
                // (`waterLevelAt(x, z, sea)`: the cell's own water, else the sea's.)
                const own = cells.own[c];
                const level = Number.isNaN(own) ? input.seaLevel : own;
                const wet = ground ? level - cells.height[c] >= 0.03 : true;
                const k = c * 2;
                this.maskData[k] = wet ? 1 : 0;
                this.maskData[k + 1] = level;
            }
        }
        this.mask.needsUpdate = true;
        ((this.ringMaterial.uniforms.maskOrigin.value) as Vector2).set(cx, cz);
        this.maskAt = {x: cx, z: cz, sea: input.seaLevel, built: now};
    }

    dispose() {
        this.mask.dispose();
        for (const mesh of [this.rain, this.rings, this.leaves]) {
            mesh.geometry.dispose();
            (mesh.material as ShaderMaterial).dispose();
        }
    }
}
