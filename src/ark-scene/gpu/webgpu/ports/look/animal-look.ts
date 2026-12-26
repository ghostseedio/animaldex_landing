/**
 * LOOK → WebGPU: the animal look pass (`animal-look-shader.ts`, inventory A5) in TSL, for the animals' node material
 * (RIG-FIX's vertex side, A1/A2). The GLSL's chunks, piece by piece:
 *   LOOK_ALBEDO    → `lookAnimalAlbedo`: wet, dust, a young one's coat, antler velvet, the look states (night tone, a
 *                    season's or display's tone, its own patches), eyes deepened, lids shut asleep, fur-shell strands;
 *   LOOK_ROUGHNESS → `lookAnimalRoughness`;
 *   LOOK_NORMAL    → `lookAnimalNormal`: the class's relief (faded where it would alias) and the eye's dome;
 *   LOOK_LIGHT     → `lookAnimalKeyLight`: the coat's second highlight and the light through thin edges, from the key light
 *                    inside the light loop (PERF's lighting hook calls it with the light's shadowed colour);
 *   LOOK_FINISH    → `lookAnimalFinish`: the rim (broken into strands on fur), a state's glow and the eye's catchlight,
 *                    added to the lit surface (an emissive term: three adds emissive to the outgoing light, as the GLSL did).
 * `lookAnimal(material, inputs)` puts them on a node material, building on what is already there (another port's
 * colour wrapper, normal, emissive). Its inputs are the vertex side's varyings by their GLSL names; its uniforms are the
 * material's own uniform objects (`animal-look.ts` lookUniforms: arrays, Vectors and Colors, read each render).
 */
import {
    Discard, Fn, If, abs, attribute, cos, materialReference, clamp, cross, dFdx, dFdy, diffuseColor, dot, faceDirection, float, floor, fract, length, max, min, mix, mod,
    modelViewMatrix, normalLocal, normalView, normalize, varyingProperty, positionView, positionViewDirection, pow, reflect, saturate, select, sign, sin, smoothstep, sqrt, step,
    texture, transformedNormalView, uniform, uv, vec2, vec3, vec4
} from "three/tsl";
import {Color, Texture, Vector2, Vector3, Vector4, type MeshStandardNodeMaterial, type Node, type ShaderNodeObject} from "three/webgpu";
import type {AnimalRigNodes} from "@/ark-scene/gpu/webgpu/ports/rig/animal";
import {drawnAnimal} from "@/ark-scene/gpu/webgpu/ports/rig/drawn";

type N = ShaderNodeObject<Node>;
type Uniforms = Record<string, {value: unknown} | undefined>;

/** The vertex side's varyings the look reads (the GLSL's names; `animal-look-shader.ts` LOOK_VERTEX). */
export type AnimalLookInputs = {
    /** vArkRest, vArkRestNormal: the model's rest-pose point and normal (before any motion). */
    rest: N;
    restNormal: N;
    /** vArkLookV: arkCoat (x wet; y packs dust, the young coat, the antler cycle and the state strength). */
    coat: N;
    /** vArkEyesShut: arkSleep.x. */
    eyesShut: N;
    /** vArkHeight (0 at the body's bottom, 1 at its top), vArkBody (rear → front, across in half-widths). */
    height: N;
    body: N;
    /** vArkEyeL, vArkEyeR: view-space offsets from the eyes' centres; vArkScale: the model-view's scale. */
    eyeL: N;
    eyeR: N;
    scale: N;
    /** vArkVary (`ark-variation.ts`): .w is the animal's seed. */
    vary: N;
    /** vArkDim: the dim (> 0) or under-sea lift (< 0). */
    dim: N;
    /** ARK_SHELL: the layer (vArkShell) and the coat's length here (vArkShellHere). */
    shell?: {layer: N; here: N};
};

export type AnimalLookOptions = {
    /** ARK_LOOK_TIER: 0 low and every far model, 1 medium, 2 high. */
    tier: 0 | 1 | 2;
    /** ARK_PET_COAT: the rim all the coat's own colour. */
    petCoat?: boolean;
    /** ARK_PET_COAT: the shut lids' colour (rgb) and on (a), a vec4 property `lookPetCoat` writes. */
    coatLid?: N | null;
    /** The skin's map (USE_MAP), for the shut lids' blurred skin. */
    map?: Texture | null;
};

// MARK: - The material's uniforms, read as each is drawn

type Kind = "float" | "vec2" | "vec3" | "vec4";

/**
 * RIG-FIX for PERF's first view (`rig/drawn.ts`): one build may draw every animal material of its key, so the value is
 * the drawn material's (a material sharing its build: its own uniforms, 0 where it has none, as WebGL's unset uniform),
 * read before each draw; a material with a build of its own (a coat, a reflection) reads `u`, as before.
 */
function live(u: Uniforms, name: string, kind: Kind): N {
    const read = (frame: Parameters<typeof drawnAnimal>[0]) => {
        const animal = drawnAnimal(frame);
        const from = animal?.userData.arkRigShared && animal.userData.arkUniforms ? (animal.userData.arkUniforms as Uniforms) : u;
        return from[name]?.value as number | number[] | {x?: number; r?: number; toArray?: () => number[]} | undefined;
    };
    if (kind === "float") {
        const node = uniform(0);
        node.onObjectUpdate(((frame: Parameters<typeof drawnAnimal>[0]) => Number(read(frame) ?? 0)) as never);
        return node as unknown as N;
    }
    const value = kind === "vec2" ? new Vector2() : kind === "vec3" ? new Vector3() : new Vector4();
    const node = uniform(value);
    node.onObjectUpdate(((frame: Parameters<typeof drawnAnimal>[0]) => {
        const v = read(frame);
        if (v === undefined) {
            (value as Vector4).set(0, 0, 0, 0);
            return undefined;
        }
        const list = Array.isArray(v) ? v : v instanceof Color ? [v.r, v.g, v.b] : (v as {toArray: () => number[]}).toArray();
        (value as Vector4).fromArray(list);
        return undefined;
    }) as never);
    return node as unknown as N;
}

