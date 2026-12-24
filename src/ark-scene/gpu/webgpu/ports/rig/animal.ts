/**
 * WEBGPU, lane RIG-FIX: the animals' material (`animal-material.ts` animalMaterial) in TSL, port "rig:animal".
 *
 * The vertex chain as WebGL's begin_vertex runs it: the jaw (and trunk), the rest-shape hooks (LOOK_VERTEX's place), the
 * rig's skin (linear or dual quaternion, two clips, the rest row, the live pose, the look chain; the far walk's bakes),
 * the near level's idle and body motion, the defence moves (A6), the shake (A7), the posed hooks (SHELL_VERTEX's place).
 * The colour: the texture, each animal's tint and mottling and its Power (A10), the albedo hooks, the defence flash; the
 * shed tail's seam discarded. After the light: the finish hooks (LOOK_FINISH's place) or the plain rim, then the dim
 * toward the haze or the lift under the sea.
 *
 * Lane LOOK's looks, coats and reflection (A5, A8, A9, B20) come in as port "look:animal", called last here, through
 * `material.userData.arkRigNodes` (`AnimalRigNodes`). The instance lists come from a texture (`instance-data.ts`:
 * WebGPU's 8 vertex buffers): see `README.md` here. Still to come: the posed and planar shadow passes (A3, A4).
 */
import {Discard, Fn, If, mat4, modelWorldMatrix, normalGeometry, materialOpacity, vec2, varyingProperty, dot, float, materialColor, max, mix, normalLocal, positionGeometry, positionViewDirection, pow, saturate, transformedNormalView, uniform, varying, vec3, vec4, diffuseColor, type ShaderNodeObject} from "three/tsl";
import {byName, drawnValue} from "@/ark-scene/gpu/webgpu/ports/rig/drawn";
import {Color, Vector4, type Node, type MeshStandardNodeMaterial} from "three/webgpu";
import {gpuPort, registerGpuPort} from "@/ark-scene/gpu/ports";
import type {AnimalMaterialOptions} from "@/ark-scene/animal-material";
import {instanceLists} from "@/ark-scene/gpu/webgpu/ports/rig/instance-data";
import {rigSkinMatrix, skinNormal, skinPoint} from "@/ark-scene/gpu/webgpu/ports/rig/rig-skin";
import {varyColour} from "@/ark-scene/gpu/webgpu/ports/rig/vary";
import {defenceColour, defenceOf, defenceVertex, seamOf, shakeVertex} from "@/ark-scene/gpu/webgpu/ports/rig/defence";
import {jawVertex} from "@/ark-scene/gpu/webgpu/ports/rig/jaw";
import {idleVertex, sleepOf, type IdleUniforms} from "@/ark-scene/gpu/webgpu/ports/rig/idle";
import {IDLE_UNIFORMS} from "@/ark-scene/gpu/webgpu/ports/rig/instance-layout";

import {arkRim} from "@/ark-scene/gpu/webgpu/uniforms";
import {viewEye} from "@/ark-scene/gpu/webgpu/shadows";
import {lookDefines} from "@/ark-scene/animal-look";

type N = ShaderNodeObject<Node>;
type Src<T> = {value: T};

/** A uniform node kept equal to a `{value}` the scene writes (a number, or a vector or colour it mutates or replaces). */
export function track<T>(src: Src<T>): N {
    const first = src.value as unknown as {clone?: () => T};
    if (typeof src.value === "number") return uniform(src.value).onRenderUpdate(() => src.value) as unknown as N;
    const own = first.clone ? first.clone() : src.value;
    return uniform(own as never).onRenderUpdate(() => {
        (own as unknown as {copy: (v: T) => unknown}).copy(src.value);
        return own;
    }) as unknown as N;
}

type AnimalNodeMaterial = MeshStandardNodeMaterial & {setupOutput: (builder: unknown, output: N) => N};

