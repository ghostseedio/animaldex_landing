/**
 * LOOK → WebGPU: the hour's grade and the photo filters as pure TSL colour functions, for PERF's post chain to place
 * ("look:grade", "look:low-grade", "look:photo-filter"). Nothing here draws: each takes a colour node and returns one.
 *
 * - gradePass: `post.ts` GradeShader (GRADE_GLSL + vignette + dither) on the sRGB picture, after the output transform.
 * - lowGrade: `grade-low.ts` LOW_GRADE_GLSL, the low tier's grade where a material tone-maps (on the tone-mapped
 *   linear colour, via the square-root approximation of sRGB and back), for a per-material outputNode.
 * - photoFilter: `photo-filters.ts` PHOTO_GLSL, on the encoded picture.
 * - photoDof: `photo-post.ts` DOF_FRAGMENT, the photo's depth of field on the scene pass's colour and depth.
 *
 * Their uniforms are the WebGL side's typed arrays (ARK_GRADE, ARK_LOW_GRADE, ARK_PHOTO), read into vec4 uniforms once
 * a frame, so the CPU code that sets them is unchanged.
 */
import {Fn, If, Loop, abs, clamp, cos, dot, float, fract, int, ivec2, length, max, min, mix, perspectiveDepthToViewZ, screenCoordinate, select, sin, smoothstep, sqrt, textureLoad, uniform, vec2, vec3, vec4} from "three/tsl";
import {Vector4, type Node, type ShaderNodeObject, type TextureNode} from "three/webgpu";

type N = ShaderNodeObject<Node>;
const LUMA = vec3(0.2126, 0.7152, 0.0722);

/** `vec4 name[count]` from a shared Float32Array, as `count` vec4 uniforms refreshed once a frame. */
export function vec4sOf(source: {value: Float32Array}, count: number): N[] {
    return Array.from({length: count}, (_, i) => {
        const node = uniform(new Vector4());
        node.onFrameUpdate(() => {
            node.value.fromArray(source.value, i * 4);
            return undefined;
        });
        return node as unknown as N;
    });
}

/** GRADE_GLSL's steps on `c` (sRGB 0–1): balance kept off the brightest, saturation, contrast, split tones, lift. */
function gradeSteps(c0: N, g: N[]): N {
    const l0 = dot(c0, LUMA);
    const balanced = c0.mul(mix(g[0].rgb, vec3(1, 1, 1), smoothstep(0.65, 0.95, l0)));
    const l = dot(balanced, LUMA);
    const sat = mix(vec3(l), balanced, g[0].w);
    const contrast = sat.sub(0.5).mul(g[1].w).add(0.5);
    const split = contrast.add(g[1].rgb.mul(smoothstep(0.45, 1, l))).add(g[2].rgb.mul(float(1).sub(smoothstep(0, 0.45, l))));
    return split.add(float(1).sub(split).mul(g[2].w));
}

/** "look:grade": the post chain's grade pass on `texel` (the sRGB picture) at `uv`: grade, vignette, dither. */
export function gradePass(texel: N, uv: N, grade: {value: Float32Array}, vignette: N | number = 0.07): N {
    const g = vec4sOf(grade, 3);
    return Fn(() => {
        const c = gradeSteps(texel.rgb, g);
        const d = uv.sub(0.5).mul(vec2(1.15, 1));
        const vignetted = c.mul(mix(1, float(1).sub(vignette), smoothstep(0.3, 0.85, length(d))));
        // Dither: a sub-step of noise so sky and water gradients don't band on 8-bit screens.
        const n = fract(fract(dot(screenCoordinate.xy, vec2(0.06711056, 0.00583715))).mul(52.9829189));
        return vec4(clamp(vignetted.add(n.sub(0.5).div(255)), 0, 1), texel.a);
    })();
}

/** "look:low-grade": the low tier's grade on `rgb`, the colour just tone-mapped (linear 0–1); zeros in [0].w: untouched. */
export function lowGrade(rgb: N, lowGradeSource: {value: Float32Array}): N {
    const g = vec4sOf(lowGradeSource, 3);
    return Fn(() => {
        const out = vec3(rgb).toVar();
        If(g[0].w.greaterThan(0), () => {
            const c = clamp(gradeSteps(sqrt(max(rgb, 0)), g), 0, 1);
            out.assign(c.mul(c));
        });
        return out;
    })();
}

