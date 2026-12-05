/**
 * WEBGPU: the scene's post chain in the node build (`post.ts` drives it through `gpuService("core:post")`), three's
 * `PostProcessing` in place of the WebGL EffectComposer, tier by tier as `post.ts` builds that:
 * - high: the scene, its bloom (UnrealBloom's strength, radius and threshold), the tilt-shift, the output transform
 *   (ACES, sRGB), the grade, SMAA;
 * - medium: the scene, the tilt-shift, the output, the grade, FXAA;
 * - low: none (the scene drawn straight to the canvas; its grade in the lights, as on WebGL).
 * The tilt-shift is three's (Horizontal/VerticalTiltShiftShader: nine taps a direction, spread by the distance from
 * the picture's middle), two passes. The grade is LOOK's (`look:grade`, `ports/look/grade.ts`): without it the lights
 * carry the hour's balance on every tier. Not yet: GTAO (high), the light shafts (high), the photo filter and depth of
 * field (photo mode).
 */
import {DepthStencilFormat, PostProcessing, UnsignedInt248Type, type Camera, type RenderTarget, type Scene, type WebGPURenderer} from "three/webgpu";
import {Fn, abs, convertToTexture, float, pass, renderOutput, uniform, uv, vec2, vec4, type ShaderNodeObject} from "three/tsl";
import type {Node, TextureNode} from "three/webgpu";
import {bloom} from "three/examples/jsm/tsl/display/BloomNode.js";
import {fxaa} from "three/examples/jsm/tsl/display/FXAANode.js";
import {smaa} from "three/examples/jsm/tsl/display/SMAANode.js";
import {gpuService, registerGpuService, type NodePostChain, type NodePostFactory} from "@/ark-scene/gpu/ports";

type N = ShaderNodeObject<Node>;
type T = ShaderNodeObject<TextureNode>;
/** (r170's node types do not agree among themselves (a uniform, a texture, an output are each "not a Node"): one cast.) */
const node = (value: unknown) => value as N;
/** LOOK's grade: the sRGB picture's texel at `uv` graded (and vignetted, dithered). */
export type GradeNode = (texel: N, uv: N) => N;

const TAPS: ReadonlyArray<readonly [number, number]> = [[-4, 0.051], [-3, 0.0918], [-2, 0.12245], [-1, 0.1531], [0, 0.1633], [1, 0.1531], [2, 0.12245], [3, 0.0918], [4, 0.051]];

/** One direction of three's tilt-shift: `amount` the blur at the picture's top or bottom, none at its middle. */
function tiltPass(source: T, amount: N, across: boolean): N {
    return node(
        Fn(() => {
            const at = uv();
            const spread = amount.mul(abs(float(0.5).sub(at.y)));
            let sum = node(vec4(0));
            for (const [k, w] of TAPS) {
                const offset = across ? vec2(spread.mul(k), 0) : vec2(0, spread.mul(k));
                sum = sum.add(source.uv(at.add(offset)).mul(w));
            }
            return sum;
        })()
    );
}

type Disposable = {dispose?: () => void};

/** Each renderer's scene pass target (the warm-up compiles into the target the frame draws the scene into, `warm.ts`). */
const passTargets = new WeakMap<object, RenderTarget>();
export const scenePassTarget = (renderer: object): RenderTarget | null => passTargets.get(renderer) ?? null;

class ArkNodePost implements NodePostChain {
    private post: PostProcessing | null = null;
    /** The tier's two outputs (with the tilt-shift and without), built once: a swap is a new output, no new targets. */
    private outputs: {tilted: N; sharp: N} | null = null;
    private made: Disposable[] = [];
    private bloomNode: {strength: {value: number}; radius: {value: number}} | null = null;
    private readonly across = uniform(0);
    private readonly down = uniform(0);
    private tiltOn = false;
    grades = false;

    constructor(private readonly renderer: WebGPURenderer, private readonly scene: Scene, private readonly camera: Camera) {}

    build(tier: "high" | "medium" | "low") {
        this.dispose();
        const grade = gpuService<GradeNode>("look:grade");
        this.grades = Boolean(grade);
        if (tier === "low") return;
        const post = new PostProcessing(this.renderer);
        // (The output transform is placed by hand: the grade and the anti-aliasing work on the sRGB picture, as WebGL's.)
        post.outputColorTransform = false;
        // (With the renderer's stencil (the animals' planar shadows test it, `ports/rig/planar.ts`): r170's pass has a
        // depth-only texture, and a pipeline testing the stencil on it is invalid (the shadows never drawn on medium/high).)
        const stencil = (this.renderer as unknown as {stencil?: boolean}).stencil === true;
        const scenePass = pass(this.scene, this.camera, stencil ? ({stencilBuffer: true} as never) : undefined);
        if (stencil) {
            const depth = (scenePass as unknown as {renderTarget: RenderTarget}).renderTarget.depthTexture as unknown as {format: number; type: number};
            depth.format = DepthStencilFormat;
            depth.type = UnsignedInt248Type;
        }
        this.made.push(scenePass as unknown as Disposable);
        passTargets.set(this.renderer, (scenePass as unknown as {renderTarget: RenderTarget}).renderTarget);
        let colour = node(scenePass.getTextureNode("output"));
        if (tier === "high") {
            const b = bloom(colour, 0.22, 0.55, 0.92);
            this.made.push(b as unknown as Disposable);
            this.bloomNode = b as unknown as {strength: {value: number}; radius: {value: number}};
            colour = colour.add(b);
        }
        const finish = (linear: N): N => {
            let picture = node(renderOutput(linear));
            if (grade) picture = grade(node(convertToTexture(picture)), node(uv()));
            const aa = tier === "high" ? smaa(picture) : fxaa(picture);
            this.made.push(aa as unknown as Disposable);
            return node(aa);
        };
        const across = tiltPass(convertToTexture(colour) as T, node(this.across), true);
        const tilted = tiltPass(convertToTexture(across) as T, node(this.down), false);
        this.outputs = {tilted: finish(tilted), sharp: finish(colour)};
        post.outputNode = this.tiltOn ? this.outputs.tilted : this.outputs.sharp;
        this.post = post;
    }

    setTilt(across: number, down: number, on: boolean) {
        this.across.value = across;
        this.down.value = down;
        if (on === this.tiltOn) return;
        this.tiltOn = on;
        if (this.post && this.outputs) {
            this.post.outputNode = on ? this.outputs.tilted : this.outputs.sharp;
            this.post.needsUpdate = true;
        }
    }

    setBloom(strength: number, radius: number) {
        if (!this.bloomNode) return;
        this.bloomNode.strength.value = strength;
        this.bloomNode.radius.value = radius;
    }

    render(): boolean {
        if (!this.post) return false;
        this.post.render();
        return true;
    }

    dispose() {
        passTargets.delete(this.renderer);
        for (const made of this.made) made.dispose?.();
        this.made = [];
        this.post = null;
        this.outputs = null;
        this.bloomNode = null;
    }
}

registerGpuService<NodePostFactory>("core:post", (renderer, scene, camera) => new ArkNodePost(renderer as WebGPURenderer, scene as Scene, camera as Camera));
