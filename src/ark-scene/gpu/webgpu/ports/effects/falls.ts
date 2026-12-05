/**
 * WEBGPU (PERF for coordinator 70, 12-06: the unported list, CALLS paused): the waterfall's mist and the old volcano's
 * steam vents (`islands/wild/render/falls.ts` MIST_VERTEX/MIST_FRAGMENT, "effects:falls-mist") and the falls' spray
 * (SPRAY_VERTEX/SPRAY_FRAGMENT, "effects:falls-spray"). The node renderer left their ShaderMaterials out: no plume over
 * the falls, no steam over the crater, no droplets.
 *
 * Each puff and droplet is placed where the GLSL puts it, as a world position through `positionNode` (the quad's corner
 * offset in view space, as the GLSL's `mvPosition.xy +=`, taken back to the world and then the mesh's space), so the
 * scene's fog (the Ark's air, which reads the world and view positions) falls on it as on the rest; the colour and its
 * alpha are `colorNode` (a fragment node would be left unfogged). The uniforms stay the `{value}` objects the scene
 * writes (`reference`). The spray's points become screen-facing quads (`look/points.ts` quadsFor: WebGPU points are a
 * pixel wide), as many pixels across as the GLSL's `gl_PointSize`.
 */
import {
    Discard, Fn, If, acos, attribute, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, cameraWorldMatrix, clamp, cos, degrees, distance, dot, exp, float,
    floor, fract, length, max, min, mix, modelWorldMatrixInverse, normalize, positionGeometry, pow, reference, screenSize, sin, smoothstep, step, varying, vec2, vec3, vec4
} from "three/tsl";
import type {Mesh, MeshBasicNodeMaterial, Node, Points, ShaderMaterial, ShaderNodeObject} from "three/webgpu";
import {arkFbm, arkNoise} from "@/ark-scene/gpu/webgpu/noise";
import {standInFor} from "@/ark-scene/gpu/webgpu/ports/look/from-shader";
import {quadsFor} from "@/ark-scene/gpu/webgpu/ports/look/points";

type N = ShaderNodeObject<Node>;
type Uniforms = Record<string, {value: unknown}>;
const ref = (u: Uniforms, name: string, type: string) => reference("value", type, u[name]) as unknown as N;
const one = float(1);

/** A world point `centre` with a view-space offset `offset` (metres), in the drawn mesh's own space. */
const placed = (centre: N, offset: N): N => {
    const view = cameraViewMatrix.mul(vec4(centre, 1));
    const world = cameraWorldMatrix.mul(vec4(view.xy.add(offset), view.z, 1));
    return modelWorldMatrixInverse.mul(vec4(world.xyz, 1)).xyz;
};

/** A rainbow's colour at its angle from the antisolar point (degrees): violet inside at 40.2°, red outside at 42.8°. */
const bow = Fn(([deg]: [N]) => {
    const t = deg.sub(40.2).div(2.6);
    const h = one.sub(t).mul(0.75);
    const c = clamp(fract(h.add(vec3(0, 2 / 3, 1 / 3))).mul(6).sub(3).abs().sub(1), 0, 1);
    const inside = step(0, t).mul(step(t, 1));
    return c.mul(smoothstep(0, 0.25, t)).mul(one.sub(smoothstep(0.7, 1, t))).mul(inside);
});

