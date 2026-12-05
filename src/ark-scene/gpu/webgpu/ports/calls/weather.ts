/**
 * CALLS → WebGPU: the weather's particles (`weather-fx.ts`), as their GLSL draws them.
 * - "calls:rain": streaks in a box round the camera, each a quad from its head to its tail widened across in drawing-
 *   buffer pixels. The GLSL kept a streak from the near plane with GL's clip z (`-w … w`, `-0.999 w`), as the WebGL2
 *   backend still does; WebGPU's clip z is `0 … w`, so there the same margin is `0.0005 w` (by the renderer's
 *   coordinate system at the build).
 * - "calls:rain-ripples": a splash and two rings on water only, from the CPU's water mask fetched in the vertex stage
 *   (a float texture: read texel by texel, clamped to its last cell as GL's nearest clamp-to-edge).
 * - "calls:wind-leaves": spinning leaves in a strong wind.
 * Each keeps its ShaderMaterial's `uniforms` (`standIn`), so `weather-fx.ts` writes them as before.
 */
import {Discard, Fn, If, abs, attribute, cameraProjectionMatrix, cameraViewMatrix, clamp, cos, float, floor, fract, length, max, mix, mod, normalize, positionGeometry, sin, smoothstep, step, texture, varying, vec2, vec3, vec4} from "three/tsl";
import {WebGPUCoordinateSystem, type ShaderMaterial, type Texture} from "three/webgpu";
import {arkDaylight, arkTime} from "@/ark-scene/gpu/webgpu/uniforms";
import {ref, standIn, type CallsStandIn, type N} from "@/ark-scene/gpu/webgpu/ports/calls/shared";

/** `weather-fx.ts` MASK_CELLS: the water mask's cells across. */
const MASK_CELLS = 48;

export function callsRain(source: ShaderMaterial): CallsStandIn {
    const m = standIn(source);
    const u = m.uniforms;
    const box = ref(u, "box", "vec3"), centre = ref(u, "centre", "vec3"), wind = ref(u, "wind", "vec2"), fall = ref(u, "fall", "float");
    const streak = ref(u, "streak", "float"), amount = ref(u, "amount", "float"), resolution = ref(u, "resolution", "vec2"), pixelWidth = ref(u, "pixelWidth", "float");
    const tint = ref(u, "tint", "color"), opacity = ref(u, "opacity", "float");
    const vAlpha = varying(float(0), "vAlpha") as unknown as N;
    const vAlong = varying(float(0), "vAlong") as unknown as N;
    m.vertexNode = (Fn((builder: {renderer: {coordinateSystem: number}}) => {
        const zeroToW = builder.renderer.coordinateSystem === WebGPUCoordinateSystem;
        const drop = attribute("drop", "vec4");
        const shown = step(drop.w, amount);
        const v = vec3(wind.x, fall.negate().mul(drop.w.mul(0.3).add(0.85)), wind.y);
        const p = drop.xyz.mul(box).add(v.mul(arkTime));
        const local = mod(p.sub(centre).add(box.mul(0.5)), box).sub(box.mul(0.5));
        const head = centre.add(local);
        const tail = head.sub(normalize(v).mul(streak).mul(drop.w.mul(0.6).add(0.7)));
        const a = cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(head, 1));
        const b = cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(tail, 1));
        const here = mix(a, b, positionGeometry.y).toVar();
        const dir = normalize(b.xy.div(max(b.w, 0.001)).sub(a.xy.div(max(a.w, 0.001))).mul(resolution).add(vec2(1e-5, 0)));
        const side = vec2(dir.y.negate(), dir.x).mul(2).mul(pixelWidth).div(resolution).mul(here.w);
        here.xy.addAssign(side.mul(positionGeometry.x));
        const d = length(local);
        vAlpha.assign(shown.mul(smoothstep(0.6, 2.2, d)).mul(float(1).sub(smoothstep(box.x.mul(0.32), box.x.mul(0.5), length(local.xz)))).mul(float(1).sub(smoothstep(box.y.mul(0.3), box.y.mul(0.5), abs(local.y)))));
        vAlong.assign(positionGeometry.y);
        return vec4(here.xy, max(here.z, here.w.mul(zeroToW ? 0.0005 : -0.999)), here.w);
    }) as unknown as () => N)();
    m.fragmentNode = Fn(() => {
        const a = vAlpha.mul(opacity).mul(float(1).sub(vAlong.mul(0.75)));
        If(a.lessThan(0.004), () => {
            Discard();
        });
        return vec4(tint.mul(mix(0.3, 1, arkDaylight)), a);
    })();
    return m;
}

