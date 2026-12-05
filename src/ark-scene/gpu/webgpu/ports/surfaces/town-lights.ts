/**
 * SURFACES → WebGPU (for CALLS, paused; coordinator 70, 12-05: the town at night): the town's lights in TSL, from
 * `islands/town/render/furniture.ts`:
 * - "surfaces:town-lights" (lightsMaterial: the lamp heads, the traffic lights, the beacons, a sign's face, the fairy
 *   lights) from its `emissivemap_fragment` step, by the tag (`aTag`: its kind and its phase): each lit on the town's
 *   clock, dark lenses when off. Without it every one glowed white, day and night.
 * - "surfaces:lamp-glow" (lampGlow, a ShaderMaterial: one quad a lamp head, turned to the camera, additive): the soft
 *   glow round each lamp at night, fading far away. A stand-in (`stand-in.ts`) with the quad placed in view space.
 */
import {Fn, attribute, cameraProjectionMatrix, float, floor, fract, materialColor, max, mix, mod, modelViewMatrix, pow, positionGeometry, reference, select, sin, smoothstep, step, uv, varying, vec3, vec4} from "three/tsl";
import type {MeshStandardNodeMaterial, Node, ShaderMaterial, ShaderNodeObject} from "three/webgpu";
import {registerGpuPort} from "@/ark-scene/gpu/ports";
import {TOWN_LIGHT} from "@/ark-scene/islands/town/render/materials";
import {arkTime} from "@/ark-scene/gpu/webgpu/uniforms";
import {standInFor, type ShaderStandIn} from "@/ark-scene/gpu/webgpu/ports/surfaces/stand-in";

type N = ShaderNodeObject<Node> & any;

const lampOn = reference("value", "float", TOWN_LIGHT.lampOn) as N;

/** A light's state from its tag and colour: how on (0-1) and its glow. */
function lightOf(diffuse: N): {on: N; glow: N} {
    const clock = arkTime as N;
    const tag = floor(attribute("aTag", "float").add(0.5)).toVar();
    const phase = floor(tag.div(8).add(0.01)).toVar();
    const kind = tag.sub(phase.mul(8)).toVar();
    const t = mod(clock.add(phase.mul(30)), 60).toVar();
    const tw = sin(clock.mul(fract(phase.mul(0.618)).mul(2.2).add(1.1)).add(phase.mul(2.4))).mul(0.5).add(0.5);
    // (`a < b ? x : y` down the kinds, as the GLSL's chain.)
    const pick = (values: N[]): N => {
        let out: N = values[values.length - 1];
        for (let k = values.length - 2; k >= 0; k--) out = select(kind.lessThan(k + 0.5), values[k], out);
        return out;
    };
    const on = pick([
        lampOn,
        step(29, t),
        step(26, t).mul(step(t, 29)).add(step(57, t)),
        step(t, 26),
        step(0.5, fract(clock)),
        lampOn,
        float(1),
        lampOn.mul(smoothstep(0.25, 0.75, tw).mul(0.8).add(0.2))
    ]).toVar();
    const glow = pick([
        vec3(1, 0.8, 0.52).mul(5),
        vec3(1, 0.08, 0.04).mul(4),
        vec3(1, 0.55, 0.05).mul(4),
        vec3(0.15, 1, 0.45).mul(4),
        vec3(1, 0.62, 0.12).mul(4),
        vec3(0.9, 0.95, 1).mul(3),
        diffuse.mul(lampOn.mul(1.5).add(0.08)),
        diffuse.mul(5)
    ]);
    return {on, glow};
}

function portTownLights(material: object): void {
    const m = material as MeshStandardNodeMaterial & {isNodeMaterial?: boolean};
    if (!m.isNodeMaterial) return;
    // (Three's vertex-colour step is off: the glow of a sign or a fairy light is the colour × its vertex colour.)
    const vertexColours = m.vertexColors;
    m.vertexColors = false;
    const diffuseOf = () => (vertexColours ? vec4(materialColor as N).rgb.mul(attribute("color", "vec3")) : vec4(materialColor as N).rgb);
    m.colorNode = (Fn(() => {
        const diffuse = diffuseOf().toVar();
        const {on} = lightOf(diffuse);
        return vec4(diffuse.mul(mix(0.25, 1, on)), 1);
    }) as unknown as () => N)();
    // (The GLSL sets the emission whole: the material's own white emissive replaced.)
    m.emissiveNode = (Fn(() => {
        const {on, glow} = lightOf(diffuseOf());
        return glow.mul(on);
    }) as unknown as () => N)();
    m.needsUpdate = true;
}

function portLampGlow(source: ShaderMaterial): ShaderStandIn {
    const m = standInFor(source);
    const head = attribute("aHead", "vec4") as N;
    const centre = (modelViewMatrix as N).mul(vec4(head.xyz, 1)).toVar();
    const size = mix(1.5, 2.4, head.w);
    // Fades far away (a lamp is a point of light there, and the haze has it); comes up with the lamp as it warms.
    const fade = varying(float(1).sub(smoothstep(120, 420, centre.z.negate())).mul(lampOn), "vLampFade") as N;
    m.vertexNode = (cameraProjectionMatrix as N).mul(vec4(centre.xy.add((positionGeometry as N).xy.mul(size)), centre.z, centre.w));
    m.colorNode = (Fn(() => {
        const r = uv().sub(0.5).length().mul(2);
        const a = pow(max(float(1).sub(r), 0), 2.2).mul(0.5).mul(fade);
        return vec4(vec3(1, 0.78, 0.5).mul(a), 1);
    }) as unknown as () => N)();
    return m;
}

registerGpuPort("surfaces:town-lights", (material) => portTownLights(material));
registerGpuPort<undefined>("surfaces:lamp-glow", (material) => portLampGlow(material as ShaderMaterial));