/** "effects:falls-mist": the falls' mist (uVent 0) and a vent's steam (uVent 1), soft billboards on an instanced quad. */
export function effectsFallsMist(source: ShaderMaterial, params: {window: number}): MeshBasicNodeMaterial {
    const material = standInFor(source);
    const u = material.uniforms;
    const time = ref(u, "uFallsTime", "float"), strike = ref(u, "uStrike", "vec3"), width = ref(u, "uWidth", "float");
    const vent = ref(u, "uVent", "float"), hug = ref(u, "uHug", "float"), wind = ref(u, "uWind", "vec2");
    const daylight = ref(u, "uDaylight", "float"), sun = ref(u, "uSun", "vec3"), glint = ref(u, "uGlint", "color"), density = ref(u, "uDensity", "float");

    // The vertex stage (MIST_VERTEX): each puff loops, born low at the foot of the sheet, rising and drifting out.
    const seed = attribute("aSeed", "vec4") as unknown as N;
    const rate = float(3).add(floor(seed.w.mul(4))).div(params.window).mul(6);
    const life = fract(time.mul(rate).add(seed.x));
    const across = seed.y.sub(0.5).mul(width).mul(1.15);
    const out1 = float(0.4).add(life.mul(float(2.5).add(seed.z.mul(4.5))));
    const high = step(0.75, seed.z).mul(one.sub(vent)).mul(one.sub(hug));
    const falls = strike.add(
        vec3(
            across.mul(one.add(life.mul(0.4))),
            float(0.3).add(life.mul(float(2).add(seed.w.mul(5)).add(high.mul(36)))).add(sin(life.mul(6).add(seed.x.mul(20))).mul(0.6)),
            out1.mul(one.sub(high.mul(0.5))).add(high.mul(life).mul(6))
        )
    );
    const rise0 = vec3(across.mul(0.3).mul(one.add(life.mul(3))).add(life.mul(0.8).mul(sin(seed.x.mul(20)))), float(0.3).add(life.mul(float(40).add(seed.w.mul(25)))), life.mul(0.8).mul(cos(seed.z.mul(17))));
    const drift = wind.mul(life.mul(life).mul(16));
    const rise = vec3(rise0.x.add(drift.x), rise0.y, rise0.z.add(drift.y));
    const mixed = mix(falls, strike.add(rise), vent);
    const size = mix(float(1.8).add(life.mul(float(3).add(seed.z.mul(4)).add(high.mul(11)))), float(1.5).add(life.mul(float(10).add(seed.z.mul(5)))), vent);
    // (WORLD-ART v3: the mist hugs the pool and the sheet's foot, thinning as it rises.)
    const centre = vec3(mixed.x, mix(mixed.y, strike.y.add(0.2).add(mixed.y.sub(strike.y).mul(0.55)), hug), mixed.z);
    const seen = distance(centre, cameraPosition);
    const alpha = smoothstep(0, 0.18, life)
        .mul(one.sub(smoothstep(0.55, 1, life)))
        .mul(float(0.5).add(seed.w.mul(0.5)))
        .mul(mix(one, one.sub(smoothstep(2, 9, centre.y.sub(strike.y))), hug))
        .mul(one.add(smoothstep(90, 420, seen).mul(2.4)))
        .mul(smoothstep(size.mul(0.5), size.mul(2.2), seen));
    material.positionNode = placed(centre, positionGeometry.xy.mul(size));
    const vAlpha = varying(alpha, "vMistAlpha");
    const vWorld = varying(centre, "vMistWorld");
    const vSeed = varying(seed.y.add(seed.z), "vMistSeed");
    const vCorner = varying(positionGeometry.xy, "vMistCorner");

    // The fragment stage (MIST_FRAGMENT).
    material.colorNode = Fn(() => {
        const r = length(vCorner);
        If(r.greaterThan(1), () => {
            Discard();
        });
        const soft = exp(r.mul(r).mul(-3.2));
        If(soft.mul(vAlpha).mul(density.mul(1.9).add(0.3)).lessThan(0.003), () => {
            Discard();
        });
        const wq = vCorner.mul(1.6).add(vWorld.xy.mul(0.11)).add(vSeed.mul(7));
        const wn = float(0).toVar();
        // (A vent's plume is seen from afar: two octaves of the noise are enough there.)
        If(vent.greaterThan(0.5), () => {
            wn.assign(arkNoise(wq).mul(0.62).add(arkNoise(wq.mul(2.03).add(vec2(17.3, -9.1))).mul(0.38)));
        }).Else(() => {
            wn.assign(arkFbm(wq));
        });
        const wisps = smoothstep(0.25, 0.9, wn);
        const a = soft.mul(wisps).mul(vAlpha).mul(density);
        If(a.lessThan(0.003), () => {
            Discard();
        });
        // Lit as the hour is; a low sun's reddened light under the puffs; a silver lining toward the sun.
        const lit0 = mix(vec3(0.16, 0.19, 0.24), vec3(0.94, 0.96, 0.97).mul(mix(vec3(1, 1, 1), glint, 0.25)), daylight);
        const view = normalize(vWorld.sub(cameraPosition));
        const sunUp = smoothstep(0.5, 0.75, daylight);
        const low = sunUp.mul(one.sub(smoothstep(0.09, 0.42, sun.y)));
        const hue = glint.div(max(max(glint.r, glint.g), 1e-3));
        const under = float(0.55).add(clamp(vCorner.y.negate(), 0, 1).mul(0.45));
        const lit1 = mix(lit0, hue.mul(0.97), low.mul(0.6).mul(under));
        const lit = min(lit1.add(glint.mul(pow(max(dot(view, sun), 0), 6)).mul(0.45).mul(sunUp)), vec3(1.15, 1.15, 1.15));
        // The rainbow, where the sun is up and behind the viewer (v3: only a faint tint).
        const deg = degrees(acos(clamp(dot(view, sun.negate()), -1, 1)));
        const faint = one.sub(hug.mul(0.85));
        const rainbow = bow(deg).mul(smoothstep(0.55, 0.85, daylight)).mul(step(0.05, sun.y)).mul(faint);
        const bowed = dot(rainbow, vec3(0.5, 0.5, 0.5));
        const colour = mix(lit, rainbow.mul(1.4), min(bowed.mul(0.75), 0.6));
        return vec4(colour, min(a.mul(one.add(bowed.mul(0.9))).add(bowed.mul(soft).mul(vAlpha).mul(0.25)), 1));
    })();
    return material;
}

