/**
 * What sits on the ground under the animals: a soft contact shadow under
 * each one, and rings — the viewer's own animals ("My animals"), the
 * selected one, and the ripple an animal makes when it comes aboard. One
 * draw call each.
 */

import {gpuPort} from "@/ark-scene/gpu/ports";
import {ARK_DAYLIGHT, ARK_TIME, MARKER_LIGHT_GLSL} from "@/ark-scene/glsl";
import {
    CanvasTexture,
    Color,
    DynamicDrawUsage,
    InstancedBufferAttribute,
    InstancedMesh,
    Matrix4,
    MeshBasicMaterial,
    PlaneGeometry,
    RingGeometry,
    ShaderMaterial,
    UniformsLib,
    UniformsUtils,
    Vector3
} from "three";

function radialTexture(stops: Array<[number, number]> = [[0, 1], [0.45, 0.65], [1, 0]]): CanvasTexture {
    const canvas = document.createElement("canvas");
    canvas.width = 64;
    canvas.height = 64;
    const context = canvas.getContext("2d") as CanvasRenderingContext2D;
    const gradient = context.createRadialGradient(32, 32, 0, 32, 32, 32);
    for (const [at, alpha] of stops) gradient.addColorStop(at, `rgba(255,255,255,${alpha})`);
    context.fillStyle = gradient;
    context.fillRect(0, 0, 64, 64);
    return new CanvasTexture(canvas);
}

/**
 * `nx, ny, nz`: the surface's normal where the animal touches it (the animal-look
 * pass): the shadow lies on the slope, or on the wall, leaf or stone a small
 * animal clings to, instead of flat on the ground below.
 */
export type Shadow = {
    x: number;
    y: number;
    z: number;
    width: number;
    length: number;
    yaw: number;
    strength: number;
    nx?: number;
    ny?: number;
    nz?: number;
    /** On a surface: the way the animal heads along it (its length lies that way; `yaw` means nothing on a wall). */
    tx?: number;
    ty?: number;
    tz?: number;
    /** SHADOWS lane: a foot's or a lying belly's contact darkening, drawn where the sun's map draws the body too. */
    contact?: boolean;
    /** SHADOWS lane: round 1's far streaks and foot spots, made and drawn only for a development before still (`retired`). */
    retired?: boolean;
};

/**
 * The contact shadows still drawn: a contact's (`contact`), and an oval only under `keepUnder` (m) long (0 since round 2:
 * every animal's shadow is its posed body, `planar-shadows.ts`); round 1's marks only if `retired` (a before still).
 */
export function shadowsKept(all: Shadow[], keepUnder: number, retired = false): Shadow[] {
    if (keepUnder === Infinity && retired) return all;
    return all.filter((shadow) => (shadow.retired ? retired : shadow.contact || Math.max(shadow.width, shadow.length) < keepUnder));
}

/** A model's measured contacts at its base (`grounding/base.ts` ModelBase, model units). */
type Contacts = {footprint: {x0: number; x1: number; z0: number; z1: number}; clear: boolean; plan: string | null};

/**
 * SHADOWS lane (the owner, 2026-12-01: contact darkening "only where the body touches: small, tight, per foot ... never
 * a disc or oval, and subtle"): where a standing animal's feet are, from its own measured footprint (its contacts at
 * its base, `model-base.json`): a four-footed one's four corners, a bird's two feet across its middle; each spot a bit
 * wider than the foot (the darkening round a hoof), in the model's frame (x across, z along), metres. None for a body
 * that rests on its belly (a snake, a fish, a slug) or has no clear support, nor for one walking (its feet swing; the
 * sun's map grounds them).
 */
export function footContacts(base: Contacts | null, scale: number): {x: number; z: number; size: number}[] {
    if (!base || !base.clear) return [];
    const {x0, x1, z0, z1} = base.footprint;
    const across = (x1 - x0) * scale;
    const along = (z1 - z0) * scale;
    if (!(across > 0 && along > 0)) return [];
    if (base.plan === "mammal" || base.plan === "reptile" || base.plan === "turtle") {
        const size = Math.min(Math.max(Math.min(across, along) * 0.45, 0.012), 0.6);
        const inX = Math.min(size * 0.35, across / 4);
        const inZ = Math.min(size * 0.35, along / 4);
        const xs = [x0 * scale + inX, x1 * scale - inX];
        const zs = [z0 * scale + inZ, z1 * scale - inZ];
        return xs.flatMap((x) => zs.map((z) => ({x, z, size})));
    }
    if (base.plan === "bird") {
        const size = Math.min(Math.max(across * 0.4, 0.01), 0.3);
        const z = ((z0 + z1) / 2) * scale;
        return [{x: x0 * scale + size * 0.3, z, size}, {x: x1 * scale - size * 0.3, z, size}];
    }
    return [];
}

