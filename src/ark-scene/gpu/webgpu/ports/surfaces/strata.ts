/**
 * SURFACES → WebGPU: the bedded stone in TSL. "surfaces:falls-rock" (`falls.ts` rockMaterial: the falls' cliff and
 * ledges) from its `color_fragment` and `roughnessmap_fragment` steps: the stone's world-space grain and the beds'
 * faint banding, and wet (dark) stone shining. "surfaces:lift" (`wild/render/index.ts` plainMaterial with a lift: the
 * wild island's rocks): the vertex colours lifted to a weathered grey. "surfaces:veg-rock" (`vegetation.ts` rockMaterial:
 * the island's decor rocks), on RIG-FIX's "vegetation:foliage" colour: the ground's rock texture three ways (gradient
 * reads, the derivatives taken at the top), moss on the tops, the wet dark foot and the salt line, wet stone shining.
 */
import {Fn, If, abs, attribute, dFdx, dFdy, dot, float, int, materialColor, materialRoughness, mix, nodeObject, normalWorld, normalize, positionWorld, pow, reference, smoothstep, texture, vec2, vec3, vec4, property} from "three/tsl";
import {DataArrayTexture, type MeshStandardNodeMaterial, type Node, type ShaderNodeObject, type Texture} from "three/webgpu";
import {registerGpuPort} from "@/ark-scene/gpu/ports";
import {ARK_GROUND_TEXTURES} from "@/ark-scene/ground-textures";
import {arkFbm, arkNoise} from "@/ark-scene/gpu/webgpu/noise";
import "@/ark-scene/gpu/webgpu/texture-array-grad";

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

function portVegRock(material: object): void {
    const m = material as MeshStandardNodeMaterial;
    // (The foliage port's colour: the vertex colour, its own vertex-colour step off; the rock works on it, as the GLSL.)
    const before = m.colorNode;
    const roughBefore = m.roughnessNode;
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
    const wetness = property("float", "vegRockWet") as unknown as N;
    m.colorNode = (Fn(() => {
        wetness.assign(0);
        const base = (before ? vec4(before) : vec4(materialColor as N)).toVar();
        const w = (positionWorld as N).toVar();
        const n = normalize(normalWorld as N).toVar();
        const dx = dFdx(w).toVar();
        const dy = dFdy(w).toVar();
        const detail = vec3(1).toVar();
        If(groundReady.greaterThan(0.5), () => {
            const k0 = pow(abs(n), vec3(4));
            const k = k0.div(k0.x.add(k0.y).add(k0.z));
            const s = 0.45;
            const t = read(w.zy.mul(s), dx.zy.mul(s), dy.zy.mul(s)).rgb.mul(k.x)
                .add(read(w.xz.mul(s), dx.xz.mul(s), dy.xz.mul(s)).rgb.mul(k.y))
                .add(read(w.xy.mul(s), dx.xy.mul(s), dy.xy.mul(s)).rgb.mul(k.z));
            const d = t.div(vec3(0.227, 0.144, 0.08));
            detail.assign(mix(vec3(dot(d, vec3(0.3333))), d, 0.35));
        });
        const c = base.rgb.mul(detail).toVar();
        const top = smoothstep(0.55, 0.9, n.y).mul(smoothstep(0.4, 0.7, arkFbm(w.xz.mul(0.9).add(w.y))));
        const dry = smoothstep(0.35, 0.9, w.y);
        c.assign(mix(c, vec3(0.2, 0.27, 0.1).mul(arkNoise(w.xz.mul(6)).mul(0.6).add(0.7)), top.mul(dry).mul(0.8)));
        const wet = float(1).sub(smoothstep(0.1, 0.55, w.y)).toVar();
        c.mulAssign(mix(1, 0.55, wet));
        c.assign(mix(c, c.mul(1.25).add(0.025), smoothstep(0.5, 0.58, w.y).mul(float(1).sub(smoothstep(0.58, 0.75, w.y))).mul(0.6)));
        wetness.assign(wet);
        return vec4(c, base.a);
    }) as unknown as () => N)();
    m.roughnessNode = mix(float((roughBefore ?? materialRoughness) as N), 0.3, wetness);
    m.needsUpdate = true;
}

registerGpuPort("surfaces:veg-rock", (material) => portVegRock(material));
registerGpuPort("surfaces:falls-rock", (material) => portFallsRock(material));
registerGpuPort<{lift: number}>("surfaces:lift", (material, params) => portLift(material, params));
