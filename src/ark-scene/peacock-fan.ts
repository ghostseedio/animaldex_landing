/**
 * PEACOCK TRAIN FAN (ANIMATIONS 12-05, coordinator 70, choice (B)): a displaying peacock's wheel. The rigs' train is one
 * narrow sheet on the tail chain, so no clip can spread it into a fan (the skin-only wedge was a funnel). The rig's own
 * `train_fan` clip raises the train, shivers it and turns the bird (Dakin & Montgomerie 2009); this draws the wheel on
 * it: one shared half-disc, shaded in its own fragment code (shafts, barbs, four rows of eyespots, a scalloped rim),
 * standing at the rump and carried by the hips as the clip poses them, so it turns as the bird turns to show it.
 *
 * Cited:
 * - Size: the male 100-115 cm bill to tail, 195-225 cm with a full train (Grimmett, Inskipp & Inskipp 2011, Birds of the
 *   Indian Subcontinent): the train's own length about 1.1 m, so the wheel's radius is 1.2 of the bird's standing height.
 * - Eyespots: about 150 on a full train (Petrie, Halliday & Sanders 1991, Anim. Behav. 41:323); drawn in four rows,
 *   16 + 24 + 32 + 40 = 112 (the innermost are hidden behind the body anyway).
 * - Spread: a little more than a half circle, held concave and tipped forward over the back (Dakin & Montgomerie 2009).
 * - The rattle: the erect train shaken at 25.6 Hz in bouts of about a second (Dakin et al. 2016, PLoS ONE
 *   11:e0152759): faster than a frame, so it is drawn as the shimmer it is to an eye, each feather's angle and sheen
 *   flickering out of step with its neighbours. The bouts are the clip's (its loop's 0.3-0.5).
 * - Opening: the train raised and spread in well under a second; 0.6 s here (chosen, not measured).
 *
 * Males only (`sexLook`): a peahen has no train. Near only; one draw call; nothing drawn when none displays.
 */
import {BufferAttribute, BufferGeometry, DoubleSide, DynamicDrawUsage, InstancedBufferAttribute, InstancedMesh, Matrix4, MeshStandardMaterial, Quaternion, Vector3} from "three";
import {gpuPort} from "@/ark-scene/gpu/ports";
import {headSkin, type HeadBone} from "@/ark-scene/meal-mouth";
import type {RigState} from "@/ark-scene/rig-player";

/** The rig clip that raises the train (`scripts/talking-models/rig/feed2` set, peafowl). */
export const TRAIN_FAN_CLIP = "train_fan";
/** Species with a wheel, and their colouring (0: the Indian's blue-green and bronze; 1: the green's golden bronze). */
export const TRAIN_FAN_KINDS: Readonly<Record<string, number>> = {"indian-peafowl": 0, "green-peafowl": 1};
/** The wheel's radius over the bird's standing height (Grimmett et al. 2011: a train of about 1.1 m on a bird about 0.9 m tall). */
export const TRAIN_FAN_RADIUS = 1.2;
/** Seconds to open (chosen). */
export const TRAIN_FAN_OPEN_SECONDS = 0.6;
/** The rattle's rate (Hz), Dakin et al. 2016. */
export const TRAIN_RATTLE_HZ = 25.6;

const MAX = 6;
const SEGMENTS = 72;
const RINGS = 14;
/** The forward tip of the wheel over the back (radians, chosen). */
const TIP = (5 * Math.PI) / 180;

/** How open the wheel is now (0-1) from the rig's fade into or out of `train_fan`. */
export function trainFanOpen(state: Pick<RigState, "now" | "from" | "fade"> | null | undefined): number {
    if (!state) return 0;
    const fade = Math.min(Math.max(state.fade, 0), 1);
    if (state.now.name === TRAIN_FAN_CLIP) return state.from?.name === TRAIN_FAN_CLIP ? 1 : fade;
    if (state.from?.name === TRAIN_FAN_CLIP) return 1 - fade;
    return 0;
}

