/**
 * BEETLE FLIGHT (ANIMATIONS 12-05, owner: "The ladybird should be able to fly, add animation for it"): a flying beetle's
 * raised elytra and beating hind wings, drawn on its rig's own `takeoff`, `flap` and `land` clips (AnimalDex
 * scripts/talking-models/rig/beetle/). The beetle rigs have no wing or elytron bones (the elytra are the body's own
 * mesh), so the scene draws them: a shared shell pair and a shared wing pair, instanced, carried by the posed hips.
 *
 * Cited:
 * - The elytra raised for flight, the hind wings beating under them (Wikipedia, Beetle: "The elytra are usually hard
 *   shell-like structures which must be raised to allow the hindwings to move for flight.").
 * - Wing beats: about 90 Hz in a small chafer (Protaetia brevitarsis) and 43 Hz in a big rhinoceros beetle
 *   (Trypoxylus dichotomus; hind-wing study, Beilstein J. Nanotechnol. 2022). Here 85 Hz at 7 mm, falling with size to
 *   43 Hz at 5 cm (the fit is chosen). Faster than a frame, so a wing is drawn three times at once at staggered phases,
 *   translucent: the blur and flicker the eye sees.
 * - The shells' lift (55 deg) and spread (35 deg), the wings' length (the body's) and every timing are chosen, not measured.
 *
 * Its size and hinge are measured per rig from its rest mesh (`beetleOf`); its shell colour is its own model's
 * (`beetle-elytra.json`). Near only; three draw calls; nothing drawn when none flies.
 */
import {BufferAttribute, BufferGeometry, Color, DoubleSide, DynamicDrawUsage, InstancedBufferAttribute, InstancedMesh, Matrix4, MeshBasicMaterial, MeshStandardMaterial, Quaternion, Vector3} from "three";
import table from "@/ark-scene/beetle-elytra.json";
import {gpuPort} from "@/ark-scene/gpu/ports";
import {headSkin, type HeadBone} from "@/ark-scene/meal-mouth";
import type {RigState} from "@/ark-scene/rig-player";

const COLOURS = (table as {species: Record<string, string>}).species;
/** The beetle flight clips (`flap` is the flight loop). */
export const BEETLE_FLIGHT_CLIPS: ReadonlySet<string> = new Set(["takeoff", "flap", "land"]);
/** Its shell colour (its own model's), or null: not a flying beetle the scene draws wings for. */
export function beetleColour(slug: string): string | null {
    return COLOURS[slug] ?? null;
}

/** A beetle rig's measures (model units): its hips bone, the elytra's hinge, its length, half width and shell depth. */
export type BeetleBody = {hips: number; hinge: [number, number, number]; length: number; half: number; depth: number; colour: string};

/**
 * The elytra's hinge and size from the rest mesh: the body's top at seven tenths of its length from the tail (the
 * elytra are its rear two thirds or so), its half width there, a shell as deep as a third of its height. Null for a rig
 * without the flight clips or a hips bone, or a kind with no colour row.
 */
export function beetleOf(slug: string, clips: Record<string, unknown>, bones: readonly string[], geometry: BufferGeometry): BeetleBody | null {
    const colour = beetleColour(slug);
    const hips = bones.indexOf("hips");
    const position = geometry.getAttribute("position");
    if (!colour || !clips.flap || hips < 0 || !position) return null;
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    const box = geometry.boundingBox!;
    const length = box.max.z - box.min.z;
    const height = box.max.y - box.min.y;
    const z = box.min.z + 0.72 * length;
    let top = -Infinity;
    let minX = Infinity;
    let maxX = -Infinity;
    const mid = (box.min.y + box.max.y) / 2;
    for (let i = 0; i < position.count; i++) {
        const pz = position.getZ(i);
        const py = position.getY(i);
        if (pz < box.min.z + 0.1 * length || pz > z) continue;
        if (py > top) top = py;
        if (py < mid) continue;
        minX = Math.min(minX, position.getX(i));
        maxX = Math.max(maxX, position.getX(i));
    }
    if (!Number.isFinite(top) || !(maxX > minX) || length <= 0) return null;
    // (The shell's base under its dome: closed, its top is the body's own.)
    return {hips, hinge: [(minX + maxX) / 2, top - height / 3, z], length, half: (maxX - minX) / 2, depth: height / 3, colour};
}

/** How far its elytra are up and its wings out (0-1) at its clip and phase: up over the take-off, down over the landing. */
export function beetleOpen(state: Pick<RigState, "now" | "from" | "fade"> | null | undefined): {shells: number; wings: number} {
    if (!state) return {shells: 0, wings: 0};
    const ease = (v: number) => {
        const c = Math.min(Math.max(v, 0), 1);
        return c * c * (3 - 2 * c);
    };
    const at = (name: string, u: number) =>
        name === "flap" ? {shells: 1, wings: 1}
        : name === "takeoff" ? {shells: ease((u - 0.1) / 0.3), wings: ease((u - 0.3) / 0.3)}
        : name === "land" ? {shells: 1 - ease((u - 0.4) / 0.5), wings: 1 - ease((u - 0.2) / 0.4)}
        : {shells: 0, wings: 0};
    const now = at(state.now.name, state.now.phase);
    if (!state.from || state.fade >= 1) return now;
    const was = at(state.from.name, state.from.phase);
    const f = Math.min(Math.max(state.fade, 0), 1);
    return {shells: was.shells + (now.shells - was.shells) * f, wings: was.wings + (now.wings - was.wings) * f};
}

