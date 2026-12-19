/**
 * LOOK → WebGPU: the sandstone (`sandstone.ts` sandstoneMaterial v6, "look:sandstone"): each bed its tone, the fill
 * broken by noise and laminae, desert varnish down the steep faces, sand on what faces up, the cap paler; the mesa's top
 * its own ground (caprock sheets and joints, the lag gravel lit by the sun with its shadows, grit, crusted sand broken
 * by cracks); runnels bumped into the faces. Flat-shaded, as the GLSL.
 *
 * The colour replaces diffuseColor outright (after vertex × instance colour), so, as `landform.ts`, the port runs after
 * three's own diffuse step (wrapping `setupDiffuseColor`). The sun for the stones is the core's `sunDirectionWorld`
 * (the GLSL read directionalLights[0]). The GLSL's 3×3 cell loops are unrolled here (nine copies, as the GLSL compiler
 * does); sh3, snoise3 and the stone's shape are real shader functions.
 */
import {
    Fn, If, abs, attribute, cameraPosition, clamp, cos, cross, diffuseColor, dot, float, floor, fract, length, max, min, mix, normalView,
    normalize, positionView, positionWorld, reference, sign, sin, smoothstep, sqrt, step, varying, vec2, vec3, vec4
} from "three/tsl";
import type {MeshStandardNodeMaterial, Node, NodeBuilder, ShaderNodeObject} from "three/webgpu";
import {sunDirectionWorld} from "@/ark-scene/gpu/webgpu/uniforms";

type N = ShaderNodeObject<Node>;
type Uniforms = Record<string, {value: unknown}>;
const ref = (u: Uniforms, name: string, type: string) => reference("value", type, u[name]) as unknown as N;

/** A shader function with a real signature (r170 has Fn().setLayout; its types do not). */
type Layout = {name: string; type: string; inputs: Array<{name: string; type: string}>};
const withLayout = <F>(fn: unknown, layout: Layout): F => (fn as {setLayout(l: Layout): unknown}).setLayout(layout) as F;

/** `sandstone.ts` NOISE: sh3 (a fract hash, no sin) and snoise3 (3D value noise over it). */
export const sh3 = withLayout<(q: N) => N>(Fn(([q]: [N]) => {
    const p = fract(q.mul(0.3183099).add(0.1)).mul(17);
    return fract(p.x.mul(p.y).mul(p.z).mul(p.x.add(p.y).add(p.z)));
}), {name: "arkSh3", type: "float", inputs: [{name: "q", type: "vec3"}]});
export const snoise3 = withLayout<(x: N) => N>(Fn(([x]: [N]) => {
    const i = floor(x);
    const f0 = fract(x);
    const f = f0.mul(f0).mul(f0.mul(-2).add(3));
    const h = (a: number, b: number, c: number) => sh3(i.add(vec3(a, b, c)));
    return mix(
        mix(mix(h(0, 0, 0), h(1, 0, 0), f.x), mix(h(0, 1, 0), h(1, 1, 0), f.x), f.y),
        mix(mix(h(0, 0, 1), h(1, 0, 1), f.x), mix(h(0, 1, 1), h(1, 1, 1), f.x), f.y),
        f.z
    );
}), {name: "arkSnoise3", type: "float", inputs: [{name: "x", type: "vec3"}]});
/** A stone's shape: rounded to sub-angular, turned and squashed by its hashes; 1 at its edge. */
const stoneT = withLayout<(d: N, h1: N, h2: N, h3: N, rad: N) => N>(Fn(([d, h1, h2, h3, rad]: [N, N, N, N, N]) => {
    const a = h3.mul(6.2832);
    const ca = cos(a), sa = sin(a);
    const e = vec2(ca.mul(d.x).add(sa.mul(d.y)), sa.negate().mul(d.x).add(ca.mul(d.y))).mul(vec2(1, h2.mul(0.55).add(1.15)));
    return mix(length(e), max(abs(e.x), abs(e.y)).mul(1.1), fract(h1.mul(13.7)).mul(0.5)).div(rad);
}), {
    name: "arkStoneT",
    type: "float",
    inputs: [{name: "d", type: "vec2"}, {name: "h1", type: "float"}, {name: "h2", type: "float"}, {name: "h3", type: "float"}, {name: "rad", type: "float"}]
});