export function callsRainRipples(source: ShaderMaterial): CallsStandIn {
    const m = standIn(source);
    const u = m.uniforms;
    const centre = ref(u, "centre", "vec2"), boxSize = ref(u, "boxSize", "float"), seaLevel = ref(u, "seaLevel", "float"), amount = ref(u, "amount", "float");
    const maskOrigin = ref(u, "maskOrigin", "vec2"), opacity = ref(u, "opacity", "float");
    const vUv = varying(vec2(0), "vUv") as unknown as N;
    const vAge = varying(float(0), "vAge") as unknown as N;
    const vShown = varying(float(0), "vShown") as unknown as N;
    m.vertexNode = Fn(() => {
        const drop = attribute("drop", "vec4");
        const period = drop.z.mul(0.6).add(0.55);
        const k = arkTime.div(period).add(drop.w.mul(7));
        const beat = floor(k);
        const age = fract(k);
        const jitter = fract(vec2(sin(beat.mul(12.9898).add(drop.x.mul(78.233))), sin(beat.mul(39.346).add(drop.y.mul(11.135)))).mul(43758.5453));
        const p = fract(drop.xy.add(jitter.mul(0.37))).sub(0.5).mul(boxSize);
        const world = centre.add(mod(p.sub(centre).add(boxSize.mul(0.5)), vec2(boxSize, boxSize)).sub(boxSize.mul(0.5)));
        const size = drop.z.mul(0.34).add(0.22);
        const muv = world.sub(maskOrigin).div(boxSize).add(0.5);
        // (Nearest, clamped to the edge: the last cell for 1.0, as GL; the read is texel by texel in this stage.)
        const mask = texture(u.waterMask.value as Texture, clamp(muv, 0, 1 - 0.5 / MASK_CELLS)).level(0).rg;
        const wet = step(0.5, mask.x).mul(step(0, muv.x)).mul(step(muv.x, 1)).mul(step(0, muv.y)).mul(step(muv.y, 1));
        const at = vec3(world.x.add(positionGeometry.x.mul(size)), mix(seaLevel, mask.y, wet).add(0.012), world.y.add(positionGeometry.y.mul(size)));
        vUv.assign(positionGeometry.xy);
        vAge.assign(age);
        vShown.assign(wet.mul(step(drop.w, amount)).mul(float(1).sub(smoothstep(boxSize.mul(0.3), boxSize.mul(0.5), length(world.sub(centre))))));
        return cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(at, 1));
    })();
    m.fragmentNode = Fn(() => {
        const r = length(vUv).mul(2);
        const fade = float(1).sub(vAge).mul(float(1).sub(vAge));
        const ring = float(1).sub(smoothstep(0, 0.16, abs(r.sub(vAge)))).mul(fade)
            .add(float(1).sub(smoothstep(0, 0.14, abs(r.sub(vAge.mul(0.55))))).mul(fade).mul(0.6))
            .add(float(1).sub(smoothstep(0, 0.12, r)).mul(float(1).sub(smoothstep(0, 0.18, vAge))).mul(1.4));
        const a = ring.mul(vShown).mul(opacity);
        If(a.lessThan(0.004), () => {
            Discard();
        });
        return vec4(vec3(0.86, 0.92, 0.96).mul(mix(0.35, 1, arkDaylight)), a);
    })();
    return m;
}

export function callsWindLeaves(source: ShaderMaterial): CallsStandIn {
    const m = standIn(source);
    const u = m.uniforms;
    const box = ref(u, "box", "vec3"), centre = ref(u, "centre", "vec3"), wind = ref(u, "wind", "vec2"), amount = ref(u, "amount", "float");
    const vAlpha = varying(float(0), "vAlpha") as unknown as N;
    const vTint = varying(vec3(0), "vTint") as unknown as N;
    const vUv = varying(vec2(0), "vUv") as unknown as N;
    m.vertexNode = Fn(() => {
        const drop = attribute("drop", "vec4");
        const v = vec3(wind.x, 0, wind.y).mul(drop.w.mul(0.6).add(0.7));
        const t = arkTime.add(drop.w.mul(40));
        const p = drop.xyz.mul(box).add(v.mul(t)).add(vec3(sin(t.mul(1.7).add(drop.x.mul(9))), sin(t.mul(2.3).add(drop.y.mul(7))).mul(0.6), cos(t.mul(1.3).add(drop.z.mul(5)))).mul(0.6));
        const wrapped = mod(p.sub(centre).add(box.mul(0.5)), box).sub(box.mul(0.5));
        const local = vec3(wrapped.x, wrapped.y.mul(0.5).add(box.y.mul(0.1)), wrapped.z);
        const world = centre.add(local);
        const spin = t.mul(drop.w.mul(4).add(2));
        const q = positionGeometry.xy.mul(drop.z.mul(0.05).add(0.05));
        const turned = vec2(q.x.mul(cos(spin)).sub(q.y.mul(sin(spin))), q.x.mul(sin(spin)).add(q.y.mul(cos(spin))).mul(abs(cos(spin.mul(0.7)))));
        const view = cameraViewMatrix.mul(vec4(world, 1)).toVar();
        view.xy.addAssign(turned);
        vAlpha.assign(step(drop.w, amount).mul(float(1).sub(smoothstep(box.x.mul(0.32), box.x.mul(0.5), length(local.xz)))).mul(smoothstep(1, 3, view.z.negate())));
        vTint.assign(mix(vec3(0.33, 0.42, 0.18), vec3(0.55, 0.38, 0.17), drop.y));
        vUv.assign(positionGeometry.xy);
        return cameraProjectionMatrix.mul(view);
    })();
    m.fragmentNode = Fn(() => {
        const leaf = float(1).sub(smoothstep(0.35, 0.5, length(vUv.mul(vec2(1, 1.8)))));
        const a = leaf.mul(vAlpha);
        If(a.lessThan(0.05), () => {
            Discard();
        });
        return vec4(vTint.mul(mix(0.3, 1, arkDaylight)), a);
    })();
    return m;
}
