/**
 * LOOK → WebGPU (2026-12-06, coordinator 70's flip readiness: reef_underwater): the reef's material (`reef-render.ts`
 * reefMaterial, every coral, sponge, fan, kelp and seagrass) in TSL, port "look:reef". Unported, the reef drew as three's
 * stock material on its instance colours: no shading of its own, no surge, and none of the water's absorption (red first,
 * with depth) or the sun's caustics: warm, raw colours where WebGL's reef is the sea's blue-green.
 * - begin_vertex: the surge (onshore and back, an 8 s swell with a second wave, fading with depth, growing with wind and
 *   storm), kelp's wave up its stipes, the tentacles' and blades' own phases → positionNode. (r170 places the instance
 *   before positionNode: the push the GLSL turns into the shape's frame is added here as it lands, in the model's.)
 * - color_fragment: the instance's colour shaded, tips and rims their own; brain meanders, polyps, the fans' lattice (its
 *   discard), pores, table branchlets, turf, kelp; the absorption and caustics → after three's diffuse step (wrapping
 *   `setupDiffuseColor`: the GLSL replaces the colour, the instance colour included).
 * - normal_fragment_begin (double-sided): a back face lit as the front → normalNode.
 */
import {Discard, Fn, If, abs, atan2, attribute, cameraPosition, cos, diffuseColor, distance, dot, exp, faceDirection, float, length, max, min, mix, modelWorldMatrix, normalView, normalize, positionGeometry, positionLocal, positionWorld, pow, sin, smoothstep, step, uniform, varying, varyingProperty, vec2, vec3, vec4, cameraViewMatrix} from "three/tsl";
import type {MeshStandardNodeMaterial, Node, NodeBuilder, ShaderNodeObject} from "three/webgpu";
import {arkEnv, arkTime} from "@/ark-scene/gpu/webgpu/uniforms";
import {arkFbm, arkNoise} from "@/ark-scene/gpu/webgpu/noise";
import {instanceColumn} from "@/ark-scene/gpu/webgpu/instance-lists";
import {ARK_SEA_TIME} from "@/ark-scene/reef-render";
import {ARK_CAUSTICS} from "@/ark-scene/terrain";
import {SEA_CLOCK_PERIOD} from "@/ark-scene/fish-schools";

type N = ShaderNodeObject<Node>;
const n = (value: unknown) => value as N;

const seaTime = uniform(0).onRenderUpdate(() => ARK_SEA_TIME.value);
const arkCaustics = uniform(0.25).onRenderUpdate(() => ARK_CAUSTICS.value);
const W = (Math.PI * 2) / SEA_CLOCK_PERIOD;
const wave = (k: number) => n(seaTime).mul(W * k);

/** `reefCaustic`: three folds of a warped sine, sharpened. */
function reefCaustic(p: N, t: N): N {
    let q = p.mul(0.85);
    let c: N = float(0) as N;
    for (let i = 0; i < 3; i++) {
        q = q.add(vec2(sin(q.y.mul(1.7).add(t.mul(0.55)).add(i)), cos(q.x.mul(1.3).sub(t.mul(0.47)).sub(i))).mul(0.42));
        c = c.add(abs(sin(q.x.add(q.y))));
    }
    return pow(float(1).sub(c.div(3)), 5).mul(6) as N;
}

