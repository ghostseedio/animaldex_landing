/**
 * WEBGPU: `glsl.ts` NOISE_GLSL in TSL (one port the looks share): `arkHash` (sin hash), `arkNoise` (value noise, smooth),
 * `arkFbm` (4 octaves, unrolled as the GLSL compiler does). LOOK's parity proof (the cloud dome, which is all fbm):
 * max 1/255 against the GLSL at evening and noon on WebGPU and its WebGL2 backend.
 */
import {Fn, dot, floor, fract, mix, sin, vec2} from "three/tsl";
import type {Node, ShaderNodeObject} from "three/webgpu";

type N = ShaderNodeObject<Node>;

export const arkHash = (p: N): N => fract(sin(dot(p, vec2(127.1, 311.7))).mul(43758.5453));

export const arkNoise = Fn(([p]: [N]) => {
    const i = floor(p);
    const f0 = fract(p);
    const f = f0.mul(f0).mul(f0.mul(-2).add(3));
    return mix(mix(arkHash(i), arkHash(i.add(vec2(1, 0))), f.x), mix(arkHash(i.add(vec2(0, 1))), arkHash(i.add(vec2(1, 1))), f.x), f.y);
}) as unknown as (p: N) => N;

export const arkFbm = Fn(([p0]: [N]) => {
    let p = p0;
    let sum: N = vec2(0, 0).x;
    let amplitude = 0.5;
    for (let i = 0; i < 4; i++) {
        sum = sum.add(arkNoise(p).mul(amplitude));
        p = p.mul(2.03).add(vec2(17.3, -9.1));
        amplitude *= 0.5;
    }
    return sum.div(0.9375);
}) as unknown as (p: N) => N;