function uniformsOf(u: Uniforms) {
    return {
        lookA: live(u, "arkLookA", "vec4"), lookB: live(u, "arkLookB", "vec4"),
        eye: live(u, "arkEye", "vec4"), eye2: live(u, "arkEye2", "vec3"),
        wetDark: live(u, "arkWetDark", "float"), wetTake: live(u, "arkWetTake", "float"),
        dustColour: live(u, "arkDustColour", "vec3"),
        youngA: live(u, "arkYoungA", "vec4"), youngB: live(u, "arkYoungB", "vec4"), youngC: live(u, "arkYoungC", "vec4"), youngD: live(u, "arkYoungD", "vec2"),
        antler: live(u, "arkAntler", "vec4"),
        nightA: live(u, "arkNightA", "vec4"), nightB: live(u, "arkNightB", "vec4"), nightC: live(u, "arkNightC", "vec4"), nightD: live(u, "arkNightD", "vec4"),
        stateA: live(u, "arkStateA", "vec4"), stateB: live(u, "arkStateB", "vec4"), stateC: live(u, "arkStateC", "vec4"), stateD: live(u, "arkStateD", "vec4"),
        indA: live(u, "arkIndA", "vec4")
    };
}
/** With the scene's shared rim light and daylight (`gpu/webgpu/uniforms.ts`). */
type LookUniforms = ReturnType<typeof uniformsOf> & {rim: N; daylight: N};

// MARK: - Noise, cells, relief (LOOK_FRAGMENT_DECLARATIONS)

const LUMA = vec3(0.2126, 0.7152, 0.0722);

/** arkLookHash: a fract hash, no sin (as the GLSL, bit for bit where the GPU's fract agrees). */
export const lookHash = (q: N): N => {
    const p = fract(q.mul(0.3183099).add(vec3(0.71, 0.113, 0.419))).mul(17);
    return fract(p.x.mul(p.y).mul(p.z).mul(p.x.add(p.y).add(p.z)));
};

export const lookNoise = Fn(([x]: [N]) => {
    const i = floor(x);
    const f0 = fract(x);
    const f = f0.mul(f0).mul(f0.mul(-2).add(3));
    const h = (a: number, b: number, c: number) => lookHash(i.add(vec3(a, b, c)));
    return mix(
        mix(mix(h(0, 0, 0), h(1, 0, 0), f.x), mix(h(0, 1, 0), h(1, 1, 0), f.x), f.y),
        mix(mix(h(0, 0, 1), h(1, 0, 1), f.x), mix(h(0, 1, 1), h(1, 1, 1), f.x), f.y),
        f.z
    );
}) as unknown as (x: N) => N;

/** arkLookCells: cells on the plane the surface faces most, in courses; 0 at a cell's middle, 1 at its edge. */
const lookCells = Fn(([p, n]: [N, N]) => {
    const a = abs(n);
    const q = select(a.x.greaterThan(a.y).and(a.x.greaterThan(a.z)), p.yz, select(a.y.greaterThan(a.z), p.xz, p.xy)).toVar();
    q.x.addAssign(mod(floor(q.y), 2).mul(0.5));
    const cell = floor(q);
    const f = fract(q);
    const nearest = float(8).toVar();
    const second = float(8).toVar();
    for (let j = -1; j <= 1; j++) {
        for (let i = -1; i <= 1; i++) {
            const at = cell.add(vec2(i, j));
            const o = vec2(lookHash(vec3(at, 3.1)), lookHash(vec3(at, 7.7))).mul(0.6).add(0.2);
            const d = length(vec2(i, j).add(o).sub(f));
            // (if d < nearest: second = nearest, nearest = d; else if d < second: second = d.)
            second.assign(select(d.lessThan(nearest), nearest, min(second, d)));
            nearest.assign(min(nearest, d));
        }
    }
    return clamp(float(1).sub(second.sub(nearest).mul(1.8)), 0, 1);
}) as unknown as (p: N, n: N) => N;

const COMB = new Vector3(0, -0.45, -1).normalize();

/** arkLookHeight: the surface's own small relief (model units' share), by class. */
const lookHeight = (p: N, n: N, lookA: N): N => Fn(() => {
    const cls = lookA.x;
    const q = p.mul(lookA.z);
    const h = float(0).toVar();
    If(cls.lessThan(0.5), () => {
        // Fur: strands combed from the head back and down; where the hair points at the viewer it lies short.
        const along = vec3(COMB.x, COMB.y, COMB.z);
        const s = q.sub(along.mul(dot(q, along).mul(0.82)));
        const lying = float(1).sub(abs(dot(normalize(n), along)));
        h.assign(lookNoise(s).mul(0.7).add(lookNoise(s.mul(2.3).add(11)).mul(0.3)).mul(mix(0.35, 1, lying)));
    }).ElseIf(cls.lessThan(1.5), () => {
        // Feathers: rounded tips overlapping in rows down the body, a fine barb grain inside each.
        const rows = lookCells(vec3(q.x, q.y, q.z.mul(0.55)).mul(0.5), n);
        const barbs = lookNoise(vec3(q.x.mul(2.5), q.y.mul(2.5), q.z.mul(0.4)));
        const tips = float(1).sub(rows);
        h.assign(tips.mul(tips).mul(0.6).add(barbs.mul(0.4)));
    }).ElseIf(cls.lessThan(2.5), () => {
        h.assign(float(1).sub(lookCells(q, n)));
    }).ElseIf(cls.lessThan(3.5), () => {
        h.assign(lookNoise(q).mul(0.6).add(lookNoise(q.mul(3.1).add(5)).mul(0.4)));
    }).ElseIf(cls.lessThan(4.5), () => {
        h.assign(float(1).sub(lookCells(q, n)).mul(0.6).add(lookNoise(q.mul(4)).mul(0.4)));
    }).Else(() => {
        h.assign(lookNoise(q));
    });
    return h;
})();