/** "look:sandstone": `params.uniforms` is the GLSL's own uniforms object (uMade, uFootH, uBody, uBand, uCap, uDust, uVarnish). */
export function lookSandstone(material: MeshStandardNodeMaterial, params: {uniforms: Uniforms}): void {
    const u = params.uniforms;
    const made = ref(u, "uMade", "float"), footH = ref(u, "uFootH", "float");
    const uBody = ref(u, "uBody", "color"), uBand = ref(u, "uBand", "color"), uCap = ref(u, "uCap", "color");
    const uDust = ref(u, "uDust", "color"), uVarnish = ref(u, "uVarnish", "color");
    const vFoot = varying(attribute("aFoot", "vec4"), "vFoot");
    const vH = varying(attribute("position", "vec3").y.div(made), "vH");
    const wp = positionWorld;
    const aaOf = () => clamp(float(1.6).sub(length(wp.fwidth()).mul(6)), 0, 1);

    const base = material.setupDiffuseColor.bind(material);
    material.setupDiffuseColor = (builder: NodeBuilder) => {
        base(builder as never);
        const vColor = diffuseColor.rgb;
        const fn = normalize(cross(wp.dFdx(), wp.dFdy())).toVar();
        If(dot(fn, cameraPosition.sub(wp)).lessThan(0), () => {
            fn.assign(fn.negate());
        });
        const tone0 = vColor.r, hardBed = vColor.g, part = vColor.b;
        // (The bed's own colour: rust to ochre by its tone, the hard beds a touch buffer.)
        const c = mix(mix(uBody, uBand, smoothstep(0.3, 0.9, tone0)), mix(uCap, uBody, 0.55), hardBed.mul(0.22)).toVar();
        const aa = aaOf().toVar();
        const lam = sin(wp.y.mul(4.2).add(snoise3(wp.mul(vec3(0.25, 0, 0.25))).mul(3)));
        c.mulAssign(float(1).sub(aa.mul(0.05).mul(smoothstep(0.55, 1, lam))));
        // (The flat fill broken: two scales of noise.)
        const n1 = snoise3(wp.mul(0.3)).toVar();
        const n2 = snoise3(wp.mul(0.95)).toVar();
        c.mulAssign(n1.mul(0.34).add(0.76).add(n2.sub(0.5).mul(0.2).mul(aa)));
        // (Desert varnish: dark streaks down the steep faces.)
        const steep = float(1).sub(smoothstep(0.3, 0.65, abs(fn.y)));
        const streak = snoise3(vec3(wp.x.mul(0.3), wp.y.mul(0.04), wp.z.mul(0.3))).mul(0.85).add(n1.mul(0.15));
        const varnish = steep.mul(smoothstep(0.52, 0.8, streak)).mul(hardBed.mul(0.55).add(0.45)).mul(float(1).sub(step(0.75, part)));
        c.assign(mix(c, uVarnish, varnish.mul(0.62)));
        // (Sand on the ledges and the top; the scree skirt sandier; the cap paler.)
        c.assign(mix(c, uDust.mul(n2.mul(0.2).add(0.9)), smoothstep(0.55, 0.85, fn.y).mul(0.6)));
        c.assign(mix(c, uDust.mul(n1.mul(0.45).add(0.7)), step(0.25, part).mul(float(1).sub(step(0.75, part))).mul(0.3)));
        c.assign(mix(c, uCap.mul(n1.mul(0.2).add(0.9)), step(0.75, part).mul(0.45)));
        // (The top's own ground: caprock sheets with joints, gravel spreads, crusted sand broken by cracks.)
        const onTop = step(0.75, part).mul(smoothstep(0.82, 0.95, fn.y));
        If(onTop.greaterThan(0), () => {
            const q = wp.xz;
            const sheet = smoothstep(0.56, 0.68, snoise3(vec3(q.mul(0.075), 3.7)).mul(0.8).add(n1.mul(0.2))).toVar();
            const spread = smoothstep(0.54, 0.66, snoise3(vec3(q.mul(0.19), 9.1))).mul(float(1).sub(sheet)).toVar();
            const g = uDust.mul(vec3(0.99, 0.92, 0.82)).mul(n2.mul(0.16).add(0.88)).toVar();
            g.assign(mix(g, uCap.mul(vec3(0.9, 0.8, 0.7)).mul(n1.mul(0.26).add(0.8)), sheet));
            // (Lag gravel: sub-angular stones 1 to 6 cm, each its own shade; packed in the spreads, a scatter elsewhere;
            // grit between; each layer fades to its average tone before its stones are a pixel or two.)
            const fwq = length(q.fwidth());
            const pebOn = float(1).sub(smoothstep(0.012, 0.03, fwq)).toVar();
            const gritOn = float(1).sub(smoothstep(0.004, 0.009, fwq)).toVar();
            const clump = smoothstep(0.32, 0.72, snoise3(vec3(q.mul(1.7), 11)));
            const tipped = float(1).sub(smoothstep(0.9, 1, fn.y)).toVar();
            const fill = clamp(spread.mul(0.85).add(0.05).mul(clump.add(0.2)).add(tipped.mul(0.3)), 0, 0.92).toVar();
            const body = float(0).toVar();
            const mot = snoise3(vec3(q.mul(0.9), 2)).mul(0.45).add(snoise3(vec3(q.mul(2.6), 4)).mul(0.35)).add(snoise3(vec3(q.mul(8), 6)).mul(0.2));
            g.mulAssign(mix(vec3(1, 1, 1), mix(vec3(0.8, 0.75, 0.72), vec3(1.08, 1.06, 1.03), smoothstep(0.2, 0.8, mot)), aa));
            g.mulAssign(float(1).sub(fill.mul(0.06).mul(float(1).sub(pebOn))));
            If(pebOn.greaterThan(0), () => {
                // (Each stone lit by the sun: its sun side pale, its far side in shade, its shadow on the sand away from
                // the sun, longer as the sun gets low; a dark crease at its foot.)
                const sunW = normalize(sunDirectionWorld);
                const sunUp = clamp(sunW.y, 0.05, 1);
                const lit = smoothstep(0, 0.12, sunW.y);
                // (The GLSL's mat2(0.8, -0.6, 0.6, 0.8), column-major; r170's mat2() of numbers recurses.)
                const turn = (v: N) => vec2(v.x.mul(0.8).add(v.y.mul(0.6)), v.x.mul(-0.6).add(v.y.mul(0.8)));
                const sp = turn(normalize(sunW.xz.add(vec2(1e-4, 0)))).toVar();
                const reach = clamp(sqrt(float(1).sub(sunUp.mul(sunUp))).mul(0.5).div(sunUp), 0.2, 1.5).toVar();
                const pq = turn(q).mul(14);
                const pi = floor(pq).toVar(), pf = fract(pq).toVar();
                const ring = float(0).toVar(), tone = float(0.5).toVar(), facing = float(0).toVar(), shadow = float(0).toVar(), rim = float(0).toVar();
                for (let j = -1; j <= 1; j++) {
                    for (let i = -1; i <= 1; i++) {
                        const o = vec2(i, j);
                        const h1 = sh3(vec3(pi.add(o), 4.1)).toVar();
                        If(h1.lessThanEqual(fill), () => {
                            const h2 = sh3(vec3(pi.add(o), 5.3)), h3 = sh3(vec3(pi.add(o), 6.7));
                            const d = pf.sub(o.add(0.25).add(vec2(h2, h3).mul(0.5))).toVar();
                            const rad = h2.mul(h2).mul(h2).mul(0.26).add(0.07).add(spread.mul(0.06)).add(tipped.mul(0.04)).toVar();
                            const t = stoneT(d, h1, h2, h3, rad).toVar();
                            const b = float(1).sub(smoothstep(0.8, 1, t));
                            If(b.greaterThan(body), () => {
                                body.assign(b);
                                tone.assign(fract(h1.mul(7.31).add(h3)));
                                facing.assign(dot(d.div(max(length(d), 1e-4)), sp).mul(smoothstep(0.15, 0.95, t)));
                                rim.assign(smoothstep(0.55, 1, t));
                            });
                            ring.assign(max(ring, smoothstep(1.12, 0.98, t)));
                            const s1 = stoneT(d.add(sp.mul(rad).mul(reach).mul(0.35)), h1, h2, h3, rad);
                            const s2 = stoneT(d.add(sp.mul(rad).mul(reach).mul(0.7)), h1, h2, h3, rad);
                            const s3 = stoneT(d.add(sp.mul(rad).mul(reach)), h1, h2, h3, rad);
                            shadow.assign(max(shadow, float(1).sub(smoothstep(0.75, 1.05, min(min(s1, s2), s3)))));
                        });
                    }
                }
                const stone = g.mul(mix(0.78, 1.1, tone)).mul(mix(vec3(1, 1, 1), vec3(1.04, 0.96, 0.9), fract(tone.mul(5.3)))).toVar();
                stone.assign(mix(stone, mix(uVarnish, g, 0.5), step(0.82, tone).mul(0.7)));
                stone.assign(mix(stone, vec3(dot(g, vec3(0.3333, 0.3333, 0.3333)).mul(1.15)).mul(vec3(1.02, 1, 0.95)), step(tone, 0.08).mul(0.6)));
                const side = float(1).sub(sunUp).mul(0.3).add(0.22);
                stone.mulAssign(lit.mul(side.mul(facing).add(0.08)).add(1).mul(float(1).sub(rim.mul(0.16))));
                const sand = g.mul(float(1).sub(ring.mul(0.32))).mul(float(1).sub(shadow.mul(0.42).mul(lit)));
                g.assign(mix(g, mix(sand, stone, body), pebOn));
            });
            If(gritOn.greaterThan(0), () => {
                const gq = q.mul(34).add(7.7);
                const gi = floor(gq), gf = fract(gq);
                const k1 = sh3(vec3(gi, 8.3)), k2 = sh3(vec3(gi, 2.9));
                const r = k2.mul(0.2).add(0.14);
                const d = gf.sub(0.5).sub(vec2(k1, k2).sub(0.5).mul(float(1).sub(r.mul(2))));
                const gb = float(1).sub(smoothstep(r.mul(0.7), r, length(d.mul(vec2(1, 1.3))))).mul(step(k1, spread.mul(0.45).add(0.35)));
                g.assign(mix(g, g.mul(mix(0.72, 1.2, fract(k1.mul(9.1)))), gb.mul(gritOn).mul(float(1).sub(body)).mul(0.85)));
            });
            // (The crust's cracks: the edges of a Voronoi net, in patches where the sand lies in hollows.)
            const cq = q.mul(0.85);
            const ci = floor(cq).toVar(), cf = fract(cq).toVar();
            const d1 = float(8).toVar(), d2 = float(8).toVar();
            for (let j = -1; j <= 1; j++) {
                for (let i = -1; i <= 1; i++) {
                    const o = vec2(i, j);
                    const r = o.add(vec2(sh3(vec3(ci.add(o), 1.3)), sh3(vec3(ci.add(o), 7.9)))).sub(cf);
                    const d = dot(r, r).toVar();
                    If(d.lessThan(d1), () => {
                        d2.assign(d1);
                        d1.assign(d);
                    }).ElseIf(d.lessThan(d2), () => {
                        d2.assign(d);
                    });
                }
            }
            const crack = float(1).sub(smoothstep(0, 0.07, sqrt(d2).sub(sqrt(d1))));
            const crust = smoothstep(0.4, 0.62, snoise3(vec3(q.mul(0.11), 5.5)).mul(0.85).add(n2.mul(0.15)));
            g.mulAssign(float(1).sub(crack.mul(0.28).mul(crust).mul(aa).mul(float(1).sub(sheet)).mul(float(1).sub(spread))));
            const joint = float(1).sub(smoothstep(0, 0.06, abs(sin(dot(q, vec2(0.11, 0.045)).mul(6.2832).add(snoise3(vec3(q.mul(0.05), 1)).mul(1.8))))));
            g.mulAssign(float(1).sub(joint.mul(0.45).mul(sheet).mul(aa)));
            c.assign(mix(c, g, onTop));
        });
        const f = float(1).sub(smoothstep(0, max(footH, 0.001), vH)).mul(step(0.0005, footH)).mul(vFoot.a);
        diffuseColor.assign(vec4(mix(c, vFoot.rgb, f.mul(0.85)), diffuseColor.a));
    };

    // Runnels: a height of vertically drawn-out noise, bumped into the flat normal as three's bump map does it.
    material.normalNode = Fn(() => {
        const normal = normalView;
        const bh = snoise3(vec3(wp.x.mul(0.55), wp.y.mul(0.18), wp.z.mul(0.55))).mul(0.35).mul(aaOf());
        const dpx = positionView.dFdx(), dpy = positionView.dFdy();
        const dhx = bh.dFdx().mul(0.3), dhy = bh.dFdy().mul(0.3);
        const r1 = cross(dpy, normal), r2 = cross(normal, dpx);
        const det = dot(dpx, r1);
        const grad = sign(det).mul(r1.mul(dhx).add(r2.mul(dhy)));
        return normalize(abs(det).mul(normal).sub(grad));
    })();
}