/** Its wing-beat rate (Hz) by its length (m): 85 at 7 mm, 43 at 5 cm (Beilstein J. Nanotechnol. 2022's 90 and 43 Hz; the fit chosen). */
export function beetleWingHz(lengthM: number): number {
    const L = Math.min(Math.max(lengthM, 0.003), 0.15);
    return Math.min(Math.max(85 * Math.pow(L / 0.007, -0.35), 30), 110);
}

const SHELL_U = 10;
const SHELL_V = 6;
/**
 * One elytron, unit size: from the hinge (z 0) back to its tip (z -1), from the midline (x 0) out (x 1; `mirror`: x -1,
 * the right one, its winding turned so it is lit outside as the left), domed (y up to 1).
 */
export function shellGeometry(mirror = false): BufferGeometry {
    const pos: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i <= SHELL_U; i++) {
        const u = i / SHELL_U;
        // (A half oval: full width at the hinge, rounded to the midline at the tip.)
        const taper = Math.sqrt(Math.max(1 - Math.pow(u, 2.5), 0));
        for (let j = 0; j <= SHELL_V; j++) {
            const v = j / SHELL_V;
            const dome = Math.sqrt(Math.max(1 - v * v, 0)) * (0.55 + 0.45 * Math.sin(Math.PI * Math.min(u + 0.15, 1)));
            pos.push((mirror ? -1 : 1) * v * taper, dome, -u);
        }
    }
    for (let i = 0; i < SHELL_U; i++) {
        for (let j = 0; j < SHELL_V; j++) {
            const a = i * (SHELL_V + 1) + j;
            const b = a + SHELL_V + 1;
            if (mirror) idx.push(a, a + 1, b, a + 1, b + 1, b);
            else idx.push(a, b, a + 1, a + 1, b, b + 1);
        }
    }
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
}