/** arkLookBump: three's bump formula on a height, in view space (`surfPos` = −vViewPosition). */
const lookBump = (surfPos: N, n: N, h: N): N => {
    const sigmaX = dFdx(surfPos);
    const sigmaY = dFdy(surfPos);
    const r1 = cross(sigmaY, n);
    const r2 = cross(n, sigmaX);
    const det = dot(sigmaX, r1).mul(faceDirection);
    const grad = sign(det).mul(dFdx(h).mul(r1).add(dFdy(h).mul(r2)));
    return normalize(abs(det).mul(n).sub(grad));
};

// MARK: - The shared amounts (the GLSL's locals, made once a material)

function amountsOf(i: AnimalLookInputs, k: LookUniforms, options: AnimalLookOptions) {
    const eyeMask = (offset: N) => select(k.eye.w.lessThanEqual(0), float(0), float(1).sub(smoothstep(0.8, 1.05, length(offset).div(k.eye.w.mul(i.scale)))));
    const wet = clamp(i.coat.x, 0, 1).mul(k.wetTake);
    const youngAll = floor(i.coat.y.mul(0.5).add(0.001));
    const young = mod(youngAll, 16);
    const dust = clamp(i.coat.y.sub(youngAll.mul(2)), 0, 1);
    const eyesShut = clamp(i.eyesShut, 0, 1);
    const eyeMaskL = eyeMask(i.eyeL), eyeMaskR = eyeMask(i.eyeR);
    const eyeAmount = max(eyeMaskL, eyeMaskR).mul(float(1).sub(eyesShut));
    let dustAmount = dust.mul(float(1).sub(smoothstep(0.08, 0.5, i.height)));
    if (options.tier > 0) dustAmount = dustAmount.mul(lookNoise(i.rest.mul(38)).mul(0.7).add(0.65));
    const stateK = mod(floor(i.coat.y.div(512).add(0.00001)), 16).div(15);
    return {eyeMaskL, eyeMaskR, wet, young, dust, eyesShut, eyeAmount, dustAmount, stateK};
}
type Amounts = ReturnType<typeof amountsOf>;

/** arkStateRegion: how much of a state's region (a rest-pose ellipsoid, folded on x when mirrored; none: all) `p` is in. */
const stateRegion = (p: N, C: N, D: N): N => {
    const q = vec3(select(C.w.greaterThan(0.5), abs(p.x), p.x), p.y, p.z);
    const inside = float(1).sub(smoothstep(0.55, 1, length(q.sub(C.xyz).div(max(D.xyz, vec3(0.0001))))));
    return select(D.w.lessThan(0.5), float(1), inside);
};

/** arkStateTone: a state's tone over `c` at strength `t` (greyer or richer, lighter or darker, its colour mixed in). */
const stateTone = (c: N, A: N, B: N, t: N): N => {
    const l = dot(c, LUMA);
    const toned = mix(mix(c, vec3(l), B.x).mul(B.y), A.rgb.mul(l.mul(0.35).add(0.9)), A.w);
    return mix(c, max(toned, vec3(0)), clamp(t, 0, 1));
};

/** The night and state glow: colour and amount (LOOK_ALBEDO's arkGlowColour, arkGlowAmount). */
function glowOf(i: AnimalLookInputs, k: LookUniforms, a: Amounts) {
    const nightT = clamp(float(1).sub(k.daylight).div(0.66), 0, 1);
    const nightM = nightT.mul(nightT).mul(nightT.mul(-2).add(3)).mul(stateRegion(i.rest, k.nightC, k.nightD));
    const nightOn = k.nightB.z.greaterThan(0.5).and(nightM.greaterThan(0.001));
    const stateM = a.stateK.mul(stateRegion(i.rest, k.stateC, k.stateD));
    const stateGlows = a.stateK.greaterThan(0.001).and(k.stateB.z.greaterThan(0.5)).and(k.stateB.w.greaterThan(0));
    const nightAmount = select(nightOn, k.nightB.w.mul(nightM), float(0));
    const amount = select(stateGlows, max(nightAmount, k.stateB.w.mul(stateM)), nightAmount);
    const colour = select(stateGlows, k.stateA.rgb, select(nightOn, k.nightA.rgb, vec3(0)));
    return {nightOn, nightM, stateM, amount, colour};
}

// MARK: - LOOK_ALBEDO

