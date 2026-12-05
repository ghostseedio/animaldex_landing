/**
 * WEBGPU (PERF for coordinator 70, 12-06: the unported list, CALLS paused): the spiders' webs (`spider-webs-draw.ts`
 * VERTEX/FRAGMENT, "effects:spider-webs"). The node renderer left their ShaderMaterial out: no orbs, no sheets, no
 * funnels.
 *
 * A thread is a quad between its two ends, widened on screen to `uPx` pixels (`vertexNode`, the clip position as the
 * GLSL's); a sheet's felt, its funnel and the threads are shaded as the GLSL (`fragmentNode`, unfogged as the GLSL).
 * WGSL takes a derivative only in uniform control flow: the felt's derivatives are taken for every fragment and the
 * thread or the sheet chosen after (`select`), where the GLSL branches first. The per-web lists are the scene's own
 * arrays (`uniformArray` over them, refreshed each render); the rest are the `{value}` objects the scene writes.
 */
import {
    Fn, abs, attribute, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, clamp, cross, dFdx, dFdy, dot, float, floor, fract, fwidth, int, length, max, min, mix,
    normalize, pow, reference, reflect, select, sin, smoothstep, step, uniformArray, varyingProperty, vec2, vec3, vec4
} from "three/tsl";
import {DoubleSide, type MeshBasicNodeMaterial, type Node, type ShaderMaterial, type ShaderNodeObject} from "three/webgpu";
import {standInFor} from "@/ark-scene/gpu/webgpu/ports/look/from-shader";

type N = ShaderNodeObject<Node>;
type Uniforms = Record<string, {value: unknown}>;
const ref = (u: Uniforms, name: string, type: string) => reference("value", type, u[name]) as unknown as N;
const one = float(1);

/** One family of fibres across a sheet (the GLSL's `fibres`): its strip coordinate's width taken by the caller. */
const fibres = (p: N, ang: number, f: number, seed: number): N => {
    const d = vec2(Math.cos(ang), Math.sin(ang));
    const o = vec2(-Math.sin(ang), Math.cos(ang));
    const along = dot(p, o).mul(f);
    const s = dot(p, d).mul(f).add(sin(along.mul(0.11).add(seed)).mul(1.6)).add(sin(along.mul(0.37).add(seed * 3)).mul(0.6));
    const w = fwidth(s);
    const id = floor(s);
    const on = step(0.5, fract(sin(floor(along.mul(0.09).add(fract(id.mul(0.618)).mul(9))).mul(12.9898).add(id.mul(78.233)).add(seed)).mul(43758.5453)));
    const line = on.mul(one.sub(smoothstep(0, w.add(0.09), abs(fract(s).sub(0.5)).mul(2))));
    return mix(line, float(0.045), smoothstep(0.2, 0.55, w));
};