/** The rattle now (0-1) at the clip's phase: the bout of its loop's 0.3-0.5, eased in and out (`fan.py`'s shimmer). */
export function trainRattle(phase: number): number {
    const u = ((phase % 1) + 1) % 1;
    if (u < 0.3 || u > 0.5) return 0;
    const e = (x: number) => {
        const t = Math.min(Math.max(x, 0), 1);
        return t * t * (3 - 2 * t);
    };
    return e((u - 0.3) / 0.03) * e((0.5 - u) / 0.03);
}

/** The half-disc: `fanUV` (x: -1 left to 1 right across the spread, y: 0 hub to 1 rim); the shape is the vertex code's. */
export function trainFanGeometry(): BufferGeometry {
    const geometry = new BufferGeometry();
    const uv = new Float32Array((SEGMENTS + 1) * (RINGS + 1) * 2);
    const position = new Float32Array((SEGMENTS + 1) * (RINGS + 1) * 3);
    const index: number[] = [];
    let k = 0;
    for (let j = 0; j <= RINGS; j++) {
        for (let i = 0; i <= SEGMENTS; i++) {
            const u = (i / SEGMENTS) * 2 - 1;
            const v = j / RINGS;
            uv[k * 2] = u;
            uv[k * 2 + 1] = v;
            // (A rest shape for the bounds: the open wheel, unit radius.)
            const a = u * 1.75;
            position[k * 3] = Math.sin(a) * v;
            position[k * 3 + 1] = Math.cos(a) * v;
            position[k * 3 + 2] = 0;
            k++;
        }
    }
    for (let j = 0; j < RINGS; j++) {
        for (let i = 0; i < SEGMENTS; i++) {
            const a = j * (SEGMENTS + 1) + i;
            const b = a + SEGMENTS + 1;
            index.push(a, a + 1, b, a + 1, b + 1, b);
        }
    }
    geometry.setAttribute("position", new BufferAttribute(position, 3));
    geometry.setAttribute("normal", new BufferAttribute(new Float32Array(position.length).map((_, i) => (i % 3 === 2 ? 1 : 0)), 3));
    geometry.setAttribute("fanUV", new BufferAttribute(uv, 2));
    geometry.setIndex(index);
    geometry.computeBoundingSphere();
    return geometry;
}

const VERTEX_HEAD = /* glsl */ `
attribute vec2 fanUV;
attribute vec4 arkFan;
varying vec4 vFan;
varying vec2 vFanUV;
uniform float fanTime;
vec3 fanShape(vec2 f, float open, float rattle, float seed) {
    float o = open * open * (3.0 - 2.0 * open);
    float span = mix(0.12, 1.75, o);
    float len = mix(0.7, 1.0, o);
    // The rattle: each feather (its column) out of step with its neighbours, faster than a frame (a shimmer).
    float feather = floor((f.x * 0.5 + 0.5) * 40.0);
    float shake = rattle * 0.012 * sin(6.2831853 * ${TRAIN_RATTLE_HZ.toFixed(1)} * fanTime + feather * 2.399 + seed);
    float a = f.x * span + shake * f.y;
    float r = mix(0.06, 1.0, f.y) * len;
    // Concave to the front: the rim forward of the hub, more at the sides.
    float cup = (0.05 * r * r + 0.12 * abs(f.x) * r) * o;
    return vec3(sin(a) * r, cos(a) * r, cup + shake * 0.4 * f.y);
}
`;

const FRAGMENT_HEAD = /* glsl */ `
varying vec4 vFan;
varying vec2 vFanUV;
uniform float fanTime;
float fanHash(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
// One row of eyespots: n of them across the spread at radius rk; d the ellipse distance (0 centre, 1 edge) of the nearest.
float fanSpot(vec2 f, float span, float rk, float n, float off, float rh, out float id) {
    float x = (f.x * 0.5 + 0.5) * n + off;
    id = floor(x) + rk * 97.0;
    float du = (fract(x) - 0.5) / n * 2.0 * span * rk;
    float dv = f.y - rk;
    float ex = 0.43 * 2.0 * span * rk / n;
    return length(vec2(du / ex, dv / rh));
}
`;