/** The look's colour work (LOOK_ALBEDO, where the GLSL ran: after the map and the variation): colour in, colour out. */
// (A plain function, not a Fn: the hook runs inside the colour's own Fn, so its Ifs build into that stack. A Fn call
// returning its own var recursed in r170's builder there.)
export const lookAnimalAlbedo = (i: AnimalLookInputs, k: LookUniforms, a: Amounts, options: AnimalLookOptions) => (colour: N): N => {
    const c = vec3(colour).toVar();
    // A young one's coat: its own colour over the adult's skin, its marks on the body's own coordinates (never the eyes).
    If(a.young.greaterThan(0.5), () => {
        const yk = clamp(a.young.div(15), 0, 1).mul(float(1).sub(a.eyeAmount)).toVar();
        If(k.youngC.z.greaterThan(0.5), () => {
            yk.mulAssign(float(1).sub(smoothstep(0.36, 0.5, i.body.x)));
        });
        const yl = dot(c, LUMA);
        const yc = mix(mix(c, vec3(yl), k.youngC.w), k.youngA.rgb.mul(yl.mul(0.35).add(0.9)), k.youngA.w).toVar();
        const kind = k.youngC.x;
        If(kind.greaterThan(0.5), () => {
            const yp = vec3(i.body.y.mul(0.6), i.height, i.body.x.mul(2.6));
            const yn = lookNoise(yp.mul(7));
            const edge = float(1).sub(k.youngD.x.mul(2));
            const m = float(0).toVar();
            If(kind.lessThan(1.5), () => {
                const bow = i.height.sub(0.5);
                m.assign(smoothstep(edge.sub(0.12), edge.add(0.12), sin(i.body.x.add(bow.mul(bow).mul(0.1)).add(yn.sub(0.5).mul(0.05)).mul(k.youngC.y).mul(6.28318))));
            }).ElseIf(kind.lessThan(2.5), () => {
                m.assign(smoothstep(edge.sub(0.12), edge.add(0.12), sin(i.height.add(yn.sub(0.5).mul(0.04)).mul(k.youngC.y).mul(6.28318).add(1.2))));
            }).ElseIf(kind.lessThan(3.5), () => {
                m.assign(smoothstep(0.6, 0.7, lookNoise(yp.mul(k.youngC.y).mul(2.2).add(3.7))));
            }).Else(() => {
                m.assign(smoothstep(0.78, 0.9, i.height).mul(float(1).sub(smoothstep(0.14, 0.3, abs(i.body.y)))).mul(smoothstep(0.08, 0.2, i.body.x)).mul(float(1).sub(smoothstep(0.8, 0.92, i.body.x))));
            });
            // Broken marks: gaps along them.
            m.mulAssign(float(1).sub(k.youngD.y.mul(smoothstep(0.45, 0.6, lookNoise(yp.mul(vec3(9, 9, 13)).add(8.1))))));
            yc.assign(mix(yc, k.youngB.rgb.mul(yl.mul(0.35).add(0.9)), m.mul(k.youngB.w)));
        });
        c.assign(mix(c, yc, yk));
    });
    // Growing antlers are in velvet.
    const antlerNow = mod(floor(i.coat.y.div(32).add(0.00001)), 16);
    If(antlerNow.greaterThan(0.5).and(antlerNow.lessThan(14.5)).and(k.antler.w.greaterThan(0)).and(i.rest.y.greaterThan(k.antler.x)).and(i.rest.z.greaterThan(k.antler.y)), () => {
        const vl = dot(c, LUMA);
        c.assign(mix(c, vec3(0.19, 0.135, 0.095).mul(vl.mul(0.6).add(0.8)), 0.8));
    });
    // Look states: the night's tone, the animal's own state, its own patches or spots (not on the eyes unless it glows).
    const g = glowOf(i, k, a);
    const notEye = float(1).sub(a.eyeAmount);
    If(g.nightOn, () => {
        c.assign(stateTone(c, k.nightA, k.nightB, g.nightM.mul(select(k.nightB.w.greaterThan(0), float(1), notEye))));
    });
    If(a.stateK.greaterThan(0.001).and(k.stateB.z.greaterThan(0.5)), () => {
        c.assign(stateTone(c, k.stateA, k.stateB, g.stateM.mul(select(k.stateB.w.greaterThan(0), float(1), notEye))));
    });
    If(a.stateK.greaterThan(0.001).and(k.indA.x.greaterThan(0.5)), () => {
        const pat = vec2(floor(i.vary.w).div(997), fract(i.vary.w));
        const q = i.rest.mul(k.indA.y).add(vec3(pat.mul(61), pat.x.mul(23)));
        const patches = k.indA.x.lessThan(1.5);
        const dark = select(patches, smoothstep(float(0.95).sub(k.indA.z), float(1.05).sub(k.indA.z), lookNoise(q)), smoothstep(float(0.97).sub(k.indA.z), float(1.03).sub(k.indA.z), lookNoise(q.mul(2.7).add(7.1))));
        const light = select(patches, smoothstep(k.indA.w.add(0.05), k.indA.w.sub(0.05), lookNoise(q.add(13.7))), float(0));
        const il = dot(c, LUMA);
        const ic = mix(mix(c, vec3(0.04).mul(il.add(0.6)), dark.mul(0.85)), vec3(il.mul(0.1).add(0.9)), light.mul(0.8));
        c.assign(mix(c, ic, clamp(a.stateK, 0, 1).mul(notEye)));
    });
    // Fur shells: strands, a jittered point in each small cell of the rest pose; thinner outward, none facing the camera.
    if (i.shell) {
        const q = i.rest.mul(300);
        const cell = floor(q);
        const jitter = vec3(lookHash(cell), lookHash(cell.add(19.1)), lookHash(cell.add(37.7))).sub(0.5);
        const d = length(fract(q).sub(0.5).sub(jitter.mul(0.55)));
        const keep = select(lookHash(cell.add(3.3)).lessThan(0.82), float(1), float(0));
        const edge = smoothstep(0.2, 0.7, float(1).sub(abs(dot(normalView, positionViewDirection))));
        const limit = float(0.62).mul(float(1).sub(i.shell.layer)).mul(keep).mul(edge).mul(select(i.shell.here.greaterThanEqual(0.02), float(1), float(0)));
        If(d.greaterThan(limit).or(a.eyeAmount.greaterThan(0.01)), () => {
            Discard();
        });
        c.mulAssign(mix(0.8, 1.05, i.shell.layer));
    }
    c.mulAssign(mix(1, k.wetDark, a.wet));
    c.assign(mix(c, k.dustColour.mul(dot(c, vec3(0.333)).mul(0.35).add(0.75)), clamp(a.dustAmount.mul(0.42), 0, 0.42)));
    c.mulAssign(float(1).sub(a.eyeAmount.mul(0.35)));
    // Asleep: the lids shut over the eye (the skin round it, blurred from a coarse mip), a darker line where they meet.
    If(a.eyesShut.greaterThan(0.001).and(k.eye.w.greaterThan(0)), () => {
        const nearL = length(i.rest.sub(k.eye.xyz)).lessThan(length(i.rest.sub(k.eye2)));
        const lidD = i.rest.sub(select(nearL, k.eye.xyz, k.eye2)).div(k.eye.w);
        const lidAmount = float(1).sub(smoothstep(0.7, 1, length(vec3(lidD.x.div(3), lidD.y.div(2.7), lidD.z.div(4.2))))).mul(a.eyesShut);
        const seam = float(1).sub(smoothstep(0.25, 0.55, abs(lidD.y)));
        // (The drawn material's own map, `rig/drawn.ts`: a shared build draws every species of its key.)
        const skinMap = options.map ? texture(options.map, uv()).onObjectUpdate(((frame: Parameters<typeof drawnAnimal>[0]) => ((drawnAnimal(frame) as {map?: Texture | null} | null)?.map ?? undefined)) as never) : null;
        const kind = skinMap ? (skinMap as unknown as {level: (n: number) => N}).level(5).rgb.mul(0.92) : c;
        // (A pet in its own coat: lids of that coat.)
        const skin = options.coatLid ? mix(kind, options.coatLid.rgb, options.coatLid.a) : kind;
        If(lidAmount.greaterThan(0.001), () => {
            c.assign(mix(c, skin.mul(float(1).sub(seam.mul(0.55))), lidAmount));
        });
    });
    return c;
};

