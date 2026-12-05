/**
 * CALLS → WebGPU: the town's ground and paving (`islands/town/render/surfaces.ts`, inventory C5) in TSL,
 * "calls:town-ground" and "calls:town-paving", each as its GLSL draws it:
 * - the layers of the ground's and the town's texture arrays, "bombed" where stochastic (two grids of random offsets);
 * - the ground's cover (soil, sand, mud, forest floor, lawns mown in stripes, worn paddocks, beds darker with depth);
 * - the paving by its tag (asphalt with wheel tracks, oil, gutters, leaves and patches; worn paint; slabs; earth tracks;
 *   sand; crops; kerbs; iron covers and gratings), wear and grime;
 * - close-up grain, the bug-scale ground (`gpu/webgpu/bug-ground.ts`), rain's darkening, puddles and their ripples;
 * - the tangent-space detail normal, its own roughness (and metalness for the iron);
 * - the town kit's cloud shade, cutaway and street lamps (`town-weather.ts`), and the ground's cuts over the zoo pools.
 * WGSL takes no derivatives in non-uniform control flow: each texture read is a gradient read, its derivatives taken once
 * at the top (as the GLSL's `townLayer` takes them, once a read).
 * The shading values the GLSL keeps in globals (`townRough`, `townMetal`, `townDetailN`) are vars the colour step writes
 * and the roughness, metalness and normal steps read (three builds them in that order).
 */
import {
    Discard, Fn, If, abs, attribute, cameraPosition, cameraViewMatrix, clamp, dFdx, dFdy, distance, dot, exp, float, floor, fract, fwidth, int, length, materialColor,
    max, min, mix, nodeObject, normalView, normalWorld, normalize, positionWorld, pow, reference, select, sign, sin, smoothstep, step, texture, vec2, vec3, vec4
} from "three/tsl";
import {Color, DataArrayTexture, type MeshStandardNodeMaterial, type Node, type ShaderNodeObject, type Texture} from "three/webgpu";
import {ARK_GROUND_TEXTURES, GROUND_MEANS} from "@/ark-scene/ground-textures";
import {TOWN_LIGHT} from "@/ark-scene/islands/town/render/materials";
import {TOWN_LAYER_MEANS, TOWN_LAYER_METRES, TOWN_TEXTURES} from "@/ark-scene/islands/town/render/textures";
import {GRATE, MANHOLE} from "@/ark-scene/islands/town/render/streets";
import {ZOO_POOLS, ZOO_POOL_SLOTS} from "@/ark-scene/islands/town/render/zoo-pools";
import {arkEnv, arkTime} from "@/ark-scene/gpu/webgpu/uniforms";
import {arkFbm, arkHash, arkNoise} from "@/ark-scene/gpu/webgpu/noise";
import {arkBugGround} from "@/ark-scene/gpu/webgpu/bug-ground";
import "@/ark-scene/gpu/webgpu/texture-array-grad";
import {townCloudShade, townCutDiscard, townLampLights} from "@/ark-scene/gpu/webgpu/ports/calls/town-weather";

type N = ShaderNodeObject<Node>;
type Src<T> = {value: T};

/** `surfaces.ts` lin(): a colour (sRGB hex) in linear, at the GLSL's 4 decimals. */
const lin = (hex: string): N => {
    const c = new Color(hex);
    return vec3(Number(c.r.toFixed(4)), Number(c.g.toFixed(4)), Number(c.b.toFixed(4)));
};
const f4 = (n: number) => Number(n.toFixed(4));

const GROUND_TINTS = {soil: lin("#8c7b5c"), sand: lin("#d3c196"), mud: lin("#5f563f"), forest: lin("#6b5d3e"), dry: lin("#b5a463")};
const P = {road: lin("#55585c"), iron: lin("#3a3936"), rust: lin("#6d4a32")};

/** A `{value}` uniform read live. */
const value = (src: Src<number>): N => reference("value", "float", src) as unknown as N;
const groundReady = value(ARK_GROUND_TEXTURES.ready);
const townReady = value(TOWN_TEXTURES.ready);
const townNormals = value(TOWN_TEXTURES.normals);
const townLite = value(TOWN_TEXTURES.lite);
const lampOrigin = reference("value", "vec2", TOWN_LIGHT.origin) as unknown as N;
/**
 * Each layer's mean colour (the GLSL's `uniform vec3 …[]`), as constants: a fixed layer its own vec3, a layer worked out
 * in the shader a choice among them. (SURFACES for CALLS, 12-05: a `uniformArray` made once here and shared by every
 * material reached only the first built (r170, as the lamp node's trap): the others divided by zero, and the town's
 * ground and paving drew black.)
 */
