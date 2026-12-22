/**
 * Photo mode's passes (lane LOOK brief 2, coordinator 70, 2026-12-04). Drawn only while a photo is being framed, and only
 * when something changes (the scene's photo loop draws on demand), so none of this costs a frame while browsing.
 *
 * - `PhotoShader`: the filter (`photo-filters.ts`), last before the anti-aliasing.
 * - `PhotoScenePass`: the scene drawn with its depth kept, then a depth of field focused on the subject (medium and high):
 *   in place of the chain's RenderPass, so everything after it (occlusion, bloom, grade) works on the blurred picture as
 *   it does on the sharp one. The depth is the drawn picture's own: the rigged animals in their poses (a depth-only
 *   redraw of the scene would put them in their rest poses, as the occlusion pass's did).
 */

import {DepthStencilFormat, DepthTexture, HalfFloatType, NearestFilter, ShaderMaterial, UnsignedInt248Type, Vector2, WebGLRenderTarget, type Camera, type PerspectiveCamera, type Scene, type WebGLRenderer} from "three";
import {FullScreenQuad, Pass} from "three/examples/jsm/postprocessing/Pass.js";
import {ARK_PHOTO, PHOTO_GLSL} from "@/ark-scene/photo-filters";
import {gpuNodes} from "@/ark-scene/gpu/ports";

