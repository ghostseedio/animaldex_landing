/**
 * SURFACES → WebGPU (PERF's high-tier still, coordinator 70, 12-05: "large flat white fan/wing shapes" by the east
 * coast): two shapes drawn in their own vertex code, which r170's node renderer never runs (`onBeforeCompile`), so each
 * was drawn as its bare geometry in its bare colour. In TSL, line for line from their GLSL:
 * - "surfaces:train-fan" (`peacock-fan.ts` trainFanMaterial): a displaying peacock's wheel. Without it, every wheel was
 *   the geometry's rest shape (the full half-disc, wide open, 1.2 of the bird's height) in plain white, never closing.
 *   The shape (`fanShape`: its spread, the cup, the rattle) and its normal from it, the eyespots, barbs, shafts and rim in
 *   its colour, the plain brown back.
 * - "surfaces:beetle-wing" (`beetle-wings.ts` wingMaterial): a flying beetle's hind wings, three strokes at once. Without
 *   it, opaque pale rectangles as long as the body. The stroke and sweep, the rounded membrane, its edge and its
 *   faint alpha.
 * (positionNode is the GLSL's `transformed`: r170 applies the instance matrix after it; a normal assigned to
 * `normalLocal` there is turned by the instance too, as `rig/animal.ts` does. The wheel's fragment reads one packed
 * varying: a lit instanced material here already uses 15 of the 16 vertex outputs Metal allows, and two more made its
 * pipeline invalid.)
 */
import {Discard, Fn, If, abs, attribute, varying, cos, cross, dot, float, floor, fract, frontFacing, length, materialColor, mix, normalLocal, normalize, positionGeometry, reference, select, sin, smoothstep, vec2, vec3, vec4} from "three/tsl";
import type {MeshBasicNodeMaterial, MeshStandardNodeMaterial, Node, ShaderNodeObject} from "three/webgpu";
import {registerGpuPort} from "@/ark-scene/gpu/ports";
import {TRAIN_RATTLE_HZ} from "@/ark-scene/peacock-fan";

type N = ShaderNodeObject<Node> & any;
const TAU = 6.2831853;

/** The wheel's shape at `f` (fanUV): spread, cupped, rattled (the GLSL's `fanShape`). */
function fanShape(f: N, open: N, rattle: N, seed: N, time: N): N {
    const o = open.mul(open).mul(float(3).sub(open.mul(2)));
    const span = mix(0.12, 1.75, o);
    const len = mix(0.7, 1, o);
    const feather = floor(f.x.mul(0.5).add(0.5).mul(40));
    const shake = rattle.mul(0.012).mul(sin(time.mul(TAU * TRAIN_RATTLE_HZ).add(feather.mul(2.399)).add(seed)));
    const a = f.x.mul(span).add(shake.mul(f.y));
    const r = mix(0.06, 1, f.y).mul(len);
    const cup = r.mul(r).mul(0.05).add(abs(f.x).mul(0.12).mul(r)).mul(o);
    return vec3(sin(a).mul(r), cos(a).mul(r), cup.add(shake.mul(0.4).mul(f.y)));
}

const fanHash = (n: N): N => fract(sin(n.mul(12.9898)).mul(43758.5453));

/** One row of eyespots (the GLSL's `fanSpot`): the nearest spot's ellipse distance and its id. */
function fanSpot(f: N, span: N, rk: number, n: number, off: number, rh: number): {d: N; id: N} {
    const x = f.x.mul(0.5).add(0.5).mul(n).add(off);
    const id = floor(x).add(rk * 97);
    const du = fract(x).sub(0.5).div(n).mul(2).mul(span).mul(rk);
    const dv = f.y.sub(rk);
    const ex = span.mul(0.43 * 2 * rk).div(n);
    return {d: length(vec2(du.div(ex), dv.div(rh))), id};
}

