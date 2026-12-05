/**
 * SURFACES → WebGPU: the bedded stone in TSL. "surfaces:falls-rock" (`falls.ts` rockMaterial: the falls' cliff and
 * ledges) from its `color_fragment` and `roughnessmap_fragment` steps: the stone's world-space grain and the beds'
 * faint banding, and wet (dark) stone shining. "surfaces:lift" (`wild/render/index.ts` plainMaterial with a lift: the
 * wild island's rocks): the vertex colours lifted to a weathered grey.
 */
import {Fn, attribute, dot, float, materialColor, mix, positionWorld, smoothstep, vec2, vec3, vec4} from "three/tsl";
import type {MeshStandardNodeMaterial, Node, ShaderNodeObject} from "three/webgpu";
import {registerGpuPort} from "@/ark-scene/gpu/ports";
import {arkFbm, arkNoise} from "@/ark-scene/gpu/webgpu/noise";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = ShaderNodeObject<Node> & any;

/** (Three's own step multiplies by the vertex colours after `colorNode`: the GLSL works on the product, so do it here.) */
function diffuseOf(m: MeshStandardNodeMaterial): {diffuse: N; colour: N} {
    const colour = attribute("color", "vec3") as N;
    const own = m.vertexColors;
    m.vertexColors = false;
    const base = vec4(materialColor as N).rgb;
    return {diffuse: own ? base.mul(colour) : base, colour: own ? colour : vec3(1)};
}

function portFallsRock(material: object): void {
    const m = material as MeshStandardNodeMaterial;
    const {diffuse, colour} = diffuseOf(m);
    m.colorNode = (Fn(() => {
        const w = (positionWorld as N).toVar();
        const q = vec2(w.x.add(w.z.mul(0.7)), w.y).toVar();
        const grain = arkFbm(q.mul(1.9)).mul(0.55).add(arkNoise(q.mul(7.3)).mul(0.45));
        const band = arkNoise(vec2(q.x.mul(0.15), q.y.mul(3.1)));
        return vec4(diffuse.mul(float(0.78).add(grain.mul(0.36)).add(band.sub(0.5).mul(0.1))), 1);
    }) as unknown as () => N)();
    m.roughnessNode = mix(0.45, 0.92, smoothstep(0.03, 0.16, dot(colour, vec3(0.333))));
    m.needsUpdate = true;
}

function portLift(material: object, params: {lift: number}): void {
    const m = material as MeshStandardNodeMaterial;
    const {diffuse} = diffuseOf(m);
    m.colorNode = vec4(diffuse.mul(params.lift).add(0.012), 1);
    m.needsUpdate = true;
}

registerGpuPort("surfaces:falls-rock", (material) => portFallsRock(material));
registerGpuPort<{lift: number}>("surfaces:lift", (material, params) => portLift(material, params));
