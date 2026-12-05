/**
 * SURFACES → WebGPU: the islands' ground ("surfaces:ground", `terrain.ts` groundMaterial, inventory B1, B2, A16) in TSL:
 * grass and earth, sand, the wetland's mud, the farm's fields and their crop rows (`fields.ts`), the hamlet's lanes, the
 * rock beds (strata, ledges, overhangs, ribs and gullies, streaks), scree, mountain snow (v3's snow biome), the waterline,
 * the photo textures (`ground-textures.ts`) and their normals, the bug-scale ground (`gpu/webgpu/bug-ground.ts`), the
 * swash, the sea's and the fresh water's beds, the light through the water and the caustics, gusts over the meadows,
 * rain, puddles; the roughness and the shading normal.
 *
 * Line for line from the GLSL, as its `color_fragment` step draws it, on the node material the WebGPU build makes of the
 * MeshStandardMaterial. What differs:
 * - Every texture read is a gradient read, the derivatives taken once at the top (WGSL takes none in a branch).
 * - The GLSL's globals (arkWet, arkSnowy, arkPuddle, arkBend, arkGroundDetailN) are vars the colour step writes and the
 *   roughness and normal steps read (three builds them in that order): declared (`property`), set at the colour
 *   step's top; a shared `toVar` is initialised again in each step that builds it.
 * - Snow in shade leaning blue (`lights_fragment_end`: the indirect diffuse × (0.8, 0.94, 1.28)) is left out: a node
 *   material's light sum is not open to a port. TODO(lights): PERF's core, if it opens one.
 */
import {
    Fn, If, abs, attribute, cameraPosition, cameraViewMatrix, clamp, cos, cross, dFdx, dFdy, distance, dot, exp, float, floor, fract, fwidth, int, length, materialColor, max, min,
    mix, modelWorldMatrix, nodeObject, normalLocal, normalView, normalize, positionWorld, pow, property, reference, select, sin, smoothstep, sqrt, step, texture, uint, uniformArray, vec2, vec3, vec4
} from "three/tsl";
import {Color, DataArrayTexture, Vector4, type MeshStandardNodeMaterial, type Node, type ShaderNodeObject, type Texture} from "three/webgpu";
import {registerGpuPort} from "@/ark-scene/gpu/ports";
import {ARK_GROUND_TEXTURES, GROUND_MEANS} from "@/ark-scene/ground-textures";
import {fieldsShape} from "@/ark-scene/fields";
import {arkDaylight, arkEnv, arkTime, arkWind} from "@/ark-scene/gpu/webgpu/uniforms";
import {arkFbm, arkHash, arkNoise} from "@/ark-scene/gpu/webgpu/noise";
import {arkBugGround} from "@/ark-scene/gpu/webgpu/bug-ground";
import {arkCloudShade} from "@/ark-scene/gpu/webgpu/ports/surfaces/water";
import "@/ark-scene/gpu/webgpu/texture-array-grad";

type N = ShaderNodeObject<Node> & any;
type Src<T> = {value: T};

/** What `groundMaterial` hands its port: its uniforms (the GLSL's), and what its shader text was built for. */
export type GroundPortParams = {
    uniforms: Record<string, {value: unknown}>;
    snowLine: number;
    v3Snow: boolean;
    snowSouthNorth: number;
    freshBed: boolean;
    freshLevel: number;
    crater: {x: number; z: number; rim: number; lift: number} | null;
};

/** `linearVec3(hex)`: a colour (sRGB hex) in linear, at the GLSL's 4 decimals. */
const lin = (hex: string): N => {
    const c = new Color(hex);
    return vec3(Number(c.r.toFixed(4)), Number(c.g.toFixed(4)), Number(c.b.toFixed(4)));
};

/** GLSL `mat2(a, b, c, d) * v` (column-major: columns (a, b) and (c, d)). */
const turn = (v: N, a: number, b: number, c: number, d: number): N => vec2(v.x.mul(a).add(v.y.mul(c)), v.x.mul(b).add(v.y.mul(d)));

type Grad = {x: N; y: N};
const scaled = (g: Grad, s: number): Grad => ({x: g.x.mul(s), y: g.y.mul(s)});
const turnedGrad = (g: Grad, a: number, b: number, c: number, d: number, s: number): Grad => ({x: turn(g.x, a, b, c, d).mul(s), y: turn(g.y, a, b, c, d).mul(s)});

/** Until a texture array is in: one texel a layer, a material's own (r170 binds one texture once, by its uuid). */
const placeholder = (layers: number) => {
    const t = new DataArrayTexture(new Uint8Array(4 * layers), 1, 1, layers);
    t.needsUpdate = true;
    return t;
};

/** A gradient read of layer `layer` of the array in `src` (CALLS' `readArray`: the node built with all its inputs). */
function readArray(src: Src<Texture | null>, none: Texture, uv: N, layer: number, g: Grad): N {
    const node = texture(src.value ?? none, uv) as unknown as {depthNode: N; gradNode: N[]; onRenderUpdate: (f: () => void) => unknown};
    node.depthNode = nodeObject(int(layer)) as N;
    node.gradNode = [g.x, g.y];
    node.onRenderUpdate(function (this: {value: Texture}) {
        this.value = src.value ?? none;
    });
    return node as unknown as N;
}

/** Each layer's mean colour, as vec4s (r170 lays a vec3 array out wrong). */
const meansOf = (means: Array<[number, number, number]>) => {
    const array = uniformArray(means.map(([r, g, b]) => new Vector4(r, g, b, 1)), "vec4") as unknown as {element: (i: N | number) => N};
    return (i: number) => array.element(i).xyz;
};

/** `ARK_GUST_GLSL`. */
const arkGustAt = (xz: N, wind: N, time: N): N => {
    const downwind = wind.div(max(length(wind), 1e-3));
    const along = dot(xz, downwind);
    const across = dot(xz, vec2(downwind.y.negate(), downwind.x));
    const g = sin(along.mul(0.08).sub(time.mul(0.62832)).add(sin(across.mul(0.031)).mul(1.7)).add(sin(along.mul(0.023).add(across.mul(0.017))).mul(0.9))).mul(0.5).add(0.5);
    return g.mul(g).mul(g);
};
const arkGustiness = (wind: N): N => smoothstep(0.5, 1.6, length(wind)).mul(0.9).add(0.1);

/** `arkCausticAt`. */
const arkCausticAt = (p: N, t: N): N => {
    let c: N = float(0);
    let q: N = p.mul(0.85);
    for (let i = 0; i < 3; i++) {
        q = q.add(vec2(sin(q.y.mul(1.7).add(t.mul(0.55501)).add(i)), cos(q.x.mul(1.3).sub(t.mul(0.47124)).sub(i))).mul(0.42));
        c = c.add(abs(sin(q.x.add(q.y))));
    }
    return pow(float(1).sub(c.div(3)), 5).mul(6);
};

