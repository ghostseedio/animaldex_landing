/**
 * LOOK → WebGPU: the high tier's light shafts (`light-shafts.ts` LightShaftShader, Lane LOOK item 6) in the node post
 * chain ("look:light-shafts", after the grade, before the photo's filter and the anti-aliasing, as WebGL's pass): each
 * pixel marches 24 taps toward the sun's place on the screen, gathering the bright sky it passes (luminance through
 * smoothstep(0.62, 0.95), each tap 0.94 of the one before), strongest round the sun, added as a screen blend. The same
 * per-pixel start within the first step (the taps' banding as a fine grain), from the pixel's coordinate.
 *
 * Where the sun is and how strong its rays are come from `shaftsFor`, as WebGL's pass has them (`post.ts`); the chain
 * draws the shafts only while they are on (strength over 0.01), as WebGL enables its pass. `shaftsFor`'s place is in
 * WebGL's uv (up the picture); the chain's uv runs down it (WebGPU's texture origin): the sun's y is turned over here
 * (unturned, the rays gathered toward the sun's mirror image below the middle: dark ground, no rays).
 */
import {Fn, clamp, dot, exp, float, fract, screenCoordinate, smoothstep, vec2, vec3, vec4, type ShaderNodeObject} from "three/tsl";
import type {Node, TextureNode} from "three/webgpu";

type N = ShaderNodeObject<Node>;
type T = ShaderNodeObject<TextureNode>;

const TAPS = 24;

/** The shafts on `picture` (the graded, encoded picture) at `at`: the sun's uv, the rays' strength, the aspect. */
export function lookLightShafts(picture: T, at: N, params: {sun: N; strength: N; aspect: N}): N {
    return Fn(() => {
        const sun = vec2(params.sun.x, float(1).sub(params.sun.y));
        const base = picture.uv(at);
        const step = at.sub(sun).mul(0.92 / TAPS);
        // (A per-pixel start within the first step: the taps' banding becomes a fine grain.)
        const n = fract(float(52.9829189).mul(fract(dot(screenCoordinate.xy, vec2(0.06711056, 0.00583715)))));
        // (Each tap's place its own expression: a var stepped in the loop is read where the sum is emitted, after the
        // last step, so every tap read the same texel.)
        let gathered = vec3(0) as unknown as N;
        let weight = 1;
        for (let i = 0; i < TAPS; i++) {
            const tap = at.sub(step.mul(n.add(i + 1)));
            const s = picture.uv(clamp(tap, 0, 1)).rgb;
            const l = dot(s, vec3(0.2126, 0.7152, 0.0722));
            gathered = gathered.add(s.mul(smoothstep(0.62, 0.95, l)).mul(weight)) as N;
            weight *= 0.94;
        }
        // (Strongest round the sun, fading across the picture.)
        const d = at.sub(sun).mul(vec2(params.aspect, 1));
        const round = exp(dot(d, d).mul(-1.6));
        const rays = gathered.div(TAPS).mul(params.strength).mul(round).mul(1.8);
        return vec4(base.rgb.add(rays.mul(vec3(1).sub(base.rgb))), base.a);
    })() as unknown as N;
}
