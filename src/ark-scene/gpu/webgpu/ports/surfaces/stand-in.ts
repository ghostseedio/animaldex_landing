/**
 * SURFACES → WebGPU: a ShaderMaterial look's stand-in (as LOOK's `from-shader.ts`). The node renderer leaves
 * ShaderMaterials out (`core.ts`), so a port of one hands back a node material made here: the same blending, sides, depth
 * and fog flags, and the very `uniforms` object the ShaderMaterial had, kept as `.uniforms`. The scene's code goes on
 * writing `material.uniforms.x.value` (and adding uniforms) as before, and the port's nodes read those `{value}` objects
 * live (`ref`, `textureRef`).
 */
import {reference, texture} from "three/tsl";
import {DataTexture, MeshBasicNodeMaterial, RGBAFormat, UnsignedByteType, type Node, type ShaderMaterial, type ShaderNodeObject, type Texture} from "three/webgpu";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type N = ShaderNodeObject<Node> & any;
export type Uniforms = Record<string, {value: unknown}>;
export type ShaderStandIn = MeshBasicNodeMaterial & {uniforms: Uniforms};

export function standInFor(source: ShaderMaterial): ShaderStandIn {
    const m = new MeshBasicNodeMaterial() as ShaderStandIn;
    m.name = source.name;
    m.side = source.side;
    m.transparent = source.transparent;
    m.depthWrite = source.depthWrite;
    m.depthTest = source.depthTest;
    m.blending = source.blending;
    m.premultipliedAlpha = source.premultipliedAlpha;
    m.toneMapped = source.toneMapped;
    // (A ShaderMaterial is unfogged unless it says so; a node material is fogged by default.)
    m.fog = source.fog === true;
    m.visible = source.visible;
    m.uniforms = source.uniforms as Uniforms;
    return m;
}

/** A uniform's `{value}` read live each frame. */
export const ref = (u: Uniforms, name: string, type: string): N => reference("value", type, u[name]) as N;

/**
 * A 1×1 black texture for a texture uniform still null: a new one each sampler. (CALLS, r170, 12-05: materials built on
 * one shared placeholder kept it after a swap in all but the first built, and two samplers of one material on the same
 * placeholder collapsed into one binding, keyed by its uuid.)
 */
function placeholder(): Texture {
    const blank = new DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1, RGBAFormat, UnsignedByteType);
    blank.needsUpdate = true;
    return blank;
}

/**
 * A sampler of `u[name].value` (a uniform whose texture the scene sets or swaps after the port: the coral cover, the
 * other island's sea floor): `sample(uv)` (mip-mapped, as texture2D) or `sample(uv, 0)` (level 0: inside a branch, where
 * WGSL takes no derivatives). Each sample's node follows the uniform at each render; a null value is a 1×1 black.
 */
export function textureRef(u: Uniforms, name: string): (uv: N, level?: number) => N {
    const blank = placeholder();
    const current = () => (u[name]?.value as Texture | null) ?? blank;
    return (uv, level) => {
        // (The level in the node itself: `.level()` would hand back a copy without this update.)
        const node = (level === undefined ? texture(current(), uv) : texture(current(), uv, level)) as N;
        node.onRenderUpdate(() => {
            const next = current();
            if (node.value !== next) node.value = next;
        });
        return node;
    };
}