// MARK: - LOOK_ROUGHNESS, LOOK_NORMAL

export function lookAnimalRoughness(k: LookUniforms, a: Amounts): N {
    const r0 = k.lookA.w;
    const r1 = mix(r0, min(r0, 0.24), a.wet.mul(0.85));
    const r2 = mix(r1, 0.95, clamp(a.dustAmount, 0, 0.6));
    return mix(r2, 0.07, a.eyeAmount);
}

/** The relief and the eye's dome on `base` (the view normal three hands the material, before its face flip). */
export function lookAnimalNormal(i: AnimalLookInputs, k: LookUniforms, a: Amounts, options: AnimalLookOptions, base: N): N {
    // (The GLSL's `normal` is already flipped to the face; three flips a normalNode itself, so flip in and out.)
    let n: N = base.mul(faceDirection) as N;
    if (options.tier > 0) {
        // (Derivatives must stay in uniform flow: the height is scaled to 0 where there is no detail, which leaves the
        // normal as it was: the GLSL's `if (detail > 0.001)`.)
        const footprint = length(i.rest.dFdx().abs().add(i.rest.dFdy().abs())).mul(k.lookA.z);
        const detail = float(1).sub(smoothstep(0.25, 0.7, footprint)).mul(float(1).sub(a.wet.mul(0.6))).mul(float(1).sub(a.eyeAmount));
        const h = lookHeight(i.rest, i.restNormal, k.lookA).mul(k.lookA.y).mul(i.scale).mul(detail);
        n = lookBump(positionView, n, h);
    }
    const offset = select(a.eyeMaskL.greaterThan(a.eyeMaskR), i.eyeL, i.eyeR);
    const radius = k.eye.w.mul(i.scale);
    const across = offset.sub(n.mul(dot(offset, n)));
    const dome = normalize(across.add(n.mul(sqrt(max(radius.mul(radius).sub(dot(across, across)), radius.mul(radius).mul(0.04))))));
    const domed = select(a.eyeAmount.greaterThan(0.001), normalize(mix(n, dome, a.eyeAmount)), n);
    return domed.mul(faceDirection);
}

// MARK: - LOOK_LIGHT (for the lighting hook)

/**
 * The key light's extra terms (tier > 0): the coat's sharp second highlight (shell, scales, anything wet or slimy) and the
 * warm light through thin edges. `lightDirection` and `viewDirection` in view space, `lightColour` with its shadow.
 */
export function lookAnimalKeyLight(k: LookUniforms, a: Amounts, light: {lightDirection: N; lightColour: N; normal: N; viewDirection: N; diffuse: N}): {specular: N; diffuse: N} {
    const l = light.lightDirection, v = light.viewDirection, n = light.normal;
    const nl = dot(n, l);
    const coat = k.lookB.y.add(a.wet.mul(0.55));
    const hv = normalize(l.add(v));
    const shine = mix(30, 420, max(k.lookB.z, a.wet.mul(0.8)));
    const fresnel = float(0.04).add(pow(float(1).sub(saturate(dot(hv, v))), 5).mul(0.96));
    const spec = light.lightColour.mul(pow(saturate(dot(n, hv)), shine).mul(shine.add(8)).div(25).mul(fresnel).mul(coat).mul(nl));
    const specular = select(coat.greaterThan(0.001).and(nl.greaterThan(0)), spec, vec3(0));
    const through = saturate(nl.add(0.45).div(1.45)).sub(saturate(nl));
    const edge = light.lightColour.mul(light.diffuse).mul(vec3(1, 0.62, 0.5)).mul(through).mul(k.lookB.w);
    const diffuse = select(k.lookB.w.greaterThan(0.001), edge, vec3(0));
    return {specular, diffuse};
}

// MARK: - LOOK_FINISH

/** The rim, a state's glow and the eye's catchlight: light added to the lit surface. */
export function lookAnimalFinish(i: AnimalLookInputs, k: LookUniforms, a: Amounts, options: AnimalLookOptions): N {
    const normal = transformedNormalView;
    const facing = saturate(dot(normal, positionViewDirection));
    const tint = options.petCoat ? diffuseColor.rgb.mul(2.4) : mix(vec3(1), diffuseColor.rgb.mul(2.4), select(k.lookA.x.lessThan(1.5), float(0.6), float(0.2)));
    let rimShape: N = pow(float(1).sub(facing), 3) as N;
    if (options.tier > 0) {
        // Fur: the rim broken into strands, so the coat's edge glints hair by hair.
        const strands = lookNoise(i.rest.mul(k.lookA.z).mul(vec3(0.9, 0.9, 0.35)));
        rimShape = rimShape.mul(select(k.lookA.x.lessThan(0.5), strands.mul(1.1).add(0.45), float(1)));
    }
    const notDim = float(1).sub(i.dim);
    const rim = k.rim.mul(tint).mul(rimShape).mul(k.lookB.x).mul(notDim).mul(float(1).sub(a.wet.mul(0.5)));
    const g = glowOf(i, k, a);
    const r = reflect(positionViewDirection.negate(), normal);
    const spot = smoothstep(0.965, 0.99, dot(r, vec3(new Vector3(-0.38, 0.55, 0.74).normalize())));
    const sky = mix(vec3(0.42, 0.5, 0.66), vec3(1, 0.97, 0.92), k.daylight);
    const catchlight = select(a.eyeAmount.greaterThan(0.001), sky.mul(spot).mul(a.eyeAmount).mul(mix(0.55, 1.5, k.daylight)).mul(notDim), vec3(0));
    return rim.add(g.colour.mul(g.amount)).add(catchlight);
}