/** `fields.ts` fieldsGlsl / lanesGlsl / hamletLotsGlsl, from the same numbers. */
function fieldsOf() {
    const F = fieldsShape();
    const segment = (p: N, a: [number, number], b: [number, number]): N => {
        const ab = vec2(b[0] - a[0], b[1] - a[1]);
        const t = clamp(dot(p.sub(vec2(a[0], a[1])), ab).div(dot(ab, ab)), 0, 1);
        return length(p.sub(vec2(a[0], a[1])).sub(ab.mul(t)));
    };
    const laneDistance = (p: N): N => {
        if (!F.laneSegments.length) return float(1e4);
        let d: N = float(1e4);
        for (const [ax, az, bx, bz] of F.laneSegments) d = min(d, segment(p, [ax, az], [bx, bz]));
        const [x0, x1, z0, z1] = F.laneBox;
        const outside = p.x.lessThan(x0).or(p.x.greaterThan(x1)).or(p.y.lessThan(z0)).or(p.y.greaterThan(z1));
        return select(outside, float(1e4), d);
    };
    const hamletLot = (p: N): N => {
        let inside: N = float(0);
        for (const quad of F.lots) {
            const e = quad.map((a, i) => {
                const b = quad[(i + 1) % quad.length];
                return float(b[0] - a[0]).mul(p.y.sub(a[1])).sub(float(b[1] - a[1]).mul(p.x.sub(a[0])));
            });
            const all = (k: (n: N) => N) => k(e[0]).and(k(e[1])).and(k(e[2])).and(k(e[3]));
            inside = max(inside, select(all((n) => n.greaterThanEqual(0)).or(all((n) => n.lessThanEqual(0))), float(1), float(0)));
        }
        return inside.greaterThan(0.5);
    };
    const fieldHash = (cell: N): N => {
        let h: N = uint(cell.x.add(1000)).mul(uint(0x8da6b343)).bitXor(uint(cell.y.add(1000)).mul(uint(0xd8163841)));
        h = h.bitXor(h.shiftRight(uint(15)));
        h = h.mul(uint(0x2c1b3c6d));
        h = h.bitXor(h.shiftRight(uint(12)));
        return h;
    };
    const {along: AL, across: AC, size: S, stagger: ST, shares: SH, spacings: SP} = F;
    const det = AL.x * AC.z - AL.z * AC.x;
    /** `arkField(p, …)`: the crop (0 pasture … 5 maize) and its outs. */
    const field = (p: N) => {
        const fy = dot(p, vec2(AC.x, AC.z)).div(S.across);
        const fx = dot(p, vec2(AL.x, AL.z)).div(S.along).add(floor(fy).mul(ST));
        const cell = floor(vec2(fx, fy)).toVar();
        const h = fieldHash(cell).toVar();
        const pick = float(h.bitAnd(uint(0xffff))).div(65536);
        const crop0 = select(pick.lessThan(SH[0]), int(0), select(pick.lessThan(SH[1]), int(1), select(pick.lessThan(SH[2]), int(2), select(pick.lessThan(SH[3]), int(3), select(pick.lessThan(SH[4]), int(4), int(5))))));
        const rowsAlong = h.shiftRight(uint(16)).bitAnd(uint(1)).equal(uint(1));
        const u = fx.sub(cell.x).mul(S.along).toVar();
        const v = fy.sub(cell.y).mul(S.across).toVar();
        const edge = min(min(u, float(S.along).sub(u)), min(v, float(S.across).sub(v)));
        const spacing = select(crop0.equal(0), float(SP[0]), select(crop0.equal(1), float(SP[1]), select(crop0.equal(2), float(SP[2]), select(crop0.equal(3), float(SP[3]), select(crop0.equal(4), float(SP[4]), float(SP[5])))))).toVar();
        const row = select(rowsAlong, v, u).div(spacing);
        const alongAt = select(rowsAlong, u, v);
        const axis = select(rowsAlong, vec2(AC.x, AC.z), vec2(AL.x, AL.z));
        const mu = cell.x.add(0.5).sub(cell.y.mul(ST)).mul(S.along);
        const mv = cell.y.add(0.5).mul(S.across);
        const middle = vec2(mu.mul(AC.z).sub(mv.mul(AL.z)), mv.mul(AL.x).sub(mu.mul(AC.x))).div(det);
        let inside: N = hamletLot(p).or(laneDistance(p).lessThan(F.laneClear)).or(laneDistance(middle).lessThan(F.villageGreen));
        for (const o of F.keepOuts) inside = inside.or(distance(middle, vec2(o.x, o.z)).lessThan(o.r));
        const crop = select(inside, int(0), crop0).toVar();
        return {crop, row: row.toVar(), along: alongAt.toVar(), edge: edge.toVar(), cell, axis: axis.toVar(), spacing, hash: h};
    };
    return {field, laneDistance};
}

