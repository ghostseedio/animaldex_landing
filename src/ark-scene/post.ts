/**
 * The finish on the picture, in three tiers (`three/examples/jsm/postprocessing`):
 *
 * - high: ground-truth ambient occlusion (GTAO), a soft bloom on the
 *   brightest highlights, tilt-shift depth of field when the world is seen
 *   from far (the miniature look), a colour grade and vignette, SMAA;
 * - medium: tilt-shift, grade and vignette, FXAA;
 * - low: none — straight to the screen.
 *
 * The scene picks the tier (`tierFor`, then drops one if frames run long).
 */

import {AdditiveBlending, HalfFloatType, ShaderChunk, Vector2, WebGLRenderTarget, type Camera, type InstancedMesh, type Material, type Mesh, type Object3D, type Scene, type Sprite, type WebGLRenderer} from "three";
import {EffectComposer} from "three/examples/jsm/postprocessing/EffectComposer.js";
import {RenderPass} from "three/examples/jsm/postprocessing/RenderPass.js";
import {GTAOPass} from "three/examples/jsm/postprocessing/GTAOPass.js";
import {UnrealBloomPass} from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import {ShaderPass} from "three/examples/jsm/postprocessing/ShaderPass.js";
import {OutputPass} from "three/examples/jsm/postprocessing/OutputPass.js";
import {SMAAPass} from "three/examples/jsm/postprocessing/SMAAPass.js";
import {FXAAShader} from "three/examples/jsm/shaders/FXAAShader.js";
import {HorizontalTiltShiftShader} from "three/examples/jsm/shaders/HorizontalTiltShiftShader.js";
import {VerticalTiltShiftShader} from "three/examples/jsm/shaders/VerticalTiltShiftShader.js";
import {chooseTier, desktopStartTier, deviceSignals, tierOnTrial} from "@/ark-scene/streaming/tiers";
import {TierTrial, type TrialStore, type TrialWhy} from "@/ark-scene/runtime/trial";
import {arkCpuScore, tierForCpu} from "@/ark-scene/runtime/pace";
import {SUN_GLOW} from "@/ark-scene/sun-glow";
import {PhotoScenePass, PhotoShader, type PhotoFocus} from "@/ark-scene/photo-post";
import {ARK_GRADE, GRADE_GLSL, GRADE_IN_LIGHTS} from "@/ark-scene/grade";
import {ARK_SUN} from "@/ark-scene/glsl";
import {LightShaftShader, shaftsFor} from "@/ark-scene/light-shafts";
import {MIST_TIER} from "@/ark-scene/mist";
import {gpuService, type NodePostChain, type NodePostFactory} from "@/ark-scene/gpu/ports";

/**
 * GPU-BLACK: on an NVIDIA GPU the environment map's cube-UV lookup (three's PMREM blur and every material's
 * reflections) can come out NaN or infinite, and NaN texels in the map turn whole frames black through the bloom.
 * Such a lookup reads the face's first texel instead, and a texel that is not a number reads as black (Metal never
 * gets there).
 */
ShaderChunk.cube_uv_reflection_fragment = ShaderChunk.cube_uv_reflection_fragment
    .replace("uv = getUV( direction, face ) * ( faceSize - 2.0 ) + 1.0;", "$&\n\t\tif ( any( isnan( uv ) ) || any( isinf( uv ) ) ) uv = vec2( 1.0 );")
    .replace("vec3 bilinearCubeUV(", "vec3 arkFinite( vec3 c ) { return any( isnan( c ) ) || any( isinf( c ) ) ? vec3( 0.0 ) : c; }\n\t$&")
    .replace("return texture2DGradEXT( envMap, uv, vec2( 0.0 ), vec2( 0.0 ) ).rgb;", "return arkFinite( texture2DGradEXT( envMap, uv, vec2( 0.0 ), vec2( 0.0 ) ).rgb );")
    .replace("return texture2D( envMap, uv ).rgb;", "return arkFinite( texture2D( envMap, uv ).rgb );");

export type QualityTier = "high" | "medium" | "low";