/** "effects:falls-spray": the droplets thrown out of the falls' foot, quads as many pixels across as the GLSL's points. */
export function effectsFallsSpray(points: Points, params: {window: number}): Mesh {
    const mesh = quadsFor(points, ["aSeed"]);
    // (The drawn count follows the Points' draw range, set by the tier; nothing drawn at none.)
    mesh.visible = true;
    const source = points.material as ShaderMaterial;
    const u = source.uniforms as Uniforms;
    const time = ref(u, "uFallsTime", "float"), strike = ref(u, "uStrike", "vec3"), width = ref(u, "uWidth", "float"), daylight = ref(u, "uDaylight", "float");
    const material = mesh.material as MeshBasicNodeMaterial;
    material.fog = source.fog === true;
    const seed = attribute("aSeed", "vec4") as unknown as N;
    // A droplet thrown out of the foot and falling back: a loop of 1.2-2 s, a whole number of them in the clock's window.
    const rate = floor(float(params.window).div(float(1.2).add(seed.w.mul(0.8)))).div(params.window);
    const life = fract(time.mul(rate).add(seed.x));
    const t = life.mul(float(1.2).add(seed.w.mul(0.8)));
    const across = seed.y.sub(0.5).mul(width);
    const velocity = vec3(seed.y.sub(0.5).mul(3), float(4).add(seed.z.mul(6)), float(1.5).add(fract(seed.z.mul(7.13)).mul(4)));
    const p = strike.add(vec3(across, 0.2, 0.2)).add(velocity.mul(t)).add(vec3(0, t.mul(t).mul(-4.9), 0));
    const alpha = one.sub(life).mul(step(strike.y.sub(0.2), p.y));
    // (gl_PointSize = clamp(0.05 * uPixel / depth, 1, 6) pixels; uPixel the drawing buffer's pixels a metre at 1 m.)
    const depth = max(cameraViewMatrix.mul(vec4(p, 1)).z.negate(), 0.1);
    const pixel = screenSize.y.mul(cameraProjectionMatrix.element(1 as never).y).mul(0.5);
    const across1 = clamp(pixel.mul(0.05).div(depth), 1, 6).mul(depth).div(pixel);
    material.positionNode = placed(p, positionGeometry.xy.mul(across1.mul(0.5)));
    const vAlpha = varying(alpha, "vSprayAlpha");
    const vCorner = varying(positionGeometry.xy, "vSprayCorner");
    material.colorNode = Fn(() => {
        If(dot(vCorner, vCorner).greaterThan(1), () => {
            Discard();
        });
        return vec4(mix(vec3(0.2, 0.23, 0.28), vec3(0.95, 0.97, 0.98), daylight), vAlpha.mul(0.75));
    })();
    return mesh;
}
