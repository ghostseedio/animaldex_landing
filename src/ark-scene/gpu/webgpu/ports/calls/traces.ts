/**
 * CALLS → WebGPU: the traces the animals leave (`traces.ts`), as their GLSL draws them: "calls:trace-prints" (a pad or
 * hoof's split oval, a bird's three toes and one back; dark, or blue-grey in snow), "calls:trace-ripples" (a wake ring
 * spreading on water), "calls:trace-worn" (the trodden patches). One instanced quad each, laid by its instance matrix;
 * `print` per instance = (born, life, strength (negative: snow), bird or worn seed). `keepFrameAlpha`'s blending and the
 * polygon offset come with the stand-in.
 */
import {Discard, Fn, If, abs, attribute, dot, float, floor, fract, length, max, min, mix, select, sin, smoothstep, uv, varying, vec2, vec3, vec4} from "three/tsl";
import type {ShaderMaterial} from "three/webgpu";
import {arkDaylight} from "@/ark-scene/gpu/webgpu/uniforms";
import {ref, standIn, type CallsStandIn, type N} from "@/ark-scene/gpu/webgpu/ports/calls/shared";

export type TraceKind = "prints" | "ripples" | "worn";

const one = (x: N) => float(1).sub(x);

export function callsTraces(source: ShaderMaterial, kind: TraceKind): CallsStandIn {
    const m = standIn(source);
    const now = ref(m.uniforms, "now", "float");
    const print = varying(attribute("print", "vec4"), "vPrint") as unknown as N;
    const vUv = varying(uv(), "vUv") as unknown as N;
    m.fragmentNode = Fn(() => {
        const age = now.sub(print.x);
        const life = print.y;
        if (kind !== "worn") {
            If(age.lessThan(0).or(age.greaterThan(life)), () => {
                Discard();
            });
        }
        const p = vUv.mul(2).sub(1);
        let a: N;
        let colour: N;
        if (kind === "prints") {
            // A bird's foot: three toes forward, one back.
            const t1 = one(smoothstep(0.08, 0.16, abs(p.x).add(max(p.y.negate(), 0).mul(2)).add(max(p.y.sub(0.9), 0).mul(4))));
            const q = vec2(abs(p.x), p.y);
            const along = q.x.mul(0.57).add(q.y.mul(0.82));
            const t2 = one(smoothstep(0.07, 0.15, abs(q.x.mul(0.82).sub(q.y.mul(0.57))).add(max(along.negate(), 0).mul(3)).add(max(along.sub(0.8), 0).mul(4))));
            const back = one(smoothstep(0.07, 0.15, abs(p.x).add(max(p.y, 0).mul(3)).add(max(p.y.negate().sub(0.45), 0).mul(4))));
            const bird = max(max(t1, t2), back);
            // A pad or a hoof: an oval, split at the front.
            const oval = one(smoothstep(0.62, 0.95, length(p.mul(vec2(1.25, 0.9)))));
            const cleft = smoothstep(0.02, 0.1, abs(p.x)).add(one(smoothstep(-0.2, 0.1, p.y)));
            const pad = oval.mul(min(cleft, 1)).mul(one(smoothstep(0.2, 0.9, length(p))).mul(0.25).add(0.75));
            const shape = select(print.w.greaterThan(0.5), bird, pad);
            const strength = abs(print.z);
            a = smoothstep(0.08, 0.4, shape).mul(min(strength.mul(1.4), 0.92)).mul(one(smoothstep(life.mul(0.55), life, age))).mul(smoothstep(0, 0.25, age)) as unknown as N;
            colour = select(print.z.lessThan(0), vec3(0.36, 0.44, 0.58), vec3(0.13, 0.1, 0.07)).mul(mix(0.5, 1, arkDaylight)) as unknown as N;
        } else if (kind === "ripples") {
            const k = age.div(life);
            const r = length(p);
            const ring = one(smoothstep(0, 0.09, abs(r.sub(k.mul(0.85).add(0.15))))).mul(one(k)).mul(one(k));
            a = min(ring.mul(print.z).mul(1.8), 0.9) as unknown as N;
            colour = vec3(0.9, 0.95, 0.98).mul(mix(0.4, 1, arkDaylight)) as unknown as N;
        } else {
            const n = fract(sin(dot(floor(vUv.mul(9)).add(vec2(print.w, print.w)), vec2(12.9898, 78.233))).mul(43758.5453));
            a = min(one(smoothstep(0.35, 1, length(p))).mul(print.z).mul(1.6).mul(n.mul(0.25).add(0.75)), 0.6) as unknown as N;
            colour = vec3(0.34, 0.27, 0.18).mul(mix(0.45, 1, arkDaylight)) as unknown as N;
        }
        If(a.lessThan(0.01), () => {
            Discard();
        });
        return vec4(colour, a);
    })();
    return m;
}