/** What a hook in the vertex chain gets (inside the position build, vertex stage). */
export type AnimalVertex = {
    /** The point (a var, model space): rest shape before the skin, posed after. */
    p: N;
    /** The skin this frame (mat4 var; identity without a rig). The normal (`normalLocal`) is skinned already. */
    skin: N;
    /** arkSleepOf(arkInstance.w): (eyes, curl, flick, breaths a second). */
    sleep: N;
};

/**
 * The port's nodes and hooks for the ports on top of it (`material.userData.arkRigNodes`). Hooks are read when the
 * material is built (its first draw), so a port adds them when the material is made.
 */
export type AnimalRigNodes = {
    /** An instance list (vertex stage): "arkInstance", "arkLook", "arkCoat" (xy), "arkVary", "arkRigA", "arkRigB". */
    list: (name: "arkInstance" | "arkLook" | "arkCoat" | "arkVary" | "arkRigA" | "arkRigB") => N;
    /** The instance's matrix (vertex stage; WebGL's instanceMatrix). */
    instanceMatrix: () => N;
    /** A material uniform by name (`material.userData.arkUniforms`), kept in step with the scene's value. */
    uniform: (name: string) => N;
    /** The rest pose (`position`, `normal`). */
    rest: N;
    restNormal: N;
    /** Varyings: arkVary, the rest point and arkInstance.y (both in vArkVaryPos: xyz, w). */
    vary: N;
    varyAt: N;
    dim: N;
    /** After the jaw, before the skin (LOOK_VERTEX: the antler fold, the swell). */
    restShape: Array<(v: AnimalVertex) => void>;
    /** After the shake (SHELL_VERTEX). */
    posed: Array<(v: AnimalVertex) => void>;
    /** The colour after the variation, before the defence flash (the sex coat, LOOK_ALBEDO): colour in, colour out (vec3). */
    albedo: Array<(colour: N) => N>;
    /** After the light, before the dim (LOOK_FINISH): `lit` is a vec3 var to add to. */
    finish: Array<(lit: N) => void>;
    /** Whether the plain warm rim is drawn (false once a look draws its own rim). */
    plainRim: boolean;
    /**
     * The eye the near motion fades by (18 to 25 m). WebGL's shadow pass uses the view's eye (`ARK_SHADOW_EYE`), not the
     * sun's camera: the shadow core's `viewEye` (the view camera's world position, held through the shadow passes).
     */
    eye: N;
};

/**
 * PERF's shared build (`instance-lists.ts`: `userData.arkSharedBuild`, the build keyed by `customProgramCacheKey()`):
 * the choices this port and LOOK's make while building that WebGL's key leaves out go into the key (the look chain;
 * the look's defines are in it, `lookCacheKey`). A material whose build still holds values of its own (a pet's coat, a
 * hen's map, the feather, a reflection: few) keeps its own build. Its planar and contact twins share as it does.
 */
export function sharesBuild(material: {userData: Record<string, unknown>}): boolean {
    return material.userData.arkRigShared === true;
}
function shareBuild(material: AnimalNodeMaterial, options: AnimalMaterialOptions) {
    const own = Boolean(options.petCoat || options.petPaint || options.sexCoat || options.feather || options.reflect);
    const key = material.customProgramCacheKey.bind(material);
    const chain = options.rig && options.lookChain ? "-chain" : "";
    material.customProgramCacheKey = () => `${key()}${chain}`;
    material.userData.arkRigShared = !own;
    material.userData.arkSharedBuild = !own;
}