/** A hind wing, unit size, three times (`wingK` 0-2, its stroke phase): span along x (0 at the hinge to 1), chord along z. */
export function wingGeometry(): BufferGeometry {
    const pos: number[] = [];
    const uv: number[] = [];
    const k: number[] = [];
    const idx: number[] = [];
    for (let c = 0; c < 3; c++) {
        const base = pos.length / 3;
        for (const [x, zz] of [[0, 0.15], [1, 0.15], [1, -0.85], [0, -0.85]]) {
            pos.push(x, 0, zz);
            uv.push(x, zz);
            k.push(c);
        }
        idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute("wingUV", new BufferAttribute(new Float32Array(uv), 2));
    g.setAttribute("wingK", new BufferAttribute(new Float32Array(k), 1));
    g.setIndex(idx);
    return g;
}

function wingMaterial(time: {value: number}): MeshBasicMaterial {
    const m = new MeshBasicMaterial({color: 0xb8a88a, transparent: true, depthWrite: false, side: DoubleSide});
    m.onBeforeCompile = (shader) => {
        shader.uniforms.wingTime = time;
        shader.vertexShader = /* glsl */ `attribute vec2 wingUV;
attribute float wingK;
attribute vec2 arkWing;
uniform float wingTime;
varying vec2 vWingUV;
varying float vWingOpen;
` + shader.vertexShader.replace(
            "#include <begin_vertex>",
            /* glsl */ `vec3 transformed = position;
            {
                // The stroke: down 30 deg to up 60 deg about the body's long axis, three phases at once (the blur).
                float open = arkWing.x;
                float hz = arkWing.y;
                float stroke = 0.26 + 0.78 * sin(6.2831853 * (hz * wingTime + wingK / 3.0));
                float sweep = mix(-1.35, 0.0, open);
                float a = mix(0.0, stroke, open);
                float x = transformed.x * mix(0.25, 1.0, open);
                float z = transformed.z;
                // folded: laid back along the body (swept); open: straight out, beating
                vec3 p = vec3(x * cos(sweep), 0.0, -x * sin(sweep) + z);
                transformed = vec3(p.x * cos(a), p.x * sin(a), p.z);
                vWingUV = wingUV;
                vWingOpen = open;
            }`
        );
        shader.fragmentShader = /* glsl */ `varying vec2 vWingUV;
varying float vWingOpen;
` + shader.fragmentShader.replace(
            "#include <color_fragment>",
            /* glsl */ `#include <color_fragment>
            {
                // A rounded membrane (an ellipse over the quad), a darker leading edge, a third of it each copy.
                vec2 e = vec2((vWingUV.x - 0.5) / 0.5, (vWingUV.y + 0.35) / 0.5);
                float r = dot(e, e);
                if (r > 1.0) discard;
                float edge = smoothstep(-0.05, 0.12, vWingUV.y);
                diffuseColor.rgb *= mix(1.0, 0.55, edge);
                diffuseColor.a *= 0.26 * vWingOpen * (1.0 - 0.6 * r);
            }`
        );
    };
    m.customProgramCacheKey = () => "ark-beetle-wing-1";
    // (WEBGPU: the node renderer runs no `onBeforeCompile`: `gpu/webgpu/ports/surfaces/fans-and-wings.ts`.)
    return gpuPort("surfaces:beetle-wing", m, {time});
}

const MAX = 8;

export class BeetleWings {
    readonly shells: InstancedMesh;
    /** The right shells (a mirrored mesh: a mirrored instance would be lit inside out). */
    readonly shellsR: InstancedMesh;
    readonly wings: InstancedMesh;
    private readonly wingState: InstancedBufferAttribute;
    private readonly time = {value: 0};
    private n = 0;
    private readonly hipsM = new Matrix4();
    private readonly identity = new Matrix4();
    private readonly hinge = new Vector3();
    private readonly q = new Quaternion();
    private readonly t = new Vector3();
    private readonly s = new Vector3();
    private readonly body = new Matrix4();
    private readonly local = new Matrix4();
    private readonly m = new Matrix4();
    private readonly rx = new Matrix4();
    private readonly ry = new Matrix4();
    private readonly colour = new Color();

    constructor() {
        const shellMaterial = new MeshStandardMaterial({color: 0xffffff, roughness: 0.35, metalness: 0.1, side: DoubleSide});
        this.shells = new InstancedMesh(shellGeometry(), shellMaterial, MAX);
        this.shellsR = new InstancedMesh(shellGeometry(true), shellMaterial, MAX);
        for (const mesh of [this.shells, this.shellsR]) mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(MAX * 3), 3);
        const wing = wingGeometry();
        this.wingState = new InstancedBufferAttribute(new Float32Array(MAX * 2 * 2), 2);
        this.wingState.setUsage(DynamicDrawUsage);
        wing.setAttribute("arkWing", this.wingState);
        this.wings = new InstancedMesh(wing, wingMaterial(this.time), MAX * 2);
        for (const mesh of [this.shells, this.shellsR, this.wings]) {
            mesh.instanceMatrix.setUsage(DynamicDrawUsage);
            mesh.frustumCulled = false;
            mesh.count = 0;
            mesh.visible = false;
        }
    }

    begin(clock: number): void {
        this.n = 0;
        this.time.value = clock % 60;
    }

    /**
     * A flying beetle drawn with `instance` (model to world): `hips` its hips bone as its clip poses it now, `body` its
     * measures, `open` its shells' and wings' opening (`beetleOpen`), `lengthM` its body length (m) for its wing beat.
     */
    add(instance: Matrix4, hips: HeadBone, body: BeetleBody, open: {shells: number; wings: number}, lengthM: number): void {
        if (this.n >= MAX || (open.shells <= 0.01 && open.wings <= 0.01)) return;
        headSkin(hips, this.identity, this.hipsM);
        this.hinge.set(body.hinge[0], body.hinge[1], body.hinge[2]).applyMatrix4(this.hipsM);
        this.hipsM.decompose(this.t, this.q, this.s);
        this.body.compose(this.hinge, this.q, this.s.set(1, 1, 1)).premultiply(instance);
        const hz = beetleWingHz(lengthM);
        this.colour.set(body.colour);
        for (const side of [1, -1]) {
            const i = this.n * 2 + (side > 0 ? 0 : 1);
            // The shell: hinged at its front, its tail lifted (55 deg) and swung out (35 deg).
            this.rx.makeRotationX((55 * Math.PI) / 180 * open.shells);
            this.ry.makeRotationY((-side * 35 * Math.PI) / 180 * open.shells);
            this.local.copy(this.ry).multiply(this.rx).multiply(this.m.makeScale(body.half * 1.02, body.depth, body.length * 0.7));
            const shells = side > 0 ? this.shells : this.shellsR;
            shells.setMatrixAt(this.n, this.m.copy(this.body).multiply(this.local));
            shells.setColorAt(this.n, this.colour);
            // The wing: from under the shell's hinge, out to the side, as long as the body.
            this.local.makeScale(side * body.length, 1, body.length * 0.38);
            this.wings.setMatrixAt(i, this.m.copy(this.body).multiply(this.local));
            this.wingState.setXY(i, Math.min(open.wings, 1), hz);
        }
        this.n++;
    }

    end(): void {
        for (const mesh of [this.shells, this.shellsR, this.wings]) {
            mesh.count = mesh === this.wings ? this.n * 2 : this.n;
            mesh.visible = this.n > 0;
            if (this.n) mesh.instanceMatrix.needsUpdate = true;
        }
        if (this.n) {
            for (const mesh of [this.shells, this.shellsR]) if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
            this.wingState.needsUpdate = true;
        }
    }

    dispose(): void {
        for (const mesh of [this.shells, this.shellsR, this.wings]) {
            mesh.geometry.dispose();
            (mesh.material as MeshBasicMaterial).dispose();
        }
    }
}