/**
 * A first guess from what the device says about itself (Part B: `streaming/tiers.ts` chooseTier, the device's memory
 * as the browser or the app reports it, and its cores and pointer).
 */
export function tierFor(appMemoryGB?: number | null): QualityTier {
    if (typeof window === "undefined") return "medium";
    const signals = deviceSignals(appMemoryGB);
    const tier = chooseTier(signals);
    // A desktop pointer: never the high tier from the start (PERF-WEB, `streaming/tiers.ts` desktopStartTier).
    if (!signals.coarse) return desktopStartTier(tier);
    // Mobile performance lane: on a touch device, a slow main thread starts on the low tier (a short benchmark, once a
    // page: the prebuild and the mount ask the same question and must get the same answer).
    cpuScoreMs ??= arkCpuScore();
    const byCpu = tierForCpu(tier, cpuScoreMs);
    // A device that hides what it is (iOS WebKit: `streaming/tiers.ts` hidesCores) starts on the medium tier on trial:
    // the low tier instead if it did not hold it lately (`runtime/trial.ts`).
    if (byCpu !== "medium" || !tierOnTrial(signals)) return byCpu;
    trial ??= startTrial();
    return trial.tier;
}

/** The tier's trial on this page (null: the tier is the device's own answer), started once a page. */
let trial: TierTrial | null = null;
function startTrial(): TierTrial {
    let store: TrialStore | null = null;
    try {
        store = window.localStorage;
    } catch {
        store = null;
    }
    const visible = () => document.visibilityState !== "hidden";
    const started = new TierTrial(store, Date.now(), visible());
    if (!started.on) return started;
    // The page's own life: on screen, put away, gone. (Listeners for the page's life: the trial is the page's, not a scene's.)
    let timer: ReturnType<typeof setTimeout> | null = null;
    const seen = (shown: boolean) => {
        if (timer !== null) clearTimeout(timer);
        timer = null;
        const left = started.seen(shown, Date.now());
        if (left === null) return;
        timer = setTimeout(() => {
            timer = null;
            if (!started.tick(Date.now())) seen(visible());
        }, left + 250);
    };
    document.addEventListener("visibilitychange", () => seen(visible()));
    window.addEventListener("pagehide", () => seen(false));
    window.addEventListener("pageshow", () => seen(visible()));
    seen(visible());
    return started;
}

/** The scene dropped the tier this page started on (the pacing, or the memory check): remembered, if it was on trial. */
export function tierTrialFailed(why: TrialWhy) {
    trial?.failed(why, Date.now());
}

/** The tier this page started on is on trial now (the pacing is stricter with it: `runtime/pace.ts` rule 5). */
export function tierTrialOn(): boolean {
    return Boolean(trial?.on);
}

/** For the frame profiler's overlay: the medium tier on trial, held, or why the low tier instead; null where the tier is the device's own answer. */
export function tierTrialState(): "trial" | "held" | TrialWhy | null {
    return trial ? trial.state : null;
}

/** This page's main-thread benchmark (`runtime/pace.ts` arkCpuScore), once. */
let cpuScoreMs: number | null = null;
export function arkCpuScoreMs(): number | null {
    return cpuScoreMs;
}

export function lowerTier(tier: QualityTier): QualityTier {
    return tier === "high" ? "medium" : "low";
}

/**
 * The hour's grade (`grade.ts`: by day warm highlights, cool shadows, a touch more colour; a cool soft dawn, a warm
 * golden hour, the blue hour, a deep blue night) and a soft vignette, on the sRGB picture.
 */
