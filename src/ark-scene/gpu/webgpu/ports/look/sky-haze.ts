/**
 * LOOK → WebGPU: the sky's horizon haze (`lighting.ts` hazeTheHorizon, "look:sky-haze") on three's TSL sky (SkyMesh,
 * r170: its whole colour is its `fragmentNode`, the Preetham sky as Sky.js). The sky's lowest few degrees fade into the
 * air's own haze (`air.ts`: the hour's haze colour plus the sun's light toward it), except toward the sun (a sunset's red
 * band is kept) and on the sun's disc. Wraps the node the material already has, so it is the seen sky only (the copy the
 * sky's light is made from is left as it was, as in the GLSL).
 */
import {Fn, cameraPosition, dot, float, max, mix, normalize, positionWorld, pow, smoothstep, vec4} from "three/tsl";
import type {Node, NodeMaterial, ShaderMaterial, ShaderNodeObject, UniformNode, Vector3} from "three/webgpu";
import {SkyMesh} from "three/examples/jsm/objects/SkyMesh.js";
import {arkAir} from "@/ark-scene/gpu/webgpu/uniforms";

type N = ShaderNodeObject<Node>;

/** SkyMesh's sun disc: the cosine of its angular radius (Sky.js / SkyMesh.js `sunAngularDiameterCos`). */
const SUN_DISC_COS = 0.999956676946448443553574619906976478926848692873900859324;

export function lookSkyHaze(material: NodeMaterial, params: {sunPosition: ShaderNodeObject<UniformNode<Vector3>>}): void {
    const sky = material.fragmentNode as N | null;
    if (!sky) return;
    material.fragmentNode = Fn(() => {
        const base = sky;
        const direction = normalize(positionWorld.sub(cameraPosition));
        const toSun = max(dot(direction, normalize(arkAir.element(2).xyz)), 0);
        const haze = arkAir.element(0).rgb.add(arkAir.element(1).rgb.mul(pow(toSun, 8)));
        const cosTheta = dot(direction, normalize(params.sunPosition));
        const band = arkAir.element(0).w.mul(0.7).mul(float(1).sub(smoothstep(-0.004, 0.035, direction.y)))
            // (Toward the sun the sky's own glow is the horizon: a sunset's red band is kept.)
            .mul(float(1).sub(pow(toSun, 3).mul(0.85)))
            .mul(float(1).sub(smoothstep(SUN_DISC_COS - 0.00004, SUN_DISC_COS, cosTheta).mul(0.85)));
        return vec4(mix(base.rgb, haze, band), 1);
    })();
}

/**
 * "look:sky": three's Sky (a ShaderMaterial the node renderer leaves out) as r170's SkyMesh does it in TSL, its
 * uniform nodes fed from the Sky's own uniforms each render (the scene goes on writing those), with the horizon haze
 * on the seen sky (`params.haze`; the copy the sky's light is made from has none, as in the GLSL).
 */
export function lookSky(source: ShaderMaterial, params: {haze: boolean}): NodeMaterial {
    const sky = new SkyMesh();
    const u = source.uniforms as Record<string, {value: unknown}>;
    const num = (name: string) => () => u[name].value as number;
    sky.turbidity.onRenderUpdate(num("turbidity"));
    sky.rayleigh.onRenderUpdate(num("rayleigh"));
    sky.mieCoefficient.onRenderUpdate(num("mieCoefficient"));
    sky.mieDirectionalG.onRenderUpdate(num("mieDirectionalG"));
    sky.sunPosition.onRenderUpdate(() => sky.sunPosition.value.copy(u.sunPosition.value as Vector3));
    sky.upUniform.onRenderUpdate(() => sky.upUniform.value.copy(u.up.value as Vector3));
    const material = sky.material as NodeMaterial & {uniforms?: unknown};
    material.uniforms = u;
    material.name = source.name;
    // (RIG-FIX, 12-05, the town's sky 25% darker and blue: a ShaderMaterial is unfogged unless it says so, a node
    // material fogged by default. Fogged, the dome at 4,500 m, past the fog's far, drew as the fog's colour.)
    material.fog = source.fog === true;
    if (params.haze) lookSkyHaze(material, {sunPosition: sky.sunPosition as never});
    return material;
}