export class ContactShadows {
    readonly mesh: InstancedMesh;
    private readonly texture = radialTexture();
    /** The animal-look pass's: a dark core where the body meets the ground (its contact), fading wide and soft. */
    private readonly contactTexture = radialTexture([[0, 1], [0.22, 0.92], [0.5, 0.42], [0.78, 0.12], [1, 0]]);
    private readonly material: MeshBasicMaterial;
    private capacity = 0;
    private readonly matrix = new Matrix4();
    private readonly rotation = new Matrix4();
    private readonly up = new Vector3();
    private readonly along = new Vector3();
    private readonly across = new Vector3();

    constructor() {
        this.material = new MeshBasicMaterial({color: 0x1d1a12, alphaMap: this.texture, transparent: true, opacity: 0.22, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2});
        const geometry = new PlaneGeometry(1, 1);
        geometry.rotateX(-Math.PI / 2);
        this.mesh = new InstancedMesh(geometry, this.material, 1);
        this.mesh.frustumCulled = false;
        this.mesh.renderOrder = 1;
        // (Development stills: the owner of the mesh, and the frame's whole list before `keepUnder`, for a before/after.)
        this.mesh.userData.arkShadows = this;
        this.grow(64);
    }

    private grow(capacity: number) {
        this.capacity = capacity;
        const matrices = new InstancedBufferAttribute(new Float32Array(capacity * 16), 16);
        matrices.setUsage(DynamicDrawUsage);
        this.mesh.instanceMatrix = matrices;
    }

    /** Softer where the sun casts real shadows too; the only grounding where it doesn't. */
    setStrength(opacity: number) {
        this.material.opacity = opacity;
    }

    /** The animal-look pass's contact shadow (a dark core), or the plain soft blob. */
    setContact(on: boolean) {
        const map = on ? this.contactTexture : this.texture;
        if (this.material.alphaMap !== map) {
            this.material.alphaMap = map;
            this.material.needsUpdate = true;
        }
    }

    /**
     * SHADOWS lane (the owner, 2026-12-01: "they still look like fucking ovals"): where the sun's shadow map is drawn, an
     * animal's shadow is its own posed body in it (`animalDepthMaterial`), and the oval under it is not drawn at all; only
     * what is smaller than this (m, its footprint's longer side: a beetle, a frog, a fly, under a few of the map's texels)
     * keeps one, sized to it. Infinity (no shadow map, the low tier): every animal keeps its contact shadow as before.
     * Round 2 (the owner again, the same night: "still looking like fucking ovals wtf"): 0 on every tier; an animal's
     * shadow where the map does not draw it is its posed body flattened on its ground (`planar-shadows.ts`). (The old
     * values only for a development before still.)
     */
    keepUnder = 0;

    /** Round 1's far streaks and foot spots (`Shadow.retired`): made and drawn only while a development before still asks. */
    retired = false;

    /** The last frame's list as it was handed in (development before/after stills). */
    last: Shadow[] = [];

    set(all: Shadow[]) {
        this.last = all;
        const shadows = shadowsKept(all, this.keepUnder, this.retired);
        if (shadows.length > this.capacity) this.grow(Math.max(shadows.length, this.capacity * 2));
        shadows.forEach((shadow, i) => {
            const width = shadow.width * shadow.strength;
            const length = shadow.length * shadow.strength;
            if (shadow.ny !== undefined && shadow.nx !== undefined && shadow.nz !== undefined) {
                // On its surface: the quad's up is the surface's normal, its length along the animal's heading in that plane.
                this.up.set(shadow.nx, shadow.ny, shadow.nz).normalize();
                if (shadow.tx !== undefined && shadow.ty !== undefined && shadow.tz !== undefined) this.along.set(shadow.tx, shadow.ty, shadow.tz);
                else this.along.set(Math.sin(shadow.yaw), 0, Math.cos(shadow.yaw));
                this.along.addScaledVector(this.up, -this.along.dot(this.up));
                if (this.along.lengthSq() < 1e-6) this.along.set(0, 0, 1).addScaledVector(this.up, -this.up.z);
                this.along.normalize();
                this.across.crossVectors(this.up, this.along);
                this.matrix.makeBasis(this.across.multiplyScalar(width), this.up, this.along.multiplyScalar(length));
                // Off the surface by a little of the animal's own size (the polygon offset does the rest): a fixed lift
                // floats a small one's shadow beside it on a wall seen from the side.
                const lift = Math.min(0.05, Math.max(0.0015, 0.06 * Math.min(width, length)));
                this.matrix.setPosition(shadow.x + this.up.x * lift, shadow.y + this.up.y * lift, shadow.z + this.up.z * lift);
            } else {
                this.matrix.makeScale(width, 1, length);
                this.rotation.makeRotationY(shadow.yaw);
                this.matrix.premultiply(this.rotation).setPosition(shadow.x, shadow.y + 0.05, shadow.z);
            }
            this.mesh.setMatrixAt(i, this.matrix);
        });
        this.mesh.count = shadows.length;
        this.mesh.instanceMatrix.needsUpdate = true;
        this.mesh.visible = shadows.length > 0;
    }