const GradeShader = {
    uniforms: {
        tDiffuse: {value: null},
        vignette: {value: 0.07},
        arkGrade: ARK_GRADE
    },
    vertexShader: `
varying vec2 vUv;
void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,
    fragmentShader: `
uniform sampler2D tDiffuse;
uniform float vignette;
uniform vec4 arkGrade[3];
varying vec2 vUv;
void main() {
    vec4 texel = texture2D(tDiffuse, vUv);
    vec3 c = texel.rgb;
    float l;
    ${GRADE_GLSL}
    vec2 d = (vUv - 0.5) * vec2(1.15, 1.0);
    c *= mix(1.0, 1.0 - vignette, smoothstep(0.3, 0.85, length(d)));
    // Dither (graphics pass): a sub-step of noise so sky and water gradients don't band on 8-bit screens.
    float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    c += (n - 0.5) / 255.0;
    gl_FragColor = vec4(clamp(c, 0.0, 1.0), texel.a);
}`
};

/**
 * What the high tier's ambient occlusion leaves out of its depth and normal pass, which draws every visible object with
 * one opaque normal material and none of the object's own shader:
 *
 * - glows: a sprite stood in it as a solid square and the occlusion shaded a dark frame round each lamp (batch 6), so
 *   sprites and additive, depth-less layers (light shafts);
 * - the rigged animals (lane ark-lake-ghost): their pose is made in their own vertex shader from the bone texture
 *   (`animal-material.ts` arkRigA/arkRigB), so the pass drew each one in its rest pose where its instance stands, a
 *   figure the picture does not show: a bird afloat cast its standing self in occlusion on the water beside it (on the
 *   v2 lake, a bright teal duplicate). Their contact shadows ground them; the far and near models stay in.
 */
export function gtaoLeavesOut(object: Object3D): boolean {
    if ((object as Sprite).isSprite) return true;
    // p4 (waterfall): see-through layers drawn in their own shaders (the falls' water and mist) mark themselves.
    if (object.userData.gtaoSkip === true) return true;
    // GPU-BLACK: a mesh with no normals (a layer drawn in its own shader: the surf round the sea stacks, the rain, insect
    // wings, webs) has none for the pass's normal material, which reads (0,0,0) and writes normalize(0), a NaN. Metal folds
    // it away; an NVIDIA GPU carries it through the occlusion, the bloom and the blurs into black blocks.
    if ((object as Mesh).isMesh && !(object as Mesh).geometry.getAttribute("normal")) return true;
    const material = (object as Mesh).material as Material | Material[] | undefined;
    if (!!material && !Array.isArray(material) && material.blending === AdditiveBlending && !material.depthWrite) return true;
    return Boolean((object as InstancedMesh).isInstancedMesh && (object as InstancedMesh).geometry?.getAttribute("arkRigA"));
}

/** LONGFORM-2: every pixel made finite (a NaN or an infinity reads black), before the bloom spreads it (`ArkPost.build`). */
const FiniteShader = {
    name: "ArkFinite",
    uniforms: {tDiffuse: {value: null}},
    vertexShader: "varying vec2 vUv;\nvoid main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: "uniform sampler2D tDiffuse;\nvarying vec2 vUv;\nvoid main() {\n\tvec4 c = texture2D(tDiffuse, vUv);\n\tbvec4 bad = equal(floatBitsToUint(c) & uvec4(0x7f800000u), uvec4(0x7f800000u));\n\tgl_FragColor = any(bad.rgb) ? vec4(0.0, 0.0, 0.0, 1.0) : bad.a ? vec4(c.rgb, 1.0) : c;\n}"
};

/** The bloom's strength (high tier), as it was before lane LOOK; a low sun adds to it (`SUN_GLOW`). */
const BLOOM_STRENGTH = 0.22;

export class ArkPost {
    private composer: EffectComposer | null = null;
    private tiltH: ShaderPass | null = null;
    private tiltV: ShaderPass | null = null;
    private fxaa: ShaderPass | null = null;
    /** Lane LOOK item 6: the light shafts (high only; off while the sun is high, set or behind the camera). */
    private shafts: ShaderPass | null = null;
    private bloom: UnrealBloomPass | null = null;
    /** Lane LOOK photo mode: framing a photo (`setPhoto`), with or without its depth of field. */
    private photo: {dof: boolean} | null = null;
    private photoScene: PhotoScenePass | null = null;
    private width = 1;
    private height = 1;
    private pixelRatio = 1;
    private tilt = 0;
    /** WEBGPU: the node build's chain (`gpu/webgpu/post-chain.ts`); null in the WebGL build. */
    private nodePost: NodePostChain | null = null;

    constructor(private readonly renderer: WebGLRenderer, private readonly scene: Scene, private readonly camera: Camera, private tier: QualityTier) {
        this.build();
    }

    get current(): QualityTier {
        return this.tier;
    }

    setTier(tier: QualityTier) {
        if (tier === this.tier) return;
        this.tier = tier;
        this.build();
    }

    private build() {
        this.composer?.dispose();
        this.composer = null;
        this.tiltH = this.tiltV = this.fxaa = this.shafts = null;
        this.bloom = null;
        this.photoScene = null;
        // Lane LOOK item 7: the low mist on the high and medium tiers (`mist.ts`).
        MIST_TIER.on = this.tier !== "low";
        // WEBGPU: the node build's own chain (three's PostProcessing, `gpu/webgpu/post-chain.ts`) in place of the composer.
        // (Its grade is LOOK's node; until that is registered the lights carry the hour's balance on every tier.)
        if (process.env.ARK_GPU === "webgpu") {
            this.nodePost ??= gpuService<NodePostFactory>("core:post")?.(this.renderer, this.scene, this.camera) ?? null;
            this.nodePost?.setPhoto(this.photo);
            this.nodePost?.build(this.tier);
            GRADE_IN_LIGHTS.on = this.tier === "low" || !this.nodePost?.grades;
            this.setTiltShift(this.tilt);
            return;
        }
        // Lane LOOK: no grade pass on the low tier: the hour's white balance goes into the lights there (`grade.ts`).
        GRADE_IN_LIGHTS.on = this.tier === "low";
        if (this.tier === "low") {
            if (this.photo) this.buildLowPhoto();
            return;
        }
        // (SHADOWS lane round 2: a stencil in the scene's target, so a planar shadow is laid on the ground once, `planar-shadows.ts`.)
        const size = this.renderer.getSize(new Vector2());
        const target = new WebGLRenderTarget(size.width * this.renderer.getPixelRatio(), size.height * this.renderer.getPixelRatio(), {type: HalfFloatType, stencilBuffer: true});
        target.texture.name = "EffectComposer.rt1";
        const composer = new EffectComposer(this.renderer, target);
        // (Photo mode with a depth of field: the scene drawn with its depth kept and blurred by it, `photo-post.ts`.)
        if (this.photo?.dof) {
            this.photoScene = new PhotoScenePass(this.scene, this.camera);
            composer.addPass(this.photoScene);
        } else composer.addPass(new RenderPass(this.scene, this.camera));
        // (Development: __arkGtaoOff, as the WebGPU chain's (`gpu/webgpu/post-chain.ts`): the parity A/B without the occlusion.)
        const gtaoOff = process.env.NODE_ENV !== "production" && (globalThis as {__arkGtaoOff?: boolean}).__arkGtaoOff === true;
        if (this.tier === "high" && !gtaoOff) {
            const gtao = new GTAOPass(this.scene, this.camera, this.width, this.height);
            gtao.blendIntensity = 0.85;
            gtao.updateGtaoMaterial({radius: 1.2, distanceExponent: 1.4, thickness: 1.2, scale: 1.0, samples: 12});
            // (GPU-BLACK: the horizons' cosines can round past 1, and sqrt / acos of that is an NVIDIA NaN: held in range.)
            gtao.gtaoMaterial.fragmentShader = gtao.gtaoMaterial.fragmentShader.replace("vec2 sinHorizons =", "cosHorizons = clamp(cosHorizons, -1., 1.);\n\t\t\t\tvec2 sinHorizons =");
            // Its depth and normal pass draws every visible object with one opaque material: what that material cannot
            // draw as it is seen stays out (`gtaoLeavesOut`). The water stays in, so its surface keeps the occlusion it had.
            // (The pass caches every object's visibility before hiding points and lines, and restores them all after.)
            const hideBase = gtao.overrideVisibility.bind(gtao);
            gtao.overrideVisibility = () => {
                hideBase();
                this.scene.traverse((object) => {
                    if (object.visible && gtaoLeavesOut(object)) object.visible = false;
                });
            };
            composer.addPass(gtao);
            // (LONGFORM-2: a pixel that is not a number reaches here from a material's shading too: a traveller's palm's
            // leaves beside the lens on the v3 jungle sets did, on an Apple GPU. The bloom's blurs and mips then spread
            // the one NaN into solid black rectangles across half the frame (the story films' "black blocks"; the same view
            // without the palm, or without this tier's chain, is clean). So the picture is made finite before the bloom:
            // such a pixel reads black, alone. Its bits are read, not isnan: Metal's fast math folds isnan away.)
            composer.addPass(new ShaderPass(FiniteShader));
            this.bloom = new UnrealBloomPass(new Vector2(this.width, this.height), BLOOM_STRENGTH, 0.55, 0.92);
            composer.addPass(this.bloom);
        }
        this.tiltH = new ShaderPass(HorizontalTiltShiftShader);
        this.tiltV = new ShaderPass(VerticalTiltShiftShader);
        composer.addPass(this.tiltH);
        composer.addPass(this.tiltV);
        composer.addPass(new OutputPass());
        composer.addPass(new ShaderPass(GradeShader));
        if (this.tier === "high") {
            // Lane LOOK item 6 (`light-shafts.ts`): rays from a low sun through trees, smoke and mist, before SMAA.
            this.shafts = new ShaderPass(LightShaftShader);
            this.shafts.enabled = false;
            composer.addPass(this.shafts);
            if (this.photo) composer.addPass(new ShaderPass(PhotoShader));
            composer.addPass(new SMAAPass(this.width * this.pixelRatio, this.height * this.pixelRatio));
        } else {
            if (this.photo) composer.addPass(new ShaderPass(PhotoShader));
            this.fxaa = new ShaderPass(FXAAShader);
            composer.addPass(this.fxaa);
        }
        this.composer = composer;
        this.setSize(this.width, this.height, this.pixelRatio);
        this.setTiltShift(this.tilt);
    }

    /**
     * Photo mode's chain on the low tier, built only while a photo is framed (drawn on demand, so no frame's cost): the
     * scene, its encoding and the filter, no depth of field. No grade pass: the low tier's grade is in its lights.
     */
    private buildLowPhoto() {
        const size = this.renderer.getSize(new Vector2());
        const target = new WebGLRenderTarget(size.width * this.renderer.getPixelRatio(), size.height * this.renderer.getPixelRatio(), {type: HalfFloatType, stencilBuffer: true});
        // PERF 12-05 (mid phone: 9.4 s of shader compiles on entering photo mode): the scene drawn into this target with
        // the very programs it is drawn to the canvas with. three keys a program on where it draws: into a plain target
        // without tone mapping and in linear colour (every material of the world compiled again), into the canvas, or a
        // target that says it is one (`isXRRenderTarget`: its texture's colour space), with the renderer's tone mapping
        // and its output encoding. So the scene's own shaders tone map and encode it as on the canvas, and no OutputPass
        // follows: the filter gets the picture the reader saw, as it did. (A half-float target: no sRGB storage to encode it twice.)
        const composer = new EffectComposer(this.renderer, target);
        // (Both of the composer's buffers: the scene is drawn into its read buffer, the clone it makes of this target. The
        // filter and the anti-aliasing passes use neither tone mapping nor encoding chunks: the same either way.)
        for (const buffer of [composer.renderTarget1, composer.renderTarget2]) {
            buffer.texture.colorSpace = this.renderer.outputColorSpace;
            (buffer as WebGLRenderTarget & {isXRRenderTarget?: boolean}).isXRRenderTarget = true;
        }
        composer.addPass(new RenderPass(this.scene, this.camera));
        composer.addPass(new ShaderPass(PhotoShader));
        this.fxaa = new ShaderPass(FXAAShader);
        composer.addPass(this.fxaa);
        this.composer = composer;
        this.setSize(this.width, this.height, this.pixelRatio);
    }

    /** Lane LOOK photo mode: on (with or without the depth of field: medium and high only) or off. Rebuilds the chain. */
    setPhoto(photo: {dof: boolean} | null) {
        const next = photo ? {dof: photo.dof && this.tier !== "low"} : null;
        if (JSON.stringify(next) === JSON.stringify(this.photo)) return;
        this.photo = next;
        this.build();
    }

    /** Where the photo is sharp, and how much the rest blurs (no effect without the depth of field). */
    setPhotoFocus(focus: PhotoFocus) {
        if (this.photoScene) this.photoScene.focus = focus;
        this.nodePost?.setPhotoFocus(focus);
    }

    /** GROWTH (12-05): the last frame's drawn depth at these points (`PhotoScenePass.depthsAt`); null without the photo pass. */
    depthsAt(uvs: ReadonlyArray<readonly [number, number]>): number[] | null {
        return this.photoScene?.depthsAt(this.renderer, uvs) ?? null;
    }

    /** The tier has a depth of field in photo mode. */
    get photoDepthOfField(): boolean {
        return this.tier !== "low";
    }

    setSize(width: number, height: number, pixelRatio: number) {
        this.width = width;
        this.height = height;
        this.pixelRatio = pixelRatio;
        if (this.nodePost) this.setTiltShift(this.tilt);
        if (!this.composer) return;
        this.composer.setPixelRatio(pixelRatio);
        this.composer.setSize(width, height);
        if (this.fxaa) (this.fxaa.uniforms.resolution.value as Vector2).set(1 / (width * pixelRatio), 1 / (height * pixelRatio));
        this.setTiltShift(this.tilt);
    }

    /** 0 sharp everywhere … 1 the full miniature: the top and bottom of the picture soften. */
    setTiltShift(amount: number) {
        this.tilt = amount;
        if (this.nodePost) {
            const blur = 6 * amount;
            this.nodePost.setTilt(blur / (this.width * this.pixelRatio), blur / (this.height * this.pixelRatio), amount > 0.02);
            return;
        }
        if (!this.tiltH || !this.tiltV) return;
        const blur = 6 * amount;
        this.tiltH.uniforms.h.value = blur / (this.width * this.pixelRatio);
        this.tiltV.uniforms.v.value = blur / (this.height * this.pixelRatio);
        this.tiltH.uniforms.r.value = 0.5;
        this.tiltV.uniforms.r.value = 0.5;
        this.tiltH.enabled = amount > 0.02;
        this.tiltV.enabled = amount > 0.02;
    }

    render() {
        if (this.shafts) {
            const aspect = this.width / Math.max(this.height, 1);
            const now = shaftsFor(this.camera, ARK_SUN.value, aspect);
            const off = process.env.NODE_ENV !== "production" && Boolean((globalThis as {__arkShaftsOff?: boolean}).__arkShaftsOff);
            this.shafts.enabled = now.strength > 0.01 && !off;
            if (this.shafts.enabled) {
                const u = this.shafts.uniforms;
                (u.sun.value as number[])[0] = now.x;
                (u.sun.value as number[])[1] = now.y;
                u.strength.value = now.strength;
                u.aspect.value = aspect;
            }
        }
        // (The node chain's shafts (high): the same sun, strength and aspect; it draws them only while they are on.)
        if (this.nodePost && this.tier === "high") {
            const aspect = this.width / Math.max(this.height, 1);
            const now = shaftsFor(this.camera, ARK_SUN.value, aspect);
            const off = process.env.NODE_ENV !== "production" && Boolean((globalThis as {__arkShaftsOff?: boolean}).__arkShaftsOff);
            this.nodePost.setShafts(now.x, now.y, off ? 0 : now.strength, aspect);
        }
        // Lane LOOK item 3: a low sun blooms more (its glow, `sun-glow.ts`; wider, a little stronger).
        if (this.bloom) {
            this.bloom.strength = BLOOM_STRENGTH + 0.1 * SUN_GLOW.bloom;
            this.bloom.radius = 0.55 + 0.15 * SUN_GLOW.bloom;
        }
        if (this.nodePost) {
            this.nodePost.setBloom(BLOOM_STRENGTH + 0.1 * SUN_GLOW.bloom, 0.55 + 0.15 * SUN_GLOW.bloom);
            if (this.nodePost.render()) return;
        }
        if (this.composer) this.composer.render();
        else this.renderer.render(this.scene, this.camera);
    }

    dispose() {
        this.composer?.dispose();
        this.composer = null;
        this.nodePost?.dispose();
        this.nodePost = null;
    }
}