/** The material: a lit standard surface (fog, exposure and tone mapping as the scene's), the wheel's pattern in its colour. */
export function trainFanMaterial(): MeshStandardMaterial {
    const material = new MeshStandardMaterial({color: 0xffffff, roughness: 0.45, metalness: 0.15, side: DoubleSide});
    const time = {value: 0};
    material.userData.fanTime = time;
    material.onBeforeCompile = (shader) => {
        shader.uniforms.fanTime = time;
        shader.vertexShader = VERTEX_HEAD + shader.vertexShader
            .replace(
                "#include <beginnormal_vertex>",
                /* glsl */ `vec3 fanP = fanShape(fanUV, arkFan.x, arkFan.y, arkFan.z);
                vec3 fanPx = fanShape(fanUV + vec2(0.01, 0.0), arkFan.x, arkFan.y, arkFan.z);
                vec3 fanPy = fanShape(fanUV + vec2(0.0, 0.01), arkFan.x, arkFan.y, arkFan.z);
                vec3 objectNormal = normalize(cross(fanPx - fanP, fanPy - fanP));
                #ifdef USE_TANGENT
                vec3 objectTangent = vec3(1.0, 0.0, 0.0);
                #endif`
            )
            .replace("#include <begin_vertex>", "vec3 transformed = fanP;\nvFan = arkFan;\nvFanUV = fanUV;");
        shader.fragmentShader = FRAGMENT_HEAD + shader.fragmentShader.replace(
            "#include <color_fragment>",
            /* glsl */ `#include <color_fragment>
            {
                float open = vFan.x;
                float o = open * open * (3.0 - 2.0 * open);
                float span = mix(0.12, 1.75, o);
                float rattle = vFan.y;
                float green = vFan.w;
                vec2 f = vFanUV;
                float feather = floor((f.x * 0.5 + 0.5) * 40.0);
                // Each eyespot row: its radius, count and the stagger; d the nearest spot's ellipse distance.
                float id0; float id1; float id2; float id3;
                float d0 = fanSpot(f, span, 0.42, 16.0, 0.5, 0.045, id0);
                float d1 = fanSpot(f, span, 0.60, 24.0, 0.0, 0.05, id1);
                float d2 = fanSpot(f, span, 0.78, 32.0, 0.5, 0.055, id2);
                float d3 = fanSpot(f, span, 0.93, 40.0, 0.0, 0.06, id3);
                float d = min(min(d0, d1), min(d2, d3));
                float id = d == d0 ? id0 : d == d1 ? id1 : d == d2 ? id2 : id3;
                // The rim: past the outer row only its eyespots' own fringe; the sides likewise.
                if (f.y > 0.93 && d3 > 1.35) discard;
                if (abs(f.x) > 0.985 && d > 1.2) discard;
                // Barbs: metallic green near the hub to bronze at the rim (the green peafowl's more golden), shafts between.
                vec3 hub = mix(vec3(0.07, 0.30, 0.20), vec3(0.20, 0.30, 0.08), green);
                vec3 rim = mix(vec3(0.42, 0.34, 0.12), vec3(0.55, 0.45, 0.14), green);
                vec3 c = mix(hub, rim, smoothstep(0.15, 0.95, f.y));
                float barb = 0.85 + 0.15 * sin((f.x * span * 900.0 + f.y * 40.0) + fanHash(feather) * 6.28);
                float shaft = smoothstep(0.92, 1.0, cos(6.2831853 * (f.x * 0.5 + 0.5) * 40.0));
                c *= barb * (1.0 - 0.45 * shaft);
                // The eyespot: a blue-violet heart, a turquoise ring, a bronze ring, a golden-green halo.
                vec3 heart = vec3(0.06, 0.07, 0.30);
                vec3 teal = mix(vec3(0.05, 0.50, 0.55), vec3(0.10, 0.55, 0.42), green);
                vec3 bronze = vec3(0.55, 0.36, 0.12);
                vec3 halo = vec3(0.40, 0.52, 0.14);
                float jitter = 0.04 * (fanHash(id) - 0.5);
                vec3 eye = d < 0.34 + jitter ? heart : d < 0.55 ? teal : d < 0.76 ? bronze : halo;
                c = mix(c, eye, 1.0 - smoothstep(0.92, 1.05, d));
                // The sheen: iridescence by the angle of view, and the rattle's flicker.
                float flick = 1.0 + rattle * 0.25 * sin(6.2831853 * ${TRAIN_RATTLE_HZ.toFixed(1)} * fanTime * 1.13 + feather * 1.7);
                c *= flick;
                // The back of the wheel: the plain brown tail feathers that hold it up.
                if (!gl_FrontFacing) c = vec3(0.30, 0.23, 0.15) * (1.0 - 0.3 * shaft);
                diffuseColor.rgb = c;
            }`
        );
    };
    material.customProgramCacheKey = () => "ark-train-fan-1";
    // (WEBGPU: the node renderer runs no `onBeforeCompile`: `gpu/webgpu/ports/surfaces/fans-and-wings.ts`.)
    return gpuPort("surfaces:train-fan", material);
}

