/**
 * WEBGPU: `bug-ground-glsl.ts` (the ground at bug scale: crumbs, stones, sand grains, gravel and the grass's thatch,
 * painted only where a pixel is a few millimetres of ground) in TSL, for every ground that draws it: the town's ground
 * and paving (CALLS, "calls:town-ground" / "calls:town-paving") and the wild islands' terrain (SURFACES).
 * `arkBugGround(p, pixel, soil, sand, grass, forest, gravel, col, nT)` updates the `col` / `nT` vars in place, as the
 * GLSL's inouts, and returns how much of it showed.
 */
import {If, abs, clamp, cos, dot, float, floor, fract, length, max, mix, normalize, select, sin, smoothstep, step, vec2, vec3, vec4} from "three/tsl";
import type {Node, ShaderNodeObject} from "three/webgpu";

type N = ShaderNodeObject<Node>;

/** A hash that stays even at the town's coordinates (hundreds of metres in thousands of cells). */
export const arkBugHash3 = (p: N): N => {
    const p3a = fract(vec3(p.x, p.y, p.x).mul(vec3(0.1031, 0.103, 0.0973)));
    const p3 = p3a.add(dot(p3a, vec3(p3a.y, p3a.x, p3a.z).add(33.33)));
    return fract(vec3(p3.x, p3.x, p3.y).add(vec3(p3.y, p3.z, p3.z)).mul(vec3(p3.z, p3.y, p3.x)));
};

/** Value noise on the same hash (the grains' ragged edges). */
export const arkBugNoise = (p: N): N => {
    const i = floor(p);
    const f0 = fract(p);
    const f = f0.mul(f0).mul(float(3).sub(f0.mul(2)));
    return mix(mix(arkBugHash3(i).x, arkBugHash3(i.add(vec2(1, 0))).x, f.x), mix(arkBugHash3(i.add(vec2(0, 1))).x, arkBugHash3(i.add(vec2(1, 1))).x, f.x), f.y);
};

/** The grain of cell floor(q) (q in cells): x its height (0 off it), yz its slope, w the shade ring; `tone` its own colour. */
function arkBugGrain(q: N, fill: N): {grain: N; tone: N} {
    const c = floor(q);
    const h = arkBugHash3(c).toVar();
    const tone = fract(h.x.mul(7.13).add(h.y)).toVar();
    const r = h.x.mul(h.x).mul(0.3).add(0.13);
    const centre = c.add(0.5).add(vec2(h.y, h.x).sub(0.5).mul(float(1).sub(r.mul(2))).mul(0.9));
    const d = q.sub(centre).toVar();
    // An oval turned its own way, its edge ragged.
    const a = h.y.mul(6.2832);
    const e = vec2(cos(a).mul(d.x).add(sin(a).mul(d.y)), sin(a).negate().mul(d.x).add(cos(a).mul(d.y))).mul(vec2(1, tone.mul(0.5).add(1.25)));
    const t = length(e).div(r).add(arkBugNoise(q.mul(9).add(vec2(h.x, h.y).mul(50))).sub(0.5).mul(0.55)).toVar();
    const body = float(1).sub(smoothstep(0.88, 1, t));
    const ring = smoothstep(1.3, 1, t).mul(float(1).sub(body));
    const slope = d.div(max(length(d), 1e-4)).mul(smoothstep(0.3, 1, t)).mul(body).mul(1.3);
    // (The GLSL returns nothing for a cell without a grain: its tone still set.)
    const held = select(h.z.greaterThanEqual(fill), float(0), float(1));
    return {grain: vec4(body, slope, ring).mul(held).toVar(), tone};
}

/** The ground's colour and tangent normal at bug scale (`col`, `nT`: vars, updated). pixel: metres of ground per pixel. */
export function arkBugGround(p: N, pixel: N, soil: N, sand: N, grass: N, forest: N, gravel: N, col: N, nT: N): N {
    const on = float(1).sub(smoothstep(0.0025, 0.0065, pixel)).toVar();
    If(on.greaterThan(0), () => {
        const crumbsOn = on.mul(float(1).sub(smoothstep(0.0014, 0.0032, pixel))).toVar();
        const g1 = arkBugGrain(p.div(0.013), clamp(soil.mul(0.62).add(sand.mul(0.3)).add(forest.mul(0.45)).add(gravel.mul(0.9)).add(grass.mul(0.07)), 0, 0.92));
        // mat2(0.8, -0.6, 0.6, 0.8) * p: GLSL's column-major (columns (0.8, -0.6) and (0.6, 0.8)).
        const turned = vec2(p.x.mul(0.8).add(p.y.mul(0.6)), p.x.mul(-0.6).add(p.y.mul(0.8)));
        const g2 = arkBugGrain(turned.div(0.046).add(17.3), clamp(soil.mul(0.14).add(sand.mul(0.03)).add(forest.mul(0.07)).add(gravel.mul(0.62)).add(grass.mul(0.008)), 0, 0.8));
        const lum = dot(col, vec3(0.3333)).toVar();
        const t1 = g1.tone, t2 = g2.tone;
        const crumb0 = col.mul(mix(0.78, 1.18, t1));
        const crumb1 = mix(crumb0, vec3(lum).mul(mix(vec3(1.1, 1.06, 1), vec3(0.55, 0.52, 0.48), step(0.85, t1))), sand.mul(0.5));
        const crumb = mix(crumb1, vec3(lum.mul(mix(0.72, 1.28, t1))), gravel.mul(0.7));
        col.assign(mix(col, crumb, g1.grain.x.mul(crumbsOn).mul(0.75)));
        col.mulAssign(float(1).sub(g1.grain.w.mul(0.22).mul(crumbsOn)));
        const stone = mix(col, vec3(lum), 0.55).mul(mix(0.62, 1.22, t2)).mul(mix(vec3(1.04, 1, 0.92), vec3(1.1, 1.03, 0.9), t2));
        col.assign(mix(col, stone, g2.grain.x.mul(on).mul(0.9)));
        col.mulAssign(float(1).sub(g2.grain.w.mul(0.35).mul(on)));
        // The thatch: dead blades lying flat in the grass (2.4 cm cells).
        If(grass.greaterThan(0.05), () => {
            const q = p.div(0.024);
            const c = floor(q);
            const h = arkBugHash3(c.add(91.7)).toVar();
            const a = h.x.mul(3.1416);
            const dir = vec2(cos(a), sin(a)).toVar();
            const d = q.sub(c.add(0.5).add(vec2(h.y, h.z).sub(0.5).mul(0.4)));
            const along = dot(d, dir);
            const across = dot(d, vec2(dir.y.negate(), dir.x));
            const blade = smoothstep(0.075, 0.03, abs(across)).mul(smoothstep(0.62, 0.45, abs(along))).mul(step(0.45, h.z));
            const shade = smoothstep(0.16, 0.08, abs(across.sub(0.1))).mul(float(1).sub(blade)).mul(smoothstep(0.62, 0.45, abs(along))).mul(step(0.45, h.z));
            col.assign(mix(col, col.mul(vec3(1.35, 1.28, 0.9)).add(vec3(0.03, 0.025, 0)), blade.mul(grass).mul(crumbsOn).mul(0.45)));
            col.mulAssign(float(1).sub(shade.mul(0.18).mul(grass).mul(crumbsOn)));
        });
        nT.assign(normalize(nT.add(vec3(vec2(g1.grain.y, g1.grain.z).mul(0.7).mul(crumbsOn).add(vec2(g2.grain.y, g2.grain.z).mul(0.9).mul(on)), 0))));
    });
    return on;
}