/** "effects:spider-webs": the webs' threads, sheets and funnels. */
export function effectsSpiderWebs(source: ShaderMaterial): MeshBasicNodeMaterial {
    const material = standInFor(source);
    material.side = DoubleSide;
    material.forceSinglePass = true;
    const u = material.uniforms as Uniforms;
    const built = uniformArray(u.uBuilt.value as number[], "float"), fadeOf = uniformArray(u.uFade.value as number[], "float");
    const shakeOf = uniformArray(u.uShake.value as number[], "float"), shakeDirOf = uniformArray(u.uShakeDir.value as never[], "vec3");
    const time = ref(u, "uTime", "float"), res = ref(u, "uRes", "vec2"), px = ref(u, "uPx", "float"), sun = ref(u, "uSun", "vec3");
    const day = ref(u, "uDay", "float"), dew = ref(u, "uDew", "float"), glint = ref(u, "uGlint", "color"), debug = ref(u, "uDebug", "float");
    const vFill = varyingProperty("float", "vWebFill");
    const vFade = varyingProperty("float", "vWebFade");
    const vGlint = varyingProperty("float", "vWebGlint");
    const vU = varyingProperty("float", "vWebU");
    const vGold = varyingProperty("float", "vWebGold");
    const vWorld = varyingProperty("vec3", "vWebWorld");

    material.vertexNode = Fn(() => {
        const a = attribute("position", "vec3") as unknown as N, b = attribute("aB", "vec3") as unknown as N;
        const corner = attribute("aCorner", "vec2") as unknown as N;
        const slot = int(attribute("aSlot", "float").add(0.5));
        const builtTo = built.element(slot) as unknown as N, fade = fadeOf.element(slot) as unknown as N;
        const shake = shakeOf.element(slot) as unknown as N, shakeDir = shakeDirOf.element(slot) as unknown as N;
        // A catch struggling in it: the web trembles along its face (a few millimetres, each thread at its own phase).
        const tremble = (p: N) => p.add(shakeDir.mul(shake).mul(0.006).mul(sin(time.mul(38).add(dot(p, vec3(41, 57, 73))))));
        const pa = tremble(a), pb = tremble(b);
        const ca = cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(pa, 1));
        const cb = cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(pb, 1));
        const c = mix(ca, cb, corner.x);
        const sa = ca.xy.div(ca.w).mul(res), sb = cb.xy.div(cb.w).mul(res);
        const span = sb.sub(sa);
        const dir = select(length(span).greaterThan(1e-5), normalize(span), vec2(1, 0));
        const widened = c.xy.add(vec2(dir.y.negate(), dir.x).mul(corner.y).mul(px).div(res).mul(c.w));
        const hidden = attribute("aOrder", "float").greaterThan(builtTo.add(1e-4)).or(fade.lessThanEqual(0)).or(ca.w.lessThanEqual(0)).or(cb.w.lessThanEqual(0));
        const wp = mix(pa, pb, corner.x);
        const v = normalize(cameraPosition.sub(wp));
        const t = normalize(pb.sub(pa).add(1e-6));
        // A fibre's highlight: where the sun's half-vector is square to it; and the glow of silk against the sun.
        const th = dot(t, normalize(sun.add(v)));
        vGlint.assign(pow(max(one.sub(th.mul(th)), 0), 120).add(pow(max(dot(v.negate(), sun), 0), 6).mul(0.7)));
        vFade.assign(fade);
        vU.assign(corner.x.mul(length(b.sub(a))));
        vGold.assign(attribute("aGold", "float"));
        vFill.assign(attribute("aFill", "float"));
        vWorld.assign(wp);
        return select(hidden, vec4(0, 0, 2, 1), vec4(widened, c.zw));
    })();

    material.fragmentNode = Fn(() => {
        const magenta = vec4(1, 0.1, 0.6, 1);
        // A sheet's felt or its funnel: its face from the screen's derivatives, toward the camera (taken for every
        // fragment: WGSL's uniformity rule).
        const v = normalize(cameraPosition.sub(vWorld));
        const n0 = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
        const n = select(dot(n0, v).lessThan(0), n0.negate(), n0);
        // Fibres every few millimetres, every way: a felt, not a fan (Agelenidae: Foelix 2011).
        const p = vWorld.xz.add(vec2(0, vWorld.y.mul(0.7)));
        const felt = min(fibres(p, 0.3, 190, 1).add(fibres(p, 0.95, 230, 2)).add(fibres(p, 1.6, 205, 3)).add(fibres(p, 2.2, 250, 4)).add(fibres(p, 2.8, 175, 5)), 1);
        const mottle = float(0.75).add(sin(p.x.mul(61).add(sin(p.y.mul(47)).mul(1.7))).mul(sin(p.y.mul(53).add(p.x.mul(11)))).mul(0.25));
        // Its sheen: the sun off the felt (a soft highlight) and through it, against the light.
        const sheen = pow(max(dot(reflect(sun.negate(), n), v), 0), 5).mul(0.6).add(pow(max(dot(v.negate(), sun), 0), 4).mul(0.5)).mul(day);
        // Dew: beads caught in the felt at a still dawn, a sparkle each, a silvering where they are too small to see.
        const q = p.mul(380);
        const cell = floor(q);
        const h = fract(sin(dot(cell, vec2(12.9898, 78.233))).mul(43758.5453));
        const r = length(fract(q).sub(0.5).add(vec2(fract(h.mul(13.1)), fract(h.mul(7.7))).sub(0.5).mul(0.5)));
        const aa = fwidth(q.x);
        const feltBead = dew.mul(mix(step(0.8, h).mul(one.sub(smoothstep(0.2, aa.add(0.2), r))), float(0.03), smoothstep(0.35, 0.9, aa)));
        const sheetA = vFade.mul(clamp(vFill.mul(day.mul(0.6).add(0.4)).mul(mottle).mul(felt.mul(0.6).add(0.8)).mul(dew.mul(0.35).add(1)).add(sheen.mul(0.35)).add(feltBead.mul(0.8)), 0, 0.88));
        const sheetSilk = vec3(0.88, 0.9, 0.9).mul(day.mul(0.6).add(0.4));
        // (Dew beads catch the low sun white, a little of its colour in them.)
        const sheetColour = mix(mix(sheetSilk, glint, clamp(sheen, 0, 1)), mix(glint, vec3(1, 1, 1), 0.65), clamp(feltBead.mul(1.5), 0, 1));
        const sheet = select(debug.greaterThan(0.5), magenta, vec4(sheetColour, sheetA));
        const funnel = vec4(0.03, 0.03, 0.025, vFade.mul(vFill.negate()));
        // A thread: dew beads along it at a still dawn.
        const bead = dew.mul(smoothstep(0.55, 0.95, sin(vU.mul(420)).mul(0.5).add(0.5)));
        const lit = vGlint.mul(day);
        const threadA = vFade.mul(clamp(day.mul(0.65).add(0.35).mul(0.12).add(lit.mul(0.7)).add(bead.mul(0.5)), 0, 0.9));
        const silk = mix(vec3(0.86, 0.89, 0.9), vec3(0.95, 0.8, 0.35), vGold.mul(0.8));
        const threadColour = mix(silk.mul(day.mul(0.65).add(0.35)), glint, clamp(lit.add(bead.mul(0.6)), 0, 1));
        const thread = select(debug.greaterThan(0.5), magenta, vec4(threadColour, threadA));
        return select(vFill.equal(0), thread, select(vFill.lessThan(0), funnel, sheet));
    })();
    return material;
}
