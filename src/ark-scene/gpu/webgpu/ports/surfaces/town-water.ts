/**
 * SURFACES → WebGPU: the town island's water (`islands/town/render/water.ts` waterMaterial, inventory C20) in TSL,
 * "surfaces:town-water", line for line from its shaders: the sea round the town and in the harbour (riding on the sea
 * level, depth-tinted, foam at the shore), the canal, millpond and ponds (the wild's fresh-water look: the silt bed
 * through the shallows, murk with depth, the sky mirrored, darker over the banks), and a zoo pool's clear water (its
 * vertex colour's flags: the caustics on its bed, its acrylic window's side).
 * - A ShaderMaterial: the node renderer leaves it out (`core.ts`), so the port hands back a stand-in (`stand-in.ts`)
 *   reading the very uniforms the scene writes.
 * - As the sea's port: the node material fogs, then the renderer tone-maps and converts.
 */
import {Fn, If, abs, attribute, cameraPosition, clamp, cos, distance, dot, exp, float, floor, fract, max, min, mix, normalize, positionLocal, positionWorld, pow, reflect, sin, smoothstep, vec2, vec3, vec4} from "three/tsl";
import type {ShaderMaterial} from "three/webgpu";
import {registerGpuPort} from "@/ark-scene/gpu/ports";
import {arkDaylight, arkGlint, arkSkyHorizon, arkSkyZenith, arkSun, arkTime} from "@/ark-scene/gpu/webgpu/uniforms";
import {FRESH_DEPTH_SCALE} from "@/ark-scene/islands/town/fresh-depth";
import {ref, standInFor, textureRef, type N, type ShaderStandIn} from "@/ark-scene/gpu/webgpu/ports/surfaces/stand-in";

const h21 = (p: N): N => fract(sin(dot(p, vec2(127.1, 311.7))).mul(43758.5453));
const vnoise = Fn(([p]: [N]) => {
    const i = floor(p);
    const f = fract(p);
    const u = f.mul(f).mul(f.mul(-2).add(3));
    return mix(mix(h21(i), h21(i.add(vec2(1, 0))), u.x), mix(h21(i.add(vec2(0, 1))), h21(i.add(vec2(1, 1))), u.x), u.y);
}) as unknown as (p: N) => N;
const waves = (p: N, t: N): N =>
    vnoise(p.mul(0.35).add(vec2(t.mul(0.06), t.mul(0.045)))).mul(0.55)
        .add(vnoise(p.mul(0.9).sub(vec2(t.mul(0.11), t.mul(-0.07)))).mul(0.3))
        .add(vnoise(p.mul(2.3).add(vec2(t.mul(-0.19), t.mul(0.16)))).mul(0.15));

type Built = {geometry?: {hasAttribute?: (name: string) => boolean}};