const meansOf = (means: Array<[number, number, number]>) => {
    const at = means.map(([r, g, b]) => vec3(r, g, b) as unknown as N);
    return {
        element: (i: N | number): N => {
            if (typeof i === "number") return at[i];
            const k = float(i as N).toVar();
            let picked: N = at[0];
            for (let j = 1; j < at.length; j++) picked = select(k.greaterThan(j - 0.5), at[j], picked) as unknown as N;
            return picked;
        }
    };
};
const groundMeans = meansOf(GROUND_MEANS);
/** The zoo pools' cuts in the ground (`zoo-pools.ts` ZOO_POOLS, written in place by `penguin-pool.ts`). */
// (Each element its own uniform read in place, not a shared `uniformArray`: the means' trap above, and r170 lays a vec2
// array out wrong.)
const elementsOf = (list: object[], type: string) => ({element: (i: number) => reference(String(i), type, list) as unknown as N});
const zooHoles = elementsOf(ZOO_POOLS.zooHoles.value, "vec4");
const zooTurns = elementsOf(ZOO_POOLS.zooHoleTurns.value, "vec2");
const townMeans = meansOf(TOWN_LAYER_MEANS);

/** Until a texture array is in: one texel a layer (the shaders read it only once `ready`). */
const placeholder = (layers: number) => {
    const t = new DataArrayTexture(new Uint8Array(4 * layers), 1, 1, layers);
    t.needsUpdate = true;
    return t;
};
// (One each: three binds the reads of one texture once, by its uuid, so two arrays sharing a placeholder became one.)

type Grad = {x: N; y: N};
/**
 * A gradient read of layer `layer` of the array in `src` at `uv` (the node built with all its inputs: r170's `.depth()`
 * / `.grad()` clone a texture node and drop what was set before), following `src.value` when it comes in.
 */
function readArray(src: Src<Texture | null>, none: Texture, uv: N, layer: N | number, g: Grad): N {
    const node = texture(src.value ?? none, uv) as unknown as {depthNode: N; gradNode: N[]; onRenderUpdate: (f: () => void) => unknown};
    node.depthNode = nodeObject(int(layer as N)) as N;
    node.gradNode = [g.x, g.y];
    node.onRenderUpdate(function (this: {value: Texture}) {
        this.value = src.value ?? none;
    });
    return node as unknown as N;
}
const scaled = (g: Grad, s: number | N): Grad => ({x: g.x.mul(s), y: g.y.mul(s)});

type Arr = {src: Src<Texture | null>; none: Texture};
/**
 * The four arrays, with placeholders of a material's own: a texture swapped in after the build reached only the first
 * material built on a shared placeholder (r170; the lamp map's same trap, `town-weather.ts`).
 */
const arrays = () => ({
    GROUND_ALBEDO: {src: ARK_GROUND_TEXTURES.albedo as Src<Texture | null>, none: placeholder(9)} as Arr,
    GROUND_NORMAL: {src: ARK_GROUND_TEXTURES.normal as Src<Texture | null>, none: placeholder(9)} as Arr,
    TOWN_ALBEDO: {src: TOWN_TEXTURES.albedo, none: placeholder(6)} as Arr,
    TOWN_NORMAL: {src: TOWN_TEXTURES.normal, none: placeholder(6)} as Arr
});

/** The bombing's two cells round `uv` (shared by the albedo and normal reads). */
function bomb(layer: N | number, uv: N) {
    const l = float(layer as N);
    const g = uv.mul(0.5);
    const fa = fract(g);
    const fb = fract(g.add(0.5));
    const oa = vec2(arkHash(floor(g).add(l)), arkHash(floor(g).add(l).add(4.7)));
    const ob = vec2(arkHash(floor(g.add(0.5)).add(l).add(9.1)), arkHash(floor(g.add(0.5)).add(l).add(2.3)));
    const wa = min(min(fa.x, float(1).sub(fa.x)), min(fa.y, float(1).sub(fa.y))).add(0.02);
    const wb = min(min(fb.x, float(1).sub(fb.x)), min(fb.y, float(1).sub(fb.y))).add(0.02);
    return {a: uv.add(oa.mul(7)), b: uv.add(ob.mul(7)), k: smoothstep(0.3, 0.7, wb.div(wa.add(wb)))};
}

/** `townLayer`: a layer read once (patterned, or the low tier), or bombed (stochastic). */
function townLayer(arr: Arr, layer: N | number, uv: N, g: Grad, stochastic: N | number): N {
    if (stochastic === 0) return readArray(arr.src, arr.none, uv, layer, g);
    const out = vec4(0).toVar();
    If(float(stochastic as N).lessThan(0.5).or(townLite.greaterThan(0.5)), () => {
        out.assign(readArray(arr.src, arr.none, uv, layer, g));
    }).Else(() => {
        const b = bomb(layer, uv);
        out.assign(mix(readArray(arr.src, arr.none, b.a, layer, g), readArray(arr.src, arr.none, b.b, layer, g), b.k));
    });
    return out;
}

/** `townLayerN`: a layer's normal (tangent space), bombed where stochastic (the low tier draws no normals: never asked). */
function townLayerN(arr: Arr, layer: N | number, uv: N, g: Grad, stochastic: N | number): N {
    const unpack = (t: N) => t.xyz.mul(2).sub(1);
    if (stochastic === 0) return unpack(readArray(arr.src, arr.none, uv, layer, g));
    const out = vec3(0).toVar();
    If(float(stochastic as N).lessThan(0.5), () => {
        out.assign(unpack(readArray(arr.src, arr.none, uv, layer, g)));
    }).Else(() => {
        const b = bomb(layer, uv);
        out.assign(normalize(mix(unpack(readArray(arr.src, arr.none, b.a, layer, g)), unpack(readArray(arr.src, arr.none, b.b, layer, g)), b.k)));
    });
    return out;
}

