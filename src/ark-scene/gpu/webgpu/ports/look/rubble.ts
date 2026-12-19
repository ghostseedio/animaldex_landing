/**
 * LOOK → WebGPU: the fallen blocks under the buttes and hoodoos (`sandstone.ts` rubbleMaterial, "look:rubble"; SMALL-FIXES
 * 2026-12-19): weathered rock for a block seen close, as the GLSL: buff to rust-brown by the variant's tone and the
 * patch, grain at the size of a fist and of a grit, bedding, pits, iron stains down the steep faces, dust and lichen on
 * what faces up, a dark foot, and a bump of the same grain. Flat-shaded, as the GLSL.
 *
 * The colour replaces diffuseColor outright (after vertex × instance colour), so, as `sandstone.ts`, the port runs after
 * three's own diffuse step (wrapping `setupDiffuseColor`); the noise is the sandstone port's own (`sh3`, `snoise3`).
 */
import {
    Fn, If, abs, attribute, cameraPosition, clamp, cross, diffuseColor, dot, float, length, mix, normalView, normalize,
    positionView, positionWorld, reference, sign, sin, smoothstep, varying, vec3, vec4
} from "three/tsl";
import type {MeshStandardNodeMaterial, Node, NodeBuilder, ShaderNodeObject} from "three/webgpu";
import {snoise3} from "@/ark-scene/gpu/webgpu/ports/look/sandstone";

type N = ShaderNodeObject<Node>;
type Uniforms = Record<string, {value: unknown}>;
const ref = (u: Uniforms, name: string, type: string) => reference("value", type, u[name]) as unknown as N;

/** "look:rubble": `params.uniforms` is the GLSL's own uniforms object (uBody, uBand, uDust, uVarnish, uLichen). */
export function lookRubble(material: MeshStandardNodeMaterial, params: {uniforms: Uniforms}): void {
    const u = params.uniforms;
    const uBody = ref(u, "uBody", "color"), uBand = ref(u, "uBand", "color"), uDust = ref(u, "uDust", "color");
    const uVarnish = ref(u, "uVarnish", "color"), uLichen = ref(u, "uLichen", "color");
    const vBlockY = varying(attribute("position", "vec3").y, "vBlockY");
    const wp = positionWorld;
    const aaOf = () => clamp(float(1.6).sub(length(wp.fwidth()).mul(6)), 0, 1);

    const base = material.setupDiffuseColor.bind(material);
    material.setupDiffuseColor = (builder: NodeBuilder) => {
        base(builder as never);
        const tone = diffuseColor.rgb.r;
        // (A face seen edge on has no derivatives: normalize(0) is a NaN on some GPUs.)
        const cr = cross(wp.dFdx(), wp.dFdy()).toVar();
        const fn = vec3(0, 1, 0).toVar();
        If(dot(cr, cr).greaterThan(1e-20), () => {
            fn.assign(normalize(cr));
        });
        If(dot(fn, cameraPosition.sub(wp)).lessThan(0), () => {
            fn.assign(fn.negate());
        });
        const aa = aaOf().toVar();
        const n0 = snoise3(wp.mul(0.45)).toVar();
        const n1 = snoise3(wp.mul(1.7)).toVar();
        const n2 = snoise3(wp.mul(6.5)).toVar();
        const n3 = snoise3(wp.mul(22)).toVar();
        // (Weathered buff to rust-brown, each variant and each patch its own.)
        const c = mix(uBody, uBand, smoothstep(0.2, 0.8, tone.add(n0.sub(0.5).mul(0.55)))).toVar();
        c.mulAssign(n1.mul(0.28).add(0.86).add(aa.mul(n2.sub(0.5).mul(0.1).add(n3.sub(0.5).mul(0.06)))));
        // (Thin bedding, a little bent by the noise.)
        const lam = sin(wp.y.mul(9).add(n0.mul(2.5)).add(n1.mul(1.2)));
        c.mulAssign(float(1).sub(aa.mul(0.07).mul(smoothstep(0.35, 1, lam))));
        // (Pits, where a softer grain weathered out.)
        c.mulAssign(float(1).sub(aa.mul(0.18).mul(smoothstep(0.7, 0.8, snoise3(wp.mul(9).add(3.1))))));
        // (Iron and manganese stains streaking down the steep faces.)
        const steep = float(1).sub(smoothstep(0.3, 0.65, abs(fn.y)));
        const streak = snoise3(vec3(wp.x.mul(0.8), wp.y.mul(0.08), wp.z.mul(0.8)));
        c.assign(mix(c, uVarnish, steep.mul(smoothstep(0.55, 0.8, streak)).mul(0.3)));
        // (Pale dust and lichen where it faces up.)
        const up = smoothstep(0.5, 0.85, fn.y);
        c.assign(mix(c, uDust.mul(n2.mul(0.12).add(0.94)), up.mul(0.42)));
        const lichen = smoothstep(0.58, 0.72, snoise3(wp.mul(2.3).add(7.7))).mul(up);
        c.assign(mix(c, uLichen.mul(n3.mul(0.2).add(0.9)), lichen.mul(0.4)));
        // (Dark where it meets the ground.)
        c.mulAssign(mix(0.74, 1, smoothstep(0, 0.3, vBlockY)));
        diffuseColor.assign(vec4(c, diffuseColor.a));
    };

    // The grain bumped into the flat normal, as three's bump map does it.
    material.normalNode = Fn(() => {
        const normal = normalView;
        const bh = snoise3(wp.mul(6)).mul(0.05).add(snoise3(wp.mul(19)).mul(0.02)).mul(aaOf());
        const dpx = positionView.dFdx(), dpy = positionView.dFdy();
        const dhx = bh.dFdx().mul(0.3), dhy = bh.dFdy().mul(0.3);
        const r1 = cross(dpy, normal), r2 = cross(normal, dpx);
        const det = dot(dpx, r1);
        const grad = sign(det).mul(r1.mul(dhx).add(r2.mul(dhy)));
        return normalize(abs(det).mul(normal).sub(grad));
    })();
}
