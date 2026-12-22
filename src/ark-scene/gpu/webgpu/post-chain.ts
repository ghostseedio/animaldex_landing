/**
 * WEBGPU: the scene's post chain in the node build (`post.ts` drives it through `gpuService("core:post")`), three's
 * `PostProcessing` in place of the WebGL EffectComposer, tier by tier as `post.ts` builds that:
 * - high: the scene, its bloom (UnrealBloom's strength, radius and threshold), the tilt-shift, the output transform
 *   (ACES, sRGB), the grade, SMAA;
 * - medium: the scene, the tilt-shift, the output, the grade, FXAA;
 * - low: none (the scene drawn straight to the canvas; its grade in the lights, as on WebGL).
 * The tilt-shift is three's (Horizontal/VerticalTiltShiftShader: nine taps a direction, spread by the distance from
 * the picture's middle), two passes. The grade is LOOK's (`look:grade`, `ports/look/grade.ts`): without it the lights
 * carry the hour's balance on every tier.
 * - Photo mode (`post.ts` setPhoto, as WebGL's `photo-post.ts`): the depth of field on the scene's colour by its depth
 *   (medium and high, LOOK's `look:photo-dof`), before the bloom; the photo's filter (`look:photo-filter`) after the
 *   grade, before the anti-aliasing. On low a chain of its own while a photo is framed (drawn on demand): the scene, the
 *   low tier's output (`look:low-picture`: tone map, its grade, encoding), the filter, FXAA.
 * - GTAO (high, LOOK's `look:gtao`): on the scene's colour before the bloom.
 * - The light shafts (high, LOOK's `look:light-shafts`): after the grade, before the photo's filter and the
 *   anti-aliasing, only while the sun throws them (`setShafts`: an output without them otherwise, as the tilt-shift's).
 */
import {DepthStencilFormat, PostProcessing, UnsignedInt248Type, Vector2, type Camera, type RenderTarget, type Scene, type WebGPURenderer} from "three/webgpu";
import {Fn, abs, convertToTexture, float, pass, renderOutput, uniform, uv, vec2, vec4, type ShaderNodeObject} from "three/tsl";
import type {Node, TextureNode} from "three/webgpu";
import {bloom} from "three/examples/jsm/tsl/display/BloomNode.js";
import {fxaa} from "three/examples/jsm/tsl/display/FXAANode.js";
import {smaa} from "three/examples/jsm/tsl/display/SMAANode.js";
import {gpuService, registerGpuService, type NodePostChain, type NodePostFactory} from "@/ark-scene/gpu/ports";
import {DOF_MAX_SHARE, PHOTO_FOCUS_NEAREST, type PhotoFocus} from "@/ark-scene/photo-post";