/** Raindrops on standing water: rings spreading from random points, two layers of cells, as a normal's tilt. */
function townRipples(p0: N, t: N): N {
    let p = p0;
    let tilt: N = vec2(0, 0);
    for (let k = 0; k < 2; k++) {
        const cell = floor(p);
        const at = fract(p).sub(0.5).sub(vec2(arkHash(cell.add(3.1)), arkHash(cell.add(5.7))).sub(0.5).mul(0.5));
        const h = arkHash(cell.add(k * 17));
        const phase = fract(t.mul(h.mul(0.5).add(0.8)).add(h));
        const r = length(at);
        const ring = r.sub(phase.mul(0.48));
        tilt = tilt.add(at.div(max(r, 1e-3)).mul(sin(ring.mul(46))).mul(exp(ring.mul(ring).mul(-260))).mul(float(1).sub(phase)));
        p = p.mul(1.43).add(vec2(3.3, 7.1));
    }
    return tilt;
}

/** What the colour step leaves for the later steps (the GLSL's globals). */
type Shading = {rough: N; metal: N; detailN: N; rows: N};
const shadingVars = (): Shading => ({rough: float(0.9).toVar(), metal: float(0).toVar(), detailN: vec3(0, 0, 1).toVar(), rows: float(0).toVar()});

/** Wet, puddles, ripples: the common end of both materials (WET_GLSL). */
function wetEnd(s: {col: N; rough: N; nT: N; soak: N; pool: N; wetFloor: N; q: N; dist: N}, out: Shading) {
    const wet = arkEnv.wetness;
    s.col.mulAssign(float(1).sub(wet.mul(s.soak)));
    s.rough.assign(mix(s.rough, min(s.rough, s.wetFloor), wet.mul(step(0.05, s.soak))));
    If(wet.greaterThan(0.04).and(s.pool.greaterThan(0)), () => {
        const pud = arkFbm(s.q.mul(0.23).add(3.7)).mul(0.72).add(arkNoise(s.q.mul(1.25).add(1.3)).mul(0.28)).add(s.pool.mul(0.22));
        const level = float(1.06).sub(wet.mul(s.pool.mul(0.32).add(0.2)));
        const puddle = smoothstep(level, level.add(0.05), pud).mul(smoothstep(0.04, 0.4, wet)).toVar();
        // Water over the ground: darker, and a mirror (the sky's light and the street lamps reflect in it).
        s.col.assign(mix(s.col, s.col.mul(0.5), puddle));
        s.rough.assign(mix(s.rough, 0.04, puddle));
        s.nT.assign(normalize(mix(s.nT, vec3(0, 0, 1), puddle)));
        If(arkEnv.rain.greaterThan(0.02).and(townLite.lessThan(0.5)), () => {
            const ripplesNear = float(1).sub(smoothstep(8, 34, s.dist)).toVar();
            If(ripplesNear.greaterThan(0), () => {
                s.nT.assign(normalize(s.nT.add(vec3(townRipples(s.q.mul(2.7), arkTime as unknown as N).mul(0.55).mul(arkEnv.rain).mul(puddle).mul(ripplesNear), 0))));
            });
        });
    });
    out.rough.assign(clamp(s.rough, 0.04, 1));
    out.detailN.assign(s.nT);
}

/** The world shading normal from the surface's own and the detail normal (rows along x, or z): NORMAL_GLSL. */
function shadingNormal(out: Shading, rowsAlongZ: N | boolean): N {
    return (Fn(() => {
        const result = vec3(normalView).toVar();
        If(townNormals.greaterThan(0.5).or(out.detailN.z.lessThan(0.999)), () => {
            const nw = normalize(normalWorld as unknown as N).toVar();
            const alongZ = typeof rowsAlongZ === "boolean" ? float(rowsAlongZ ? 1 : 0) : rowsAlongZ;
            const t0 = select(alongZ.greaterThan(0.5), vec3(0, 0, 1), vec3(1, 0, 0));
            const tw = t0.toVar();
            const bw = vec3(0, 1, 0).toVar();
            If(abs(nw.y).greaterThan(0.5), () => {
                tw.assign(normalize(t0.sub(nw.mul(dot(nw, t0)))));
                const b0 = select(alongZ.greaterThan(0.5), vec3(1, 0, 0), vec3(0, 0, 1));
                bw.assign(normalize(b0.sub(nw.mul(dot(nw, b0))).sub(tw.mul(dot(tw, b0)))));
            });
            const pw = normalize(tw.mul(out.detailN.x).add(bw.mul(out.detailN.y)).add(nw.mul(max(out.detailN.z, 0.05))));
            result.assign(normalize(cameraViewMatrix.mul(vec4(pw, 0)).xyz));
        });
        return result;
    }) as unknown as () => N)();
}

