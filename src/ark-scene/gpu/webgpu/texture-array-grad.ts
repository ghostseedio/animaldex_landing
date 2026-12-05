/**
 * WEBGPU: r170 drops a texture array's layer from a gradient read (`TextureNode.grad()` with `.depth()`): WGSL's
 * `textureSampleGrad` and the WebGL2 backend's `textureGrad` are written with the coordinates alone, an error in WGSL
 * and a wrong-sized read in GLSL. Arrays read with gradients (the town's ground and paving layers, `ports/calls/
 * town-surfaces.ts`: WGSL takes no implicit derivatives in non-uniform control flow, so their reads carry their own)
 * get the layer: WGSL `textureSampleGrad(t, s, uv, layer, ddx, ddy)`, GLSL `textureGrad(t, vec3(uv, layer), ddx, ddy)`.
 * Every other read is three's own. Installed once, on import.
 */
import {TextureNode} from "three/webgpu";

type Builder = {renderer: {backend: {isWebGPUBackend?: boolean}}};
type Generate = (builder: Builder, property: string, uv: string, level: string | null, bias: string | null, depth: string | null, compare: string | null, grad: string[] | null) => string;

const proto = TextureNode.prototype as unknown as {generateSnippet: Generate; arkArrayGrad?: boolean};
if (!proto.arkArrayGrad) {
    proto.arkArrayGrad = true;
    const own = proto.generateSnippet;
    proto.generateSnippet = function (this: unknown, builder, property, uv, level, bias, depth, compare, grad) {
        if (depth && grad && !level && !bias && !compare) {
            return builder.renderer.backend.isWebGPUBackend
                ? `textureSampleGrad( ${property}, ${property}_sampler, ${uv}, i32( ${depth} ), ${grad[0]}, ${grad[1]} )`
                : `textureGrad( ${property}, vec3( ${uv}, float( ${depth} ) ), ${grad[0]}, ${grad[1]} )`;
        }
        return own.call(this, builder, property, uv, level, bias, depth, compare, grad);
    };
}
