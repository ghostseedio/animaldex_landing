/**
 * LOOK → WebGPU: the sun's glow (`sun-glow.ts`, "look:sun-glow") and the rainbow (`rainbow.ts`, "look:rainbow"), two
 * additive billboards drawn far out along a direction from the eye. Their ShaderMaterials become node programs on the
 * material the build gives (its blending, transparency and depth flags as set); the uniforms stay the same `{value}`
 * objects the scene writes (`reference`, read every frame). The GLSL's low-tier dimming (`#ifdef TONE_MAPPING`: drawn
 * straight to the screen there) is gone: WebGPURenderer always adds them in linear light before its tone mapping, as the
 * post-chain tiers did.
 */
import {Discard, Fn, If, abs, acos, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, clamp, cross, degrees, dot, exp, float, fract, length, min, mix, normalize, pow, positionGeometry, reference, select, smoothstep, varying, vec3, vec4} from "three/tsl";
import type {Node, NodeMaterial, ShaderNodeObject} from "three/webgpu";

type N = ShaderNodeObject<Node>;
type Uniforms = Record<string, {value: unknown}>;
const ref = (u: Uniforms, name: string, type: string) => reference("value", type, u[name]) as unknown as N;

/** "look:sun-glow" (`sun-glow.ts` SUN_GLOW_DISTANCE: 4000 m out). */
export function lookSunGlow(material: NodeMaterial & {uniforms: Uniforms}, params: {distance: number}): void {
    const u = material.uniforms;
    const direction = ref(u, "glowDirection", "vec3");
    const reach = ref(u, "glowReach", "float");
    const colour = ref(u, "glowColour", "color");
    const halo = ref(u, "glowHalo", "color");
    const glowAt = varying(positionGeometry.xy, "vGlow");
    material.vertexNode = Fn(() => {
        const centre = cameraViewMatrix.mul(vec4(cameraPosition.add(direction.mul(params.distance)), 1));
        const placed = vec4(centre.xy.add(positionGeometry.xy.mul(reach).mul(params.distance)), centre.z, centre.w);
        return cameraProjectionMatrix.mul(placed);
    })();
    material.fragmentNode = Fn(() => {
        const r = length(glowAt);
        If(r.greaterThanEqual(1), () => {
            Discard();
        });
        // The core: a tight hot spot round the sun's disc; the halo: wide and soft, falling to nothing at its edge.
        const r2 = r.mul(r);
        const core = exp(r2.mul(-90)).add(exp(r2.mul(-12)).mul(0.3));
        return vec4(colour.mul(core).add(halo.mul(pow(float(1).sub(r), 3))), 1);
    })();
}

/** "look:rainbow" (`rainbow.ts` DISTANCE: 4000 m out). */
export function lookRainbow(material: NodeMaterial & {uniforms: Uniforms}, params: {distance: number}): void {
    const u = material.uniforms;
    const centre = ref(u, "bowCentre", "vec3");
    const colour = ref(u, "bowColour", "color");
    const strength = ref(u, "bowStrength", "float");
    const side = normalize(select(abs(centre.y).lessThan(0.99), cross(centre, vec3(0, 1, 0)), vec3(1, 0, 0)));
    const up = cross(side, centre);
    const toward = centre.add(side.mul(positionGeometry.x)).add(up.mul(positionGeometry.y)).mul(params.distance);
    const towardV = varying(toward, "vToward");
    material.vertexNode = Fn(() => cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(cameraPosition.add(toward), 1)))();
    const band = (t: N) => {
        const hue = float(1).sub(t).mul(0.75);
        const rgb = clamp(abs(fract(hue.add(vec3(0, 2 / 3, 1 / 3))).mul(6).sub(3)).sub(1), 0, 1);
        return select(t.lessThanEqual(0).or(t.greaterThanEqual(1)), vec3(0, 0, 0), rgb.mul(min(t.div(0.2), 1)).mul(min(float(1).sub(t).div(0.2), 1)));
    };
    material.fragmentNode = Fn(() => {
        const angle = degrees(acos(clamp(dot(normalize(towardV), centre), -1, 1)));
        If(angle.greaterThan(54).or(angle.lessThan(28)), () => {
            Discard();
        });
        let bow: N = band(angle.sub(40.3).div(2.3)).add(band(float(1).sub(angle.sub(50.2).div(3.4))).mul(0.4));
        // A little pastel (the drops' sizes blur the colours), the sky inside the bow a little brighter, the dark band dark.
        bow = mix(bow, vec3(dot(bow, vec3(0.33))), 0.12);
        bow = bow.add(vec3(0.07).mul(smoothstep(28, 40.5, angle)).mul(float(1).sub(smoothstep(40.5, 41.2, angle))));
        return vec4(bow.mul(colour).mul(strength), 1);
    })();
}