/** The material's colour × its vertex colours (three's own step is turned off: the GLSL works on the product). */
function tintOf(m: MeshStandardNodeMaterial): N {
    const base = vec4(materialColor as unknown as N);
    m.vertexColors = false;
    return base.rgb.mul(attribute("color", "vec3"));
}

/** World position, its distance and the derivatives every read needs (taken before any branch). */
function frame() {
    const world = positionWorld as unknown as N;
    const local = world.xz.sub(lampOrigin).toVar();
    const dist = distance(cameraPosition, world).toVar();
    return {world, local, dist};
}

/** "calls:town-ground": the ground tiles (`aTownSurf` soil, sand, mud, forest floor; `aTownSurf2` lawn, wear, bed). */
export function callsTownGround(material: object): void {
    const m = material as MeshStandardNodeMaterial;
    const A = arrays();
    const out = shadingVars();
    const tint0 = tintOf(m);
    m.colorNode = (Fn(() => {
        const {world, local, dist} = frame();
        const dL: Grad = {x: dFdx(local).toVar(), y: dFdy(local).toVar()};
        const stripeAt = local.x.div(2.6).add(arkNoise(local.mul(0.2)).mul(0.08)).toVar();
        const stripeW = max(fwidth(stripeAt), 1e-4).toVar();
        const toEye = world.sub(cameraPosition);
        const townPixel = dist.mul(length(fwidth(toEye.div(max(dist, 1e-3))))).toVar();
        townCutDiscard();
        // ZOO-PENGUINS: the ground cut over a pool's basin.
        for (let i = 0; i < ZOO_POOL_SLOTS; i++) {
            const h = zooHoles.element(i);
            const t = zooTurns.element(i);
            const d = local.sub(h.xy);
            const l = vec2(d.x.mul(t.x).add(d.y.mul(t.y)), d.x.negate().mul(t.y).add(d.y.mul(t.x)));
            If(h.z.greaterThan(0).and(abs(l.x).lessThan(h.z)).and(abs(l.y).lessThan(h.w)), () => {
                Discard();
            });
        }
        const surf = attribute("aTownSurf", "vec4");
        const surf2 = attribute("aTownSurf2", "vec4");
        const q = local;
        const fade = float(1).sub(smoothstep(80, 300, dist)).toVar();
        const near = float(1).sub(smoothstep(6, 22, dist)).mul(float(1).sub(townLite)).toVar();
        // What covers the ground here, its edges ragged.
        const edge = arkNoise(local.mul(0.8)).sub(0.5).mul(0.5).add(arkNoise(local.mul(3.3).add(7)).sub(0.5).mul(0.2)).toVar();
        const ws = smoothstep(0.34, 0.66, surf.add(edge)).toVar();
        const lawn = smoothstep(0.4, 0.6, surf2.x.add(edge.mul(0.5)));
        const worn = smoothstep(0.35, 0.75, surf2.y.mul(arkFbm(local.mul(0.18).add(2)).mul(0.8).add(0.6))).toVar();
        const bed = surf2.z;
        const tint = vec3(tint0).toVar();
        tint.assign(mix(tint, GROUND_TINTS.soil, ws.x.mul(0.6)));
        tint.assign(mix(tint, GROUND_TINTS.sand, ws.y.mul(0.6)));
        tint.assign(mix(tint, GROUND_TINTS.mud, ws.z.mul(0.6)));
        tint.assign(mix(tint, GROUND_TINTS.forest, ws.w.mul(0.6)));
        // Grass: clumps, dry patches on the rises, mown stripes on the lawns.
        const clumps = arkFbm(local.mul(0.45)).toVar();
        tint.mulAssign(clumps.mul(0.28).add(0.86));
        tint.assign(mix(tint, GROUND_TINTS.dry.mul(clumps.mul(0.3).add(0.8)), smoothstep(0.58, 0.82, arkFbm(local.mul(0.06).add(9))).mul(0.3).mul(float(1).sub(ws.y))));
        const stripe = smoothstep(float(0.5).sub(stripeW), float(0.5).add(stripeW), fract(stripeAt)).mul(float(1).sub(smoothstep(float(1).sub(stripeW), 1, fract(stripeAt))));
        tint.mulAssign(float(1).add(lawn.mul(stripe.sub(0.5)).mul(0.09).mul(float(1).sub(smoothstep(60, 200, dist)))));
        // Paddocks worn to soil at the gates and along the fence.
        const wSoil = max(ws.x, worn.mul(float(1).sub(ws.y))).toVar();
        tint.assign(mix(tint, GROUND_TINTS.soil.mul(0.9), worn.mul(0.7)));
        const col = vec3(tint).toVar();
        const rough = float(0.95).toVar();
        const nT = vec3(0, 0, 1).toVar();
        const soak = wSoil.mul(0.18).add(0.22).toVar();
        // Wet grass dulls, it never mirrors; wet soil and mud shine.
        const wetFloor = mix(0.62, 0.3, max(wSoil, ws.z)).toVar();
        const pool = max(wSoil.mul(0.55), ws.z.mul(0.7)).mul(float(1).sub(bed)).toVar();
        If(groundReady.greaterThan(0.5), () => {
            const g034 = scaled(dL, 0.34);
            const t = townLayer(A.GROUND_ALBEDO, 0, local.mul(0.34), g034, 1).rgb.div(groundMeans.element(0)).toVar();
            const n = vec3(0, 0, 1).toVar();
            const normals = townLite.lessThan(0.5);
            If(normals, () => {
                n.assign(townLayerN(A.GROUND_NORMAL, 0, local.mul(0.34), g034, 1));
            });
            const layer = (L: number, W: N, S: number) => {
                If(W.greaterThan(0.01), () => {
                    const gs = scaled(dL, S);
                    const t_ = townLayer(A.GROUND_ALBEDO, L, local.mul(S), gs, 1).rgb.div(groundMeans.element(L));
                    t.assign(mix(t, t_, W));
                    If(normals, () => {
                        n.assign(normalize(mix(n, townLayerN(A.GROUND_NORMAL, L, local.mul(S), gs, 1), W)));
                    });
                });
            };
            layer(1, ws.w, 0.4);
            layer(2, wSoil, 0.3);
            // Farmyards: mud in the low, trodden places.
            const mudPatch = max(ws.z, ws.x.mul(smoothstep(0.5, 0.72, arkFbm(local.mul(0.21).add(4))))).toVar();
            layer(6, mudPatch, 0.33);
            const wetSand = ws.y.mul(float(1).sub(smoothstep(0, 0.7, world.y.sub(arkEnv.seaLevel)))).toVar();
            layer(3, ws.y.mul(float(1).sub(wetSand)), 0.25);
            layer(4, wetSand, 0.25);
            // Close up: the grain of the same ground, four times finer.
            If(near.greaterThan(0.01), () => {
                const soilish = step(0.5, wSoil);
                const L = mix(0, 2, soilish);
                const d_ = townLayer(A.GROUND_ALBEDO, L, local.mul(1.37).add(0.31), scaled(dL, 1.37), 0).rgb.div(groundMeans.element(int(L)));
                t.mulAssign(mix(1, dot(d_, vec3(0.3333)), near.mul(0.3)));
            });
            col.assign(tint.mul(mix(vec3(1), t, fade)));
            nT.assign(normalize(mix(vec3(0, 0, 1), n, fade.mul(0.85))));
            If(mudPatch.greaterThan(0.3), () => {
                rough.assign(mix(rough, 0.8, mudPatch));
            });
            // p2 (ground): at bug scale, crumbs, stones, sand grains and the lawn's thatch.
            If(townLite.lessThan(0.5).and(townPixel.lessThan(0.0065)), () => {
                const bugSoil = clamp(max(wSoil, mudPatch.mul(0.7)), 0, 1);
                const bugSand = ws.y;
                arkBugGround(local, townPixel, bugSoil.mul(float(1).sub(bugSand)), bugSand, float(1).sub(bugSoil).mul(float(1).sub(bugSand)).mul(float(1).sub(ws.w)), ws.w, float(0), col, nT);
            });
        }).Else(() => {
            col.mulAssign(arkNoise(local.mul(1.7)).mul(0.6).add(arkNoise(local.mul(0.23)).mul(0.4)).mul(0.24).add(0.88));
        });
        // The beds of the canal, the ponds and the sea: darker with depth.
        col.mulAssign(mix(1, 0.72, bed));
        wetEnd({col, rough, nT, soak, pool, wetFloor, q, dist}, out);
        return vec4(col.mul(townCloudShade(world)), 1);
    }) as unknown as () => N)();
    m.roughnessNode = out.rough;
    m.normalNode = shadingNormal(out, false);
    townLampLights(m);
    m.needsUpdate = true;
}