/** A map that loads after the material is made (`{value: Texture | null}`), sampled at the map's uv: swapped in when it arrives. */
function lateMap(source: {value: Texture | null} | undefined): N {
    const placeholder = new Texture();
    const map = texture(placeholder, uv());
    (map as unknown as {updateMatrix: boolean}).updateMatrix = false;
    (map as unknown as {onRenderUpdate: (f: () => void) => void}).onRenderUpdate(() => {
        (map as unknown as {value: Texture}).value = source?.value ?? placeholder;
    });
    return map as unknown as N;
}

// MARK: - A8: the sex coat and the feather light (`sex-coat.ts`)

/**
 * SEX_COAT_FRAGMENT: a hen of a kind with her own map (`sexCoatUniforms`: arkSexMap, arkSexReady) wears it: the
 * material's colour times her map at the map's uv, in place of the colour so far (as the GLSL: right after the map).
 * Which instances: the antler channel's "none" (15) on a kind whose arkAntler.w < 0.5 (antler-cycle.ts trainCode).
 */
export function lookSexCoat(uniforms: Uniforms, coatY: N, antler: N, colour: N): (c: N) => N {
    const map = lateMap(uniforms.arkSexMap as {value: Texture | null} | undefined);
    const ready = live(uniforms, "arkSexReady", "float");
    return (c: N) => {
        const code = mod(floor(coatY.div(32).add(0.00001)), 16);
        const hen = antler.w.lessThan(0.5).and(code.greaterThan(14.5));
        return select(hen.and(ready.greaterThan(0.5)), colour.mul(map.rgb), c);
    };
}

/**
 * FEATHER_LIGHT (a key-light term, for the lighting hook): on a displayed train's strip of the texture (uv.y above
 * `feather.x`; fronts below `feather.w`), a view-angle iridescent sheen and the light through the vanes when the sun is
 * behind the fan. `feather` = (top, sheen, through, back).
 */
export function lookFeatherLight(feather: N, light: {lightDirection: N; lightColour: N; normal: N; viewDirection: N; diffuse: N}): {specular: N; diffuse: N} {
    const at = uv();
    const l = light.lightDirection, v = light.viewDirection, n = light.normal;
    const fnl = dot(n, l);
    const fnv = saturate(dot(n, v));
    const front = select(at.y.lessThan(feather.w), float(1), float(0));
    const iri = mix(cos(vec3(0, 0.33, 0.67).add(fnv.mul(1.4)).add(0.12).mul(6.2832)).mul(0.5).add(0.5), light.diffuse.mul(2.2), 0.55);
    const spec = pow(saturate(dot(n, normalize(l.add(v)))), 22);
    const on = at.y.greaterThan(feather.x);
    const specular = light.lightColour.mul(iri).mul(spec.mul(1.2).add(pow(float(1).sub(fnv), 2).mul(0.12))).mul(feather.y).mul(saturate(fnl.add(0.35))).mul(front);
    const through = light.lightColour.mul(light.diffuse).mul(vec3(0.9, 1.1, 0.5)).mul(saturate(fnl.negate())).mul(feather.z).mul(mix(0.3, 1, front));
    return {specular: select(on, specular, vec3(0)), diffuse: select(on, through, vec3(0))};
}

// MARK: - A9: a pet's own coat (`pet-coat.ts`)

const COAT_LUMA = vec3(0.2126, 0.7152, 0.0722);

/** arkCoatUnpack: a colour packed as 0xRRGGBB in one float, to linear. (Full float precision in either stage here.) */
function coatUnpack(packed: N): N {
    const p = floor(packed.add(0.5));
    const r = floor(p.div(65536));
    const rest = p.sub(r.mul(65536));
    const g = floor(rest.div(256));
    const c = vec3(r, g, rest.sub(g.mul(256))).div(255);
    return mix(c.div(12.92), pow(c.add(0.055).div(1.055), vec3(2.4)), step(vec3(0.04045), c));
}

/** arkCoatShade: a colour in the fur's light and shade `l` (1: the fur's middle). */
function coatShade(c: N, l0: N): N {
    const mx = max(c.r, max(c.g, c.b));
    const spread = mx.sub(min(c.r, min(c.g, c.b))).div(max(mx, 1e-4));
    const sat = clamp(spread.mul(1.6), 0, 1).mul(smoothstep(0.25, 0.5, spread));
    const light = smoothstep(0.15, 0.45, dot(c, COAT_LUMA));
    const l = select(l0.lessThan(1), float(1).sub(float(1).sub(l0).mul(mix(0.7, 0.95, light))), min(l0, mix(1.6, 1.12, light)));
    return c.mul(pow(vec3(max(l, 1e-3)), vec3(float(1).sub(sat.mul(0.25)), 1, float(1).add(sat.mul(0.45)))));
}

/** arkCoatStripes: how much of the skin's own stripes a coat keeps. */
function coatStripes(c: N): N {
    const y = dot(c, COAT_LUMA);
    return smoothstep(0.03, 0.08, y).mul(float(1).sub(smoothstep(0.2, 0.45, y))).mul(0.17).add(0.05);
}