    dispose() {
        this.mesh.geometry.dispose();
        this.material.dispose();
        this.texture.dispose();
        this.contactTexture.dispose();
        this.mesh.dispose();
    }
}

export type Ring = {x: number; y: number; z: number; radius: number; color: Color; alpha: number};

export class GroundRings {
    readonly mesh: InstancedMesh;
    private readonly material: ShaderMaterial;
    private capacity = 0;
    private alphaAttribute!: InstancedBufferAttribute;
    private colorAttribute!: InstancedBufferAttribute;
    private readonly matrix = new Matrix4();

    constructor() {
        this.material = gpuPort("calls:selection-rings", new ShaderMaterial({
            vertexShader: `
#include <common>
#include <fog_pars_vertex>
attribute vec3 ringColor;
attribute float ringAlpha;
varying vec3 vColor;
varying float vAlpha;
varying float vR;
void main() {
    vColor = ringColor;
    vAlpha = ringAlpha;
    vR = length(position.xz);
    vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
}`,
            fragmentShader: `
#include <common>
#include <fog_pars_fragment>
varying vec3 vColor;
varying float vAlpha;
varying float vR;
uniform float arkTime;
void main() {
    // A thin bright line at 0.86 with a soft glow either side, breathing slowly.
    float line = 1.0 - smoothstep(0.0, 0.035, abs(vR - 0.86));
    float glow = 1.0 - smoothstep(0.0, 0.14, abs(vR - 0.86));
    float pulse = 0.82 + 0.18 * sin(arkTime * 2.2);
    float a = (line * 0.9 + glow * 0.35) * vAlpha * pulse;
    gl_FragColor = vec4(vColor * (1.0 + line * 0.6), a);
    #include <colorspace_fragment>
    #include <fog_fragment>
}`,
            uniforms: {...UniformsUtils.merge([UniformsLib.fog]), arkTime: ARK_TIME},
            transparent: true,
            depthWrite: false,
            fog: true,
            polygonOffset: true,
            polygonOffsetFactor: -4,
            polygonOffsetUnits: -4
        }));
        const geometry = new RingGeometry(0.7, 1, 72, 1);
        geometry.rotateX(-Math.PI / 2);
        this.mesh = new InstancedMesh(geometry, this.material, 1);
        this.mesh.frustumCulled = false;
        this.mesh.renderOrder = 3;
        this.grow(32);
    }

    private grow(capacity: number) {
        this.capacity = capacity;
        const geometry = this.mesh.geometry;
        this.alphaAttribute = new InstancedBufferAttribute(new Float32Array(capacity), 1);
        this.colorAttribute = new InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
        this.alphaAttribute.setUsage(DynamicDrawUsage);
        this.colorAttribute.setUsage(DynamicDrawUsage);
        geometry.setAttribute("ringAlpha", this.alphaAttribute);
        geometry.setAttribute("ringColor", this.colorAttribute);
        const matrices = new InstancedBufferAttribute(new Float32Array(capacity * 16), 16);
        matrices.setUsage(DynamicDrawUsage);
        this.mesh.instanceMatrix = matrices;
    }

    set(rings: Ring[]) {
        if (rings.length > this.capacity) this.grow(Math.max(rings.length, this.capacity * 2));
        rings.forEach((ring, i) => {
            this.matrix.makeScale(ring.radius, 1, ring.radius).setPosition(ring.x, ring.y + 0.08, ring.z);
            this.mesh.setMatrixAt(i, this.matrix);
            this.alphaAttribute.setX(i, ring.alpha);
            this.colorAttribute.setXYZ(i, ring.color.r, ring.color.g, ring.color.b);
        });
        this.mesh.count = rings.length;
        this.mesh.instanceMatrix.needsUpdate = true;
        this.alphaAttribute.needsUpdate = true;
        this.colorAttribute.needsUpdate = true;
        this.mesh.visible = rings.length > 0;
    }