/** "calls:town-paving": the decals, by their tag (`surface-tags.ts` in `aTag`). Untagged decals draw as before. */
export function callsTownPaving(material: object): void {
    const m = material as MeshStandardNodeMaterial;
    const A = arrays();
    const out = shadingVars();
    const tint0 = tintOf(m);
    m.colorNode = (Fn(() => {
        const {world, local, dist} = frame();
        const tag = attribute("aTag", "float").add(0.0005).toVar();
        const sid = floor(tag.div(8)).toVar();
        const rest = tag.sub(sid.mul(8));
        const zAxis = step(4, rest).toVar();
        const across = clamp(rest.sub(zAxis.mul(4)).sub(1), -1, 1).toVar();
        out.rows.assign(zAxis);
        const q = select(zAxis.greaterThan(0.5), vec2(local.y, local.x), local).toVar();
        const id = floor(sid.add(0.5)).toVar();
        const is = (k: number) => id.equal(k);
        const kerbFace = is(11).or(is(3)).and(abs((normalWorld as unknown as N).y).lessThan(0.5));
        const uv = select(kerbFace, vec2(q.x, world.y), q).toVar();
        // The derivatives, in uniform control flow: of the rows' frame and of the kerb faces' (along, up).
        const dQ: Grad = {x: dFdx(q).toVar(), y: dFdy(q).toVar()};
        const dUv: Grad = {x: dFdx(uv).toVar(), y: dFdy(uv).toVar()};
        const pavePixel = dist.mul(length(fwidth(world.sub(cameraPosition).div(max(dist, 1e-3))))).toVar();
        townCutDiscard();
        const fade = float(1).sub(smoothstep(90, 320, dist)).toVar();
        const near = float(1).sub(smoothstep(6, 22, dist)).mul(float(1).sub(townLite)).toVar();
        const normals = townNormals.greaterThan(0.5);
        const tint = vec3(tint0).toVar();
        const col = vec3(tint).toVar();
        const rough = float(0.92).toVar();
        const nT = vec3(0, 0, 1).toVar();
        const soak = float(0).toVar();
        const pool = float(0).toVar();
        const wetFloor = float(0.26).toVar();
        const layer = float(-1).toVar();
        const metres = float(1).toVar();
        const st = float(0).toVar();
        const M = TOWN_LAYER_METRES.map(f4);
        const set = (L: number, me: number, s: number, so: number, po: number | N) => {
            layer.assign(L);
            metres.assign(me);
            st.assign(s);
            soak.assign(so);
            pool.assign(po);
        };
        If(is(1).or(is(2)), () => set(0, M[0], 1, 0.42, 0.35))
            .ElseIf(is(3), () => set(1, M[1], 0, 0.36, 0.22))
            .ElseIf(is(4), () => set(2, M[2], 0, 0.4, 0.32))
            .ElseIf(is(5), () => set(3, M[3], 1, 0.35, 0.5))
            .ElseIf(is(6), () => set(4, M[4], 0, 0.34, 0.2))
            .ElseIf(is(11).or(is(12)), () => set(5, M[5], 0, 0.3, select(is(12), float(0.3), float(0))));
        If(layer.greaterThanEqual(0).and(townReady.greaterThan(0.5)), () => {
            const gl = {x: dUv.x.div(metres), y: dUv.y.div(metres)};
            const t = townLayer(A.TOWN_ALBEDO, layer, uv.div(metres), gl, st).toVar();
            const c = t.rgb.div(townMeans.element(int(layer))).toVar();
            // Gravel reads by its stones: more of the texture's own contrast.
            If(is(5), () => {
                c.assign(max(mix(vec3(1), c, 1.6), vec3(0.2)));
            });
            If(near.greaterThan(0.01), () => {
                const d = townLayer(A.TOWN_ALBEDO, layer, uv.div(metres).mul(4.1).add(0.37), scaled(gl, 4.1), 0).rgb.div(townMeans.element(int(layer)));
                c.mulAssign(mix(1, dot(d, vec3(0.3333)), near.mul(0.22)));
            });
            col.assign(tint.mul(mix(vec3(1), c, fade)));
            rough.assign(mix(0.85, t.a, fade));
            If(normals, () => {
                nT.assign(normalize(mix(vec3(0, 0, 1), townLayerN(A.TOWN_NORMAL, layer, uv.div(metres), gl, st), fade)));
            });
        }).ElseIf(id.greaterThan(0), () => {
            col.mulAssign(arkNoise(local.mul(2.3)).mul(0.2).add(0.9));
        });
        // Wear and grime over the whole of each surface: a slow drift of tone, so no two stretches match.
        If(id.greaterThan(0), () => {
            col.mulAssign(arkFbm(q.mul(0.06).add(sid)).mul(0.14).add(0.93));
        });
        If(is(1), () => {
            // Asphalt: the wheel tracks polished darker, the oil line, grime and leaves in the gutters, patches.
            const l = abs(across);
            const lane = abs(l.sub(0.5));
            const wheel = exp(pow(lane.sub(0.24).div(0.075), 2).negate()).toVar();
            const oil = exp(pow(lane.div(0.05), 2).negate()).mul(smoothstep(0.4, 0.8, arkNoise(q.mul(vec2(0.7, 1.9))))).toVar();
            const gutter = smoothstep(0.82, 0.98, l).toVar();
            col.mulAssign(float(1).sub(wheel.mul(0.07)).sub(oil.mul(0.22)).sub(gutter.mul(0.16)));
            rough.subAssign(wheel.mul(0.12).add(oil.mul(0.18)));
            const cell = vec2(floor(q.x.div(7)), floor(across.add(1).mul(1.5)));
            const inCell = vec2(fract(q.x.div(7)), fract(across.add(1).mul(1.5)));
            const patchHere = step(0.84, arkHash(cell.add(11.3))).mul(step(0.12, inCell.x)).mul(step(inCell.x, 0.78)).mul(step(0.08, inCell.y)).mul(step(inCell.y, 0.86));
            col.mulAssign(float(1).sub(patchHere.mul(0.17)));
            pool.assign(gutter.mul(0.5).add(0.3).add(wheel.mul(0.2)));
            If(groundReady.greaterThan(0.5).and(gutter.greaterThan(0.01)), () => {
                // (The GLSL's implicit-derivative read: its derivatives taken above.)
                const leaves = readArray(A.GROUND_ALBEDO.src, A.GROUND_ALBEDO.none, q.mul(0.4), 1, scaled(dQ, 0.4));
                const fall = gutter.mul(smoothstep(0.55, 0.8, arkNoise(q.mul(0.9).add(4))));
                col.assign(mix(col, leaves.rgb.mul(0.8), fall.mul(0.7).mul(fade)));
            });
        }).ElseIf(is(2), () => {
            // Paint: worn where the wheels run and in flakes, the asphalt showing through.
            const road = P.road.mul(arkFbm(q.mul(0.06).add(1)).mul(0.14).add(0.93)).toVar();
            If(townReady.greaterThan(0.5), () => {
                road.mulAssign(mix(vec3(1), townLayer(A.TOWN_ALBEDO, 0, q.div(M[0]), scaled(dQ, 1 / M[0]), 1).rgb.div(townMeans.element(0)), fade));
            });
            const l = abs(across);
            const wear = exp(pow(abs(l.sub(0.5)).sub(0.24).div(0.09), 2).negate()).mul(0.4).add(0.18);
            const cover = smoothstep(wear.sub(0.08), wear.add(0.08), arkFbm(q.mul(3.1)).mul(0.6).add(arkNoise(q.mul(11)).mul(0.4).mul(near)).add(float(1).sub(near).mul(0.2))).toVar();
            col.assign(mix(road, tint.mul(arkNoise(q.mul(5)).mul(0.1).add(0.9)), cover));
            rough.assign(mix(rough, 0.55, cover));
            nT.assign(normalize(mix(nT, vec3(0, 0, 1), cover.mul(0.6))));
            soak.assign(mix(0.4, 0.15, cover));
            pool.assign(0.3);
        }).ElseIf(is(3), () => {
            // Slabs: odd ones replaced (lighter, newer), old stains and chewing gum, the kerb side dirtier.
            const cell = arkHash(floor(q.div(vec2(0.6, 0.3))).add(2)).toVar();
            col.mulAssign(float(1).add(step(0.93, cell).mul(0.1)).sub(step(cell, 0.06).mul(0.06)));
            const gum = smoothstep(0.82, 0.9, arkNoise(q.mul(13))).mul(smoothstep(0.4, 0.7, arkNoise(q.mul(0.7))));
            col.mulAssign(float(1).sub(gum.mul(0.35).mul(near.mul(0.6).add(0.4))));
            col.mulAssign(float(1).sub(smoothstep(-0.6, -1, across).mul(0.08)));
        }).ElseIf(is(7), () => {
            // Earth: a farm track's two ruts and grassy crown, mud in the low places.
            const soil = GROUND_TINTS.soil;
            const c = vec3(1).toVar();
            If(groundReady.greaterThan(0.5), () => {
                c.assign(mix(vec3(1), townLayer(A.GROUND_ALBEDO, 2, q.mul(0.3), scaled(dQ, 0.3), 1).rgb.div(groundMeans.element(2)), fade));
            });
            col.assign(tint.mul(c));
            const rut = exp(pow(abs(across).sub(0.45).div(0.13), 2).negate()).toVar();
            const crown = float(1).sub(smoothstep(0.08, 0.22, abs(across))).mul(smoothstep(0.3, 0.6, arkNoise(q.mul(2.2))));
            If(groundReady.greaterThan(0.5), () => {
                col.assign(mix(col, lin("#6f8c4a").mul(townLayer(A.GROUND_ALBEDO, 0, q.mul(0.34), scaled(dQ, 0.34), 1).rgb.div(groundMeans.element(0))), crown.mul(0.8).mul(fade)));
            });
            const mud = max(rut.mul(0.8), smoothstep(0.55, 0.75, arkFbm(q.mul(0.2).add(4)))).toVar();
            If(groundReady.greaterThan(0.5), () => {
                col.assign(mix(col, GROUND_TINTS.mud.mul(townLayer(A.GROUND_ALBEDO, 6, q.mul(0.33), scaled(dQ, 0.33), 1).rgb.div(groundMeans.element(6))), mud.mul(0.6).mul(fade)));
            });
            col.assign(mix(col, soil.mul(0.8), rut.mul(0.25)));
            rough.assign(float(0.92).sub(mud.mul(0.12)));
            soak.assign(0.45);
            pool.assign(rut.mul(0.5).add(0.4));
            If(normals.and(groundReady.greaterThan(0.5)), () => {
                nT.assign(normalize(mix(vec3(0, 0, 1), townLayerN(A.GROUND_NORMAL, 2, q.mul(0.3), scaled(dQ, 0.3), 1), fade)));
            });
        }).ElseIf(is(8), () => {
            If(groundReady.greaterThan(0.5), () => {
                col.assign(tint.mul(mix(vec3(1), townLayer(A.GROUND_ALBEDO, 3, q.mul(0.25), scaled(dQ, 0.25), 1).rgb.div(groundMeans.element(3)), fade)));
            });
            rough.assign(0.95);
            soak.assign(0.3);
            pool.assign(0.15);
            If(normals.and(groundReady.greaterThan(0.5)), () => {
                nT.assign(normalize(mix(vec3(0, 0, 1), townLayerN(A.GROUND_NORMAL, 3, q.mul(0.25), scaled(dQ, 0.25), 1), fade)));
            });
        }).ElseIf(is(9).or(is(10)), () => {
            // Crops and grass: green rows take the grass, brown rows the tilled soil.
            const plant = select(is(10), float(1), smoothstep(0, 0.03, tint.g.sub(tint.r))).toVar();
            If(groundReady.greaterThan(0.5), () => {
                const g = townLayer(A.GROUND_ALBEDO, 0, q.mul(0.34), scaled(dQ, 0.34), 1).rgb.div(groundMeans.element(0));
                const s = townLayer(A.GROUND_ALBEDO, 8, q.mul(0.3), scaled(dQ, 0.3), 1).rgb.div(groundMeans.element(8));
                col.assign(tint.mul(mix(vec3(1), mix(s, g, plant), fade)));
                If(normals, () => {
                    nT.assign(normalize(mix(vec3(0, 0, 1), townLayerN(A.GROUND_NORMAL, select(plant.greaterThan(0.5), float(0), float(8)), q.mul(0.32), scaled(dQ, 0.32), 1), fade)));
                });
            });
            col.mulAssign(arkFbm(q.mul(0.5)).mul(0.18).add(0.9));
            rough.assign(0.95);
            soak.assign(0.3);
            pool.assign(float(1).sub(plant).mul(0.35));
            wetFloor.assign(mix(0.3, 0.6, plant));
        }).ElseIf(is(11), () => {
            // Kerbs: the road's grime up the face, a little lighter on top where feet wear them.
            If(abs((normalWorld as unknown as N).y).lessThan(0.5), () => {
                col.mulAssign(0.84);
            });
            soak.assign(0.3);
        }).ElseIf(is(13).or(is(14)), () => {
            // Iron in the road: a manhole cover's frame and diamond tread, or a gully grating's bars over the dark drain.
            const u = across;
            const v = fract(q.x.div(select(is(13), float(f4(MANHOLE)), float(f4(GRATE.along))))).mul(2).sub(1).toVar();
            const frame = step(0.82, max(abs(u), abs(v))).toVar();
            const iron0 = P.iron.mul(arkNoise(q.mul(6)).mul(0.3).add(0.85));
            const rust = smoothstep(0.55, 0.8, arkFbm(q.mul(3).add(9))).toVar();
            const iron = mix(iron0, P.rust, rust.mul(0.45)).toVar();
            If(is(13), () => {
                const g = abs(fract(vec2(u.add(v), u.sub(v)).mul(5)).sub(0.5));
                const tread = step(0.36, max(g.x, g.y)).toVar();
                col.assign(iron.mul(float(1).sub(tread.mul(0.25))).mul(float(1).sub(frame.mul(0.15))));
                // Polished by the tyres in its middle.
                rough.assign(float(0.5).sub(float(1).sub(frame).mul(0.15)).sub(tread.mul(0.1)));
                If(normals, () => {
                    nT.assign(normalize(vec3(sign(fract(u.add(v).mul(5)).sub(0.5)).mul(tread).mul(0.25), sign(fract(u.sub(v).mul(5)).sub(0.5)).mul(tread).mul(0.25), 1)));
                });
                pool.assign(0);
            }).Else(() => {
                const slot = step(abs(fract(u.mul(3.5).add(0.5)).sub(0.5)), 0.3).mul(float(1).sub(frame)).toVar();
                col.assign(mix(iron, vec3(0.008, 0.008, 0.007), slot));
                rough.assign(mix(0.55, 0.9, slot));
                If(normals, () => {
                    nT.assign(normalize(vec3(sin(u.mul(3.5 * 6.2832)).mul(0.35).mul(float(1).sub(frame)), 0, 1)));
                });
            });
            out.metal.assign(mix(0.55, 0, rust.mul(0.6)));
            soak.assign(0.05);
        });
        // p2 (ground): gravel's stones, the earth tracks' and the crops' crumbs, the sand's grains and the grass's thatch.
        If(townLite.lessThan(0.5).and(pavePixel.lessThan(0.0065)).and(is(5).or(id.greaterThanEqual(7).and(id.lessThanEqual(10)))), () => {
            const plantHere = select(is(10), float(1), select(is(9), smoothstep(0, 0.03, tint.g.sub(tint.r)), float(0)));
            const isf = (k: number) => select(is(k), float(1), float(0));
            arkBugGround(q, pavePixel, isf(7).add(isf(9).mul(float(1).sub(plantHere))), isf(8), plantHere, float(0), isf(5), col, nT);
        });
        wetEnd({col, rough, nT, soak, pool, wetFloor, q, dist}, out);
        return vec4(col.mul(townCloudShade(world)), 1);
    }) as unknown as () => N)();
    m.roughnessNode = out.rough;
    m.metalnessNode = out.metal;
    m.normalNode = shadingNormal(out, out.rows);
    townLampLights(m);
    m.needsUpdate = true;
}
