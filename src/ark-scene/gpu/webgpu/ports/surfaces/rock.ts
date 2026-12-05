/**
 * SURFACES → WebGPU: the rocks ("surfaces:rock", `asset-rocks.ts` rockMaterial: the asset rocks, the island's own rocks,
 * the bare rock areas and the falls' cliff; inventory B5) in TSL, line for line from its `color_fragment` and
 * `roughnessmap_fragment` steps: the stone lifted to a weathered grey, the ground's rock texture three ways (gradient
 * reads, the derivatives taken at the top), lichen, the sea's wet mark and salt line, rain, the snow dusting up high.
 */
import {Fn, abs, attribute, dFdx, dFdy, dot, float, int, materialColor, max, mix, nodeObject, normalWorld, normalize, positionWorld, pow, reference, smoothstep, step, texture, vec3, vec4, If, property} from "three/tsl";
import {DataArrayTexture, type MeshStandardNodeMaterial, type Node, type ShaderNodeObject, type Texture} from "three/webgpu";
import {registerGpuPort} from "@/ark-scene/gpu/ports";
import {ARK_GROUND_TEXTURES} from "@/ark-scene/ground-textures";
import {arkEnv} from "@/ark-scene/gpu/webgpu/uniforms";
import {arkFbm, arkNoise} from "@/ark-scene/gpu/webgpu/noise";
import "@/ark-scene/gpu/webgpu/texture-array-grad";

type N = ShaderNodeObject<Node> & any;

/** What `rockMaterial` hands its port: the snow dusting's heights (m). */
export type RockPortParams = {dustFrom: number; dustFull: number};

function portRock(material: object, params: RockPortParams): void {
    const m = material as MeshStandardNodeMaterial;
    const groundReady = reference("value", "float", ARK_GROUND_TEXTURES.ready) as N;
    // (A material's own placeholder: r170 binds one texture once, by its uuid.)
    const none = new DataArrayTexture(new Uint8Array(4 * 9), 1, 1, 9);
    none.needsUpdate = true;
    const src = ARK_GROUND_TEXTURES.albedo as {value: Texture | null};
    const read = (uv: N, gx: N, gy: N): N => {
        const node = texture(src.value ?? none, uv) as unknown as {depthNode: N; gradNode: N[]; onRenderUpdate: (f: () => void) => unknown};
        node.depthNode = nodeObject(int(5)) as N;
        node.gradNode = [gx, gy];
        node.onRenderUpdate(function (this: {value: Texture}) {
            this.value = src.value ?? none;
        });
        return node as unknown as N;
    };
    // (Declared, not `toVar`: r170 emits a shared var's initialiser again in each slot that builds it, so the other
    // slots read its starting value, never the colour step's. Set at the colour step's top. SURFACES 12-06.)
    const rockWet = property("float", "rockWet") as unknown as N;
    // (Three's own step multiplies by the vertex colours after `colorNode`: the GLSL works on the product.)
    const vertexColours = m.vertexColors;
    m.vertexColors = false;
    const diffuse0 = vertexColours ? vec4(materialColor as N).rgb.mul(attribute("color", "vec3")) : vec4(materialColor as N).rgb;
    m.colorNode = (Fn(() => {
        rockWet.assign(0);
        const w = (positionWorld as N).toVar();
        const n = normalize(normalWorld as N).toVar();
        const dx = dFdx(w).toVar();
        const dy = dFdy(w).toVar();
        const c = diffuse0.mul(1.45).add(0.012).toVar();
        If(groundReady.greaterThan(0.5), () => {
            const k0 = pow(abs(n), vec3(4));
            const k = k0.div(k0.x.add(k0.y).add(k0.z));
            const s = 0.9;
            const t = read(w.zy.mul(s), dx.zy.mul(s), dy.zy.mul(s)).rgb.mul(k.x)
                .add(read(w.xz.mul(s), dx.xz.mul(s), dy.xz.mul(s)).rgb.mul(k.y))
                .add(read(w.xy.mul(s), dx.xy.mul(s), dy.xy.mul(s)).rgb.mul(k.z));
            c.mulAssign(mix(1, dot(t.div(vec3(0.227, 0.144, 0.08)), vec3(0.3333)), 0.45));
        });
        const h = w.y.sub(arkEnv.seaLevel).toVar();
        const dry = smoothstep(0.7, 1.4, h);
        const lichen = smoothstep(0.55, 0.72, arkFbm(w.xz.mul(2.3).add(w.y.mul(1.7)))).mul(smoothstep(-0.1, 0.5, n.y)).mul(dry);
        const orange = step(0.78, arkNoise(w.xz.mul(0.9).add(w.y)));
        c.assign(mix(c, mix(vec3(0.42, 0.44, 0.33), vec3(0.62, 0.33, 0.1), orange).mul(arkNoise(w.xz.mul(9)).mul(0.3).add(0.8)), lichen.mul(0.55)));
        const wet = float(1).sub(smoothstep(0.15, 0.6, h)).toVar();
        c.mulAssign(mix(1, 0.66, wet));
        c.assign(mix(c, c.mul(1.3).add(0.03), smoothstep(0.55, 0.62, h).mul(float(1).sub(smoothstep(0.62, 0.8, h))).mul(0.55)));
        rockWet.assign(max(wet, arkEnv.wetness.mul(0.7)));
        c.mulAssign(mix(1, 0.72, arkEnv.wetness.mul(float(1).sub(wet))));
        const snowy = smoothstep(params.dustFrom, params.dustFull, w.y).mul(smoothstep(0.68, 0.92, n.y)).mul(smoothstep(0.42, 0.62, arkFbm(w.xz.mul(1.7).add(w.y.mul(0.6)))));
        c.assign(mix(c, vec3(0.86, 0.88, 0.9), snowy.mul(0.9).clamp(0, 0.9)));
        return vec4(c, 1);
    }) as unknown as () => N)();
    m.roughnessNode = mix(float(m.roughness), 0.28, rockWet);
    m.needsUpdate = true;
}

registerGpuPort<RockPortParams>("surfaces:rock", (material, params) => portRock(material, params));
