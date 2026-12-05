/**
 * SURFACES → WebGPU (for CALLS, paused; coordinator 70, 12-05: the town's white windows): the panes' material
 * (`islands/town/render/buildings.ts` paneMaterial, lane GB) in TSL, "surfaces:panes", line for line from PANE_MAIN:
 * each window's frame and glazing bars by its kind, the room behind (dark by day, curtains at the sides or drawn, nets,
 * blinds, a shop's goods on shelves), and its light from inside on the island clock (warm, a television's blue, a
 * shop's white; through drawn curtains tinted by the cloth), brighter at night. The pane's data is in its geometry:
 * `aWin` (its metres across and up, its style), `aWinSize` (its size), `aLit` (lit 0-1, plus 2 with its curtains drawn).
 * - The GLSL sets the colour whole, the roughness and metalness after the town kit's, and adds the light as emission:
 *   so here, with the kit's cutaway (its tint is none: no soak, no cloud) kept.
 */
import {Fn, abs, attribute, exp, float, floor, fract, materialEmissive, max, min, mix, mod, reference, select, sin, step, vec2, vec3, vec4, property} from "three/tsl";
import type {MeshStandardNodeMaterial, Node, ShaderNodeObject} from "three/webgpu";
import {registerGpuPort} from "@/ark-scene/gpu/ports";
import {SWATCHES} from "@/ark-scene/islands/town/render/buildings";
import {tone} from "@/ark-scene/islands/town/render/kit";
import {TOWN_LIGHT} from "@/ark-scene/islands/town/render/materials";
import {arkTime} from "@/ark-scene/gpu/webgpu/uniforms";
import {townCutDiscard, townWeatherOf} from "@/ark-scene/gpu/webgpu/ports/calls/town-weather";

type N = ShaderNodeObject<Node> & any;

const SWATCH = SWATCHES.map((hex) => {
    const c = tone(hex);
    return vec3(Number(c[0].toFixed(4)), Number(c[1].toFixed(4)), Number(c[2].toFixed(4))) as N;
});
/** `PANE_SWATCH[int(i)]` for i worked out in the shader: a choice among the constants. */
const swatch = (i: N): N => {
    const k = float(i).toVar();
    let picked: N = SWATCH[0];
    for (let j = 1; j < SWATCH.length; j++) picked = select(k.greaterThan(j - 0.5), SWATCH[j], picked);
    return picked;
};
const paneHash = (p: N): N => fract(sin(p.x.mul(41.7).add(p.y.mul(289.3))).mul(15731.743));
/** `a < b ? x : y` on floats. */
const below = (a: N, b: number, x: N, y: N): N => select(a.lessThan(b), x, y);