registerGpuPort<AnimalMaterialOptions>("rig:animal", (target, options) => {
    const material = target as AnimalNodeMaterial;
    // Once a material: ported again, its nodes would wrap themselves (the coat's hue turned twice, the pose skinned twice).
    if (material.userData.arkRigNodes) return material;
    const uniforms = material.userData.arkUniforms as Record<string, Src<unknown>>;
    const list = instanceLists();
    // (PERF's first view: one build may draw every material of its key, `instance-lists.ts`. Every value below is the
    // drawn material's, read as it is drawn (`drawn.ts`), and every choice made while building is in the key.)
    shareBuild(material, options);

    // MARK: Vertex (WebGL's begin_vertex chain: the jaw, the skin, the defence moves, the shake)
    const instance = list("arkInstance");
    const tracked = new Map<string, N>();
    const n = (name: string): N => {
        let node = tracked.get(name);
        if (!node) tracked.set(name, (node = drawnValue(uniforms[name] as Src<unknown>, byName(name))));
        return node;
    };
    const clock = n("arkClock");
    // (vArkDefence: the flash's share and colour, or the shed tail's side of the cut.)
    // (Not on a reflection, whose look, air and mirror varyings with the front_facing a mirror reads fill WebGPU's 16
    // inter-stage slots: its defence flash and shed-tail seam are left out of the mirror image.)
    const defence = options.reflect ? null : (varyingProperty("vec2", "vArkDefence") as unknown as N);
    const rigA = options.rig ? list("arkRigA") : null;
    const rigB = options.rig ? list("arkRigB") : null;
    const instanceMatrix = () => mat4(list("arkM0"), list("arkM1"), list("arkM2"), list("arkM3")) as unknown as N;
    const vary = varying(list("arkVary"), "vArkVary") as unknown as N;
    // (One varying for the rest point and the dim: WebGPU's 16 vertex outputs. A mallard's reflection, with the look's
    // and the air's, made 17 and its pipeline invalid: every draw after a mallard was selected failed validation.)
    const atDim = varying(vec4(positionGeometry, instance.y), "vArkVaryPos") as unknown as N;
    const at = atDim.xyz as N;
    const dim = atDim.w as N;
    const nodes: AnimalRigNodes = {
        list,
        instanceMatrix,
        uniform: n,
        rest: positionGeometry as unknown as N,
        restNormal: normalGeometry as unknown as N,
        vary,
        varyAt: at,
        dim,
        restShape: [],
        posed: [],
        albedo: [],
        finish: [],
        // (A kind with a look draws LOOK_FINISH's rim, lane LOOK's port; the rest the plain warm rim, here.)
        plainRim: !("ARK_LOOK" in lookDefines(material as never)),
        eye: viewEye as unknown as N
    };
    material.userData.arkRigNodes = nodes;
    material.positionNode = Fn(() => {
        const p = vec3(positionGeometry).toVar("arkPoint") as unknown as N;
        const sleep = sleepOf(instance.w).toVar() as unknown as N;
        // (beginnormal_vertex: the skin and the skinned normal, before begin_vertex's chain.)
        let skin: N = mat4(vec4(1, 0, 0, 0), vec4(0, 1, 0, 0), vec4(0, 0, 1, 0), vec4(0, 0, 0, 1)) as unknown as N;
        if (options.rig && rigA && rigB) {
            skin = rigSkinMatrix({
                bones: uniforms.arkBones,
                pose: options.pose ? uniforms.arkPoseBones : null,
                dq: Boolean(options.dq),
                rest: uniforms.arkRigRest,
                rigA,
                rigB,
                // (A rig with no look chain never turns its bones: arkLookBones.y < 0.)
                look: options.lookChain ? {look: list("arkLook"), bones: uniforms.arkLookBones, mask: uniforms.arkLookMask, neckPivot: uniforms.arkLookNeckPivot, headPivot: uniforms.arkLookHeadPivot, limits: uniforms.arkLookLimits} : null
            }).toVar() as unknown as N;
            normalLocal.assign(skinNormal(skin, normalLocal));
        }
        const v: AnimalVertex = {p, skin, sleep};
        jawVertex({p, look: list("arkLook"), jaw: n("arkJaw"), jawX: n("arkJawX"), trunk: n("arkTrunk"), trunkX: n("arkTrunkX"), clock, phase: instance.x});
        for (const hook of nodes.restShape) hook(v);
        if (options.rig) p.assign(skinPoint(skin, p));
        if (options.animated) {
            // (IDLE's motion after the skin: the near level only, `ARK_MOTION`.)
            const u = Object.fromEntries(IDLE_UNIFORMS.map((name) => [name, n(name)])) as IdleUniforms;
            const origin = modelWorldMatrix.mul(vec4(list("arkM3").xyz, 1)).xyz;
            idleVertex({
                p,
                u,
                instance,
                look: list("arkLook"),
                sleep,
                origin: origin as unknown as N,
                eye: nodes.eye,
                rigWeight: rigA ? rigA.w : null,
                lookHeadBone: options.rig ? n("arkLookBones").y : null
            });
        }
        const def = defenceOf(instance.w).toVar() as unknown as N;
        const defenceOut = vec2(0).toVar() as unknown as N;
        const box = n("arkDefBox");
        const span = n("arkDefSpan");
        defenceVertex({p, rest: positionGeometry as unknown as N, def, box, span, tailBaseX: n("tailBaseX"), tailBaseZ: n("tailBaseZ"), tailLength: n("tailLength"), tailBaseY: n("arkTailBaseY"), clock, phase: instance.x, out: defenceOut});
        shakeVertex({p, rest: positionGeometry as unknown as N, def, box, span});
        for (const hook of nodes.posed) hook(v);
        if (defence) defence.assign(defenceOut);
        return p;
    })() as never;

    // MARK: Colour
    material.userData.arkVaryScale = {value: 3.2 / Math.max(options.maxY - options.minY, 1e-3)};
    const scale = drawnValue(material.userData.arkVaryScale as Src<number>, (a) => a.userData.arkVaryScale as Src<number>);
    const power = drawnValue((material.userData.arkPower ?? {value: new Vector4()}) as Src<Vector4>, (a) => a.userData.arkPower as Src<Vector4> | undefined);
    const base = (material.colorNode ?? materialColor) as unknown as N;
    material.colorNode = Fn(() => {
        let colour = varyColour(base.rgb, vary, at, scale, power) as unknown as N;
        for (const hook of nodes.albedo) colour = hook(colour);
        return vec4(defence ? defenceColour(colour, defence) : colour, base.a);
    })() as never;
    // (The shed tail's seam: not drawn.)
    if (defence) {
        material.opacityNode = (Fn(() => {
            If(seamOf(defence), () => {
                Discard();
            });
            return materialOpacity;
        })() as never);
    }

    // MARK: Rim, dim and lift (after the light, before the fog: WebGL's LOOK_FINISH and opaque_fragment)
    const tint = drawnValue((uniforms.arkDimTint ?? {value: new Color()}) as Src<Color>, byName("arkDimTint"));
    const setupOutput = material.setupOutput;
    material.setupOutput = function (this: AnimalNodeMaterial, builder: unknown, output: N) {
        const lit = vec3(output.rgb).toVar();
        const facing = saturate(dot(transformedNormalView, positionViewDirection));
        for (const hook of nodes.finish) hook(lit);
        if (nodes.plainRim) lit.addAssign(arkRim.mul(pow(float(1).sub(facing), 3)).mul(float(1).sub(dim)));
        const grey = dot(lit, vec3(0.299, 0.587, 0.114));
        lit.assign(mix(lit, mix(vec3(grey), tint, 0.5).mul(0.75), max(dim, 0).mul(0.82)));
        const lift = max(dim.negate(), 0);
        const edge = pow(float(1).sub(facing), 2);
        lit.addAssign(lift.mul(diffuseColor.rgb.mul(0.45).add(vec3(0.32, 0.42, 0.5).mul(edge))));
        return setupOutput.call(this, builder, vec4(lit, output.a) as unknown as N);
    };
    // Lane LOOK's looks and coats on top (`AnimalRigNodes`), where registered.
    return gpuPort("look:animal", material, options);
});