type N = ShaderNodeObject<Node>;
type T = ShaderNodeObject<TextureNode>;
/** (r170's node types do not agree among themselves (a uniform, a texture, an output are each "not a Node"): one cast.) */
const node = (value: unknown) => value as N;
/** LOOK's grade: the sRGB picture's texel at `uv` graded (and vignetted, dithered). */
export type GradeNode = (texel: N, uv: N) => N;
/** LOOK's photo depth of field: the scene's linear colour blurred by its depth (`photo-post.ts` DOF_FRAGMENT). */
export type PhotoDofNode = (colour: T, depth: T, uv: N, params: {near: N; far: N; focus: N; aperture: N; maxPixels: N; texel: N}) => N;
/** LOOK's photo filter on the encoded picture's texel at `uv`; the low tier's picture from the linear colour. */
export type PhotoFilterNode = (texel: N, uv: N) => N;
export type LowPictureNode = (linear: N) => N;
/** LOOK's ambient occlusion (high): `colour` occluded by `depth`, and what it made for the chain to let go. */
export type GtaoNode = (colour: N, depth: T, camera: Camera) => {colour: N; made: Array<{dispose?: () => void}>};
/** LOOK's light shafts (high) on the graded picture at `uv`: the sun's uv, the rays' strength, the picture's aspect. */
export type LightShaftNode = (picture: T, uv: N, params: {sun: N; strength: N; aspect: N}) => N;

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
    /** The tier's outputs (with the tilt-shift or without, with the shafts or without), each built once when first
     * drawn: a swap is a new output, no new targets. */
    private outputFor: ((tilt: boolean, shafts: boolean) => N) | null = null;
    private made: Disposable[] = [];
    private bloomNode: {strength: {value: number}; radius: {value: number}} | null = null;
    private readonly across = uniform(0);
    private readonly down = uniform(0);
    private tiltOn = false;
    /** The light shafts (high): where the sun is on the picture, their strength and the aspect; drawn while on. */
    private readonly shaftSun = uniform(new Vector2(0.5, 0.5));
    private readonly shaftStrength = uniform(0);
    private readonly shaftAspect = uniform(1);
    private shaftsOn = false;
    grades = false;
    /** Photo mode: framed (with its depth of field or not), where it is sharp and how much the rest blurs. */
    private photo: {dof: boolean} | null = null;
    private readonly focus = uniform(10);
    private readonly aperture = uniform(0);

    constructor(private readonly renderer: WebGPURenderer, private readonly scene: Scene, private readonly camera: Camera) {}

    build(tier: "high" | "medium" | "low") {
        this.dispose();
        const grade = gpuService<GradeNode>("look:grade");
        this.grades = Boolean(grade);
        // (Low: the scene straight to the canvas, but for a framed photo.)
        if (tier === "low" && !this.photo) return;
        const filter = this.photo ? gpuService<PhotoFilterNode>("look:photo-filter") : null;
        const dof = this.photo?.dof && tier !== "low" ? gpuService<PhotoDofNode>("look:photo-dof") : null;
        const lowPicture = tier === "low" ? gpuService<LowPictureNode>("look:low-picture") : null;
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
        if (dof) {
            const target = (scenePass as unknown as {renderTarget: RenderTarget}).renderTarget;
            const camera = this.camera as Camera & {near: number; far: number};
            const texel = uniform(new Vector2());
            texel.onRenderUpdate(() => texel.value.set(1 / Math.max(target.width, 1), 1 / Math.max(target.height, 1)));
            colour = dof(scenePass.getTextureNode("output") as unknown as T, scenePass.getTextureNode("depth") as unknown as T, node(uv()), {
                near: node(uniform(0.1).onRenderUpdate(() => camera.near)),
                far: node(uniform(1000).onRenderUpdate(() => camera.far)),
                focus: node(this.focus),
                aperture: node(this.aperture),
                maxPixels: node(uniform(0).onRenderUpdate(() => DOF_MAX_SHARE * target.height)),
                texel: node(texel)
            });
        }
        if (tier === "high") {
            // (The ambient occlusion on the scene's colour before its bloom, as WebGL's GTAOPass.)
            // (Development: __arkGtaoOff, for the frame-time A/B.)
            const gtaoOff = process.env.NODE_ENV !== "production" && (globalThis as {__arkGtaoOff?: boolean}).__arkGtaoOff === true;
            const gtao = gtaoOff ? null : gpuService<GtaoNode>("look:gtao")?.(colour, scenePass.getTextureNode("depth") as unknown as T, this.camera);
            if (gtao) {
                colour = gtao.colour;
                this.made.push(...gtao.made);
            }
            const b = bloom(colour, 0.22, 0.55, 0.92);
            this.made.push(b as unknown as Disposable);
            this.bloomNode = b as unknown as {strength: {value: number}; radius: {value: number}};
            // (Laid on as UnrealBloomPass lays it: three's AdditiveBlending, not premultiplied, is SRC_ALPHA + ONE, so its
            // colour counts times its alpha (the strength × the mips' summed factors, ≈ 0.66 by day): added whole, the
            // high tier's bloom was half as strong again as WebGL's, the sky and the horizon's haze over hills and crowns.)
            const bloomed = node(b);
            // (Opaque after: the alpha the scene pass leaves under 1 (no longer lifted by the bloom's own, as an added vec4 did)
            // let the page behind the canvas through, every high-tier picture too bright.)
            colour = node(vec4(colour.rgb.add(bloomed.rgb.mul(bloomed.a)), 1));
        }
        const shafts = tier === "high" ? gpuService<LightShaftNode>("look:light-shafts") : null;
        const finish = (linear: N, withShafts: boolean): N => {
            let picture = lowPicture ? lowPicture(linear) : node(renderOutput(linear));
            if (grade && tier !== "low") picture = grade(node(convertToTexture(picture)), node(uv()));
            if (withShafts && shafts) picture = shafts(node(convertToTexture(picture)) as unknown as T, node(uv()), {sun: node(this.shaftSun), strength: node(this.shaftStrength), aspect: node(this.shaftAspect)});
            if (filter) picture = filter(node(convertToTexture(picture)), node(uv()));
            const aa = tier === "high" ? smaa(picture) : fxaa(picture);
            this.made.push(aa as unknown as Disposable);
            return node(aa);
        };
        const across = tiltPass(convertToTexture(colour) as T, node(this.across), true);
        const tilted = tiltPass(convertToTexture(across) as T, node(this.down), false);
        const outputs = new Map<string, N>();
        this.outputFor = (tilt, on) => {
            const key = `${tilt}|${on && shafts !== null}`;
            let output = outputs.get(key);
            if (!output) outputs.set(key, (output = finish(tilt ? tilted : colour, on && shafts !== null)));
            return output;
        };
        post.outputNode = this.outputFor(this.tiltOn, this.shaftsOn);
        this.post = post;
    }

    /** The output for the tilt-shift's and the shafts' state now (a new one drawn from the next frame). */
    private choose() {
        if (!this.post || !this.outputFor) return;
        const output = this.outputFor(this.tiltOn, this.shaftsOn);
        if (this.post.outputNode === output) return;
        this.post.outputNode = output;
        this.post.needsUpdate = true;
    }

    setTilt(across: number, down: number, on: boolean) {
        this.across.value = across;
        this.down.value = down;
        if (on === this.tiltOn) return;
        this.tiltOn = on;
        this.choose();
    }

    setShafts(x: number, y: number, strength: number, aspect: number) {
        this.shaftSun.value.set(x, y);
        this.shaftStrength.value = strength;
        this.shaftAspect.value = aspect;
        const on = strength > 0.01;
        if (on === this.shaftsOn) return;
        this.shaftsOn = on;
        this.choose();
    }

    /** Photo mode on (with or without its depth of field) or off: the chain is built again after (`post.ts`). */
    setPhoto(photo: {dof: boolean} | null) {
        this.photo = photo;
    }

    setPhotoFocus(focus: PhotoFocus) {
        this.focus.value = Math.max(focus.distance, PHOTO_FOCUS_NEAREST);
        this.aperture.value = Math.min(Math.max(focus.aperture, 0), 1);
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
        this.outputFor = null;
        this.bloomNode = null;
    }
}

registerGpuService<NodePostFactory>("core:post", (renderer, scene, camera) => new ArkNodePost(renderer as WebGPURenderer, scene as Scene, camera as Camera));