/**
 * The pet coat (`pet-coat.ts` VERTEX + FRAGMENT, ARK_PET_COAT) as an albedo hook: an instance whose arkVary.z < 0 wears
 * its own coat (base, second and white unpacked from arkVary), drawn from the kind's coat map on the near model or as
 * an average on the far one. The variation skips such an instance (z not above 0), so this, after it, matches the GLSL
 * before it. `sheen` (a float property) takes a black coat's gloss for `lookPetCoatRoughness`; `lid` (a vec4 property)
 * its shut lids' colour for `lookAnimalAlbedo`.
 */
export function lookPetCoat(coat: {arkCoatMap: {value: Texture | null}; arkCoatReady: {value: number}; arkCoatSkinLum: {value: number}}, shape: {vary: N; at: N; minY: number; maxY: number}, withMap: boolean, sheen: N, lid: N): (c: N) => N {
    const map = withMap ? lateMap(coat.arkCoatMap) : null;
    const ready = live(coat as unknown as Uniforms, "arkCoatReady", "float");
    const skinLum = live(coat as unknown as Uniforms, "arkCoatSkinLum", "float");
    const bottom = uniform(shape.minY), span = uniform(Math.max(shape.maxY - shape.minY, 1e-4));
    return (skin: N) => {
        const {vary, at} = shape;
        const out = vec3(skin).toVar();
        sheen.assign(0);
        lid.assign(vec4(0));
        If(vary.z.lessThan(0), () => {
            const height = clamp(at.y.sub(bottom).div(span), 0, 1);
            const frac = vary.x.sub(floor(vary.x.add(0.5)));
            const whiteShare = clamp(abs(frac).sub(0.05).div(0.4), 0, 1);
            const keep = frac.lessThan(0);
            const base = coatUnpack(vary.y);
            const second = coatUnpack(vary.z.negate().sub(1));
            const seed = fract(vary.w.mul(0.0137).add(0.31));
            const baseY = dot(base, COAT_LUMA);
            const whiteFur = vec3(0.74, 0.7, 0.62).mul(min(1, max(baseY, 0.55).div(0.7)));
            const c = vec3(0).toVar();
            const far = () => {
                const l = dot(skin, COAT_LUMA).div(skinLum);
                const mean = select(keep, skin, coatShade(mix(base, second, 0.35), l));
                c.assign(mix(mean, whiteFur.mul(min(l, 1.4).mul(0.5).add(0.5)), whiteShare));
            };
            if (map) {
                If(ready.greaterThan(0.5), () => {
                    const l = min(map.r.mul(2), 1.25);
                    const soft = map.a.mul(2);
                    c.assign(select(keep, skin, coatShade(base, mix(soft, l, coatStripes(base)))));
                    const secondY = dot(second, COAT_LUMA);
                    const patch = select(
                        whiteShare.greaterThanEqual(0.25),
                        smoothstep(0.58, 0.64, fract(map.b.add(seed))),
                        select(
                            secondY.greaterThan(baseY.mul(2).add(0.03)),
                            smoothstep(0.5, 0.68, map.g).mul(float(1).sub(smoothstep(0.42, 0.56, height))).mul(0.9),
                            smoothstep(0.5, 0.85, height).mul(0.6)
                        )
                    );
                    c.assign(mix(c, coatShade(second, mix(soft, l, coatStripes(second))), patch));
                    const whiteAt = select(whiteShare.greaterThan(0.02), smoothstep(float(1).sub(whiteShare).sub(0.03), float(1).sub(whiteShare).add(0.03), map.g), float(0)).toVar();
                    If(whiteShare.lessThan(0.25), () => {
                        whiteAt.mulAssign(float(1).sub(smoothstep(0.4, 0.55, height)));
                    });
                    c.assign(mix(c, coatShade(whiteFur, mix(soft, l, 0.25)), whiteAt));
                    // Its painted eyes stay the skin's own (the map's mark: A near 0).
                    c.assign(mix(skin, c, smoothstep(0.03, 0.14, map.a)));
                }).Else(far);
            } else far();
            out.assign(max(c, vec3(0)));
            If(keep.not(), () => {
                sheen.assign(float(1).sub(smoothstep(0.03, 0.09, dot(c, COAT_LUMA))));
                lid.assign(vec4(coatShade(base, float(0.9)), 1));
            });
        });
        return out;
    };
}

/** The pet coat's ROUGHNESS: a black coat's fur a little glossier (the roughness so far `r`, `sheen` from the colour). */
export function lookPetCoatRoughness(r: N, sheen: N): N {
    return mix(r, min(r, 0.5), sheen);
}

// MARK: - The vertex side (LOOK_VERTEX, ANTLER_FOLD, SHELL_VERTEX)

/** RIG-FIX's animal port's nodes and hooks (`gpu/webgpu/ports/rig/animal.ts`). */
export type AnimalRigHooks = AnimalRigNodes;

/**
 * The antler cycle's fold (ANTLER_FOLD) on the rest point `rest` into `p` by the cycle's code: the antlers' points (or a
 * train's, w −1: behind zMin) toward the skull, to nothing when shed or on a hind. For the shadow passes too.
 */
export function lookAntlerFold(p: N, rest: N, code: N, antler: N): void {
    const behind = rest.z.lessThan(antler.y);
    const inAntler = rest.y.greaterThan(antler.x).and(rest.z.greaterThan(antler.y));
    If(code.greaterThan(0.5).and(select(antler.w.lessThan(0), behind, inAntler)), () => {
        const k = select(code.greaterThan(14.5), float(0), code.sub(1).div(13).mul(0.65).add(0.35));
        p.assign(vec3(rest.x.mul(k), antler.x.add(rest.y.sub(antler.x).mul(k)), antler.z.add(rest.z.sub(antler.z).mul(k))));
    });
}

/**
 * The look on RIG-FIX's animal node material ("look:animal"): the vertex side's varyings, the antler fold and the
 * swell (rest shape), the fur shell's push (posed), the colour (albedo hook), roughness, normal, and the rim, glow and
 * catchlight (finish hook). Returns the key light's terms for the lighting hook (tier > 0).
 */