function portTrainFan(material: object): void {
    const m = material as MeshStandardNodeMaterial & {isNodeMaterial?: boolean};
    if (!m.isNodeMaterial) return;
    const time = reference("value", "float", (m.userData as {fanTime: {value: number}}).fanTime) as N;
    m.positionNode = (Fn(() => {
        const f = attribute("fanUV", "vec2") as N;
        const fan = attribute("arkFan", "vec4") as N;
        const p = fanShape(f, fan.x, fan.y, fan.z, time).toVar();
        const px = fanShape(f.add(vec2(0.01, 0)), fan.x, fan.y, fan.z, time);
        const py = fanShape(f.add(vec2(0, 0.01)), fan.x, fan.y, fan.z, time);
        normalLocal.assign(normalize(cross(px.sub(p), py.sub(p))));
        return p;
    }) as unknown as () => N)();
    // (Its uv, its opening, and its rattle with its kind (rattle 0-1, plus 2 for the green peafowl), in one varying.)
    const fanVertex = attribute("arkFan", "vec4") as N;
    const packed = varying(vec4(attribute("fanUV", "vec2") as N, fanVertex.x, fanVertex.y.clamp(0, 1).add(fanVertex.w.mul(2))), "vFanPack") as N;
    m.colorNode = (Fn(() => {
        const f = packed.xy;
        const open = packed.z;
        const green = floor(packed.w.mul(0.5).add(0.25)).toVar();
        const fan = vec4(open, packed.w.sub(green.mul(2)), 0, green);
        const o = open.mul(open).mul(float(3).sub(open.mul(2)));
        const span = mix(0.12, 1.75, o).toVar();
        const rattle = fan.y;
        const feather = floor(f.x.mul(0.5).add(0.5).mul(40)).toVar();
        const s0 = fanSpot(f, span, 0.42, 16, 0.5, 0.045);
        const s1 = fanSpot(f, span, 0.6, 24, 0, 0.05);
        const s2 = fanSpot(f, span, 0.78, 32, 0.5, 0.055);
        const s3 = fanSpot(f, span, 0.93, 40, 0, 0.06);
        const d0 = s0.d.toVar();
        const d1 = s1.d.toVar();
        const d2 = s2.d.toVar();
        const d3 = s3.d.toVar();
        const d = d0.min(d1).min(d2.min(d3)).toVar();
        const id = select(d.equal(d0), s0.id, select(d.equal(d1), s1.id, select(d.equal(d2), s2.id, s3.id)));
        // The rim: past the outer row only its eyespots' own fringe; the sides likewise.
        If(f.y.greaterThan(0.93).and(d3.greaterThan(1.35)), () => {
            Discard();
        });
        If(abs(f.x).greaterThan(0.985).and(d.greaterThan(1.2)), () => {
            Discard();
        });
        const hub = mix(vec3(0.07, 0.3, 0.2), vec3(0.2, 0.3, 0.08), green);
        const rim = mix(vec3(0.42, 0.34, 0.12), vec3(0.55, 0.45, 0.14), green);
        const c = mix(hub, rim, smoothstep(0.15, 0.95, f.y)).toVar();
        const barb = sin(f.x.mul(span).mul(900).add(f.y.mul(40)).add(fanHash(feather).mul(6.28))).mul(0.15).add(0.85);
        const shaft = smoothstep(0.92, 1, cos(f.x.mul(0.5).add(0.5).mul(40 * TAU))).toVar();
        c.mulAssign(barb.mul(float(1).sub(shaft.mul(0.45))));
        const heart = vec3(0.06, 0.07, 0.3);
        const teal = mix(vec3(0.05, 0.5, 0.55), vec3(0.1, 0.55, 0.42), green);
        const bronze = vec3(0.55, 0.36, 0.12);
        const halo = vec3(0.4, 0.52, 0.14);
        const jitter = fanHash(id).sub(0.5).mul(0.04);
        const eye = select(d.lessThan(jitter.add(0.34)), heart, select(d.lessThan(0.55), teal, select(d.lessThan(0.76), bronze, halo)));
        c.assign(mix(c, eye, float(1).sub(smoothstep(0.92, 1.05, d))));
        const flick = rattle.mul(0.25).mul(sin(time.mul(TAU * TRAIN_RATTLE_HZ * 1.13).add(feather.mul(1.7)))).add(1);
        c.mulAssign(flick);
        // The back of the wheel: the plain brown tail feathers that hold it up.
        const back = vec3(0.3, 0.23, 0.15).mul(float(1).sub(shaft.mul(0.3)));
        return vec4(select(frontFacing, c, back), 1);
    }) as unknown as () => N)();
    m.needsUpdate = true;
}

function portBeetleWing(material: object, params: {time: {value: number}} | undefined): void {
    const m = material as MeshBasicNodeMaterial & {isNodeMaterial?: boolean};
    if (!m.isNodeMaterial || !params) return;
    const time = reference("value", "float", params.time) as N;
    m.positionNode = (Fn(() => {
        const wing = attribute("arkWing", "vec2") as N;
        const k = attribute("wingK", "float") as N;
        const p0 = positionGeometry as N;
        // The stroke: down 30 deg to up 60 deg about the body's long axis, three phases at once (the blur).
        const open = wing.x;
        const stroke = sin(wing.y.mul(time).add(k.div(3)).mul(TAU)).mul(0.78).add(0.26);
        const sweep = mix(-1.35, 0, open);
        const a = mix(0, stroke, open);
        const x = p0.x.mul(mix(0.25, 1, open));
        // folded: laid back along the body (swept); open: straight out, beating
        const px = x.mul(cos(sweep)).toVar();
        const pz = x.negate().mul(sin(sweep)).add(p0.z);
        return vec3(px.mul(cos(a)), px.mul(sin(a)), pz);
    }) as unknown as () => N)();
    m.colorNode = (Fn(() => {
        const uvw = attribute("wingUV", "vec2") as N;
        const open = (attribute("arkWing", "vec2") as N).x;
        // A rounded membrane (an ellipse over the quad), a darker leading edge, a third of it each copy.
        const e = vec2(uvw.x.sub(0.5).div(0.5), uvw.y.add(0.35).div(0.5));
        const r = dot(e, e).toVar();
        If(r.greaterThan(1), () => {
            Discard();
        });
        const edge = smoothstep(-0.05, 0.12, uvw.y);
        const base = vec4(materialColor as N);
        return vec4(base.rgb.mul(mix(1, 0.55, edge)), base.a.mul(open.mul(0.26)).mul(float(1).sub(r.mul(0.6))));
    }) as unknown as () => N)();
    m.needsUpdate = true;
}

registerGpuPort("surfaces:train-fan", (material) => portTrainFan(material));
registerGpuPort<{time: {value: number}}>("surfaces:beetle-wing", (material, params) => portBeetleWing(material, params));
