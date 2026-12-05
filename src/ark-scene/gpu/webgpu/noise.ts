/**
 * WEBGPU: `glsl.ts` NOISE_GLSL in TSL (one port the looks share): `arkHash` (sin hash), `arkNoise` (value noise, smooth),
 * `arkFbm` (4 octaves). The same arithmetic; a sin hash's last bits differ between GPUs, so the parity test allows for it.
 */
import {Fn, Loop, dot, float, floor, fract, mix, sin, vec2} from "three/tsl";

type N = ReturnType<typeof vec2>;

export const arkHash = Fn(([p]: [N]) => fract(sin(dot(p, vec2(127.1, 311.7))).mul(43758.5453)));

export const arkNoise = Fn(([source]: [N]) => {
    const p = vec2(source);
    const i = floor(p);
    const f0 = fract(p);
    const f = f0.mul(f0).mul(float(3).sub(f0.mul(2)));
    return mix(mix(arkHash(i), arkHash(i.add(vec2(1, 0))), f.x), mix(arkHash(i.add(vec2(0, 1))), arkHash(i.add(vec2(1, 1))), f.x), f.y);
});

export const arkFbm = Fn(([source]: [N]) => {
    const p = vec2(source).toVar();
    const sum = float(0).toVar();
    const amplitude = float(0.5).toVar();
    Loop(4, () => {
        sum.addAssign(amplitude.mul(arkNoise(p)));
        p.assign(p.mul(2.03).add(vec2(17.3, -9.1)));
        amplitude.mulAssign(0.5);
    });
    return sum.div(0.9375);
});
