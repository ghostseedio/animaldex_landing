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

import {DepthStencilFormat, DepthTexture, HalfFloatType, ShaderMaterial, UnsignedInt248Type, WebGLRenderTarget, type Camera, type PerspectiveCamera, type Scene, type WebGLRenderer} from "three";
import {FullScreenQuad, Pass} from "three/examples/jsm/postprocessing/Pass.js";
import {ARK_PHOTO, PHOTO_GLSL} from "@/ark-scene/photo-filters";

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
    float off = abs(1.0 - focusDistance / max(z, 0.01));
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
        u.focusDistance.value = Math.max(this.focus.distance, 0.05);
        u.aperture.value = Math.min(Math.max(this.focus.aperture, 0), 1);
        renderer.setRenderTarget(this.renderToScreen ? null : readBuffer);
        this.quad.render(renderer);
    }

    dispose() {
        this.target.depthTexture?.dispose();
        this.target.dispose();
        this.material.dispose();
        this.quad.dispose();
    }
}