export function lookAnimal(material: MeshStandardNodeMaterial, nodes: AnimalRigHooks, uniforms: Uniforms, options: AnimalLookOptions & {shell: boolean; sexCoat?: boolean}, shared: {rim: N; daylight: N}): AnimalLookPort {
    const k = {...uniformsOf(uniforms), rim: shared.rim, daylight: shared.daylight};
    const motion = (name: string) => nodes.uniform(name);
    const antler = k.antler;
    const swellA = live(uniforms, "arkSwellA", "vec4"), swellB = live(uniforms, "arkSwellB", "vec4");
    const coatV = nodes.list("arkCoat").xy;

    // The varyings (LOOK_VERTEX), packed four to a slot (r170 gives every varying its own; WebGPU has 16 in all):
    // A = (eye offset L, scale), B = (eye offset R, eyes shut), C = (wet, coat code, height, body along),
    // D = (rest normal, body across). The rest point is RIG-FIX's own varying (vArkVaryPos: the same positionGeometry).
    const vA = varyingProperty("vec4", "vArkLookA") as unknown as N;
    const vB = varyingProperty("vec4", "vArkLookB") as unknown as N;
    const vC = varyingProperty("vec4", "vArkLookC") as unknown as N;
    const vD = varyingProperty("vec4", "vArkLookD") as unknown as N;
    nodes.restShape.push((v) => {
        const rest = nodes.rest, normal = nodes.restNormal;
        const bottom = motion("motionBottom"), top = motion("motionTop"), rear = motion("motionRear"), still = motion("motionStill"), span = motion("motionSpan");
        const height = clamp(rest.y.sub(bottom).div(max(top.sub(bottom), 0.001)), 0, 1);
        const body = vec2(rest.z.sub(rear).div(max(still.sub(rear), 0.001)), rest.x.div(max(span, 0.001)));
        const modelView = modelViewMatrix.mul(nodes.instanceMatrix());
        // (A rigged head turns: the offsets turn with the bones round the eye; identity without a rig.)
        const turn = (x: N) => v.skin.mul(vec4(x, 0)).xyz;
        vA.assign(vec4(modelView.mul(vec4(turn(rest.sub(k.eye.xyz)), 0)).xyz, length(modelView.element(0 as never).xyz)));
        vB.assign(vec4(modelView.mul(vec4(turn(rest.sub(k.eye2)), 0)).xyz, v.sleep.x));
        vC.assign(vec4(coatV, height, body.x));
        vD.assign(vec4(normal, body.y));
        // The antler cycle's code rides above the young coat in arkCoat.y's 32s; the swell's strength in its 512s.
        lookAntlerFold(v.p, rest, mod(floor(coatV.y.div(32).add(0.00001)), 16), antler);
        const swell = mod(floor(coatV.y.div(512).add(0.00001)), 16);
        If(swell.greaterThan(0.5).and(swellA.w.greaterThan(0)), () => {
            const q = vec3(select(swellB.w.greaterThan(0.5), abs(rest.x), rest.x), rest.y, rest.z);
            const d = length(q.sub(swellA.xyz).div(max(swellB.xyz, vec3(0.0001))));
            v.p.addAssign(normalize(normal).mul(swellA.w.mul(swell.div(15)).mul(float(1).sub(smoothstep(0.55, 1, d)))));
        });
    });
    let shell: AnimalLookInputs["shell"];
    if (options.shell) {
        const vShell = varyingProperty("vec2", "vArkShell") as unknown as N;
        const layer = attribute("arkShellLayer", "vec2") as unknown as N;
        const length0 = live(uniforms, "arkShellLength", "float");
        nodes.posed.push((v) => {
            const rest = nodes.rest;
            const bottom = motion("motionBottom"), top = motion("motionTop"), rear = motion("motionRear"), still = motion("motionStill");
            // The coat's own length: none on the front of the head or the feet, full behind the eyes and up the legs.
            const fromFront = clamp(still.sub(rest.z).div(max(still.sub(rear), 0.001)), 0, 1);
            const up = clamp(rest.y.sub(bottom).div(max(top.sub(bottom), 0.001)), 0, 1);
            const here = smoothstep(0.05, 0.16, fromFront).mul(smoothstep(0.03, 0.1, up));
            vShell.assign(vec2(layer.x, here));
            v.p.addAssign(normalize(normalLocal).mul(length0.mul(layer.x).mul(layer.y).mul(here).mul(float(1).sub(coatV.x.mul(0.7)))));
        });
        shell = {layer: vShell.x, here: vShell.y};
    }
    const inputs: AnimalLookInputs = {rest: nodes.varyAt, restNormal: vD.xyz, coat: vC.xy, eyesShut: vB.w, height: vC.z, body: vec2(vC.w, vD.w), eyeL: vA.xyz, eyeR: vB.xyz, scale: vA.w, vary: nodes.vary, dim: nodes.dim, shell};
    const a = amountsOf(inputs, k, options);
    // (Her own map first, then the look: the GLSL's order after map_fragment. Needs the map, as USE_MAP.)
    if (options.sexCoat && options.map) nodes.albedo.push(lookSexCoat(uniforms, vC.y, k.antler, materialReference("color", "color") as unknown as N));
    nodes.albedo.push(lookAnimalAlbedo(inputs, k, a, options));
    material.roughnessNode = lookAnimalRoughness(k, a) as never;
    material.normalNode = lookAnimalNormal(inputs, k, a, options, ((material.normalNode as N | null) ?? normalView) as N) as never;
    nodes.finish.push((lit) => lit.addAssign(lookAnimalFinish(inputs, k, a, options)));
    nodes.plainRim = false;
    return {keyLight: options.tier > 0 ? (light) => lookAnimalKeyLight(k, a, light) : null};
}

export type AnimalLookPort = {
    /** For the lighting hook: the key light's extra terms (tier > 0 only; null below). */
    keyLight: ((light: {lightDirection: N; lightColour: N; normal: N; viewDirection: N; diffuse: N}) => {specular: N; diffuse: N}) | null;
};
