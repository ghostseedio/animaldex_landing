/**
 * WEBGPU, lane RIG-FIX (A10): each animal its own tint and mottling, and a Power shown on its coat (`ark-variation.ts`
 * varyShader's FRAGMENT, the same arithmetic), on the colour after the texture.
 */
import {Fn, If, cos, cross, dot, float, floor, fract, max, mix, pow, sin, smoothstep, vec2, vec3, type ShaderNodeObject} from "three/tsl";
import type {Node} from "three/webgpu";

type N = ShaderNodeObject<Node>;

const hash = Fn(([source]: [N]) => {
    const p0 = fract(source.mul(0.3183099).add(vec3(0.71, 0.113, 0.419)));
    const p = p0.mul(17.0);
    return fract(p.x.mul(p.y).mul(p.z).mul(p.x.add(p.y).add(p.z)));
});

/** `arkVaryNoise`: value noise on the lattice, smoothed. */
export const varyNoise = Fn(([source]: [N]) => {
    const i = floor(source);
    const f0 = fract(source);
    const f = f0.mul(f0).mul(float(3).sub(f0.mul(2)));
    const h = (x: number, y: number, z: number) => hash(i.add(vec3(x, y, z)));
    return mix(mix(mix(h(0, 0, 0), h(1, 0, 0), f.x), mix(h(0, 1, 0), h(1, 1, 0), f.x), f.y), mix(mix(h(0, 0, 1), h(1, 0, 1), f.x), mix(h(0, 1, 1), h(1, 1, 1), f.x), f.y), f.z);
});

/**
 * The colour varied: `colour` (vec3, after the texture), `vary` (the instance's arkVary), `at` (the rest pose's point),
 * `scale` (arkVaryScale) and `power` (the species' arkPower).
 */
export const varyColour = Fn(([colour, vary, at, scale, power]: [N, N, N, N, N]) => {
    const out = vec3(colour).toVar();
    If(vary.z.greaterThan(0), () => {
        const c = vec3(colour).toVar();
        const powQ = floor(vary.x.add(0.5));
        const angle = vary.x.sub(powQ).mul(6.2831853);
        const cs = cos(angle);
        const sn = sin(angle);
        const k = vec3(0.57735);
        c.assign(c.mul(cs).add(cross(k, c).mul(sn)).add(k.mul(dot(k, c)).mul(float(1).sub(cs))));
        const grey = dot(c, vec3(0.299, 0.587, 0.114));
        c.assign(mix(vec3(grey), c, vary.y).mul(vary.z));
        const pattern = vec2(floor(vary.w).div(997.0), fract(vary.w));
        const mottle = varyNoise(at.mul(scale).add(vec3(pattern.mul(61.0), pattern.x.mul(23.0)))).toVar();
        c.mulAssign(float(1).add(mottle.sub(0.5).mul(0.12)));
        If(powQ.greaterThan(0.5).and(power.w.greaterThan(0.5)), () => {
            const pa = powQ.div(15.0);
            const pl = dot(c, vec3(0.2126, 0.7152, 0.0722)).toVar();
            If(power.w.lessThan(1.5), () => {
                // Camouflage.
                const gl = max(dot(power.rgb, vec3(0.2126, 0.7152, 0.0722)), 0.03);
                const target = power.rgb.mul(pl.mul(0.8).div(gl).add(0.5).clamp(0.45, 1.5)).mul(float(1).add(mottle.sub(0.5).mul(0.6)));
                c.assign(mix(c, target, pa.mul(0.72)));
            })
                .ElseIf(power.w.lessThan(2.5), () => {
                    // Warning colours.
                    c.assign(max(mix(vec3(pl), c, float(1).add(pa.mul(0.9))), vec3(0)));
                    c.assign(pow(c, vec3(float(1).add(pa.mul(0.35)))).mul(float(1).add(pa.mul(0.45))));
                })
                .ElseIf(power.w.lessThan(3.5), () => {
                    // A mimic's bands.
                    const bar = smoothstep(-0.2, 0.2, sin(at.z.mul(scale).mul(1.6).mul(6.2831853)));
                    c.assign(mix(c, mix(vec3(0.015), power.rgb, bar).mul(pl.mul(0.5).add(0.75)), pa.mul(0.85)));
                })
                .ElseIf(power.w.lessThan(4.5), () => {
                    // Eyespots.
                    const n = varyNoise(at.mul(scale).mul(0.55).add(vec3(pattern.mul(17.0), 3.1))).toVar();
                    const ring = smoothstep(0.6, 0.64, n).mul(float(1).sub(smoothstep(0.7, 0.73, n)));
                    c.assign(mix(c, vec3(0.85, 0.7, 0.25), ring.mul(pa)));
                    c.assign(mix(c, vec3(0.02), smoothstep(0.72, 0.76, n).mul(pa)));
                })
                .Else(() => {
                    // A mimic's tint.
                    c.assign(mix(c, power.rgb.mul(pl.mul(0.8).add(0.6)), pa.mul(0.7)));
                });
        });
        out.assign(max(c, vec3(0)));
    });
    return out;
});