function portGround(material: object, params: GroundPortParams): void {
    const m = material as MeshStandardNodeMaterial;
    const U = params.uniforms;
    const ref = (name: string, type: string): N => reference("value", type, U[name]) as N;
    const rockDark = ref("rockDark", "color");
    const sandTone = ref("sandTone", "color");
    const wetSand = ref("wetSand", "color");
    const rockTone = ref("rockTone", "color");
    void rockTone;
    const rockLight = ref("rockLight", "color");
    const snowTone = ref("snowTone", "color");
    const mudTone = ref("mudTone", "color");
    const soilTone = ref("soilTone", "color");
    const hedgeTone = ref("hedgeTone", "color");
    const dryGrass = ref("dryGrass", "color");
    const arkCaustics = ref("arkCaustics", "float");
    const groundReady = ref("groundReady", "float");
    const groundLite = ref("groundLite", "float");
    const fieldTones = (U.fieldTones.value as Color[]).map((c) => vec3(c.r, c.g, c.b));
    const means = meansOf(GROUND_MEANS);
    const albedo = {src: ARK_GROUND_TEXTURES.albedo as Src<Texture | null>, none: placeholder(9)};
    const normals = {src: ARK_GROUND_TEXTURES.normal as Src<Texture | null>, none: placeholder(9)};
    const {field: arkField, laneDistance: arkLaneDistance} = fieldsOf();
    const HEADLAND = 0.7;

    // The GLSL's globals, written by the colour step and read by the roughness and normal steps.
    // (Declared, not `toVar`: r170 emits a shared var's initialiser again in each slot that builds it, so the roughness
    // and normal steps reset them to their starting values just before reading them: the detail normal was never on
    // the ground (the forest floor flat, RIG-FIX's flip readiness, 12-06). Their starting values are set at the top of
    // the colour step, as the GLSL's globals'.)
    const arkWet = property("float", "arkWet") as unknown as N;
    const arkSnowy = property("float", "arkSnowy") as unknown as N;
    const arkPuddle = property("float", "arkPuddle") as unknown as N;
    const arkBend = property("vec3", "arkBend") as unknown as N;
    const arkGroundDetailN = property("vec3", "arkGroundDetailN") as unknown as N;

    // (Three's own step multiplies the colour by the vertex colours after `colorNode`: the GLSL works on the product.)
    m.vertexColors = false;
    const tint = vec4(materialColor as N).rgb.mul(attribute("color", "vec3"));
    const layers = attribute("arkLayers", "vec4");
    const layers2 = attribute("arkLayers2", "vec4");
    const rockAttr = attribute("arkRock", "vec3");
    const freshLevel: N = params.freshBed ? attribute("arkFreshLevel", "float") : float(params.freshLevel);
    // `vArkNormal`: mat3(modelMatrix) × the geometry's normal, normalised (not three's normalWorld: the GLSL's own).
    const geoNormal = normalize(modelWorldMatrix.mul(vec4(normalLocal, 0)).xyz);

    m.colorNode = (Fn(() => {
        arkWet.assign(0);
        arkSnowy.assign(0);
        arkPuddle.assign(0);
        arkBend.assign(vec3(0));
        arkGroundDetailN.assign(vec3(0, 0, 1));
        const world = (positionWorld as N).toVar();
        const p = world.xz.toVar();
        const vArkNormal = geoNormal.toVar();
        const arkDpdx = dFdx(p).toVar();
        const arkDpdy = dFdy(p).toVar();
        const dW: Grad = {x: dFdx(world).toVar(), y: dFdy(world).toVar()};
        const dP: Grad = {x: arkDpdx, y: arkDpdy};
        const near = float(1).sub(smoothstep(40, 160, distance(cameraPosition, world))).toVar();
        const sandW = layers.x.toVar();
        const mudW = layers.y.toVar();
        const farmW = layers.z.toVar();
        const seaOrFresh = mix(arkEnv.seaLevel, freshLevel, step(0.5, rockAttr.z)).toVar();

        // The photo textures' reads (`arkGroundTex`, `arkGroundNor`, `arkGroundTriplanar`).
        const groundTex = (layer: number, scale: number): N => {
            const c = readArray(albedo.src, albedo.none, p.mul(scale), layer, scaled(dP, scale)).rgb;
            const b = turn(p, 0.8, -0.6, 0.6, 0.8).mul(scale * 0.61).add(vec2(0.37, 0.71));
            const c2 = readArray(albedo.src, albedo.none, b, layer, turnedGrad(dP, 0.8, -0.6, 0.6, 0.8, scale * 0.61)).rgb;
            return select(groundLite.greaterThan(0.5), c, mix(c, c2, smoothstep(0.3, 0.7, arkNoise(p.mul(0.09).add(layer * 7)))));
        };
        const groundNor = (layer: number, scale: number): N => {
            const n = readArray(normals.src, normals.none, p.mul(scale), layer, scaled(dP, scale)).xyz;
            const b = turn(p, 0.8, -0.6, 0.6, 0.8).mul(scale * 0.61).add(vec2(0.37, 0.71));
            const mm = readArray(normals.src, normals.none, b, layer, turnedGrad(dP, 0.8, -0.6, 0.6, 0.8, scale * 0.61)).xyz;
            const mxy = turn(mm.xy.mul(2).sub(1), 0.8, 0.6, -0.6, 0.8);
            const nb = vec3(mxy, mm.z.mul(2).sub(1));
            return normalize(mix(n.mul(2).sub(1), nb, smoothstep(0.3, 0.7, arkNoise(p.mul(0.09).add(layer * 7)))));
        };
        const triplanar = (layer: number, w: N, n: N, scale: number, wScale = 1): N => {
            const k0 = pow(abs(n), vec3(4));
            const k = k0.div(k0.x.add(k0.y).add(k0.z));
            const g = (pick: (v: N) => N): Grad => ({x: pick(dW.x).mul(scale * wScale), y: pick(dW.y).mul(scale * wScale)});
            return readArray(albedo.src, albedo.none, w.zy.mul(scale), layer, g((v) => v.zy)).rgb.mul(k.x)
                .add(readArray(albedo.src, albedo.none, w.xz.mul(scale), layer, g((v) => v.xz)).rgb.mul(k.y))
                .add(readArray(albedo.src, albedo.none, w.xy.mul(scale), layer, g((v) => v.xy)).rgb.mul(k.z));
        };

        // The rock beds (batch 4).
        const slopeHere = float(1).sub(clamp(normalize(vArkNormal).y, 0, 1)).toVar();
        const massif = rockAttr.y.toVar();
        const bedAt = world.y.mul(0.19).add(arkFbm(p.mul(0.018)).sub(0.5).mul(1.8)).add(dot(p, vec2(0.011, -0.007))).toVar();
        const arkToEye = world.sub(cameraPosition);
        const arkEyeDist = max(length(arkToEye), 1e-3);
        const arkPixel = arkEyeDist.mul(length(fwidth(arkToEye.div(arkEyeDist)))).toVar();
        const bedFw = arkPixel.mul(0.19);
        const bedClear = float(1).sub(smoothstep(0.08, 0.2, bedFw)).toVar();
        const bed = floor(bedAt).toVar();
        const within = fract(bedAt).toVar();
        const hard = step(0.42, arkHash(vec2(bed, 3.1))).toVar();
        const bedTone = clamp(arkHash(vec2(bed, 7.7)).add(arkFbm(p.mul(0.035).add(bed.mul(1.7))).sub(0.5).mul(0.35)), 0, 1).toVar();
        const planes = float(1).sub(smoothstep(0.012, 0.03, bedFw)).mul(smoothstep(0.82, 0.97, fract(bedAt.mul(3.6).add(arkNoise(p.mul(0.2)).mul(0.3))))).toVar();
        const faceX = abs(vArkNormal.x).greaterThan(abs(vArkNormal.z));
        const faceAt = select(faceX, vec2(world.z, world.y), vec2(world.x, world.y)).toVar();
        const ribOnZ = arkFbm(vec2(world.z.mul(0.16), world.y.mul(0.035).add(5))).toVar();
        const ribOnX = arkFbm(vec2(world.x.mul(0.16), world.y.mul(0.035).add(5))).toVar();
        const faceTurn = smoothstep(0.3, 0.7, abs(vArkNormal.x).div(abs(vArkNormal.x).add(abs(vArkNormal.z)).add(1e-4)));
        const faceClear = abs(faceTurn.mul(2).sub(1)).toVar();
        const rib = float(1).sub(abs(mix(ribOnX, ribOnZ, faceTurn).mul(2).sub(1))).toVar();
        const showing = smoothstep(0.3, 0.7, arkNoise(vec2(dot(p, vec2(0.6, 0.8)).mul(0.09), bed.mul(1.3)))).toVar();
        const ledge = smoothstep(0.72, 0.93, within).mul(float(1).sub(smoothstep(0.93, 1, within))).mul(float(1).sub(hard)).mul(showing).toVar();
        const underhang = float(1).sub(smoothstep(0, 0.2, within)).mul(hard).mul(showing.mul(0.65).add(0.35)).toVar();

        // Mountain snow.
        const snowLine = float(params.snowLine).sub(arkEnv.snow.mul(12)).toVar();
        if (params.v3Snow) {
            const northN = normalize(vArkNormal);
            const northAcross = length(northN.xz);
            const northFace = clamp(northN.z.negate().div(max(northAcross, 1e-4)), 0, 1).mul(smoothstep(0.05, 0.3, northAcross.div(max(northN.y, 0.05))));
            snowLine.subAssign(northFace.mul(params.snowSouthNorth));
        }
        if (params.crater) {
            const c = params.crater;
            snowLine.addAssign(smoothstep(c.rim + 1, c.rim - 9, distance(world.xz, vec2(c.x, c.z))).mul(c.lift));
        }
        const snowAt = world.y.add(arkFbm(p.mul(0.05)).sub(0.5).mul(5)).add(arkNoise(p.mul(0.6)).sub(0.5).mul(1.2)).toVar();
        const alpine = smoothstep(snowLine.sub(4), snowLine.add(2.5), snowAt).toVar();
        const high = smoothstep(snowLine.add(2), snowLine.add(11), snowAt.add(float(0.5).sub(rib).mul(6))).toVar();
        const holdTo = mix(0.48, 0.7, high).add(arkNoise(p.mul(0.11).add(3.7)).sub(0.5).mul(0.16));
        alpine.mulAssign(float(1).sub(smoothstep(holdTo, holdTo.add(0.28), slopeHere.add(arkNoise(p.mul(0.4)).sub(0.5).mul(0.14)))));
        const streak = smoothstep(0.25, 0.75, arkNoise(vec2(dot(p, vec2(0.8, 0.6)).mul(0.12), dot(p, vec2(-0.6, 0.8)).mul(1.4)))).toVar();
        alpine.mulAssign(mix(0.8, 1, streak).mul(smoothstep(0, 0.25, alpine)));
        alpine.mulAssign(float(1).sub(smoothstep(0.6, 0.88, rib.add(arkNoise(p.mul(0.35).sub(2.1)).sub(0.5).mul(0.2))).mul(smoothstep(0.36, 0.58, slopeHere)).mul(float(1).sub(high.mul(0.85)))));
        const ledgeSnow = ledge.mul(bedClear).mul(smoothstep(snowLine.sub(9), snowLine.sub(3), snowAt)).mul(float(1).sub(alpine)).mul(massif)
            .mul(smoothstep(0.45, 0.75, arkNoise(vec2(dot(p, vec2(0.7, 0.7)).mul(0.35), bed)))).mul(float(1).sub(smoothstep(0.45, 0.65, slopeHere)));
        const snowW = max(max(layers.w, alpine), ledgeSnow.mul(0.5)).toVar();
        const base = tint.toVar();

        // Grass and earth.
        const clumps = arkFbm(p.mul(0.45)).toVar();
        const patches = smoothstep(0.55, 0.8, arkFbm(p.mul(0.06).add(9)));
        const ground = base.mul(clumps.mul(0.32).add(0.84)).toVar();
        ground.assign(mix(ground, dryGrass.mul(clumps.mul(0.3).add(0.8)), patches.mul(0.32).mul(float(1).sub(sandW)).mul(float(1).sub(snowW))));
        ground.mulAssign(arkNoise(p.mul(3.1)).sub(0.5).mul(0.16).mul(near).add(1));

        // Sand.
        const ripple = sin(dot(p, vec2(0.82, 0.57)).mul(2.4).add(arkFbm(p.mul(0.3)).mul(6))).mul(0.5).add(0.5);
        const sandy = mix(base, sandTone, 0.15).mul(ripple.mul(0.12).mul(near).add(0.9).add(arkNoise(p.mul(0.8)).mul(0.08))).toVar();
        {
            const damp = smoothstep(0.52, 0.8, arkFbm(p.mul(0.08).add(3)));
            const bands = sin(dot(p, vec2(0.31, 0.95)).mul(0.9).add(arkFbm(p.mul(0.05)).mul(5))).mul(0.5).add(0.5);
            const grit = smoothstep(0.8, 0.93, arkNoise(p.mul(11))).mul(near);
            const edge = smoothstep(0.35, 0.75, sandW).mul(float(1).sub(smoothstep(0.75, 0.98, sandW)));
            sandy.mulAssign(vec3(0.93, 0.86, 0.74).mul(bands.mul(0.1).add(0.9)));
            sandy.mulAssign(mix(1, 0.78, damp));
            sandy.assign(mix(sandy, sandy.mul(vec3(1.05, 0.9, 0.7)), edge.mul(0.6)));
            sandy.assign(mix(sandy, vec3(0.62, 0.58, 0.52), grit.mul(0.45)));
        }
        ground.assign(mix(ground, sandy, smoothstep(0.15, 0.85, sandW)));

        // Wetland.
        const wetPatch = smoothstep(0.5, 0.68, arkFbm(p.mul(0.22).add(4))).toVar();
        ground.assign(mix(ground, mudTone.mul(arkNoise(p.mul(1.7)).mul(0.25).add(0.85)), mudW.mul(wetPatch).mul(0.7)));
        arkWet.assign(max(arkWet, mudW.mul(wetPatch)));

        // Home's fields.
        const arkFieldSoil = float(0).toVar();
        If(farmW.greaterThan(0.01), () => {
            const f = vec2(dot(p, vec2(0.94, 0.34)).div(9), dot(p, vec2(-0.34, 0.94)).div(6.5)).toVar();
            f.x.addAssign(floor(f.y).mul(0.37));
            const F = arkField(p);
            const pick = int(floor(arkHash(F.cell.mul(1.31).add(7)).mul(fieldTones.length)));
            let tone: N = fieldTones[0];
            for (let k = 1; k < fieldTones.length; k++) tone = select(pick.equal(k), fieldTones[k], tone);
            const fieldCol = vec3(tone).toVar();
            If(F.crop.greaterThan(0), () => {
                const inRow = cos(F.row.mul(6.2831853)).mul(0.5).add(0.5).toVar();
                const rowWidth = abs(dot(arkDpdx, F.axis)).add(abs(dot(arkDpdy, F.axis))).div(F.spacing);
                const rowsClear = float(1).sub(smoothstep(0.22, 0.55, rowWidth)).toVar();
                const growth = arkFbm(p.mul(0.45).add(F.cell)).mul(0.3).add(0.85).toVar();
                const soil = soilTone.mul(arkNoise(p.mul(1.7)).mul(0.14).add(0.86)).toVar();
                const plant = vec3(0).toVar();
                const cover = float(0).toVar();
                const coverMean = float(0).toVar();
                If(F.crop.equal(1), () => {
                    plant.assign(soil);
                    soil.mulAssign(0.72);
                    cover.assign(inRow);
                    coverMean.assign(0.5);
                }).ElseIf(F.crop.equal(2), () => {
                    plant.assign(lin("#5f9136").mul(growth));
                    cover.assign(smoothstep(0.72, 0.95, inRow).mul(smoothstep(0.25, 0.6, arkNoise(vec2(F.along.mul(4), F.row)))));
                    coverMean.assign(0.18);
                }).ElseIf(F.crop.equal(3), () => {
                    plant.assign(lin("#6f9466").mul(growth));
                    const heads = smoothstep(0.25, 0.75, cos(F.along.mul(6.2831853).div(0.45)).mul(0.5).add(0.5));
                    cover.assign(smoothstep(0.45, 0.85, inRow).mul(heads));
                    coverMean.assign(0.4);
                }).ElseIf(F.crop.equal(4), () => {
                    const ripe = float(F.hash.shiftRight(uint(17)).bitAnd(uint(1)));
                    plant.assign(mix(lin("#a3a65a"), lin("#cdae62"), ripe).mul(growth));
                    soil.assign(plant.mul(0.62));
                    cover.assign(inRow.mul(0.45).add(0.55));
                    coverMean.assign(0.8);
                    plant.mulAssign(float(1).add(arkEnv.wind.mul(0.1).mul(sin(dot(p, vec2(0.55, 0.83)).mul(0.7).sub(arkTime.mul(1.69646)).add(arkNoise(p.mul(0.15)).mul(2))))).add(arkGustAt(p, arkWind, arkTime).mul(arkGustiness(arkWind)).mul(0.14)));
                }).Else(() => {
                    plant.assign(lin("#4f7d2e").mul(growth));
                    cover.assign(smoothstep(0.35, 0.8, inRow));
                    coverMean.assign(0.55);
                });
                const rows = mix(soil, plant, cover);
                const blended = mix(soil, plant, coverMean);
                const cropped = mix(blended, rows, rowsClear);
                const cropsHere = smoothstep(0.62, 0.85, farmW).mul(float(1).sub(smoothstep(0.08, 0.35, sandW))).mul(float(1).sub(smoothstep(0.1, 0.4, layers2.z)));
                const headland = smoothstep(HEADLAND - 0.25, HEADLAND + 0.05, F.edge).mul(cropsHere).toVar();
                fieldCol.assign(mix(fieldCol.mul(0.9), cropped, headland));
                arkFieldSoil.assign(headland.mul(float(1).sub(mix(coverMean, cover, rowsClear))));
                arkBend.addAssign(vec3(F.axis.x, 0, F.axis.y).mul(sin(F.row.mul(6.2831853)).negate()).mul(0.22).mul(rowsClear).mul(headland).mul(select(F.crop.equal(4), float(0.3), float(1))));
            });
            fieldCol.mulAssign(arkFbm(p.mul(0.7)).mul(0.16).add(0.9).add(arkNoise(p.mul(5)).sub(0.5).mul(0.08).mul(near)));
            const farm = smoothstep(0.3, 0.98, farmW.add(arkNoise(p.mul(0.11).add(3)).sub(0.5).mul(0.4))).toVar();
            const edge = abs(fract(f).sub(0.5));
            const hedge = smoothstep(0.468, 0.492, max(edge.x, edge.y)).mul(smoothstep(0.45, 0.95, farm));
            fieldCol.assign(mix(fieldCol, hedgeTone.mul(arkNoise(p.mul(3)).mul(0.5).add(0.75)), hedge.mul(arkNoise(p.mul(1.1)).mul(0.4).add(0.6))));
            ground.assign(mix(ground, fieldCol, farm.mul(0.94)));
        });
        // The hamlet's lanes.
        {
            const laneD = arkLaneDistance(p).toVar();
            If(laneD.lessThan(3.2), () => {
                const lane = float(1).sub(smoothstep(1.25, 1.85, laneD.add(arkNoise(p.mul(1.7)).sub(0.5).mul(0.35))));
                const earth = mix(vec3(0.36, 0.3, 0.22), vec3(0.47, 0.4, 0.3), arkNoise(p.mul(2.3))).mul(arkNoise(p.mul(9)).mul(0.2).add(0.9)).toVar();
                const rut = smoothstep(0.32, 0.08, abs(laneD.sub(0.75))).mul(arkNoise(p.mul(4)).mul(0.25).add(0.75));
                const crown = smoothstep(0.32, 0.12, laneD).mul(smoothstep(0.35, 0.7, arkNoise(p.mul(3.1))));
                earth.assign(mix(earth, earth.mul(0.78), rut));
                earth.assign(mix(earth, ground, crown.mul(0.7)));
                ground.assign(mix(ground, earth, lane.mul(smoothstep(0.2, 0.6, layers.z.add(0.4)))));
            });
        }

        // Rock wherever it is steep, in its beds.
        const slope = float(1).sub(clamp(vArkNormal.y, 0, 1));
        const steep = smoothstep(0.22, 0.42, slope.add(arkNoise(p.mul(0.5)).sub(0.5).mul(0.12))).toVar();
        const beds = bedClear.mul(mix(0.45, 1, massif)).mul(float(1).sub(high.mul(0.7))).toVar();
        const rock = mix(rockDark, rockLight, mix(0.45, bedTone.mul(0.8).add(0.12).sub(hard.mul(0.2)), beds).add(arkFbm(p.mul(0.9)).sub(0.5).mul(0.25)).add(arkNoise(p.mul(4)).sub(0.5).mul(0.1))).toVar();
        rock.mulAssign(mix(vec3(1), mix(vec3(0.94, 0.97, 1.04), vec3(1.07, 0.99, 0.9), arkHash(vec2(bed, 1.9))), beds));
        const runs = smoothstep(0.5, 0.85, arkNoise(vec2(faceAt.x.mul(1.1), faceAt.y.mul(0.05)))).mul(faceClear)
            .mul(smoothstep(0, 0.25, within)).mul(float(1).sub(smoothstep(0.7, 1, within))).mul(float(1).sub(smoothstep(0.06, 0.16, arkPixel)));
        const gully = smoothstep(0.35, 0.05, rib).mul(massif);
        rock.mulAssign(float(1).sub(beds.mul(runs.mul(hard).mul(0.3).add(underhang.mul(0.1)).add(planes.mul(0.1)))).add(beds.mul(0.05).mul(ledge)));
        rock.mulAssign(float(1).sub(gully.mul(0.3)).add(smoothstep(0.7, 0.95, rib).mul(massif).mul(0.12)));
        let arkVolcano: N = float(0);
        if (params.crater) {
            const c = params.crater;
            arkVolcano = smoothstep(c.rim + 62, c.rim + 28, distance(world.xz, vec2(c.x, c.z))).toVar();
            rock.assign(mix(rock, rock.mul(mix(vec3(0.5, 0.49, 0.53), vec3(0.68, 0.5, 0.44), step(0.84, arkHash(vec2(bed, 5.3))))), arkVolcano.mul(0.85)));
        }
        ground.assign(mix(ground, rock, steep.mul(step(0.3, world.y.add(0.4)))));
        {
            const nw0 = normalize(vArkNormal);
            const upOnFace = vec3(0, 1, 0).sub(nw0.mul(nw0.y));
            const acrossFace = normalize(cross(vec3(0, 1, 0), nw0).add(vec3(1e-4)));
            const ribSlope = arkFbm(vec2(faceAt.x.add(0.6).mul(0.16), faceAt.y.mul(0.035).add(5))).sub(select(faceX, ribOnZ, ribOnX)).mul(2).mul(faceClear);
            arkBend.addAssign(upOnFace.mul(ledge.mul(0.22).sub(underhang.mul(0.1))).mul(steep).mul(beds).add(acrossFace.mul(ribSlope).mul(6).mul(steep).mul(massif)));
        }

        // Scree.
        const scree = smoothstep(0.12, 0.55, rockAttr.x.add(arkNoise(p.mul(0.9)).sub(0.5).mul(0.3))).mul(float(1).sub(steep)).toVar();
        const screeTone = rockLight.mul(arkNoise(p.mul(3.7)).mul(0.22).add(1.02)).mul(arkNoise(p.mul(11)).mul(0.26).add(0.84)).mul(mix(1, 0.52, arkVolcano));
        ground.assign(mix(ground, screeTone, scree.mul(0.95).mul(float(1).sub(smoothstep(0.3, 0.7, snowW)))));

        // Snow.
        const snow = snowW.mul(float(1).sub(steep.mul(0.5).mul(float(1).sub(high)))).toVar();
        const snowNight = mix(0.58, 1, smoothstep(0.2, 0.65, arkDaylight));
        const snowCover = smoothstep(0.22, 0.6, snow).toVar();
        if (params.v3Snow) {
            const scour = smoothstep(0.64, 0.74, arkFbm(p.mul(0.045).add(21)).add(arkNoise(p.mul(0.5)).sub(0.5).mul(0.12)));
            const bare = mix(rockDark.mul(0.78), rockLight.mul(0.9), smoothstep(0.4, 0.8, arkNoise(p.mul(2.3)))).mul(arkNoise(p.mul(9)).mul(0.3).add(0.85));
            ground.assign(mix(ground, bare, scour.mul(snowCover)));
            const cover = snowCover.mul(float(1).sub(scour.mul(0.92))).toVar();
            const along = dot(p, vec2(0.28, 0.96)).mul(1.3).add(arkFbm(p.mul(0.07)).mul(7)).toVar();
            const ridge = pow(sin(along).mul(0.5).add(0.5), 3).toVar();
            const drift = arkFbm(p.mul(0.16).add(5));
            const snowCol = snowTone.mul(snowNight).mul(ridge.mul(0.1).add(0.93).add(drift.mul(0.05))).toVar();
            snowCol.assign(mix(snowCol, snowCol.mul(vec3(0.7, 0.82, 1)), clamp(float(1).sub(ridge).mul(0.65).mul(near).add(float(1).sub(drift).mul(0.3)), 0, 0.75)));
            snowCol.mulAssign(cos(along).mul(0.14).mul(near).add(1));
            const bandsBig = sin(dot(p, vec2(0.28, 0.96)).mul(0.25).add(arkFbm(p.mul(0.02).add(7)).mul(5))).mul(0.5).add(0.5);
            snowCol.assign(mix(snowCol, snowCol.mul(vec3(0.8, 0.88, 1)), float(1).sub(bandsBig).mul(0.28)));
            const glint = step(0.994, fract(sin(dot(floor(p.mul(24)).add(floor(cameraPosition.xz.mul(1.5))), vec2(12.9898, 78.233))).mul(43758.5453)));
            snowCol.addAssign(glint.mul(near).mul(smoothstep(0.3, 0.8, arkDaylight)).mul(0.9));
            arkBend.addAssign(vec3(0.28, 0, 0.96).mul(cos(along)).mul(ridge).mul(0.25).mul(near).mul(cover));
            ground.assign(mix(ground, snowCol, cover));
            snowCover.assign(cover);
        } else {
            ground.assign(mix(ground, snowTone.mul(snowNight).mul(arkNoise(p.mul(0.7)).mul(0.04).add(0.98).add(streak.mul(0.02))), snowCover));
        }
        arkSnowy.assign(snowCover);

        // The waterline.
        const waterline = float(1).sub(smoothstep(0, 0.55, world.y)).toVar();
        ground.assign(mix(ground, wetSand.mul(0.82), waterline.mul(smoothstep(-0.6, 0, world.y)).mul(0.75).mul(float(1).sub(snowW))));
        arkWet.assign(max(arkWet, waterline.mul(0.8)));

        // The photo textures (batch 1).
        If(groundReady.greaterThan(0.5), () => {
            const dist = distance(cameraPosition, world).toVar();
            const fade = float(1).sub(smoothstep(70, 260, dist)).toVar();
            const forestW = layers2.x;
            const openW = layers2.y;
            const bankW = layers2.z;
            const wSand = smoothstep(0.15, 0.85, sandW).mul(float(1).sub(snowW)).toVar();
            const wWet = waterline.mul(smoothstep(-0.6, 0, world.y)).mul(float(1).sub(snowW)).toVar();
            const wForest = smoothstep(0.25, 0.7, forestW).mul(smoothstep(0.35, 0.65, arkFbm(p.mul(0.08).add(2)).add(0.25))).mul(float(1).sub(wSand)).toVar();
            const wSoil = openW.mul(smoothstep(0.6, 0.78, arkFbm(p.mul(0.11).add(5)))).mul(0.85).mul(float(1).sub(wSand)).toVar();
            const wMud = max(mudW.mul(wetPatch), bankW.mul(smoothstep(0.35, 0.7, arkFbm(p.mul(0.3).add(1)).add(bankW.mul(0.4))))).mul(float(1).sub(wSand)).toVar();
            const wFarm = select(farmW.greaterThan(0.01), smoothstep(0.3, 0.98, farmW.add(arkNoise(p.mul(0.11).add(3)).sub(0.5).mul(0.4))), float(0)).toVar();
            const wRock = steep.mul(step(0.3, world.y.add(0.4))).toVar();
            const wSnow = smoothstep(0.25, 0.75, snow).toVar();
            const rockMacro = float(1).toVar();
            const n = normalize(vArkNormal).toVar();
            ground.assign(mix(ground, ground.mul(vec3(0.78, 0.66, 0.5)).add(vec3(0.03, 0.02, 0)), wForest.mul(0.75)));
            ground.assign(mix(ground, soilTone.mul(1.05), wSoil.mul(0.55)));
            ground.assign(mix(ground, mudTone.mul(1.1), wMud.mul(0.6)));
            arkWet.assign(max(arkWet, wMud.mul(0.6)));
            const grassy = float(1).sub(wSand).mul(float(1).sub(wWet)).mul(float(1).sub(wForest)).mul(float(1).sub(wSoil)).mul(float(1).sub(wMud)).mul(float(1).sub(wRock))
                .mul(float(1).sub(smoothstep(0.25, 0.75, snow))).mul(float(1).sub(wFarm)).toVar();
            const rise = smoothstep(0.45, 0.75, arkFbm(p.mul(0.05).add(7)));
            ground.assign(mix(ground, ground.mul(mix(vec3(0.78, 1.08, 0.6), vec3(1, 0.98, 0.8), rise.mul(0.6))).mul(1.04), grassy.mul(0.7)));
            const col = groundTex(0, 0.34).div(means(0)).toVar();
            const nor = select(groundLite.greaterThan(0.5), vec3(0, 0, 1), groundNor(0, 0.34)).toVar();
            const layer = (L: number, W: N, S: number) => {
                If(W.greaterThan(0.01), () => {
                    col.assign(mix(col, groundTex(L, S).div(means(L)), W));
                    If(groundLite.lessThan(0.5), () => {
                        nor.assign(normalize(mix(nor, groundNor(L, S), W)));
                    });
                });
            };
            layer(1, wForest, 0.4);
            layer(2, wSoil, 0.3);
            layer(6, wMud, 0.33);
            layer(3, wSand, 0.25);
            layer(4, wWet, 0.25);
            If(wFarm.greaterThan(0.01), () => {
                col.assign(mix(col, groundTex(8, 0.3).div(means(8)), wFarm.mul(mix(0.2, 0.8, arkFieldSoil))));
            });
            If(wRock.greaterThan(0.01), () => {
                const r_ = vec3(1).toVar();
                const near_ = float(1).sub(smoothstep(25, 90, dist)).toVar();
                If(near_.greaterThan(0.01), () => {
                    r_.assign(mix(vec3(1), triplanar(5, world, n, 0.2).div(means(5)), near_));
                });
                If(groundLite.lessThan(0.5), () => {
                    const m_ = triplanar(5, world.add(vec3(31, 7, 17)), n, 0.037).div(means(5));
                    rockMacro.assign(mix(1, dot(m_, vec3(0.3333)), near_.mul(0.4).oneMinus().mul(0.75).mul(wRock)));
                });
                col.assign(mix(col, r_, wRock));
                nor.assign(normalize(mix(nor, vec3(0, 0, 1), wRock.mul(0.5))));
            });
            If(scree.greaterThan(0.01).and(groundLite.lessThan(0.5)), () => {
                const s_ = triplanar(5, world.mul(2.3), n, 0.2, 2.3).div(means(5));
                col.assign(mix(col, vec3(dot(s_, vec3(0.3333))), scree.mul(0.7)));
            });
            If(wSnow.greaterThan(0.01), () => {
                const t_ = groundTex(7, 0.18).div(means(7));
                col.assign(mix(col, mix(vec3(1), t_, 0.5), wSnow));
                If(groundLite.lessThan(0.5), () => {
                    nor.assign(normalize(mix(nor, groundNor(7, 0.18), wSnow)));
                });
            });
            col.assign(mix(vec3(1), col, fade));
            ground.mulAssign(col);
            ground.mulAssign(mix(1, rockMacro, float(1).sub(smoothstep(300, 700, dist))));
            arkGroundDetailN.assign(normalize(mix(vec3(0, 0, 1), nor, fade.mul(0.9))));
            // p2 (ground): at bug scale.
            If(groundLite.lessThan(0.5).and(arkPixel.lessThan(0.0065)), () => {
                const wBugSoil = clamp(wSoil.add(wMud.mul(0.6)).add(wFarm.mul(arkFieldSoil)), 0, 1).toVar();
                const bugLayer = select(wSand.greaterThan(0.5), float(3), select(wForest.greaterThan(0.5), float(1), select(wBugSoil.greaterThan(0.5), float(2), float(0)))).toVar();
                const fineAt = turn(p, 0.6, -0.8, 0.8, 0.6).mul(2.4).add(0.37);
                const fineGrad = turnedGrad(dP, 0.6, -0.8, 0.8, 0.6, 2.4);
                // (The layer by its own read each: a texture layer is a constant of the read here.)
                const fine = (L: number) => readArray(albedo.src, albedo.none, fineAt, L, fineGrad).rgb.div(means(L));
                const fine_ = select(bugLayer.equal(3), fine(3), select(bugLayer.equal(1), fine(1), select(bugLayer.equal(2), fine(2), fine(0))));
                const bugNear = float(1).sub(smoothstep(0.0025, 0.0065, arkPixel));
                ground.mulAssign(mix(1, dot(fine_, vec3(0.3333)), bugNear.mul(0.35)));
                arkBugGround(p, arkPixel, wBugSoil.mul(float(1).sub(wSnow)), wSand.mul(float(1).sub(wWet.mul(0.5))), grassy.mul(float(1).sub(wFarm)), wForest, max(scree, wRock.mul(0.5)), ground, arkGroundDetailN);
            });
        });
        // The swash.
        {
            const h = world.y.sub(arkEnv.seaLevel).toVar();
            const beachy = smoothstep(0.2, 0.7, sandW).mul(float(1).sub(snowW)).mul(step(-0.08, h)).mul(float(1).sub(smoothstep(1.2, 1.6, h))).toVar();
            If(beachy.greaterThan(0), () => {
                const phase = arkTime.mul(0.41888).add(arkFbm(p.mul(0.04)).mul(6.2831));
                const run = sin(phase).mul(0.5).add(0.5);
                const reach = run.mul(run).mul(0.3).add(0.12).mul(arkEnv.wind.mul(0.8).add(0.8)).toVar();
                const film = smoothstep(reach.add(0.02), reach.sub(0.06), h).toVar();
                const lace = smoothstep(0.06, 0, abs(h.sub(reach))).mul(smoothstep(0.3, 0.8, arkFbm(p.mul(1.4).add(vec2(arkTime.mul(0.2), 0))))).mul(0.65);
                const left = smoothstep(reach.add(0.25), reach, h).mul(float(1).sub(film)).toVar();
                ground.assign(mix(ground, ground.mul(vec3(0.62, 0.66, 0.68)), film.mul(beachy).mul(0.85)));
                ground.mulAssign(mix(1, 0.8, left.mul(beachy)));
                ground.assign(mix(ground, vec3(0.92, 0.94, 0.93), lace.mul(beachy).mul(0.85)));
                arkWet.assign(max(arkWet, film.add(left.mul(0.7)).mul(beachy)));
            });
        }
        // The sea bed (batch 4).
        {
            const bedDepth = seaOrFresh.sub(world.y).toVar();
            If(bedDepth.greaterThan(0.02), () => {
                const bedW = smoothstep(0.02, 0.6, bedDepth).mul(smoothstep(0.1, 0.6, sandW));
                const rubble = smoothstep(0.48, 0.72, arkFbm(p.mul(0.32).add(3)));
                const grain = arkNoise(p.mul(5.5)).toVar();
                const coralSand = lin("#9c8e72").mul(arkFbm(p.mul(1.3)).mul(0.3).add(0.84));
                const rubbleTone = mix(lin("#7b7468"), lin("#8d766c"), arkNoise(p.mul(0.7))).mul(grain.mul(0.5).add(0.7));
                const bedTone2 = mix(coralSand, rubbleTone, rubble.mul(0.85)).mul(grain.mul(0.2).add(0.9));
                ground.assign(mix(ground, ground.mul(bedTone2).div(lin("#d8c7a6")), bedW));
            });
        }
        // The other beds: pebbles, silt, algae; at sea, rock and weed.
        {
            const fresh = step(0.5, rockAttr.z).toVar();
            const bedDepth2 = seaOrFresh.sub(world.y).toVar();
            const bedW2 = smoothstep(0.03, 0.35, bedDepth2).mul(float(1).sub(smoothstep(0.1, 0.6, sandW).mul(float(1).sub(fresh)))).toVar();
            If(bedW2.greaterThan(0.001), () => {
                const nearBed = float(1).sub(smoothstep(18, 55, distance(cameraPosition, world)));
                const q = p.mul(4.2);
                const ci = floor(q).toVar();
                const cf = fract(q).toVar();
                const d1 = float(8).toVar();
                const d2 = float(8).toVar();
                const stoneId = float(0).toVar();
                for (let y = -1; y <= 1; y++) {
                    for (let x = -1; x <= 1; x++) {
                        const g = vec2(x, y);
                        const o = vec2(arkHash(ci.add(g)), arkHash(ci.add(g).add(17.3))).mul(0.8).add(0.1);
                        const r = g.add(o).sub(cf);
                        const d = dot(r, r).toVar();
                        const first = d.lessThan(d1);
                        const second = d.lessThan(d2);
                        d2.assign(select(first, d1, select(second, d, d2)));
                        stoneId.assign(select(first, arkHash(ci.add(g).add(5.1)), stoneId));
                        d1.assign(select(first, d, d1));
                    }
                }
                const radius = mix(0.22, 0.42, arkHash(ci.add(3.3))).toVar();
                const seam = float(1).sub(smoothstep(radius.mul(0.7), radius, sqrt(d1))).mul(smoothstep(0, 0.08, sqrt(d2).sub(sqrt(d1))));
                const stone = mix(lin("#6f6a60"), lin("#9a8f7c"), stoneId).mul(mix(0.75, 1.15, arkHash(ci.add(9.7)))).toVar();
                stone.assign(mix(stone, lin("#5b4a3a"), step(0.82, stoneId).mul(0.6)));
                const gravel = mix(lin("#5a5044").mul(arkNoise(p.mul(6)).mul(0.3).add(0.85)), stone.mul(float(1).sub(sqrt(d1).div(radius)).mul(0.3).add(0.8)), seam);
                const silt = lin("#6b5b42").mul(arkFbm(p.mul(0.6)).mul(0.3).add(0.85)).toVar();
                const leaf = smoothstep(0.78, 0.86, arkNoise(p.mul(3.1).add(7))).mul(smoothstep(0.4, 1.4, bedDepth2));
                silt.assign(mix(silt, lin("#5a3d22"), leaf.mul(0.8)));
                const stony = float(1).sub(smoothstep(0.6, 1.8, bedDepth2)).mul(smoothstep(0.3, 0.6, arkFbm(p.mul(0.18).add(4))));
                const bedTone2 = mix(silt, mix(silt, gravel, nearBed), stony).toVar();
                const algae = smoothstep(0.5, 0.75, arkFbm(p.mul(0.45).add(11))).mul(float(1).sub(smoothstep(1.5, 4, bedDepth2)));
                bedTone2.assign(mix(bedTone2, lin("#4d6a2a").mul(arkNoise(p.mul(4)).mul(0.4).add(0.8)), algae.mul(0.45)));
                const seaRock = mix(lin("#5d5a52"), lin("#3f4a32"), smoothstep(0.45, 0.7, arkFbm(p.mul(0.3).add(2)))).mul(arkNoise(p.mul(2.2)).mul(0.25).add(0.85));
                bedTone2.assign(mix(seaRock, bedTone2, fresh));
                ground.assign(mix(ground, bedTone2, bedW2));
            });
        }
        // A gust over a meadow.
        const meadow = float(1).sub(sandW).mul(float(1).sub(snowW)).mul(float(1).sub(mudW)).mul(float(1).sub(smoothstep(0.3, 0.7, farmW))).mul(smoothstep(0, 0.2, world.y.sub(seaOrFresh))).toVar();
        If(meadow.greaterThan(0.01), () => {
            ground.mulAssign(arkGustAt(p, arkWind, arkTime).mul(arkGustiness(arkWind)).mul(meadow).mul(0.16).add(1));
        });
        // Rain.
        ground.mulAssign(mix(1, 0.74, arkEnv.wetness.mul(float(1).sub(sandW.mul(0.4))).mul(float(1).sub(snowW))));
        arkWet.assign(max(arkWet, arkEnv.wetness.mul(0.75).mul(float(1).sub(snowW))));
        If(arkEnv.puddles.greaterThan(0.001), () => {
            const level = smoothstep(0.93, 0.985, normalize(vArkNormal).y);
            const pf = arkNoise(p.mul(0.45).add(5.3)).mul(0.6).add(arkNoise(p.mul(1.6).add(3.1)).mul(0.4));
            const bare = max(mudW, arkFieldSoil);
            const edge = float(0.84).sub(arkEnv.puddles.mul(0.12)).sub(bare.mul(0.08));
            arkPuddle.assign(smoothstep(edge, edge.add(0.04), pf).mul(level).mul(float(1).sub(sandW)).mul(float(1).sub(snowW)).mul(smoothstep(0.1, 0.3, world.y.sub(seaOrFresh))).mul(min(arkEnv.puddles.mul(3), 1)));
            ground.assign(mix(ground, ground.mul(0.5).add(lin("#1c2228").mul(0.3)), arkPuddle));
            arkWet.assign(max(arkWet, arkPuddle));
        });
        const diffuse = ground.mul(arkCloudShade(world)).toVar();
        // Under water: the light absorbed with depth, red first.
        const depthBelow = seaOrFresh.sub(world.y).toVar();
        If(depthBelow.greaterThan(0), () => {
            const freshBedHere = step(0.5, rockAttr.z);
            const absorb = exp(depthBelow.negate().mul(mix(vec3(0.45, 0.15, 0.1), vec3(0.24, 0.1, 0.17), freshBedHere))).mul(mix(1, mix(0.8, 0.92, freshBedHere), smoothstep(0, 2, depthBelow)));
            const bedRipple = sin(dot(p, vec2(0.6, 0.8)).mul(5.5).add(arkNoise(p.mul(0.7)).mul(4))).mul(0.5).add(0.5);
            diffuse.mulAssign(absorb.mul(bedRipple.mul(0.12).add(0.92)));
        });
        If(depthBelow.greaterThan(0.05).and(arkCaustics.greaterThan(0)), () => {
            const under = smoothstep(0.05, 0.6, depthBelow).mul(float(1).sub(smoothstep(4, 11, depthBelow)));
            diffuse.addAssign(vec3(0.6, 0.9, 0.85).mul(min(arkCausticAt(world.xz, arkTime), 1.5)).mul(under).mul(arkCaustics).mul(0.1).mul(exp(depthBelow.mul(-0.15))));
        });
        return vec4(diffuse, 1);
    }) as unknown as () => N)();

    // Roughness: wet ground shines, a bed under the water does not; snow's faint sheen; a puddle is a mirror.
    m.roughnessNode = (Fn(() => {
        const r = float(m.roughness).toVar();
        const below = mix(arkEnv.seaLevel, freshLevel, step(0.5, rockAttr.z)).sub((positionWorld as N).y);
        r.assign(mix(r, 0.32, arkWet.mul(float(1).sub(smoothstep(0.02, 0.3, below)))));
        r.assign(mix(r, 0.6, arkSnowy));
        r.assign(mix(r, 0.04, arkPuddle));
        return r;
    }) as unknown as () => N)();

    // The layers' normal maps in world space round the ground's own normal (u along +x, v along +z), then to view space.
    m.normalNode = (Fn(() => {
        const normal = vec3(normalView as N).toVar();
        If(groundReady.greaterThan(0.5).and(groundLite.lessThan(0.5)), () => {
            const nw = geoNormal.toVar();
            const tw = normalize(vec3(1, 0, 0).sub(nw.mul(nw.x)));
            const bw = cross(tw, nw);
            const pw = normalize(normalize(tw.mul(arkGroundDetailN.x).add(bw.mul(arkGroundDetailN.y)).add(nw.mul(arkGroundDetailN.z))).add(arkBend));
            normal.assign(normalize(cameraViewMatrix.mul(vec4(pw, 0)).xyz));
        });
        If(arkPuddle.greaterThan(0), () => {
            normal.assign(normalize(mix(normal, cameraViewMatrix.mul(vec4(0, 1, 0, 0)).xyz, arkPuddle)));
        });
        return normal;
    }) as unknown as () => N)();
    m.needsUpdate = true;
}

registerGpuPort<GroundPortParams>("surfaces:ground", (material, params) => portGround(material, params));