export class PeacockFans {
    readonly mesh: InstancedMesh;
    private readonly state: InstancedBufferAttribute;
    private n = 0;
    private readonly hipsM = new Matrix4();
    private readonly at = new Vector3();
    private readonly q = new Quaternion();
    private readonly s = new Vector3();
    private readonly sc = new Vector3();
    private readonly m = new Matrix4();
    private readonly tip = new Matrix4().makeRotationX(TIP);
    private readonly identity = new Matrix4();

    constructor() {
        const geometry = trainFanGeometry();
        this.state = new InstancedBufferAttribute(new Float32Array(MAX * 4), 4);
        this.state.setUsage(DynamicDrawUsage);
        geometry.setAttribute("arkFan", this.state);
        this.mesh = new InstancedMesh(geometry, trainFanMaterial(), MAX);
        this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
        this.mesh.frustumCulled = false;
        this.mesh.count = 0;
        this.mesh.visible = false;
    }

    /** Each bird's wheel as opened so far (0-1), easing toward its clip over `TRAIN_FAN_OPEN_SECONDS`. */
    private readonly opens = new Map<string, number>();

    /** How open `id`'s wheel is drawn now: toward 1 while its rig plays (or fades into) the raise, toward 0 after. */
    openOf(id: string, raised: boolean, dt: number): number {
        const was = this.opens.get(id) ?? 0;
        const step = Math.min(Math.max(dt, 0), 0.25) / TRAIN_FAN_OPEN_SECONDS;
        const now = raised ? Math.min(was + step, 1) : Math.max(was - step, 0);
        if (now > 0) this.opens.set(id, now);
        else this.opens.delete(id);
        return now;
    }

    begin(clock: number): void {
        this.n = 0;
        (this.mesh.material as MeshStandardMaterial).userData.fanTime.value = clock % 3600;
    }

    /**
     * One wheel on a bird drawn with `instance` (model to world): `hips` its hips bone as its clip poses it now, `rest`
     * the wheel's hub at rest (its rump, `trainOf`) and `height` its standing height (model units), `open` and `rattle` 0-1.
     */
    add(instance: Matrix4, hips: HeadBone, rest: readonly [number, number, number], height: number, open: number, rattle: number, kind: number, seed: number): void {
        if (this.n >= MAX || open <= 0.01) return;
        headSkin(hips, this.identity, this.hipsM);
        this.at.set(rest[0], rest[1], rest[2]).applyMatrix4(this.hipsM);
        // The hips' turn (its clip's, with the bird's own turn to show the wheel), without any scale in the skin.
        this.hipsM.decompose(this.s, this.q, this.sc);
        const r = TRAIN_FAN_RADIUS * height;
        this.m.compose(this.at, this.q, this.sc.set(r, r, r)).multiply(this.tip);
        this.m.premultiply(instance);
        this.mesh.setMatrixAt(this.n, this.m);
        this.state.setXYZW(this.n, Math.min(open, 1), Math.min(Math.max(rattle, 0), 1), (seed % 1000) / 159.2, kind);
        this.n++;
    }

    end(): void {
        this.mesh.count = this.n;
        this.mesh.visible = this.n > 0;
        if (this.n) {
            this.mesh.instanceMatrix.needsUpdate = true;
            this.state.needsUpdate = true;
        }
    }

    dispose(): void {
        this.mesh.geometry.dispose();
        (this.mesh.material as MeshStandardMaterial).dispose();
    }
}