export const PhotoShader = {
    uniforms: {tDiffuse: {value: null}, arkPhoto: ARK_PHOTO},
    vertexShader: `
varying vec2 vUv;
void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,
    fragmentShader: `
uniform sampler2D tDiffuse;
uniform vec4 arkPhoto[4];
varying vec2 vUv;
void main() {
    vec4 texel = texture2D(tDiffuse, vUv);
    vec3 c = texel.rgb;
    float l;
    ${PHOTO_GLSL}
    gl_FragColor = vec4(clamp(c, 0.0, 1.0), texel.a);
}`
};

/** The depth of field: where it is sharp (metres from the eye) and how strongly the rest blurs (0 none … 1 a wide lens). */
export type PhotoFocus = {distance: number; aperture: number};
/** The nearest a photo or a clip focuses (m): a tiny animal's macro view (CLIP-MACRO) is a centimetre or two away. */
export const PHOTO_FOCUS_NEAREST = 0.002;

/** The blur's reach at full aperture, as a share of the picture's height. */
export const DOF_MAX_SHARE = 0.014;

/**
 * A blur's size (0-1 of the most) at `z` metres for a focus: zero at the focus, growing as a lens's circle of confusion
 * does (|1 - focus/z|: the far land to the most, a near thing in front of a far focus more so), times the aperture.
 */
export function blurAt(z: number, focus: PhotoFocus): number {
    if (focus.aperture <= 0 || z <= 0) return 0;
    // (A sharp zone a few per cent deep round the focus, as a real lens has, so a whole animal is in focus.)
    const off = Math.abs(1 - focus.distance / z);
    return Math.min(Math.max((off - 0.04) * 2.2, 0), 1) * focus.aperture;
}

const DOF_FRAGMENT = `
#include <packing>
uniform sampler2D tColor;
uniform sampler2D tDepth;
uniform float cameraNear;
uniform float cameraFar;
uniform float focusDistance;
uniform float aperture;
uniform float maxPixels;
uniform vec2 texel;
varying vec2 vUv;
float depthAt(vec2 uv) {
    return -perspectiveDepthToViewZ(texture2D(tDepth, uv).x, cameraNear, cameraFar);
}
float blurOf(float z) {
    float off = abs(1.0 - focusDistance / max(z, 0.001));
    return clamp((off - 0.04) * 2.2, 0.0, 1.0) * aperture * maxPixels;
}
void main() {
    float z = depthAt(vUv);
    float own = blurOf(z);
    vec4 sum = texture2D(tColor, vUv);
    float weight = 1.0;
    if (aperture > 0.0) {
        // 48 taps on a golden-angle spiral out to the most blur. A tap in front spreads over this pixel as far as its own
        // blur reaches (a blurred branch before the subject); one behind only as far as this pixel's (so the blurred land
        // never bleeds onto a sharp animal).
        for (int i = 1; i < 48; i++) {
            float r = sqrt(float(i) / 47.0) * maxPixels;
            float a = float(i) * 2.39996323;
            vec2 uv = vUv + vec2(cos(a), sin(a)) * r * texel;
            float zs = depthAt(uv);
            float theirs = blurOf(zs);
            float reach = zs < z ? theirs : min(theirs, own);
            float w = clamp(reach - r + 1.0, 0.0, 1.0);
            sum += texture2D(tColor, uv) * w;
            weight += w;
        }
    }
    gl_FragColor = sum / weight;
}`;

const DOF_VERTEX = `
varying vec2 vUv;
void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

/** How many points of the picture one `depthsAt` reads at most. */
export const DEPTH_PROBES = 16;

/** One pixel per probe: the depth buffer at its point, packed into the pixel's four bytes. */
const DEPTH_PROBE_FRAGMENT = /* glsl */ `
uniform sampler2D tDepth;
uniform vec2 probes[${16}];
void main() {
    int i = int(gl_FragCoord.x);
    float d = min(texture2D(tDepth, probes[i]).x, 0.99999994);
    vec4 enc = fract(d * vec4(1.0, 255.0, 65025.0, 16581375.0));
    enc -= enc.yzww * vec4(1.0 / 255.0, 1.0 / 255.0, 1.0 / 255.0, 0.0);
    gl_FragColor = enc;
}`;

/** The scene drawn with its depth kept, and blurred by it: in place of the chain's RenderPass while a photo is framed. */
export class PhotoScenePass extends Pass {
    focus: PhotoFocus = {distance: 10, aperture: 0};
    private readonly target: WebGLRenderTarget;
    private readonly material: ShaderMaterial;
    private readonly quad: FullScreenQuad;

    constructor(private readonly scene: Scene, private readonly camera: Camera) {
        super();
        this.needsSwap = false;
        this.target = new WebGLRenderTarget(1, 1, {type: HalfFloatType, stencilBuffer: true});
        // (A stencil with the depth: the planar shadows are laid with it, `planar-shadows.ts`.)
        this.target.depthTexture = new DepthTexture(1, 1, UnsignedInt248Type);
        this.target.depthTexture.format = DepthStencilFormat;
        this.material = new ShaderMaterial({
            uniforms: {tColor: {value: null}, tDepth: {value: null}, cameraNear: {value: 0.4}, cameraFar: {value: 9000}, focusDistance: {value: 10}, aperture: {value: 0}, maxPixels: {value: 0}, texel: {value: [1, 1]}},
            vertexShader: DOF_VERTEX,
            fragmentShader: DOF_FRAGMENT,
            depthTest: false,
            depthWrite: false
        });
        this.quad = new FullScreenQuad(this.material);
    }

    setSize(width: number, height: number) {
        this.target.setSize(width, height);
        this.material.uniforms.texel.value = [1 / width, 1 / height];
        this.material.uniforms.maxPixels.value = DOF_MAX_SHARE * height;
    }

    render(renderer: WebGLRenderer, _writeBuffer: WebGLRenderTarget, readBuffer: WebGLRenderTarget) {
        renderer.setRenderTarget(this.target);
        renderer.clear();
        renderer.render(this.scene, this.camera);
        const u = this.material.uniforms;
        const camera = this.camera as PerspectiveCamera;
        u.tColor.value = this.target.texture;
        u.tDepth.value = this.target.depthTexture;
        u.cameraNear.value = camera.near;
        u.cameraFar.value = camera.far;
        // (CLIP-MACRO: down to a few millimetres, a tiny animal's macro photo: an ant from 2 cm was focused at 5 cm, soft.)
        u.focusDistance.value = Math.max(this.focus.distance, PHOTO_FOCUS_NEAREST);
        u.aperture.value = Math.min(Math.max(this.focus.aperture, 0), 1);
        renderer.setRenderTarget(this.renderToScreen ? null : readBuffer);
        this.quad.render(renderer);
    }

    /**
     * GROWTH (coordinator 70, 12-05: "make the poster and opening frame the moment the tiger is VISIBLE"): how far from
     * the camera the drawn picture is (m, along its axis) at these points of the last frame (uv 0–1 from the bottom
     * left; at most `DEPTH_PROBES`), from the depth this pass kept: the leaves a shot's cone dissolved are not in it, the
     * plants and trunks drawn in front are. Null before a frame is drawn. The clip recorder's only (`replay/shot.ts`
     * looks): one small draw and a read of a few pixels.
     */
    depthsAt(renderer: WebGLRenderer, uvs: ReadonlyArray<readonly [number, number]>): number[] | null {
        const camera = this.camera as PerspectiveCamera;
        if (!uvs.length || this.target.width < 2) return null;
        // (WEBGPU: the node renderer has no synchronous read, and the probe's GLSL is not ported: no depths, as with no
        // picture yet, until the photo hook's TSL probe (LOOK with PERF). The owner's switch, 2026-12-05.)
        if (gpuNodes()) return null;
        if (!this.probe) {
            const target = new WebGLRenderTarget(DEPTH_PROBES, 1, {minFilter: NearestFilter, magFilter: NearestFilter, depthBuffer: false});
            const material = new ShaderMaterial({
                uniforms: {tDepth: {value: null}, probes: {value: Array.from({length: DEPTH_PROBES}, () => new Vector2())}},
                vertexShader: DOF_VERTEX,
                fragmentShader: DEPTH_PROBE_FRAGMENT,
                depthTest: false,
                depthWrite: false
            });
            this.probe = {target, material, quad: new FullScreenQuad(material), pixels: new Uint8Array(DEPTH_PROBES * 4)};
        }
        const probe = this.probe;
        const n = Math.min(uvs.length, DEPTH_PROBES);
        const at = probe.material.uniforms.probes.value as Vector2[];
        for (let i = 0; i < DEPTH_PROBES; i++) at[i].set(...(uvs[Math.min(i, n - 1)] as [number, number]));
        probe.material.uniforms.tDepth.value = this.target.depthTexture;
        const before = renderer.getRenderTarget();
        renderer.setRenderTarget(probe.target);
        probe.quad.render(renderer);
        renderer.readRenderTargetPixels(probe.target, 0, 0, DEPTH_PROBES, 1, probe.pixels);
        renderer.setRenderTarget(before);
        const out: number[] = [];
        for (let i = 0; i < n; i++) {
            const p = probe.pixels;
            const d = p[i * 4] / 255 + p[i * 4 + 1] / 65025 + p[i * 4 + 2] / 16581375 + p[i * 4 + 3] / 4228250625;
            // (The depth buffer's to the distance along the axis: three's perspectiveDepthToViewZ, negated.)
            out.push((camera.near * camera.far) / (camera.far - d * (camera.far - camera.near)));
        }
        return out;
    }

    private probe: {target: WebGLRenderTarget; material: ShaderMaterial; quad: FullScreenQuad; pixels: Uint8Array} | null = null;

    dispose() {
        if (this.probe) {
            this.probe.target.dispose();
            this.probe.material.dispose();
            this.probe.quad.dispose();
        }
        this.target.depthTexture?.dispose();
        this.target.dispose();
        this.material.dispose();
        this.quad.dispose();
    }
}