/** "look:photo-filter": the photo's filter on `c` (the encoded picture) at `uv`: gain, balance, saturation, tint/mono, contrast, lift, grain, vignette. */
export function photoFilter(texel: N, uv: N, photo: {value: Float32Array}): N {
    const p = vec4sOf(photo, 4);
    return Fn(() => {
        const c = texel.rgb.mul(p[3].x).mul(p[0].rgb).toVar();
        const l = dot(c, LUMA);
        c.assign(mix(vec3(l), c, p[0].w));
        c.assign(mix(c, vec3(l).mul(p[1].rgb), p[1].w));
        c.assign(c.sub(0.5).mul(p[2].x).add(0.5));
        c.addAssign(float(1).sub(c).mul(p[2].y));
        const at = screenCoordinate.xy.add(p[3].y.mul(17));
        const grain = fract(sin(dot(at, vec2(12.9898, 78.233))).mul(43758.5453)).sub(0.5);
        c.addAssign(grain.mul(p[2].z).mul(float(1).sub(l).mul(0.5).add(0.5)));
        const corner = uv.sub(0.5).mul(vec2(1.1, 1));
        c.mulAssign(float(1).sub(p[2].w.mul(smoothstep(0.25, 0.8, length(corner)))));
        return vec4(clamp(c, 0, 1), texel.a);
    })();
}

/**
 * "look:photo-dof": the photo's depth of field (`photo-post.ts` DOF_FRAGMENT) on the scene's colour and depth (the
 * pass's textures, sampled at `uv`): 48 taps on a golden-angle spiral out to the most blur; a tap in front spreads over
 * this pixel as far as its own blur reaches, one behind only as far as this pixel's (blurred land never bleeds onto a
 * sharp animal). `params` are the GLSL's uniforms as nodes: near, far, focus distance, aperture (0 off), maxPixels,
 * texel (1 / size). (GL's window depth and WebGPU's NDC depth are the same function of the view's z: one formula.)
 */
export function photoDof(
    colour: ShaderNodeObject<TextureNode>,
    depth: ShaderNodeObject<TextureNode>,
    uv: N,
    params: {near: N; far: N; focus: N; aperture: N; maxPixels: N; texel: N}
): N {
    const {near, far, focus, aperture, maxPixels, texel} = params;
    // (Native WebGPU: the depth read without a sampler, at the texel, as the GLSL's nearest-filtered read: it allows no
    // filtering sampler on a depth texture (and the chain's depth carries the stencil: the core reads its depth aspect).
    // The WebGL2 backend samples it: r170 writes its texelFetch of a depth texture as a vec4 into a float.)
    const depthSize = vec2(depth.size(int(0) as never) as unknown as N);
    let sampled = false;
    const depthAt = (at: N) => {
        const read = sampled ? depth.uv(at).x : textureLoad(depth.value, ivec2(min(clamp(at, 0, 1).mul(depthSize), depthSize.sub(1))) as never).x;
        return (perspectiveDepthToViewZ(read, near, far) as unknown as N).negate();
    };
    const blurOf = (z: N) => clamp(abs(float(1).sub(focus.div(max(z, 0.001)))).sub(0.04).mul(2.2), 0, 1).mul(aperture).mul(maxPixels);
    // (A Fn called with no inputs is handed the builder first.)
    return (Fn as unknown as (f: (builder: {renderer?: {backend?: {isWebGLBackend?: boolean}}}) => N) => () => N)((builder) => {
        sampled = builder.renderer?.backend?.isWebGLBackend === true;
        const z = depthAt(uv).toVar();
        const own = blurOf(z).toVar();
        const sum = vec4(colour.uv(uv)).toVar();
        const weight = float(1).toVar();
        If(aperture.greaterThan(0), () => {
            Loop({start: int(1), end: int(48), type: "int", condition: "<"}, ({i}: {i: N}) => {
                const fi = float(i);
                const r = sqrt(fi.div(47)).mul(maxPixels);
                const a = fi.mul(2.39996323);
                const at = uv.add(vec2(cos(a), sin(a)).mul(r).mul(texel));
                const zs = depthAt(at);
                const theirs = blurOf(zs);
                const reach = select(zs.lessThan(z), theirs, min(theirs, own));
                const w = clamp(reach.sub(r).add(1), 0, 1);
                sum.addAssign(colour.uv(at).mul(w));
                weight.addAssign(w);
            });
        });
        return sum.div(weight);
    })();
}