function portTownWater(source: ShaderMaterial): ShaderStandIn {
    const m = standInFor(source);
    const u = m.uniforms;
    const depthMap = textureRef(u, "depthMap");
    const halfSize = ref(u, "halfSize", "float");
    const seaLevel = ref(u, "seaLevel", "float");
    // (Fixed per material: the sea's and the fresh water's are two.)
    const isFresh = (u.fresh?.value as number) > 0.5;
    const time = arkTime as N;
    const daylight = arkDaylight as N;
    const sunDirection = arkSun as N;
    const sunColor = arkGlint as N;
    const skyHorizon = arkSkyHorizon as N;
    const skyZenith = arkSkyZenith as N;

    // The sea rides on the sea level (its plane is never turned or scaled: local y and world y differ by its lift only).
    if (!isFresh) m.positionNode = positionLocal.add(vec3(0, seaLevel, 0));

    m.colorNode = (Fn((builder: Built) => {
        const mode = (isFresh && builder.geometry?.hasAttribute?.("color") === true ? attribute("color", "vec3") : vec3(0)) as N;
        const w = (positionWorld as N).toVar();
        const uv = w.xz.add(halfSize).div(halfSize.mul(2)).toVar();
        const depth = (isFresh ? float(1.4) : depthMap(clamp(uv, 0, 1)).r.mul(16).add(seaLevel)).toVar();
        If(uv.x.lessThan(0).or(uv.y.lessThan(0)).or(uv.x.greaterThan(1)).or(uv.y.greaterThan(1)), () => {
            depth.assign(18);
        });
        // Far off, the ripples fade before they alias, and the glint rolls off under white.
        const far = smoothstep(60, 260, distance(cameraPosition, w)).toVar();
        const scale = float(isFresh ? 0.35 : 1).mul(float(1).sub(far.mul(0.85)));
        const e = 0.35;
        const w0 = waves(w.xz, time).toVar();
        const wx = waves(w.xz.add(vec2(e, 0)), time);
        const wz = waves(w.xz.add(vec2(0, e)), time);
        const n = normalize(vec3(w0.sub(wx).mul(2.2).mul(scale), 1, w0.sub(wz).mul(2.2).mul(scale))).toVar();
        const view = normalize(cameraPosition.sub(w)).toVar();
        const fresnel = float(0.02).add(pow(float(1).sub(max(dot(view, n), 0)), 5).mul(0.98)).toVar();
        const sky = mix(skyHorizon, skyZenith, clamp(reflect(view.negate(), n).y.mul(1.6), 0, 1));
        const shallow = isFresh ? vec3(0.17, 0.26, 0.2) : vec3(0.16, 0.52, 0.52);
        const deep = isFresh ? vec3(0.07, 0.12, 0.1) : vec3(0.03, 0.17, 0.3);
        const d = smoothstep(0, isFresh ? 2.5 : 9, depth);
        const body = mix(shallow, deep, d).mul(daylight.mul(0.65).add(0.35));
        const colour = mix(body, sky, fresnel.mul(0.85)).toVar();
        const r = reflect(sunDirection.negate(), n).toVar();
        const rv = max(dot(r, view), 0).toVar();
        const glint0 = pow(rv, 220).mul(3).add(pow(rv, 24).mul(0.12));
        const sunCeiling = mix(30, 0.8, far).toVar();
        const glint = sunCeiling.mul(float(1).sub(exp(glint0.negate().div(sunCeiling))));
        colour.addAssign(sunColor.mul(glint).mul(isFresh ? 0.6 : 1));
        if (!isFresh) {
            // Foam at the shore and on the harbour wall's foot.
            const foam = float(1).sub(smoothstep(0, 0.55, depth)).mul(smoothstep(0.35, 0.75, vnoise(w.xz.mul(1.4).add(time.mul(0.2)))));
            colour.assign(mix(colour, vec3(0.92, 0.95, 0.95).mul(daylight.mul(0.6).add(0.4)), foam.mul(0.75)));
            const alpha = mix(0.45, 1, smoothstep(0, 6, depth));
            return vec4(colour, max(alpha, fresnel));
        }
        const out = vec4(0).toVar();
        // ZOO-PENGUINS: a zoo pool's clear water (red 1; green its depth / 2 m; blue 1 the side seen through its window).
        If(mode.r.greaterThan(0.5), () => {
            const poolDepth = mode.g.mul(2).toVar();
            const deepness = smoothstep(0.1, 1.8, poolDepth).toVar();
            const pShallow = vec3(0.26, 0.58, 0.6);
            const pDeep = vec3(0.03, 0.2, 0.34);
            If(mode.b.greaterThan(0.5), () => {
                out.assign(vec4(mix(pShallow, pDeep, 0.55).mul(daylight.mul(0.6).add(0.4)), 0.42));
            }).Else(() => {
                const t = time.mul(1.4);
                const r0 = waves(w.xz.mul(2.6), t).toVar();
                const rx = waves(w.xz.mul(2.6).add(vec2(0.3, 0)), t);
                const rz = waves(w.xz.mul(2.6).add(vec2(0, 0.3)), t);
                const pn = normalize(vec3(r0.sub(rx).mul(0.55), 1, r0.sub(rz).mul(0.55))).toVar();
                const pFresnel = float(0.02).add(pow(float(1).sub(max(dot(view, pn), 0)), 5).mul(0.98)).toVar();
                const pSky = mix(skyHorizon, skyZenith, clamp(reflect(view.negate(), pn).y.mul(1.6), 0, 1));
                const pBody = mix(pShallow, pDeep, deepness).mul(daylight.mul(0.65).add(0.35));
                const pColour = mix(pBody, pSky, pFresnel.mul(0.6)).toVar();
                const bed = w.xz.sub(view.xz.div(max(view.y, 0.25)).mul(poolDepth).mul(0.75));
                let q: N = bed.mul(3.4);
                let cq: N = float(0);
                for (let i = 0; i < 3; i++) {
                    q = q.add(vec2(sin(q.y.mul(1.7).add(time.mul(0.55)).add(i)), cos(q.x.mul(1.3).sub(time.mul(0.47)).sub(i))).mul(0.42)).toVar();
                    cq = cq.add(abs(sin(q.x.add(q.y))));
                }
                const caustic = min(pow(float(1).sub(cq.div(3)), 5).mul(6), 1.6).mul(daylight).mul(float(1).sub(deepness.mul(0.5))).toVar();
                pColour.addAssign(vec3(0.55, 0.85, 0.85).mul(caustic).mul(0.2));
                const pr = reflect(sunDirection.negate(), pn);
                const pGlint = pow(max(dot(pr, view), 0), 260).mul(2.5);
                pColour.addAssign(sunColor.mul(min(pGlint, 6)).mul(0.6));
                const pAlpha = mix(0.34, 0.7, deepness).add(caustic.mul(0.1));
                out.assign(vec4(pColour, clamp(max(pAlpha, pFresnel.mul(0.9)), 0, 1)));
            });
        }).Else(() => {
            // LOOK: the canal, the millpond and the ponds as the wild island's fresh water is seen (`terrain.ts`).
            const freshDepth = mode.g.greaterThan(0.001).select(mode.g.mul(FRESH_DEPTH_SCALE), float(1.4)).toVar();
            const facing = max(dot(view, n), 0);
            const murk = float(1).sub(exp(freshDepth.mul(-0.42).div(max(facing, 0.22)))).toVar();
            const rr = reflect(view.negate(), n).toVar();
            const skyColour = mix(skyHorizon, skyZenith, pow(clamp(rr.y, 0, 1), 0.35));
            const bank = float(1).sub(smoothstep(0.04, 0.16, rr.y));
            const mirrored = mix(skyColour, vec3(0.03, 0.047, 0.024).mul(mix(0.12, 1, daylight)), bank.mul(0.7));
            const lakeBody = mix(vec3(0.16, 0.42, 0.36).mul(0.36), vec3(0.03, 0.095, 0.09), smoothstep(0.6, 3.5, freshDepth)).mul(mix(0.1, 1, daylight.mul(daylight)));
            const silt = vec3(0.147, 0.105, 0.054).mul(vnoise(w.xz.mul(0.35)).mul(0.4).add(0.8)).mul(vnoise(w.xz.mul(2.1)).mul(0.25).add(0.8));
            const bedLit = silt.mul(exp(freshDepth.negate().mul(vec3(0.55, 0.3, 0.36)))).mul(mix(0.05, 0.75, daylight));
            const rim = smoothstep(0, 0.12, freshDepth).toVar();
            const bedCover = rim.mul(0.94);
            const mirror = clamp(fresnel.add(rim.mul(0.045).mul(vnoise(w.xz.mul(1.3).add(time.mul(0.25))).mul(0.9).add(0.55))), 0, 0.8).toVar();
            const under = murk.add(float(1).sub(murk).mul(bedCover));
            const freshAlpha = mirror.add(float(1).sub(mirror).mul(under)).toVar();
            const freshGlint0 = pow(rv, 220).mul(3).add(pow(rv, 24).mul(0.015));
            const freshGlint = sunCeiling.mul(float(1).sub(exp(freshGlint0.negate().div(sunCeiling)))).mul(rim).toVar();
            const freshColour = mirrored.mul(mirror).add(float(1).sub(mirror).mul(murk.mul(lakeBody).add(float(1).sub(murk).mul(bedCover).mul(bedLit))))
                .div(max(freshAlpha, 1e-3))
                .add(sunColor.mul(freshGlint).mul(0.6));
            out.assign(vec4(freshColour, clamp(max(freshAlpha, min(freshGlint, 1)), 0, 1)));
        });
        return out;
    }) as unknown as () => N)();
    return m;
}

registerGpuPort<undefined>("surfaces:town-water", (material) => portTownWater(material as ShaderMaterial));