function portPanes(material: object): void {
    const m = material as MeshStandardNodeMaterial & {isNodeMaterial?: boolean};
    if (!m.isNodeMaterial) return;
    const kit = townWeatherOf(m);
    const night = reference("value", "float", TOWN_LIGHT.lampOn) as N;
    const time = arkTime as N;
    // (Declared, not `toVar`: r170 emits a shared var's initialiser again in each slot that builds it, so the other
    // slots read its starting value, never the colour step's. Set at the colour step's top. SURFACES 12-06.)
    const glassV = property("float", "paneGlass") as unknown as N;
    const curtainV = property("float", "paneCurtain") as unknown as N;
    const emitV = property("vec3", "paneEmit") as unknown as N;
    m.colorNode = (Fn(() => {
        glassV.assign(0);
        curtainV.assign(0);
        emitV.assign(vec3(0));
        if (kit) townCutDiscard();
        const win = attribute("aWin", "vec3") as N;
        const size = attribute("aWinSize", "float") as N;
        const litAttr = attribute("aLit", "float") as N;
        const wide = floor(size.div(1000).add(0.0005)).toVar();
        const paneW = wide.div(20).toVar();
        const paneH = size.sub(wide.mul(1000)).div(20).toVar();
        const paneP = win.xy.toVar();
        const style = floor(win.z.add(0.5)).toVar();
        const seed = floor(style.div(256).add(0.001)).toVar();
        const rest = style.sub(seed.mul(256)).toVar();
        const kind = floor(rest.div(32).add(0.001)).toVar();
        const sw = floor(rest.sub(kind.mul(32)).div(2).add(0.001)).toVar();
        const blinds = rest.sub(kind.mul(32)).sub(sw.mul(2)).toVar();
        const closed = step(1.5, litAttr).toVar();
        const lit = litAttr.sub(closed.mul(2)).toVar();
        const fw = below(kind, 0.5, float(0.075), below(kind, 1.5, float(0.07), below(kind, 2.5, float(0.055), below(kind, 4.5, float(0.09), below(kind, 5.5, float(0.08), below(kind, 6.5, float(0.06), float(0.05))))))).toVar();
        const inner = max(vec2(paneW, paneH).sub(fw.mul(2)), vec2(0.05)).toVar();
        const q = paneP.sub(fw).toVar();
        const t = q.div(inner).toVar();
        const inGlass = step(0, q.x).mul(step(0, q.y)).mul(step(q.x, inner.x)).mul(step(q.y, inner.y)).toVar();
        // The glazing bars by the window's kind.
        const bar0 = max(step(abs(q.y.sub(inner.y.mul(0.5))), 0.035), step(abs(q.x.sub(inner.x.mul(0.5))), 0.016));
        const bar1 = max(step(abs(q.y.sub(inner.y.mul(0.7))), 0.024), step(abs(q.x.sub(inner.x.mul(0.5))), 0.024).mul(step(0.7, paneW)));
        const bar2 = step(abs(q.x.sub(inner.x.mul(0.62))), 0.022).mul(step(1.1, paneW));
        const bar3 = step(abs(q.y.sub(inner.y.mul(0.84))), 0.03);
        const dd = q.div(0.17);
        const da = abs(fract(dd.x.add(dd.y).mul(0.5)).sub(0.5));
        const db = abs(fract(dd.x.sub(dd.y).mul(0.5)).sub(0.5));
        const bar4 = step(min(da, db), 0.05);
        const cells = select(kind.lessThan(5.5), vec2(3, 4), vec2(4, 5));
        const cc = fract(t.mul(cells));
        const ce = min(cc, vec2(1).sub(cc)).mul(inner).div(cells);
        const bar5 = step(min(ce.x, ce.y), select(kind.lessThan(5.5), float(0.016), float(0.02)));
        const bar = below(kind, 0.5, bar0, below(kind, 1.5, bar1, below(kind, 2.5, bar2, below(kind, 3.5, bar3, below(kind, 4.5, bar4, below(kind, 6.5, bar5, float(0)))))));
        const glass = inGlass.mul(float(1).sub(bar)).toVar();
        const r1 = fract(seed.mul(0.618034).add(0.13)).toVar();
        const r2 = fract(seed.mul(0.414214).add(0.37)).toVar();
        const frameCol = below(kind, 1.5, vec3(0.78), below(kind, 2.5, vec3(0.05), below(kind, 3.5, swatch(mod(sw, 7)).mul(0.75), below(kind, 4.5, select(inGlass.greaterThan(0.5), vec3(0.03), vec3(0.4, 0.36, 0.29)), below(kind, 5.5, vec3(0.78), vec3(0.045))))));
        const home = kind.lessThan(2.5);
        // The room behind: dark by day with the sky in the glass; curtains at the sides, nets, blinds, a shop's goods.
        const room = vec3(0.016, 0.015, 0.014).mul(r1.mul(0.6).add(0.7)).add(mix(vec3(0.03, 0.036, 0.045), vec3(0.11, 0.13, 0.16), t.y.clamp(0, 1)).mul(0.5)).toVar();
        const cw = r2.mul(0.16).add(0.12);
        const curtain = select(home, max(step(t.x, cw), step(float(1).sub(cw), t.x)), float(0)).toVar();
        curtain.assign(max(curtain, select(home, closed.mul(float(1).sub(step(abs(t.x.sub(0.5)), r1.mul(0.035).add(0.012)))), float(0))));
        const folds = sin(t.x.mul(inner.x).mul(38).add(r1.mul(6))).mul(0.18).add(0.82);
        const cloth = swatch(mod(sw, 9).add(7)).mul(folds).toVar();
        const nets = select(home.and(kind.lessThan(1.5)).and(r1.greaterThan(0.58)), step(t.y, 0.58), float(0));
        const blind = select(blinds.greaterThan(0.5), step(float(1).sub(r2.mul(0.6).add(0.25)), t.y), float(0)).toVar();
        const slat = step(0.5, fract(q.y.div(0.045))).mul(0.28).add(0.72).toVar();
        const goods = select(kind.greaterThan(2.5).and(kind.lessThan(3.5)), step(t.y, 0.8), float(0)).toVar();
        const shelf = floor(t.y.mul(4));
        const item = paneHash(vec2(floor(q.x.div(0.22)), shelf.add(seed))).toVar();
        const shelfT = fract(t.y.mul(4));
        const onShelf = step(shelfT, item.mul(0.35).add(0.5)).mul(step(0.2, item)).mul(step(0.06, shelfT)).toVar();
        const goodsCol = swatch(floor(item.mul(8.99)).add(7)).mul(item.mul(0.5).add(0.5)).toVar();
        const inside = room.toVar();
        inside.assign(mix(inside, cloth.mul(0.5), curtain));
        inside.assign(mix(inside, vec3(0.5), nets.mul(0.32).mul(float(1).sub(curtain))));
        inside.assign(mix(inside, vec3(0.58, 0.56, 0.52).mul(slat), blind.mul(float(1).sub(curtain))));
        inside.assign(mix(inside, goodsCol.mul(0.3).add(room), goods.mul(onShelf)));
        // Lit: the room's light (warm; a television's blue in a few; a shop's brighter white), through curtains and blinds.
        const warm = select(kind.greaterThan(2.5).and(kind.lessThan(3.5)), vec3(1, 0.86, 0.66), mix(vec3(1, 0.6, 0.28), vec3(1, 0.78, 0.5), r1));
        const tv = select(home.and(r2.lessThan(0.12)), float(0.55), float(0));
        const light = mix(warm, vec3(0.42, 0.6, 1).mul(sin(time.mul(6).add(seed)).mul(0.2).add(0.8)), tv).toVar();
        const lamp = exp(t.x.sub(0.5).mul(t.x.sub(0.5)).mul(5).add(t.y.sub(0.8).mul(t.y.sub(0.8)).mul(6)).negate()).mul(0.65).add(0.5);
        const emit = light.mul(lamp).toVar();
        const tint = cloth.div(max(max(cloth.r, cloth.g), max(cloth.b, 0.05)));
        emit.assign(mix(emit, mix(light, light.mul(tint), 0.4).mul(0.82), curtain));
        emit.assign(mix(emit, emit.mul(slat).mul(0.7), blind.mul(float(1).sub(curtain))));
        emit.mulAssign(mix(vec3(1), goodsCol.mul(1.5).add(0.3), goods.mul(onShelf)));
        emit.mulAssign(lit.mul(mix(0.45, 1, night)).mul(3.1).mul(glass));
        glassV.assign(glass);
        curtainV.assign(curtain);
        emitV.assign(emit);
        return vec4(mix(frameCol, inside, glass), 1);
    }) as unknown as () => N)();
    m.roughnessNode = mix(0.62, 0.07, glassV.mul(float(1).sub(curtainV.mul(0.8))));
    m.metalnessNode = mix(0, 0.5, glassV.mul(float(1).sub(curtainV)));
    m.emissiveNode = (materialEmissive as N).add(emitV);
    m.needsUpdate = true;
}

registerGpuPort("surfaces:panes", (material) => portPanes(material));
