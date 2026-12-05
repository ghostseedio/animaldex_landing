/**
 * LOOK → WebGPU: the jungle's air (`jungle-render.ts`): the light shafts through the canopy ("look:jungle-shafts"), the
 * slow banks of mist over the floor ("look:jungle-mist"), the humid haze's shells round the eye ("look:jungle-haze")
 * and the close shell that dims the floor's light under a closed canopy ("look:jungle-dim"). Each a ShaderMaterial in
 * WebGL; here the NodeMaterial standing in for it, its `{value}` uniforms read live (`reference`), the blending, sides
 * and fog flag as the GLSL's (shafts and mist are fogged: the scene's fogNode, the air's, does it).
 */
import {Discard, Fn, If, atan2, attribute, cameraPosition, cameraWorldMatrix, cos, distance, modelWorldMatrix, exp, float, length, mix, positionGeometry, positionWorld, reference, sin, smoothstep, varying, vec2, vec3, vec4} from "three/tsl";
import type {Node, NodeMaterial, ShaderNodeObject} from "three/webgpu";
import {arkNoise} from "@/ark-scene/gpu/webgpu/noise";
import {instanceColumnOf, instanceOriginOf} from "@/ark-scene/gpu/webgpu/ports/look/foliage";

type N = ShaderNodeObject<Node>;
type Uniforms = Record<string, {value: unknown}>;
type Material = NodeMaterial & {uniforms: Uniforms};
const ref = (u: Uniforms, name: string, type: string) => reference("value", type, u[name]) as unknown as N;

/** `jungle-render.ts` WINDOW (s): the drift's periods divide it. */
const WINDOW = 600;

/** "look:jungle-shafts": open cones from the canopy to the floor, bright under the canopy, streaked, dust drifting. */
export function lookJungleShafts(material: Material): void {
    const u = material.uniforms;
    const daylight = ref(u, "uDaylight", "float"), time = ref(u, "uTime", "float"), sun = ref(u, "uSun", "vec3");
    const along = varying(positionGeometry.y, "vAlong");
    const around = varying(atan2(positionGeometry.x, positionGeometry.z), "vAround");
    material.fragmentNode = Fn(() => {
        const fall = smoothstep(0, 0.25, along).mul(along.mul(0.65).add(0.35));
        const streaks = arkNoise(vec2(around.mul(3), along.mul(1.5))).mul(0.45).add(0.55);
        const drift = sin(time.mul((2 * Math.PI * 30) / WINDOW).add(positionWorld.x.mul(0.3)).add(positionWorld.z.mul(0.2))).mul(0.15).add(0.85);
        const sunUp = smoothstep(0.08, 0.35, sun.y).mul(daylight);
        const a = fall.mul(streaks).mul(drift).mul(sunUp).mul(0.11);
        If(a.lessThan(0.002), () => {
            Discard();
        });
        return vec4(vec3(1, 0.96, 0.82).mul(a), a);
    })();
}

/**
 * "look:jungle-mist": soft quads facing the eye, a bank a metre or two over the floor drifting and breathing, thinner
 * close to the eye. The GLSL drew the quad in view space; here it is the same quad in world space (the camera's own
 * right and up), offset from where its instance stands, so the fog sees where it really is. (The instance matrices are
 * places only, as the jungle sets them, and the jungle's root is unturned: the offset is the same in its frame.)
 */
export function lookJungleMist(material: Material): void {
    const u = material.uniforms;
    const daylight = ref(u, "uDaylight", "float"), time = ref(u, "uTime", "float");
    const seed = attribute("aSeed", "vec4");
    const t = time.mul((2 * Math.PI * 6) / WINDOW).add(seed.x.mul(6.28));
    const drift = vec3(sin(t).mul(1.6), seed.y.mul(0.5).add(0.6).add(sin(t.mul(1.7)).mul(0.25)), cos(t.mul(0.8)).mul(1.6));
    const size = seed.z.mul(4).add(3.5);
    const centre = modelWorldMatrix.mul(vec4(instanceOriginOf().xyz, 1)).xyz.add(drift);
    const right = cameraWorldMatrix.mul(vec4(1, 0, 0, 0)).xyz;
    const up = cameraWorldMatrix.mul(vec4(0, 1, 0, 0)).xyz;
    material.positionNode = drift.add(right.mul(positionGeometry.x.mul(size.mul(1.6)))).add(up.mul(positionGeometry.y.mul(size.mul(0.55))));
    const seen = distance(centre, cameraPosition);
    const alpha = varying(sin(t.mul(2).add(seed.w.mul(6.28))).mul(0.45).add(0.55).mul(smoothstep(size.mul(0.4), size.mul(1.8), seen)), "vMistAlpha");
    const corner = varying(positionGeometry.xy, "vCorner");
    material.fragmentNode = Fn(() => {
        const r = length(corner);
        If(r.greaterThan(1), () => {
            Discard();
        });
        const a = exp(r.mul(r).mul(-3)).mul(alpha).mul(0.075);
        return vec4(mix(vec3(0.12, 0.15, 0.15), vec3(0.78, 0.84, 0.8), daylight), a);
    })();
}

/** The shells' shared vertex work: the view's direction (a unit sphere's position) and the line they fade in from. */
function shell(material: Material, instanced: boolean): {up: N; line: N} {
    const eyeHeight = ref(material.uniforms, "uEyeHeight", "float");
    let radius: N;
    if (instanced) {
        radius = length(instanceColumnOf(0)().xyz) as N;
        // (Each shell's radius wanders ±25 % with the direction, its own way: a soft wavy seam on the ground.)
        const p = positionGeometry;
        material.positionNode = p.mul(sin(p.dot(vec3(3.1, 2.3, 2.7)).add(radius.mul(1.7))).mul(sin(p.dot(vec3(-1.9, 3.7, 1.3)).add(radius.mul(0.9)))).mul(0.25).add(1));
    } else {
        radius = length(modelWorldMatrix.mul(vec4(1, 0, 0, 0)).xyz) as N;
    }
    return {up: varying(positionGeometry.y, "vUp"), line: varying(eyeHeight.negate().div(radius), "vLine")};
}

/** "look:jungle-haze": shells round the eye, so what is far stands behind more of them (the humid air's green-grey). */
export function lookJungleHaze(material: Material): void {
    const u = material.uniforms;
    const sky = ref(u, "uSky", "float"), day = ref(u, "uDay", "vec3"), nightColour = ref(u, "uNight", "vec3");
    const daylight = ref(u, "uDaylight", "float"), strength = ref(u, "uStrength", "float"), alpha = ref(u, "uAlpha", "float");
    const {up, line} = shell(material, true);
    material.fragmentNode = Fn(() => {
        const ramp = smoothstep(line, line.mul(0.4), up);
        return vec4(mix(nightColour, day, daylight), alpha.mul(strength).mul(ramp).mul(float(1).sub(sky.mul(smoothstep(0.02, 0.25, up)))));
    })();
}

/** "look:jungle-dim": one close shell multiplied over the view (green kept a little more than red and blue). */
export function lookJungleDim(material: Material): void {
    const u = material.uniforms;
    const tint = ref(u, "uTint", "vec3"), strength = ref(u, "uStrength", "float");
    const {up, line} = shell(material, false);
    material.fragmentNode = Fn(() => vec4(mix(vec3(1, 1, 1), tint, strength.mul(smoothstep(line, line.mul(0.4), up))), 1))();
}