/** The surge's push for the drawn vertex, in the model's frame (the GLSL's, turned back out of the shape's). */
function surge(): N {
    const pattern = n(attribute("arkPattern", "float"));
    const root = n(modelWorldMatrix.mul(vec4(instanceColumn(3).xyz, 1)).xyz);
    const out2 = n(normalize(root.xz.add(0.001)));
    const depth = max(n(arkEnv.seaLevel).sub(root.y), 0.3);
    const swell = n(float(0.65).add(n(arkEnv.wind).mul(0.5)).add(n(arkEnv.storm).mul(1.6))).mul(mix(1, exp(depth.mul(-0.11)), 0.7));
    const y = n(positionGeometry.y);
    const kelpLag = step(6.5, pattern);
    const phase = n(dot(root.xz, out2).mul(0.33).add(root.x.mul(0.05)).add(root.z.mul(0.04)).sub(y.mul(0.32).mul(kelpLag)));
    const surgeAt = sin(wave(75).add(phase)).add(sin(wave(113).add(phase.mul(1.31)).add(1.7)).mul(0.35));
    const across = sin(wave(52).add(root.z.mul(0.41)).add(root.x.mul(0.23)).sub(y.mul(0.2))).mul(0.45);
    const own = n(step(3.5, pattern).mul(step(pattern, 4.5)).mul(sin(wave(160).add(dot(positionGeometry, vec3(41, 23, 37))))))
        .add(step(6.5, pattern).mul(step(pattern, 7.5)).mul(0.5).mul(sin(wave(130).add(dot(positionGeometry, vec3(7, 3, 5))))));
    const world = n(vec3(out2.x, 0, out2.y).mul(surgeAt))
        .add(vec3(out2.y.negate(), 0, out2.x).mul(across))
        .add(vec3(0, 0.25, 0).mul(own))
        .add(vec3(out2.y, 0, out2.x.negate()).mul(own).mul(0.6));
    // (GLSL: (world · M) / |M₀|² into the shape's frame, times |M₀|; three's instancing then turns it by M, so here M·(Mᵀ·world).)
    const [c0, c1, c2] = [instanceColumn(0).xyz, instanceColumn(1).xyz, instanceColumn(2).xyz].map(n);
    const size2 = max(dot(c0, c0), 1e-4);
    const local = n(vec3(dot(c0, world), dot(c1, world), dot(c2, world))).div(size2);
    const turned = c0.mul(local.x).add(c1.mul(local.y)).add(c2.mul(local.z));
    return turned.mul(attribute("arkSway", "float")).mul(swell).mul(size2.sqrt());
}

