/**
 * WEBGPU, lane RIG-FIX (inventory A4): the animals' planar and contact shadows (`animalPlanarMaterial`) in TSL, port
 * "rig:planar". The twin draws its body's instances with the body's own posed point (the "rig:animal" positionNode:
 * jaw, skin, idle, defences, shake, the look's rest-shape hooks), then, as WebGL's project_vertex patch:
 * - planar: slid along the sun's rays onto its instance's plane (`arkPlane`), rays no flatter than about 9 degrees,
 *   lifted a little of its size; none where the sun is behind the plane;
 * - contact: straight down onto it, only what is within a few centimetres (darker the closer).
 * Its colour multiplies the picture (the material's blending, stencil and polygon offset, carried by r170's pipeline),
 * faded by the fog as the ground under it.
 */
import {Discard, Fn, If, attribute, cameraProjectionMatrix, cameraViewMatrix, clamp, dot, float, fract, floor, length, max, min, mix, modelWorldMatrix, select, smoothstep, sqrt, varyingProperty, vec3, vec4} from "three/tsl";
import {Color, Vector3, type MeshBasicNodeMaterial, type Node, type ShaderNodeObject} from "three/webgpu";
import {registerGpuPort} from "@/ark-scene/gpu/ports";
import {ARK_PLANAR} from "@/ark-scene/planar-shadows";
import {ARK_SUN} from "@/ark-scene/glsl";
import {sharesBuild, track, type AnimalRigNodes} from "@/ark-scene/gpu/webgpu/ports/rig/animal";

type N = ShaderNodeObject<Node>;
type PlanarMaterial = MeshBasicNodeMaterial & {setupOutput: (builder: {fogNode?: unknown}, output: N) => N};

export type PlanarPortOptions = {source: {userData: Record<string, unknown>; positionNode?: unknown}; contact: boolean};

const shade = track(ARK_PLANAR.arkPlanarShade);
const contactShade = track(ARK_PLANAR.arkContactShade);
const tint = track(ARK_PLANAR.arkPlanarTint as {value: Color});
const sun = track(ARK_SUN as {value: Vector3});

registerGpuPort<PlanarPortOptions>("rig:planar", (target, options) => {
    const material = target as PlanarMaterial;
    const nodes = options?.source.userData.arkRigNodes as AnimalRigNodes | undefined;
    const posed = options?.source.positionNode as N | undefined;
    if (!nodes || !posed || material.userData.arkPlanarPorted) return material;
    material.userData.arkPlanarPorted = true;
    // (PERF's shared build: its body's values are read through its source as it is drawn, `drawn.ts`; its graph holds
    // the source's posed point, so its key carries the source's, and it shares only as its source does.)
    const source = options.source as PlanarPortOptions["source"] & {customProgramCacheKey: () => string};
    material.userData.arkRigSource = source;
    const key = material.customProgramCacheKey.bind(material);
    material.customProgramCacheKey = () => `${key()}|${source.customProgramCacheKey()}`;
    material.userData.arkSharedBuild = sharesBuild(source);
    const contact = options.contact;
    const plane = attribute("arkPlane", "vec4") as unknown as N;
    const strength = varyingProperty("float", "vArkPlanar") as unknown as N;
    const over = varyingProperty("float", "vArkOver") as unknown as N;
    const reach = varyingProperty("float", "vArkReach") as unknown as N;
    const box = nodes.uniform("arkDefBox");
    // (The fog's depth: r170's fog reads positionView, which this vertexNode never moves.)
    const viewZ = varyingProperty("float", "vArkPlanarViewZ") as unknown as N;
    const column = nodes.list as unknown as (name: string) => N;

    material.vertexNode = Fn(() => {
        // (arkPlane.w: the shadow's strength in 255ths, whole, and the contact's, the fraction: planar-shadows.ts.)
        const own = (contact ? fract(plane.w) : floor(plane.w).div(255)).toVar();
        const instance = nodes.instanceMatrix();
        const world = modelWorldMatrix.mul(instance.mul(vec4(posed, 1))).xyz.toVar();
        const normal = vec3(plane.x, sqrt(max(float(1).sub(plane.x.mul(plane.x)).sub(plane.y.mul(plane.y)), 0)), plane.y).toVar();
        // Its height over its plane (a foot sunk a little in it stays where it is).
        const height = max(dot(normal, world).sub(plane.z), 0).toVar();
        // (The instance's size: its matrix's y column, times the body's height.)
        const size = length(column("arkM1").xyz).mul(box.w.sub(box.z));
        const onPlane = vec3(0).toVar();
        if (contact) {
            const r = clamp(size.mul(0.06), 0.002, 0.12);
            reach.assign(r);
            over.assign(height);
            onPlane.assign(world.sub(normal.mul(height.sub(min(r.mul(0.25), 0.01)))));
            strength.assign(min(own, 1));
        } else {
            const lift = clamp(size.mul(0.03), 0.001, 0.01);
            onPlane.assign(world.sub(sun.mul(height.div(max(dot(normal, sun), 0.16)))).add(normal.mul(lift)));
            strength.assign(min(own, 1).mul(smoothstep(0.02, 0.15, dot(normal, sun))));
        }
        const view = cameraViewMatrix.mul(vec4(onPlane, 1)).toVar();
        viewZ.assign(view.z);
        const clip = cameraProjectionMatrix.mul(view);
        // (None this frame: off the clip volume, as WebGL's early return.)
        return select(own.lessThan(0.004), vec4(0, 0, -2, 1), clip);
    })() as never;

    material.setupOutput = function (builder, _output) {
        const fog = builder.fogNode as N | undefined;
        return Fn(() => {
            const k = float(0).toVar();
            const colour = vec3(0).toVar();
            if (contact) {
                const near = float(1).sub(smoothstep(0, reach, over));
                If(near.lessThan(0.02), () => {
                    Discard();
                });
                k.assign(strength.mul(contactShade).mul(near).mul(near));
            } else {
                k.assign(strength.mul(shade));
                colour.assign(tint);
            }
            // (The fog takes it as it takes the ground: its factor, never its colour.)
            if (fog && this.fog) k.mulAssign(float(1).sub((fog as unknown as {context: (c: object) => N}).context({getViewZ: () => viewZ})));
            return vec4(mix(vec3(1), colour, k), 1);
        })() as unknown as N;
    };
    return material;
});