    dispose() {
        this.mesh.geometry.dispose();
        this.material.dispose();
        this.mesh.dispose();
    }
}

/** A soft dot over an animal too small to find on its own: `pixels` across on screen, whatever the distance. */
export type FindDot = {x: number; y: number; z: number; pixels: number; alpha: number};

/**
 * The markers for the smallest animals (at the size floor, or a few pixels
 * across from far): a soft warm dot with a faint dark rim, so it reads on
 * sand and snow as on grass. Sized in screen pixels; one draw call.
 */
export class FindDots {
    readonly mesh: InstancedMesh;
    private readonly material: ShaderMaterial;
    private capacity = 0;
    private sizeAttribute!: InstancedBufferAttribute;
    private readonly matrix = new Matrix4();

    constructor() {
        // Lit by the hour (`glsl.ts` MARKER_LIGHT_GLSL: day-bright cream dots were the brightest things in a night
        // picture), toned as the lit world is on every tier (on the low tier, drawn straight to the screen, they
        // skipped the tone curve), and hazed by the fog as the ground under them is (they hung bright in a fog).
        this.material = gpuPort("calls:find-dots", new ShaderMaterial({
            vertexShader: `
#include <common>
#include <fog_pars_vertex>
attribute vec2 dotState;
uniform float worldPerPixel;
varying vec2 vUv;
varying float vAlpha;
void main() {
    vUv = uv;
    vAlpha = dotState.y;
    vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
    mvPosition.xy += position.xy * dotState.x * worldPerPixel * -mvPosition.z;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
}`,
            fragmentShader: `
#include <common>
#include <fog_pars_fragment>
varying vec2 vUv;
varying float vAlpha;
uniform float arkTime;
uniform float daylight;
${MARKER_LIGHT_GLSL}
void main() {
    float r = length(vUv - 0.5) * 2.0;
    float core = 1.0 - smoothstep(0.38, 0.62, r);
    float rim = (1.0 - smoothstep(0.62, 1.0, r)) * (1.0 - core);
    float breathe = 0.85 + 0.15 * sin(arkTime * 1.8);
    // (The core a third over white before the tone curve, the rim a little heavier: under the curve a plain cream
    // core was within a tenth of sunlit sand, grass and snow, and the dot was lost by day.)
    vec3 colour = mix(vec3(0.16, 0.13, 0.08), vec3(1.34, 1.29, 1.15), core) * arkMarkerLight(daylight);
    float a = (core * 0.92 + rim * 0.5) * vAlpha * breathe;
    if (a < 0.01) discard;
    gl_FragColor = vec4(colour, a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
}`,
            uniforms: {...UniformsUtils.merge([UniformsLib.fog]), worldPerPixel: {value: 0.01}, arkTime: ARK_TIME, daylight: ARK_DAYLIGHT},
            transparent: true,
            depthWrite: false,
            fog: true
        }));
        this.mesh = new InstancedMesh(new PlaneGeometry(1, 1), this.material, 1);
        this.mesh.frustumCulled = false;
        this.mesh.renderOrder = 4;
        this.mesh.count = 0;
        this.grow(32);
    }

    private grow(capacity: number) {
        this.capacity = capacity;
        this.sizeAttribute = new InstancedBufferAttribute(new Float32Array(capacity * 2), 2);
        this.sizeAttribute.setUsage(DynamicDrawUsage);
        this.mesh.geometry.setAttribute("dotState", this.sizeAttribute);
        const matrices = new InstancedBufferAttribute(new Float32Array(capacity * 16), 16);
        matrices.setUsage(DynamicDrawUsage);
        this.mesh.instanceMatrix = matrices;
    }

    /** The screen's scale: world units per CSS pixel at one unit from the camera. */
    setViewport(fovDegrees: number, heightPixels: number) {
        this.material.uniforms.worldPerPixel.value = 2 * Math.tan(fovDegrees * Math.PI / 360) / Math.max(heightPixels, 1);
    }

    set(dots: FindDot[]) {
        if (dots.length > this.capacity) this.grow(Math.max(dots.length, this.capacity * 2));
        dots.forEach((dot, i) => {
            this.matrix.makeTranslation(dot.x, dot.y, dot.z);
            this.mesh.setMatrixAt(i, this.matrix);
            this.sizeAttribute.setXY(i, dot.pixels, dot.alpha);
        });
        this.mesh.count = dots.length;
        this.mesh.instanceMatrix.needsUpdate = true;
        this.sizeAttribute.needsUpdate = true;
        this.mesh.visible = dots.length > 0;
    }

    dispose() {
        this.mesh.geometry.dispose();
        this.material.dispose();
        this.mesh.dispose();
    }
}