export function lookReef(material: MeshStandardNodeMaterial, params: {doubleSided: boolean}): void {
    material.positionNode = positionLocal.add(surge());
    // (The instanced, unswayed normal in the world: the GLSL's vReefNormal.)
    const reefNormal = n(varying(n(normalView).transformDirection(cameraViewMatrix), "vReefNormal"));
    const base = material.setupDiffuseColor.bind(material);
    material.setupDiffuseColor = (builder: NodeBuilder) => {
        base(builder as never);
        const coloured = Boolean((builder as unknown as {object?: {instanceColor?: unknown}}).object?.instanceColor);
        const tint = coloured ? n(varyingProperty("vec3", "vInstanceColor")) : n(vec3(1));
        const reefColour = mix(tint.mul(attribute("arkShade", "float")), attribute("arkColour", "vec3"), attribute("arkOwn", "float"));
        const pattern = n(attribute("arkPattern", "float"));
        const colour = Fn(() => {
            const c = n(vec3(reefColour)).toVar();
            const p = n(positionGeometry);
            const w = n(positionWorld);
            const nk0 = pow(abs(normalize(reefNormal)), vec3(4));
            const nk = n(nk0.div(nk0.x.add(nk0.y).add(nk0.z)));
            const near = n(float(1).sub(smoothstep(6, 22, distance(cameraPosition, w))));
            const tri = (scale: number) => n(arkNoise(w.zy.mul(scale))).mul(nk.x).add(n(arkNoise(w.xz.mul(scale))).mul(nk.y)).add(n(arkNoise(w.xy.mul(scale))).mul(nk.z));
            const kind = pattern.add(0.5).floor();
            If(kind.equal(1), () => {
                const q = n(w.xz.mul(nk.y).add(w.zy.mul(nk.x)).add(w.xy.mul(nk.z)));
                const warp = n(arkFbm(q.mul(2.3))).mul(9).add(n(arkNoise(q.mul(6))).mul(2));
                const stripe = sin(dot(q, vec2(0.8, 0.6)).mul(125).add(warp.mul(6.2831853)));
                c.mulAssign(mix(1, mix(0.72, 1.07, smoothstep(-0.4, 0.5, stripe)), near.mul(0.9)));
            })
                .ElseIf(kind.equal(2), () => {
                    const pits = smoothstep(0.55, 0.8, tri(60));
                    const tone2 = tri(3);
                    c.mulAssign(n(float(1).sub(pits.mul(0.16).mul(near))).mul(tone2.mul(0.16).add(0.92)));
                })
                .ElseIf(kind.equal(3), () => {
                    const q = n(p.xy.mul(30))
                        .add(vec2(arkNoise(p.xy.mul(6)), arkNoise(p.xy.mul(6).add(5))).mul(7))
                        .add(vec2(arkNoise(p.xy.mul(17)), arkNoise(p.xy.mul(17).add(3))).mul(2));
                    const veins = max(float(1).sub(abs(sin(q.x))), float(1).sub(abs(sin(q.y.mul(0.75).add(q.x.mul(0.45))))));
                    If(veins.lessThan(near.mul(0.62)), () => {
                        Discard();
                    });
                    c.mulAssign(veins.mul(0.25).add(0.82));
                })
                .ElseIf(kind.equal(5), () => {
                    const pore = smoothstep(0.76, 0.9, tri(32));
                    c.mulAssign(n(float(1).sub(pore.mul(0.45).mul(near))).mul(n(arkNoise(w.xz.mul(6).add(w.y.mul(5)))).mul(0.2).add(0.9)));
                })
                .ElseIf(kind.equal(6), () => {
                    const a = atan2(p.z, p.x);
                    const r = length(p.xz);
                    c.mulAssign(smoothstep(0.25, 0.8, arkNoise(vec2(a.mul(42), r.mul(34)))).mul(0.3).mul(near.mul(0.6).add(0.4)).add(0.8));
                })
                .ElseIf(kind.equal(9), () => {
                    const mottle = n(arkNoise(w.xz.mul(9))).mul(0.6).add(n(arkNoise(w.xz.mul(27))).mul(0.4));
                    c.mulAssign(mottle.mul(0.35).add(0.8));
                    c.assign(mix(c, vec3(0.62, 0.5, 0.55).mul(0.6), smoothstep(0.8, 0.92, arkNoise(w.xz.mul(41))).mul(0.5).mul(near)));
                })
                .ElseIf(kind.equal(7), () => {
                    c.mulAssign(n(arkNoise(p.xz.mul(30).add(p.y.mul(8)))).mul(0.2).add(0.9).mul(1.6));
                });
            // Under water: absorbed with depth, red first; the sun's caustics on what faces up.
            const below = n(n(arkEnv.seaLevel).sub(w.y));
            If(below.greaterThan(0), () => {
                c.mulAssign(exp(below.negate().mul(vec3(0.2, 0.065, 0.05))).mul(mix(1, 0.9, smoothstep(0, 2, below))));
                const up = smoothstep(0.1, 0.8, normalize(reefNormal).y);
                const under = smoothstep(0.05, 0.6, below).mul(float(1).sub(smoothstep(4, 11, below)));
                c.addAssign(vec3(0.6, 0.9, 0.85).mul(min(reefCaustic(w.xz, n(arkTime)), 1.5)).mul(under).mul(up).mul(arkCaustics).mul(0.06).mul(exp(below.mul(-0.15))));
            });
            return c;
        })();
        diffuseColor.assign(vec4(colour, diffuseColor.a));
    };
    // (Thin blades and fans: lit from the side the light comes from. three turns a back face's normal by faceDirection
    // after normalNode; the GLSL turns it back, so here the view normal times faceDirection: the two cancel.)
    if (params.doubleSided) material.normalNode = n(normalize(normalView)).mul(faceDirection);
}
