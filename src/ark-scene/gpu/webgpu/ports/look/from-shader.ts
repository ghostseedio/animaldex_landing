/**
 * LOOK → WebGPU: a ShaderMaterial look's stand-in. The node renderer leaves ShaderMaterials out (`core.ts`), so each
 * LOOK port of one hands back a node material made here: the same blending, sides, depth and fog flags, and the very
 * `uniforms` object the ShaderMaterial had, kept on the node material as `.uniforms`. The scene's code goes on writing
 * `material.uniforms.x.value` as before (it holds the returned material, typed as its ShaderMaterial), and the port's
 * nodes read those `{value}` objects live (`reference`).
 */
import {MeshBasicNodeMaterial, type ShaderMaterial} from "three/webgpu";

export type LookShaderStandIn = MeshBasicNodeMaterial & {uniforms: Record<string, {value: unknown}>};

export function standInFor(source: ShaderMaterial): LookShaderStandIn {
    const m = new MeshBasicNodeMaterial() as LookShaderStandIn;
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
    m.uniforms = source.uniforms as LookShaderStandIn["uniforms"];
    return m;
}
