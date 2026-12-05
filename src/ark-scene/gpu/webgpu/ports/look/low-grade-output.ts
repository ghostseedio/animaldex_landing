/**
 * LOOK → WebGPU: the low tier's grade (`grade-low.ts`, "look:low-grade") where the node renderer tone-maps. WebGL's low
 * tier draws straight to the screen and each material tone-maps itself, so the GLSL grades there (the colour just
 * tone-mapped, before its sRGB encoding). r170's WebGPURenderer tone-maps once instead, in its frame-buffer output: the
 * scene drawn to a linear target, then one quad `texture(fb).renderOutput(toneMapping, colorSpace)` to the canvas
 * (`Nodes.getOutputNode`). This puts the grade between that output's two steps (tone map, grade, encode): the same
 * place in the colour's life as the GLSL, once a pixel instead of once a fragment drawn.
 *
 * Only a picture drawn straight to the canvas goes through that output: the post chain's passes draw to their own
 * targets and its last quad has tone mapping off and a linear colour space (three's PostProcessing), so on medium and
 * high this never runs (their grade is the chain's, "look:grade"). The grade's uniform is zero there anyway: the scene
 * sets it only while the lights carry the hour's balance (`lighting.ts` setLowGrade under GRADE_IN_LIGHTS).
 */
import {screenUV, texture, vec4} from "three/tsl";
import {NoToneMapping, type Node, type ShaderNodeObject, type Texture, type WebGPURenderer} from "three/webgpu";
import {ARK_LOW_GRADE} from "@/ark-scene/grade-low";
import {lowGrade} from "@/ark-scene/gpu/webgpu/ports/look/grade";

type N = ShaderNodeObject<Node>;
type OutputNodes = {getOutputNode: (outputTexture: Texture) => N; __arkLowGrade?: true};

type OutputQuad = {material: {fragmentNode: unknown; needsUpdate: boolean}};
type RendererInside = {_nodes?: OutputNodes | null; _quad?: OutputQuad; _frameBufferTarget?: {texture: Texture} | null};

/**
 * Grade the renderer's frame-buffer output, once per renderer. Its node manager is made by its async `init`, and the
 * scene draws its first frame as soon as that resolves (three then keeps the output node it built until the tone
 * mapping or colour space changes), so the manager is patched the moment `init` sets it.
 */
export function lookLowGradeOutput(renderer: WebGPURenderer): void {
    const inside = renderer as unknown as RendererInside;
    const patch = (nodes: OutputNodes) => {
        if (nodes.__arkLowGrade) return;
        nodes.__arkLowGrade = true;
        const base = nodes.getOutputNode;
        nodes.getOutputNode = function (this: OutputNodes, outputTexture: Texture) {
            // (three's own first: it records the output's cache key, tone mapping and colour space, so a change rebuilds.)
            base.call(this, outputTexture);
            const colour = texture(outputTexture, screenUV) as unknown as N;
            const mapping = renderer.toneMapping;
            const mapped = (mapping !== NoToneMapping ? colour.toneMapping(mapping) : colour) as N;
            const graded = vec4(lowGrade(mapped.rgb, ARK_LOW_GRADE), mapped.a);
            // (The colour space three's output uses: the canvas's, or a linear target's.)
            const space = (renderer as unknown as {currentColorSpace?: string}).currentColorSpace ?? renderer.outputColorSpace;
            return graded.renderOutput(NoToneMapping, space) as unknown as N;
        };
    };
    if (inside._nodes) {
        patch(inside._nodes);
        // (Already drawing: the output quad's node made again, now graded.)
        const target = inside._frameBufferTarget;
        if (target && inside._quad) {
            inside._quad.material.fragmentNode = inside._nodes.getOutputNode(target.texture);
            inside._quad.material.needsUpdate = true;
        }
        return;
    }
    let nodes: OutputNodes | null = inside._nodes ?? null;
    Object.defineProperty(inside, "_nodes", {
        configurable: true,
        enumerable: true,
        get: () => nodes,
        set: (next: OutputNodes | null) => {
            nodes = next;
            if (next) patch(next);
        }
    });
}
