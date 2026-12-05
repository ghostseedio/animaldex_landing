/**
 * CALLS → WebGPU: the town's building surfaces (`islands/town/render/buildings.ts` patchBuildingSurfaces, inventory C2)
 * and their close-up detail (`surface-detail.ts`, ZOO-GRAPHICS, inventory C3) in TSL, "calls:town-buildings":
 * - a face tagged in its vertex colour (`kit.ts` encodeColourTag; or a mesh of one kind, `BLD_KIND`) draws its surface:
 *   brick bond, render, slates and tiles with moss, ashlar, boards, roughcast, concrete joints, a bush's leaves; and the
 *   detail kinds: sawn timber and bark, cast concrete, dry stone, painted steel, rockwork, corrugated sheet, straw, loose
 *   ground, the desert plants' skins, rope and cord, fire hose, mortared rubble, dressed stone, glazed tiles;
 * - weathering (damp at a wall's foot, streaks), and from the ground's height map dirt, splash and algae at the foot;
 * - each surface's own roughness and metalness, and its relief as a bump on the shading normal (three's surface
 *   gradient, as the GLSL's DETAIL_RELIEF).
 * Under the town kit (`town-weather.ts`): the surfaces are worked out from the colour before the kit's soak and cloud
 * shade, and its wet roughness goes over theirs, as the GLSL's patches run.
 * WGSL takes no derivatives in non-uniform control flow: every fwidth / dFdx the GLSL takes inside a kind's branch is
 * taken once at the top (fwidth of the world position, the normal's derivatives), and the relief's in the normal step.
 */
import {
    Fn, If, abs, atan2, attribute, clamp, cos, cross, dFdx, dFdy, dot, float, floor, fract, fwidth, length, materialColor, materialMetalness, materialRoughness,
    max, min, mix, mod, normalView, normalWorld, normalize, positionView, positionWorld, reference, select, sign, sin, smoothstep, sqrt, step, texture, vec2, vec3, vec4
} from "three/tsl";
import {DataTexture, RGBAFormat, UnsignedByteType, type MeshStandardNodeMaterial, type Node, type ShaderNodeObject, type Texture} from "three/webgpu";
import {COLOUR_TAG_TOLERANCE} from "@/ark-scene/islands/town/render/kit";
import {TOWN_GROUND} from "@/ark-scene/islands/town/render/surface-detail";
import {townCutDiscard, townTint, townWeatherOf, townWetRoughness} from "@/ark-scene/gpu/webgpu/ports/calls/town-weather";

type N = ShaderNodeObject<Node>;
type Fn1 = (a: N) => N;

const one = (x: N | number): N => float(1).sub(x as N);
const ss = (a: number | N, b: number | N, x: N): N => smoothstep(a as N, b as N, x);
const within = (k: N, a: number, b: number): N => k.greaterThan(a).and(k.lessThan(b));
const tol = COLOUR_TAG_TOLERANCE;

// MARK: - The building GLSL's noise (its own hash constants), as functions in the shader

const bldHash = (Fn(([p]: [N]) => fract(sin(dot(p, vec2(12.9898, 78.233))).mul(43758.5453))) as unknown as {setLayout: (l: object) => Fn1}).setLayout({
    name: "bldHash",
    type: "float",
    inputs: [{name: "p", type: "vec2"}]
});
const bldNoise = (Fn(([p]: [N]) => {
    const i = floor(p);
    const f0 = fract(p);
    const f = f0.mul(f0).mul(float(3).sub(f0.mul(2)));
    return mix(mix(bldHash(i), bldHash(i.add(vec2(1, 0))), f.x), mix(bldHash(i.add(vec2(0, 1))), bldHash(i.add(vec2(1, 1))), f.x), f.y);
}) as unknown as {setLayout: (l: object) => Fn1}).setLayout({name: "bldNoise", type: "float", inputs: [{name: "p", type: "vec2"}]});
const bldHash3 = (Fn(([p]: [N]) => fract(sin(dot(p, vec3(127.1, 311.7, 74.7))).mul(43758.5453))) as unknown as {setLayout: (l: object) => Fn1}).setLayout({
    name: "bldHash3",
    type: "float",
    inputs: [{name: "p", type: "vec3"}]
});
const bldNoise3 = (Fn(([p]: [N]) => {
    const i = floor(p);
    const f0 = fract(p);
    const f = f0.mul(f0).mul(float(3).sub(f0.mul(2)));
    const h = (x: number, y: number, z: number) => bldHash3(i.add(vec3(x, y, z)));
    return mix(mix(mix(h(0, 0, 0), h(1, 0, 0), f.x), mix(h(0, 1, 0), h(1, 1, 0), f.x), f.y), mix(mix(h(0, 0, 1), h(1, 0, 1), f.x), mix(h(0, 1, 1), h(1, 1, 1), f.x), f.y), f.z);
}) as unknown as {setLayout: (l: object) => Fn1}).setLayout({name: "bldNoise3", type: "float", inputs: [{name: "p", type: "vec3"}]});
const bldFbm = (Fn(([p]: [N]) => bldNoise(p).mul(0.5).add(bldNoise(p.mul(2.07).add(3.1)).mul(0.3)).add(bldNoise(p.mul(4.3).sub(1.7)).mul(0.2))) as unknown as {
    setLayout: (l: object) => Fn1;
}).setLayout({name: "bldFbm", type: "float", inputs: [{name: "p", type: "vec2"}]});
/** Cells (stones): the nearest point's distance, the gap to the second (0 on a joint) and the cell's id. */
const bldCells = (Fn(([p]: [N]) => {
    const i = floor(p);
    const f = fract(p);
    const d1 = float(8).toVar();
    const d2 = float(8).toVar();
    const id = vec2(0, 0).toVar();
    for (let y = -1; y <= 1; y++) {
        for (let x = -1; x <= 1; x++) {
            const o = vec2(x, y);
            const h = vec2(bldHash(i.add(o)), bldHash(i.add(o).add(17.31)));
            const r = o.add(0.15).add(h.mul(0.7)).sub(f);
            const d = dot(r, r).toVar();
            If(d.lessThan(d1), () => {
                d2.assign(d1);
                d1.assign(d);
                id.assign(i.add(o));
            }).ElseIf(d.lessThan(d2), () => {
                d2.assign(d);
            });
        }
    }
    return vec3(sqrt(d1), sqrt(d2).sub(sqrt(d1)), bldHash(id.mul(1.37).add(4.1)));
}) as unknown as {setLayout: (l: object) => Fn1}).setLayout({name: "bldCells", type: "vec3", inputs: [{name: "p", type: "vec2"}]});

// MARK: - The ground under a wall's foot (`surface-detail.ts` TOWN_GROUND)

const groundRect = reference("value", "vec4", TOWN_GROUND.rect) as unknown as N;
const groundOrigin = reference("value", "vec4", TOWN_GROUND.origin) as unknown as N;
const detailOn = reference("value", "float", TOWN_GROUND.detail) as unknown as N;

/** Metres over the ground under `w` (9 off the map). A placeholder of the material's own until the map is set (r170). */
function aboveGround(w: N): N {
    const none = new DataTexture(new Uint8Array(4), 1, 1, RGBAFormat, UnsignedByteType);
    none.needsUpdate = true;
    const uv = w.xz.sub(groundOrigin.xz).sub(groundRect.xy).div(groundRect.z).toVar();
    // (Level 0: the map has no mips, and the read is in a branch, where WGSL takes no derivatives.)
    const height = texture((TOWN_GROUND.map.value as Texture | null) ?? none, uv, float(0)) as unknown as N & {onRenderUpdate: (f: () => void) => unknown};
    height.onRenderUpdate(function (this: {value: Texture}) {
        this.value = TOWN_GROUND.map.value ?? none;
    });
    const off = groundRect.w.lessThan(0.5).or(uv.x.lessThan(0)).or(uv.y.lessThan(0)).or(uv.x.greaterThan(1)).or(uv.y.greaterThan(1));
    return select(off, float(9), w.y.sub(groundOrigin.y).sub(height.r));
}

// MARK: - The surfaces

/** What a tagged face's code reads and writes (the GLSL's bld* locals and globals). */
type Ctx = {
    kind: N; n: N; w: N; h: N; px: N; fade: N; wall: N; base: N; out: N; viewD: N; near: N;
    relief: N; rough: N; metal: N;
    /** fwidth(world) and the normal's derivatives, taken at the top. */
    fw: N; dnx: N; dny: N;
};

/** DETAIL_MAIN: the ZOO-GRAPHICS kinds (12–15, 32+). */
function detailMain(c: Ctx) {
    const {kind, n, w, base, out} = c;
    const near = one(ss(12, 34, c.viewD)).toVar();
    const fineFade = one(ss(0.0025, 0.009, c.px)).mul(near).toVar();
    const coarseFade = one(ss(0.02, 0.07, c.px)).toVar();
    const family = floor(kind.div(16)).toVar();
    const slot = kind.sub(family.mul(16));
    const sawn = within(kind, 11.5, 12.5).or(within(family, 0.5, 1.5)).toVar();
    const round_ = within(kind, 14.5, 15.5).or(family.greaterThan(2.5));
    const fp = select(c.wall, vec2(c.h, w.y), w.xz).toVar();
    If(sawn.or(round_), () => {
        // The member's axis: upright, or level at its bearing (sixteenths of a half turn from +x toward +z).
        const a = slot.mul(3.14159265 / 16);
        const axis = select(family.greaterThan(0.5), vec3(cos(a), 0, sin(a)), vec3(0, 1, 0)).toVar();
        const along = dot(axis, n).toVar();
        const g = axis.sub(n.mul(along));
        const gd = g.div(max(length(g), 1e-4)).toVar();
        const cd = cross(n, gd);
        const u = dot(w, gd).toVar();
        const v = dot(w, cd).toVar();
        const endFace = ss(0.7, 0.9, abs(along)).toVar();
        If(sawn, () => {
            const warp = bldNoise(vec2(u.mul(0.8), v.mul(2.5))).mul(0.9).add(bldNoise(vec2(u.mul(3.1), v.mul(9))).mul(0.15));
            const fibre = bldNoise(vec2(u.mul(2.2), v.mul(110))).mul(0.6).add(bldNoise(vec2(u.mul(7), v.mul(260))).mul(0.4)).toVar();
            const late = ss(0.62, 0.96, abs(sin(v.mul(46).add(warp.mul(4))))).toVar();
            const streak = bldNoise(vec2(u.mul(0.3), v.mul(7)));
            const check = ss(0.935, 0.985, bldNoise(vec2(u.mul(0.55), v.mul(70)))).mul(ss(0.4, 0.65, bldNoise(vec2(u.mul(0.2).add(7), v.mul(1.5))))).toVar();
            const kq = vec2(u.mul(2.4), v.mul(7));
            const kf = fract(kq).sub(0.5);
            const knot = step(0.88, bldHash(floor(kq).add(3.7))).mul(one(ss(0.08, 0.26, length(kf.mul(vec2(1, 0.55)))))).toVar();
            const tone = streak.mul(0.2).add(0.86).mul(one(late.mul(0.12).mul(coarseFade))).mul(mix(1, fibre.mul(0.2).add(0.9), fineFade));
            const split = ss(0.87, 0.96, bldNoise(vec2(u.mul(0.32), v.mul(20)))).mul(ss(0.38, 0.62, bldNoise(vec2(u.mul(0.22).add(3), v.mul(1.7))))).toVar();
            const wood0 = base.mul(tone).mul(one(check.mul(0.5).mul(fineFade))).mul(one(knot.mul(0.45).mul(coarseFade))).mul(one(split.mul(0.6).mul(coarseFade))).toVar();
            // Weathered timber greys where the rain and sun reach (its upward faces most).
            const grey = ss(0.2, 0.9, n.y).mul(0.25).add(bldNoise(vec2(u.mul(0.5), v.mul(3))).mul(0.08));
            const wood = mix(wood0, vec3(dot(wood0, vec3(0.333))).mul(vec3(1.02, 1, 0.96)), grey);
            // End grain: rings round a heart near the middle of the member, darker, radial checks.
            const ep = vec2(u, v).toVar();
            const ring = sin(length(fract(ep.mul(1.6)).sub(0.5)).mul(2).add(bldNoise(ep.mul(9)).mul(0.08)).mul(120)).mul(0.5).add(0.5).toVar();
            const endC0 = base.mul(ring.mul(0.12).add(0.72));
            const eq = fract(ep.mul(1.6)).sub(0.5).toVar();
            const eang = atan2(eq.y, eq.x);
            const echeck = one(ss(0, 0.09, abs(sin(eang.mul(1.5).add(bldHash(floor(ep.mul(1.6))).mul(6)).add(bldNoise(ep.mul(25)).mul(0.8)))))).mul(ss(0.02, 0.12, length(eq))).mul(coarseFade);
            const endC = endC0.mul(one(echeck.mul(0.65)));
            out.assign(mix(wood, endC, endFace));
            c.relief.assign(
                mix(fibre.sub(0.5).mul(0.0006).sub(late.mul(0.0004)).sub(check.mul(0.003)).sub(knot.mul(0.0015)), ring.mul(0.0005), endFace)
                    .mul(fineFade)
                    .sub(split.mul(0.004).mul(coarseFade).mul(near).mul(one(endFace)))
            );
            c.rough.assign(0.86);
        }).Else(() => {
            // Bark: furrows along the grain with finer ones in them, cracks across, lichen flecks.
            const furrows = bldNoise(vec2(u.mul(1.7), v.mul(26)));
            const fine = bldNoise(vec2(u.mul(6), v.mul(85)));
            const cracks = ss(0.8, 0.94, bldNoise(vec2(u.mul(8), v.mul(14))));
            const bark = furrows.mul(0.65).add(fine.mul(0.35)).sub(cracks.mul(0.55)).toVar();
            const barkC0 = base.mul(clamp(bark, 0, 1).mul(0.75).add(0.62));
            const lichen = ss(0.8, 0.92, bldNoise(vec2(u.mul(9), v.mul(30)).add(5))).mul(ss(0.4, 0.7, bldNoise(vec2(u.mul(0.6), v.mul(2)))));
            const barkC = mix(barkC0, vec3(0.45, 0.48, 0.38), lichen.mul(0.5));
            const ring = sin(bldNoise(vec2(u, v).mul(7)).mul(30)).mul(0.5).add(0.5).toVar();
            out.assign(mix(mix(base, barkC, coarseFade), base.mul(vec3(1.25, 1.15, 0.95)).mul(ring.mul(0.15).add(0.8)), endFace));
            c.relief.assign(mix(bark.mul(0.006), ring.mul(0.001), endFace).mul(near));
            c.rough.assign(0.95);
        });
    })
        .ElseIf(within(kind, 12.5, 13.5), () => {
            // Cast concrete: board-marked pours on a wall, a trowelled mottle with pores on a level face.
            const mott = bldFbm(fp.mul(0.9)).toVar();
            const pore = step(0.965, bldHash(floor(fp.mul(220)))).mul(fineFade).toVar();
            const col = base.mul(select(c.wall, float(0.92), float(0.86)).add(select(c.wall, float(0.1), float(0.2)).mul(mott))).mul(one(pore.mul(0.3))).toVar();
            const relief = mott.sub(0.5).mul(0.002).sub(pore.mul(0.0012)).toVar();
            If(c.wall, () => {
                const H = c.h;
                const pour = floor(H.div(2.4).add(0.5)).toVar();
                const jx = abs(fract(H.div(2.4).add(0.5)).sub(0.5)).mul(2.4);
                const joint = one(ss(0.003, 0.011, jx)).mul(coarseFade).toVar();
                const bq = w.y.div(0.15);
                const board = floor(bq).toVar();
                const bf = fract(bq).toVar();
                const bid = bldHash(vec2(board, pour.mul(3.1).add(floor(H.div(0.9))))).toVar();
                const bleed = one(ss(0, 0.035, min(bf, one(bf)))).mul(coarseFade).toVar();
                const grainB = bldNoise(vec2(H.mul(2.5).add(bid.mul(9)), w.y.mul(70).add(bldNoise(vec2(H.mul(0.7), board)).mul(6)))).toVar();
                const knotB = step(0.975, bldHash(floor(vec2(H.mul(3), board)).add(2.3))).mul(one(ss(0.02, 0.05, length(vec2(fract(H.mul(3)).sub(0.5), bf.sub(0.5).mul(0.5)))))).toVar();
                const tg = fract(vec2(H.div(0.6), w.y.div(0.45)).add(0.5)).sub(0.5).mul(vec2(0.6, 0.45)).toVar();
                const tie = one(ss(0.011, 0.016, length(tg))).mul(fineFade).toVar();
                const runs = step(0.66, bldHash(floor(vec2(H.div(0.6), w.y.div(0.45)).add(0.5)).add(7.7)));
                const rust = runs.mul(one(ss(0.003, 0.009, abs(tg.x.add(sin(tg.y.mul(60)).mul(0.002)))))).mul(step(tg.y, -0.01)).mul(one(ss(0.03, 0.2, tg.y.negate()))).mul(coarseFade);
                const chipC = bldCells(fp.mul(vec2(4, 5))).toVar();
                const chip = one(ss(0.2, 0.34, chipC.x)).mul(step(0.955, chipC.z)).mul(coarseFade).toVar();
                const agg = bldHash(floor(fp.mul(160))).toVar();
                const streak = ss(0.55, 0.95, bldNoise(vec2(H.mul(3.2), w.y.mul(0.25)))).mul(0.14);
                const lime = ss(0.7, 0.95, bldNoise(vec2(H.mul(1.3).add(5), w.y.mul(0.4)))).mul(0.12);
                col.mulAssign(bldHash(vec2(pour, 1.3)).mul(0.1).add(0.93).mul(bid.mul(0.14).add(0.92)).mul(mix(1, grainB.mul(0.14).add(0.92), coarseFade)));
                col.mulAssign(one(joint.mul(0.3)).mul(one(bleed.mul(0.2))).mul(one(knotB.mul(0.12).mul(coarseFade))));
                col.assign(mix(col, vec3(0.12, 0.11, 0.1), tie.mul(0.75)));
                col.assign(mix(col, vec3(0.42, 0.24, 0.12), rust.mul(0.55)));
                col.assign(mix(col, base.mul(agg.mul(0.5).add(0.78)), chip.mul(0.8)));
                col.assign(col.mul(one(streak)).add(vec3(0.9, 0.9, 0.86).mul(lime).mul(0.3)));
                relief.addAssign(
                    bid.sub(0.5).mul(0.0012).mul(coarseFade).add(grainB.mul(0.0006).mul(fineFade)).sub(bleed.mul(0.0008)).sub(joint.mul(0.004)).sub(tie.mul(0.006))
                        .sub(chip.mul(agg.mul(0.002).add(0.004))).add(knotB.mul(0.0006))
                );
            });
            // A bleached, rougher top (copings weather paler).
            col.assign(mix(col, col.mul(1.06).add(0.015), ss(0.6, 0.95, n.y).mul(0.6)));
            out.assign(col);
            c.relief.assign(relief.mul(near));
            c.rough.assign(0.92);
        })
        .ElseIf(within(kind, 13.5, 14.5), () => {
            // Dry stone (coursed rubble): courses a hand high, wavering, each stone its own length, shade and bevel.
            const rowH = select(c.wall, float(0.14), float(0.3)).toVar();
            const rowJ = fp.y.div(rowH).add(bldNoise(vec2(fp.x.mul(1.4), 0.3)).sub(0.5).mul(0.5)).toVar();
            const row = floor(rowJ).toVar();
            const fy = fract(rowJ).toVar();
            const len = select(c.wall, float(0.2), float(0.25)).add(bldHash(vec2(row, 2)).mul(0.32)).toVar();
            const sx = fp.x.div(len).add(bldHash(vec2(row, 5)).mul(7)).add(bldNoise(vec2(fp.y.mul(6), row)).sub(0.5).mul(0.25)).toVar();
            const si = floor(sx);
            const fx = fract(sx).toVar();
            const id = bldHash(vec2(si, row).add(0.7)).toVar();
            const e2 = vec2(min(fx, one(fx)).mul(len), min(fy, one(fy)).mul(rowH)).toVar();
            const e = min(e2.x, e2.y).sub(one(ss(0, 0.03, max(e2.x, e2.y).sub(min(e2.x, e2.y)))).mul(0.012)).toVar();
            const gap = one(ss(0.003, id.mul(0.008).add(0.009), e));
            const bevel = ss(0, 0.035, e).toVar();
            const grain = bldNoise(fp.mul(16)).mul(0.6).add(bldNoise(fp.mul(47)).mul(0.4)).toVar();
            const stone = base.mul(id.mul(0.5).add(0.7)).mul(mix(1, grain.mul(0.24).add(0.86), fineFade)).mul(bevel.mul(0.15).add(0.85)).toVar();
            stone.assign(mix(stone, stone.mul(vec3(1.08, 1, 0.86)), step(0.72, bldHash(vec2(id.mul(91), 3))).mul(0.7)));
            stone.assign(mix(stone, stone.mul(vec3(0.86, 0.92, 1)), step(0.8, bldHash(vec2(id.mul(37), 9))).mul(0.6)));
            const lichen = ss(0.68, 0.84, bldFbm(fp.mul(3).add(id.mul(9)))).mul(ss(0, 0.6, n.y.add(0.5)));
            stone.assign(mix(stone, mix(vec3(0.62, 0.64, 0.5), vec3(0.72, 0.6, 0.32), step(0.6, id)), lichen.mul(0.4)));
            out.assign(mix(base, mix(stone, base.mul(0.28), gap.mul(0.85)), coarseFade));
            c.relief.assign(bevel.mul(0.014).add(id.sub(0.5).mul(0.004)).add(grain.mul(0.0015)).mul(near));
            c.rough.assign(0.9);
        })
        .ElseIf(within(kind, 31.5, 32.5), () => {
            // Painted steel: satin paint, a faint orange peel, scratches and chips to grey primer.
            const peel = bldNoise(fp.mul(30)).toVar();
            const sq = vec2(dot(fp, vec2(0.8, 0.6)), dot(fp, vec2(-0.6, 0.8)));
            const scratch = ss(0.965, 0.995, bldNoise(vec2(sq.x.mul(2), sq.y.mul(120)))).mul(fineFade);
            const chip = ss(0.82, 0.9, bldFbm(fp.mul(11))).mul(coarseFade).toVar();
            const col = base.mul(peel.mul(0.08).add(0.95)).toVar();
            col.assign(mix(col, vec3(0.42, 0.42, 0.4), chip.mul(0.8)));
            col.assign(mix(col, col.mul(1.5).add(0.05), scratch.mul(0.5)));
            out.assign(col);
            c.relief.assign(chip.mul(-0.0004).add(peel.mul(0.0002)).mul(near));
            c.rough.assign(mix(0.42, 0.8, chip));
        })
        .ElseIf(within(kind, 32.5, 33.5), () => {
            // Rockwork (sculpted concrete rock): beds a hand to a foot thick, joints across them, darker in the cracks.
            const bed = w.y.mul(3.1).add(bldNoise(fp.mul(0.6)).mul(1.6)).toVar();
            const layer = fract(bed).toVar();
            const step_ = ss(0, 0.18, layer).mul(one(ss(0.82, 1, layer))).toVar();
            const cell = bldCells(fp.mul(vec2(1.1, 1.6)).add(floor(bed).mul(3.7))).toVar();
            const crack = one(ss(0.02, 0.12, cell.y)).toVar();
            const grain = bldFbm(fp.mul(6)).toVar();
            const col = base.mul(bldHash(vec2(floor(bed), 7)).mul(0.32).add(0.78)).mul(grain.mul(0.3).add(0.82)).toVar();
            col.mulAssign(float(1).sub(crack.mul(0.45).mul(coarseFade)).sub(one(step_).mul(0.2).mul(coarseFade)));
            const lichen = ss(0.7, 0.85, bldFbm(fp.mul(2.5).add(11))).mul(ss(0.1, 0.7, n.y.add(0.4)));
            col.assign(mix(col, vec3(0.5, 0.52, 0.42), lichen.mul(0.4)));
            out.assign(col);
            c.relief.assign(step_.mul(0.03).sub(crack.mul(0.02)).add(grain.mul(0.012)).mul(near));
            c.rough.assign(0.9);
        })
        .ElseIf(within(kind, 33.5, 34.5), () => {
            // Corrugated sheet: the corrugation runs down the slope, 76 mm pitch; laps every 0.9 m; rust running down.
            const down_ = normalize(vec3(0, -1, 0).add(n.mul(n.y)).add(vec3(1e-4, 0, 0))).toVar();
            const across = normalize(cross(n, down_));
            const x = dot(w, across).toVar();
            const y = dot(w, down_).toVar();
            const wave = sin(x.mul(82.7)).toVar();
            const lap = one(ss(0.004, 0.02, abs(fract(x.div(0.9)).sub(0.5)).mul(0.9).sub(0.43)));
            const rust = ss(0.55, 0.9, bldNoise(vec2(x.mul(4), y.mul(0.5)))).mul(ss(0.3, 0.8, bldNoise(vec2(x.mul(0.7), y.mul(0.7)).add(3)))).toVar();
            const col = base.mul(wave.mul(0.1).mul(coarseFade).add(0.9));
            out.assign(mix(col, vec3(0.42, 0.22, 0.1), rust.mul(0.6)));
            c.relief.assign(wave.mul(0.006).mul(coarseFade).mul(near).add(lap.mul(0.003)));
            c.rough.assign(mix(0.45, 0.85, rust));
            c.metal.assign(one(rust).mul(0.25));
        })
        .ElseIf(within(kind, 34.5, 35.5), () => {
            // Straw: stalks lying every way in the bale's layers, pale tips, darker hollows.
            const s1 = bldNoise(vec2(dot(fp, vec2(0.9, 0.44)).mul(9), dot(fp, vec2(-0.44, 0.9)).mul(140)));
            const s2 = bldNoise(vec2(dot(fp, vec2(0.3, -0.95)).mul(9), dot(fp, vec2(0.95, 0.3)).mul(140)).add(7));
            const stalk = max(s1, s2).toVar();
            const hollow = ss(0.55, 0.85, bldFbm(fp.mul(5))).toVar();
            out.assign(base.mul(stalk.mul(0.38).mul(fineFade).add(0.78).add(one(fineFade).mul(0.12))).mul(one(hollow.mul(0.3))));
            c.relief.assign(stalk.mul(0.004).sub(hollow.mul(0.01)).mul(near));
            c.rough.assign(0.95);
        })
        .ElseIf(within(kind, 35.5, 36.5), () => groundKind(c, near))
        .ElseIf(within(kind, 36.5, 39.5), () => {
            // The desert plants' skin: waxy, a faint bloom, a fine stipple, a corky scar here and there.
            const cPx = length(c.fw).toVar();
            const cFine = one(ss(0.002, 0.008, cPx)).mul(near).toVar();
            const cMid = one(ss(0.008, 0.03, cPx)).toVar();
            const bloom = bldNoise3(w.mul(5)).toVar();
            const stipple = bldNoise3(w.mul(60)).toVar();
            const scar = ss(0.8, 0.9, bldNoise3(w.mul(2.7).add(5))).mul(cMid).toVar();
            const col = base.mul(bloom.mul(0.2).add(0.9)).mul(mix(1, stipple.mul(0.14).add(0.93), cFine)).toVar();
            col.assign(mix(col, base.mul(vec3(1.3, 1.08, 0.76)).mul(0.9), scar.mul(0.45)));
            const relief = bloom.mul(0.0015).add(stipple.mul(0.0004).mul(cFine)).sub(scar.mul(0.001)).toVar();
            const rough = mix(0.5, 0.85, scar).toVar();
            If(within(kind, 37.5, 38.5), () => {
                // Areoles along a crest: a felted cushion every 3.5 cm, pale on a green crest, dark on a horny one.
                const t = w.y.add(w.x.mul(0.8).add(w.z.mul(0.6)).mul(0.3));
                const k = fract(t.div(0.035).add(bldNoise(vec2(w.x, w.z).mul(3)).mul(0.5)));
                const lum = dot(base, vec3(0.3, 0.59, 0.11));
                const horny = base.r.greaterThan(base.g.mul(0.9));
                const felt = one(ss(0.12, 0.2, abs(k.sub(0.5)))).mul(cMid).toVar();
                const feltC = select(horny, base.mul(0.35), mix(base, vec3(lum.mul(1.4).add(0.18)).mul(vec3(1, 0.97, 0.88)), 0.75));
                col.assign(mix(col, feltC, felt.mul(0.9)));
                relief.addAssign(felt.mul(0.0025).mul(near));
                rough.assign(mix(rough, 0.95, felt));
            }).ElseIf(kind.greaterThan(38.5), () => {
                // A pad's areoles: a diagonal lattice 3 cm apart, each a brown felt dot in a halo of yellow glochids.
                const g = vec3(0, 1, 0).sub(n.mul(n.y)).toVar();
                const gd = select(length(g).greaterThan(0.2), normalize(g), normalize(cross(n, vec3(1, 0, 0)))).toVar();
                const cd = cross(n, gd);
                const q0 = vec2(dot(w, gd), dot(w, cd)).div(0.03).toVar();
                const q = vec2(q0.x.add(q0.y), q0.x.sub(q0.y)).mul(0.7071);
                const cell = bldCells(q).toVar();
                const dotA = one(ss(0.1, 0.16, cell.x)).mul(cMid).toVar();
                const halo = one(ss(0.16, 0.27, cell.x)).mul(one(dotA)).mul(cFine);
                col.assign(mix(col, vec3(0.62, 0.56, 0.36).mul(base.g.mul(0.4).add(0.8)), halo.mul(0.5)));
                col.assign(mix(col, vec3(0.36, 0.3, 0.22), dotA.mul(0.85)));
                relief.addAssign(dotA.mul(0.002).mul(near));
            });
            out.assign(col);
            c.relief.assign(relief.mul(near));
            c.rough.assign(rough);
        })
        .ElseIf(within(kind, 40.5, 42.5), () => {
            // Laid rope: three strands each turning once round the rope every lay, a dark groove between, fibres, fuzz.
            // (Its axis across the normal's turn: the normal's derivatives, taken at the top.)
            const dn = select(dot(c.dnx, c.dnx).greaterThan(dot(c.dny, c.dny)), c.dnx, c.dny);
            const ax0 = cross(n, dn).toVar();
            const al = length(ax0);
            const ax1 = select(al.greaterThan(1e-6), ax0.div(al), vec3(0, 1, 0)).toVar();
            const ax = ax1.mul(select(dot(ax1, vec3(0.83, 0.47, 0.31)).lessThan(0), float(-1), float(1))).toVar();
            const rr0 = select(abs(ax.y).greaterThan(0.9), vec3(1, 0, 0), vec3(0, 1, 0));
            const rr = normalize(rr0.sub(ax.mul(dot(rr0, ax)))).toVar();
            const th = atan2(dot(n, cross(ax, rr)), dot(n, rr)).div(6.2832).toVar();
            const lay = select(kind.lessThan(41.5), float(0.15), float(0.075)).toVar();
            const u = dot(w, ax).toVar();
            const phase = th.sub(u.div(lay)).mul(3).toVar();
            const f = fract(phase).toVar();
            const strand = floor(phase);
            const rPx = length(c.fw).toVar();
            const rMid = one(ss(lay.mul(0.06), lay.mul(0.2), rPx)).toVar();
            const rFine = one(ss(0.002, 0.007, rPx)).mul(near).toVar();
            const crown = sin(f.mul(3.14159)).toVar();
            const groove = one(ss(0, 0.22, crown));
            const fibre = bldNoise(vec2(f.mul(9).add(strand.mul(3.7)), u.add(th.mul(lay)).mul(140))).toVar();
            const fuzz = step(0.9, bldNoise(vec2(u.mul(90), th.mul(60))));
            const col = base.mul(mix(1, crown.mul(0.42).add(0.7).mul(one(groove.mul(0.45))), rMid)).toVar();
            col.mulAssign(mix(1, fibre.mul(0.26).add(0.86), rFine));
            col.assign(mix(col, base.mul(1.25).add(0.03), fuzz.mul(rFine).mul(0.35)));
            // Grime where hands and feet hold it: darker on its upper side.
            col.mulAssign(one(ss(0.2, 0.9, n.y).mul(bldNoise(vec2(u.mul(2), 3))).mul(0.12)));
            out.assign(col);
            c.relief.assign(crown.mul(0.004).mul(rMid).add(fibre.mul(0.0005).mul(rFine)).mul(near));
            c.rough.assign(0.96);
        })
        .ElseIf(within(kind, 42.5, 43.5), () => {
            // Fire hose: a woven jacket, worn smooth and paler on what stands proud, scuffs and dirt.
            const hPx = length(c.fw);
            const hFine = one(ss(0.0015, 0.006, hPx)).mul(near).toVar();
            const hp = w.mul(160).toVar();
            const twill = abs(fract(hp.x.add(hp.y).add(hp.z).mul(0.5).add(sin(hp.x.sub(hp.z).mul(0.5)).mul(0.25))).sub(0.5)).mul(2).toVar();
            const wear = ss(0.55, 0.85, bldNoise3(w.mul(6))).toVar();
            const dirt = ss(0.5, 0.9, bldNoise3(w.mul(2.3).add(4))).toVar();
            const col = base.mul(mix(1, twill.mul(0.25).add(0.85), hFine)).toVar();
            col.assign(mix(col, base.mul(1.18).add(0.04), wear.mul(0.45)));
            col.assign(mix(col, col.mul(vec3(0.62, 0.55, 0.48)), dirt.mul(0.35)));
            out.assign(col);
            c.relief.assign(twill.mul(0.0004).mul(hFine).sub(dirt.mul(0.0005)).mul(near));
            c.rough.assign(mix(0.78, 0.55, wear));
        })
        .ElseIf(within(kind, 43.5, 44.5), () => masonryKind(c, near, coarseFade))
        .ElseIf(within(kind, 44.5, 45.5), () => {
            // Dressed stone (a coping): fine tooling lines, a stipple, lichen rosettes on top, the underside darker.
            const dp = select(c.wall, vec2(c.h, w.y), w.xz).toVar();
            const tool = sin(dp.x.mul(0.7).add(dp.y.mul(0.7)).mul(520)).mul(0.5).add(0.5).toVar();
            const stip = bldNoise(dp.mul(90)).toVar();
            const mott = bldFbm(dp.mul(2)).toVar();
            const col = base.mul(mott.mul(0.18).add(0.88)).mul(mix(1, tool.mul(0.08).add(0.93).add(stip.mul(0.06)), fineFade)).toVar();
            const lich = ss(0.74, 0.86, bldFbm(dp.mul(5).add(3))).mul(ss(0.3, 0.9, n.y)).toVar();
            col.assign(mix(col, vec3(0.7, 0.7, 0.58), lich.mul(0.45)));
            col.mulAssign(one(ss(-0.2, -0.8, n.y).mul(0.25)));
            out.assign(col);
            c.relief.assign(tool.mul(0.0003).mul(fineFade).add(stip.mul(0.0004).mul(fineFade)).add(lich.mul(0.0006)).add(mott.mul(0.001)).mul(near));
            c.rough.assign(0.9);
        })
        .ElseIf(within(kind, 39.5, 40.5), () => {
            // Glazed tiles: 15 cm squares, each its own shade, a glossy glaze with a faint wave, pale grout sunk between.
            const tp = fp.div(0.15).toVar();
            const tf = fract(tp).toVar();
            const tid = floor(tp).toVar();
            const gx = min(tf.x, one(tf.x));
            const gy = min(tf.y, one(tf.y));
            const grout = one(ss(0.025, 0.05, min(gx, gy))).toVar();
            const tint = bldHash(tid.add(3.3));
            const wave = bldNoise(tp.mul(3).add(tid.mul(7.1))).toVar();
            const tile = base.mul(tint.mul(0.18).add(0.9)).mul(wave.mul(0.06).add(0.97));
            out.assign(mix(base, mix(tile, base.mul(1.45).add(0.07), grout.mul(0.6)), one(ss(0.012, 0.04, c.px))));
            c.relief.assign(grout.mul(-0.0025).add(wave.mul(0.0003)).mul(coarseFade).mul(near));
            c.rough.assign(mix(0.16, 0.85, grout));
        });
}

/** Loose ground (a hall's floor and its patches): a sward, sand or soil under leaf litter, by its colour. */
function groundKind(c: Ctx, near: N) {
    const {base, out} = c;
    const gPx = length(c.fw.xz).toVar();
    const gFine = one(ss(0.002, 0.008, gPx)).mul(near).toVar();
    const gMid = one(ss(0.01, 0.04, gPx)).toVar();
    const gp = c.w.xz.toVar();
    const lum = dot(base, vec3(0.3, 0.59, 0.11)).toVar();
    const green = ss(0.005, 0.04, base.g.sub(base.r.mul(1.02))).toVar();
    const sand = one(green).mul(ss(0.16, 0.28, lum)).toVar();
    const soil = one(green).mul(one(sand)).toVar();
    const mott = bldFbm(gp.mul(0.8)).toVar();
    const col = base.mul(mott.mul(0.28).add(0.86)).toVar();
    const relief = mott.sub(0.5).mul(0.01).toVar();
    const grass = vec3(0, 0, 0).toVar();
    const sandC = vec3(0, 0, 0).toVar();
    const soilC = vec3(0, 0, 0).toVar();
    If(green.greaterThan(0.001), () => {
        const ang = bldNoise(gp.mul(0.45)).mul(6.2832).toVar();
        const bd = vec2(cos(ang), sin(ang)).toVar();
        const blade = bldNoise(vec2(dot(gp, bd).mul(9), dot(gp, vec2(bd.y.negate(), bd.x)).mul(120))).toVar();
        const clump = bldFbm(gp.mul(2.3).add(2)).toVar();
        const bare = ss(0.64, 0.82, bldFbm(gp.mul(1.7).add(4))).toVar();
        grass.assign(base.mul(blade.mul(0.4).mul(gFine).add(0.78).add(one(gFine).mul(0.2))).mul(clump.mul(0.4).add(0.8)));
        grass.assign(mix(grass, base.mul(vec3(1.15, 0.82, 0.62)), bare.mul(0.55)));
        relief.addAssign(green.mul(blade.mul(0.004).mul(gFine).add(clump.mul(0.006)).sub(bare.mul(0.004))));
    });
    If(sand.greaterThan(0.001), () => {
        const grainS = bldHash(floor(gp.mul(140)));
        const ripple = sin(dot(gp, vec2(0.8, 0.6)).mul(11).add(bldNoise(gp.mul(0.9)).mul(5))).toVar();
        const peb = bldCells(gp.mul(6)).toVar();
        const pebble = one(ss(0.08, 0.13, peb.x)).mul(step(0.92, peb.z)).mul(gMid).toVar();
        sandC.assign(col.mul(grainS.mul(0.12).mul(gFine).add(0.94).add(ripple.mul(0.04).mul(gMid))));
        sandC.assign(mix(sandC, base.mul(mix(0.6, 1.1, bldHash(peb.xy.add(peb.z)))), pebble));
        relief.addAssign(sand.mul(ripple.mul(0.002).mul(gMid).add(pebble.mul(0.004))));
    });
    If(soil.greaterThan(0.001), () => {
        const lang = bldNoise(gp.mul(0.6).add(2)).mul(6.2832).toVar();
        // mat2(cos, sin, -sin, cos) * gp (GLSL's columns), × 10.
        const lp = vec2(cos(lang).mul(gp.x).sub(sin(lang).mul(gp.y)), sin(lang).mul(gp.x).add(cos(lang).mul(gp.y))).mul(10).toVar();
        const l1 = bldCells(lp.mul(vec2(1, 1.7))).toVar();
        const l2 = bldCells(lp.mul(vec2(1.7, 1)).mul(0.8).add(7.3)).toVar();
        const litter = ss(0.4, 0.6, bldFbm(gp.mul(0.9).add(6))).mul(gMid).toVar();
        const leaf1 = one(ss(0.24, 0.3, l1.x)).mul(step(0.45, l1.z)).toVar();
        const leaf2 = one(ss(0.22, 0.28, l2.x)).mul(step(0.55, l2.z)).mul(one(leaf1));
        const shade = one(ss(0.3, 0.4, l1.x)).mul(step(0.45, l1.z)).mul(one(leaf1));
        const pick = bldHash(vec2(select(leaf1.greaterThan(0.5), l1.z, l2.z), 3)).toVar();
        const hue = select(pick.lessThan(0.45), vec3(1.18, 1, 0.78), select(pick.lessThan(0.75), vec3(1.05, 1.02, 0.9), select(pick.lessThan(0.92), vec3(0.8, 0.74, 0.68), vec3(1.3, 1.12, 0.72))));
        const leafC = base.mul(hue).mul(pick.mul(0.2).add(0.9));
        const leaf = leaf1.add(leaf2).mul(litter).toVar();
        const crumb = bldHash(floor(gp.mul(90)));
        soilC.assign(col.mul(crumb.mul(0.2).mul(gFine).add(0.88)));
        soilC.mulAssign(one(shade.mul(0.25).mul(litter)));
        soilC.assign(mix(soilC, leafC, leaf));
        relief.addAssign(soil.mul(leaf).mul(0.002));
        c.rough.assign(mix(0.95, 0.88, leaf.mul(soil)));
    });
    out.assign(grass.mul(green).add(sandC.mul(sand)).add(soilC.mul(soil)));
    c.relief.assign(relief.mul(near));
    If(c.rough.lessThan(0), () => {
        c.rough.assign(0.95);
    });
}

/** Mortared random rubble: irregular courses of field stones and snecks, lime mortar recessed, moss in the shade. */
function masonryKind(c: Ctx, near: N, coarseFade: N) {
    const {base, out, w, n} = c;
    const mp0 = select(c.wall, vec2(c.h, w.y), w.xz).toVar();
    const mp = mp0
        .add(vec2(bldNoise(vec2(mp0.y.mul(6), 1.3)).sub(0.5), bldNoise(vec2(mp0.x.mul(4), 4.1)).sub(0.5)).mul(vec2(0.03, 0.02)))
        .add(vec2(bldNoise(mp0.mul(19)).sub(0.5), bldNoise(mp0.mul(17).add(3)).sub(0.5)).mul(0.008))
        .toVar();
    const yu = mp.y.div(0.075).toVar();
    const yk = floor(yu).toVar();
    // (A course starts at a unit whose hash says so, and at every third unit at the latest.)
    const starts = (k: N, salt: N | number, every: number, above: number) => bldHash(vec2(k, salt as N)).greaterThan(above).or(mod(k, every).lessThan(0.5));
    const c0 = yk.sub(2).toVar();
    const found = float(0).toVar();
    for (let i = 0; i < 2; i++) {
        const k = yk.sub(i);
        If(found.lessThan(0.5).and(starts(k, 3.7, 3, 0.6)), () => {
            c0.assign(k);
            found.assign(1);
        });
    }
    const c1 = yk.add(1).toVar();
    const done = float(0).toVar();
    for (let i = 1; i <= 3; i++) {
        const k = yk.add(i);
        If(done.lessThan(0.5), () => {
            c1.assign(k);
            If(starts(k, 3.7, 3, 0.6), () => {
                done.assign(1);
            });
        });
    }
    const xu = mp.x.div(0.1).add(bldHash(vec2(c0, 8.1)).mul(13)).toVar();
    const xk = floor(xu).toVar();
    const s0 = xk.sub(3).toVar();
    const found2 = float(0).toVar();
    for (let i = 0; i < 3; i++) {
        const k = xk.sub(i);
        If(found2.lessThan(0.5).and(starts(k, c0.add(0.5), 4, 0.55)), () => {
            s0.assign(k);
            found2.assign(1);
        });
    }
    const s1 = xk.add(1).toVar();
    const done2 = float(0).toVar();
    for (let i = 1; i <= 4; i++) {
        const k = xk.add(i);
        If(done2.lessThan(0.5), () => {
            s1.assign(k);
            If(starts(k, c0.add(0.5), 4, 0.55), () => {
                done2.assign(1);
            });
        });
    }
    // (Metres to the stone's nearest edge, its corners well rounded: field stone, not sawn.)
    const ex = min(xu.sub(s0), s1.sub(xu)).mul(0.1).toVar();
    const ey = min(yu.sub(c0), c1.sub(yu)).mul(0.075).toVar();
    const rc = 0.022;
    const e = select(ex.lessThan(rc).and(ey.lessThan(rc)), float(rc).sub(length(vec2(float(rc).sub(ex), float(rc).sub(ey)))), min(ex, ey)).toVar();
    const id = bldHash(vec2(s0, c0).add(0.37)).toVar();
    const mortar = one(ss(0.004, id.mul(0.004).add(0.009), e)).toVar();
    // Rock-faced: a tilt of its own, a rough grain, the arris rolled in its last centimetre or so.
    const tilt = vec2(bldHash(vec2(id, 1)).sub(0.5), bldHash(vec2(id, 2)).sub(0.5));
    const local = vec2(xu.sub(s0.add(s1).mul(0.5)), yu.sub(c0.add(c1).mul(0.5))).mul(vec2(0.1, 0.075));
    const grain = bldNoise(mp.mul(23).add(id.mul(17))).mul(0.6).add(bldNoise(mp.mul(71)).mul(0.4)).toVar();
    const roll = ss(0, 0.012, e).toVar();
    const pitch = bldNoise(mp.mul(9).add(id.mul(31)));
    // Stones of three kinds: buff sandstone, grey limestone, a brown ironstone now and then.
    const pick = bldHash(vec2(id, 5)).toVar();
    const kindC = select(pick.lessThan(0.5), vec3(1.05, 1, 0.88), select(pick.lessThan(0.85), vec3(0.92, 0.94, 0.95), vec3(1, 0.82, 0.66)));
    const stone = base.mul(kindC).mul(id.mul(0.42).add(0.74)).mul(mix(1, grain.mul(0.26).add(0.86), coarseFade)).toVar();
    // Lime mortar: paler than the stones, gritty.
    const mortC = mix(vec3(dot(base, vec3(0.333))).mul(vec3(1.06, 1.03, 0.95)), base, 0.35).mul(bldHash(floor(mp.mul(300))).mul(0.1).add(0.93));
    const shadeSide = ss(-0.2, 0.6, n.z.negate().mul(0.7).sub(n.x.mul(0.3)).add(0.3)).toVar();
    const topEdge = select(c.wall, one(ss(0, 0.02, c1.sub(yu).mul(0.075))).mul(one(mortar)), float(0));
    const mossPatch = ss(0.45, 0.75, bldFbm(mp.mul(3.2).add(9)));
    const moss = shadeSide.mul(mossPatch).mul(clamp(mortar.mul(0.9).add(topEdge.mul(0.8)), 0, 1)).toVar();
    const lichen = ss(0.72, 0.86, bldFbm(mp.mul(4).add(id.mul(9)))).mul(one(shadeSide.mul(0.6))).mul(one(mortar));
    stone.assign(mix(stone, mix(vec3(0.64, 0.66, 0.54), vec3(0.74, 0.64, 0.36), step(0.6, id)), lichen.mul(0.35)));
    const col = mix(stone, mortC, mortar.mul(coarseFade)).toVar();
    col.assign(mix(col, vec3(0.22, 0.28, 0.12), moss.mul(0.6).mul(coarseFade)));
    // Rain run-off: faint darker streaks down the face.
    col.mulAssign(one(ss(0.6, 0.95, bldNoise(vec2(mp.x.mul(2.6), mp.y.mul(0.3)))).mul(0.1)));
    out.assign(mix(base.mul(0.92), col, one(ss(0.03, 0.09, c.px))));
    c.relief.assign(
        dot(local, tilt).mul(0.05).mul(roll).add(roll.mul(0.002)).add(pitch.mul(0.004).mul(roll)).add(grain.mul(0.0016).mul(roll)).sub(mortar.mul(0.002)).add(moss.mul(0.001)).mul(near)
    );
    c.rough.assign(mix(0.88, 0.95, mortar));
}

/** DETAIL_FOOT: dirt splashed up at a wall's foot, darker low down; green algae on the faces that see least sun. */
function detailFoot(c: Ctx, above: N) {
    If(c.wall, () => {
        const wob = bldNoise(vec2(c.h.mul(2.3), 1.7)).mul(0.18).add(bldNoise(vec2(c.h.mul(9), 4.2)).mul(0.06)).toVar();
        const splash = one(ss(0, wob.add(0.3), above)).toVar();
        const grime = one(ss(0, wob.add(0.75), above));
        const speck = step(0.62, bldNoise(vec2(c.h, c.w.y).mul(34))).mul(one(ss(0.1, wob.add(0.45), above)));
        c.out.mulAssign(one(grime.mul(0.14)));
        c.out.assign(mix(c.out, c.out.mul(vec3(0.55, 0.47, 0.37)), clamp(splash.mul(splash).mul(0.85).add(speck.mul(0.3)), 0, 0.85)));
        const damp = one(ss(0.05, wob.mul(2).add(0.45), above)).mul(ss(-0.2, 0.6, c.n.z.negate().mul(0.7).sub(c.n.x.mul(0.3)).add(0.3)));
        c.out.assign(mix(c.out, c.out.mul(vec3(0.55, 0.68, 0.42)), damp.mul(0.35)));
    });
}

/** BUILDING_MAIN: a tagged face's surface and its weathering (`base`: the colour × the vertex colour). */
function buildingMain(c: Ctx, tagged: N) {
    const {kind, n, w, base, out} = c;
    If(tagged, () => {
        If(kind.greaterThan(11.5), () => {
            // (Past 60 m the detail is below a pixel: the plain colour, a touch darker as its pattern averages.)
            If(c.viewD.lessThan(60).and(detailOn.greaterThan(0.5)), () => detailMain(c)).Else(() => {
                out.assign(base.mul(0.93));
            });
        })
            .ElseIf(kind.lessThan(1.5), () => {
                // Brick: stretcher bond, 65 mm courses with 10 mm joints, each brick its own shade, a few dark ones.
                const row = floor(w.y.div(0.075)).toVar();
                const bx = c.h.div(0.225).add(mod(row, 2).mul(0.5)).toVar();
                const f = vec2(fract(bx), fract(w.y.div(0.075))).toVar();
                const mortar = max(one(step(0.045, f.x)), one(step(0.14, f.y))).toVar();
                const tint = bldHash(vec2(floor(bx), row)).toVar();
                const brick0 = base.mul(tint.mul(0.3).add(0.84));
                const brick = mix(brick0, brick0.mul(vec3(0.62, 0.58, 0.58)), step(0.94, tint));
                out.assign(mix(base, mix(brick, vec3(0.32, 0.3, 0.27), mortar), c.fade));
                c.relief.assign(mortar.negate().mul(0.006).mul(c.fade).mul(c.near));
            })
            .ElseIf(kind.lessThan(2.5), () => {
                out.assign(base.mul(bldNoise(w.xz.mul(0.6).add(w.y.mul(1.1))).mul(0.09).add(0.94)));
            })
            .ElseIf(kind.lessThan(4.5), () => {
                // Slates and clay tiles: courses, staggered, the shadow under each course, moss towards the eaves.
                const slate = kind.lessThan(3.5);
                const course = select(slate, float(0.11), float(0.085)).toVar();
                const row = floor(w.y.div(course)).toVar();
                const jx = c.h.div(select(slate, float(0.3), float(0.24))).add(mod(row, 2).mul(0.5)).toVar();
                const f = vec2(fract(jx), fract(w.y.div(course))).toVar();
                const edge = one(step(0.05, f.x)).mul(0.55).add(one(ss(0, 0.3, f.y)).mul(0.45));
                const tint = bldHash(vec2(floor(jx), row));
                const tile = base.mul(tint.mul(0.24).add(0.86)).mul(one(edge.mul(0.32)));
                out.assign(mix(base, tile, one(ss(0.025, 0.09, c.px))));
                c.relief.assign(f.y.mul(0.012).sub(one(step(0.05, f.x)).mul(0.004)).mul(c.near));
                const moss = ss(0.6, 0.82, bldNoise(w.xz.mul(0.32).add(3.1))).mul(one(ss(4.5, 9.5, w.y)));
                out.assign(mix(out, vec3(0.09, 0.12, 0.04), moss.mul(0.45)));
            })
            .ElseIf(kind.lessThan(5.5), () => {
                // Stone: ashlar blocks, pale joints.
                const row = floor(w.y.div(0.3)).toVar();
                const bx = c.h.div(0.62).add(mod(row, 2).mul(0.5)).toVar();
                const f = vec2(fract(bx), fract(w.y.div(0.3))).toVar();
                const joint = max(one(step(0.02, f.x)), one(step(0.04, f.y))).toVar();
                const tint = bldHash(vec2(floor(bx), row));
                out.assign(mix(base, mix(base.mul(tint.mul(0.16).add(0.9)), base.mul(1.12), joint), select(c.wall, c.fade, float(0))));
                c.relief.assign(select(c.wall, joint.negate().mul(0.008).mul(c.fade).mul(c.near), float(0)));
            })
            .ElseIf(kind.lessThan(6.5), () => {
                const board = fract(c.h.div(0.16)).toVar();
                const out0 = base.mul(mix(1, step(0.08, board).mul(0.14).add(0.86), c.fade)).mul(bldNoise(vec2(c.h.mul(6), w.y.mul(0.4))).mul(0.12).add(0.92)).toVar();
                const grain = bldNoise(vec2(c.h.mul(60), w.y.mul(1.2))).toVar();
                out.assign(out0.mul(mix(1, grain.mul(0.2).add(0.9), c.near)));
                c.relief.assign(one(ss(0, 0.08, board)).mul(-0.006).add(grain.mul(0.0006)).mul(c.fade).mul(c.near));
            })
            .ElseIf(within(kind, 8.5, 9.5), () => {
                out.assign(base.mul(bldNoise(w.xz.mul(1.3)).mul(0.2).add(0.88)));
            })
            .ElseIf(within(kind, 10.5, 11.5), () => {
                // Leaves: clusters with dark gaps and lit tips, a finer grain, a coarse mottle, fading with distance.
                const leaves = bldNoise3(w.mul(9.5)).mul(0.6).add(bldNoise3(w.mul(26)).mul(0.4));
                const mottle = bldNoise3(w.mul(1.4).add(7.3));
                const near = one(ss(0.025, 0.1, length(c.fw)));
                const clusters = mix(0.5, 1.28, ss(0.22, 0.78, leaves));
                out.assign(base.mul(mix(0.92, clusters, near)).mul(mottle.mul(0.3).add(0.84)));
            })
            .ElseIf(within(kind, 9.5, 10.5), () => {
                const joint = one(step(0.012, fract(c.h.div(1.5))));
                out.assign(base.mul(bldNoise(w.xz.mul(0.5).add(w.y)).mul(0.1).add(0.93)).mul(mix(1, 0.82, joint.mul(c.fade))));
            });
        // Weathering on walls: damp at the foot, rain streaks down from sills and copings.
        const above = select(c.viewD.lessThan(50).and(detailOn.greaterThan(0.5)), aboveGround(w), float(9)).toVar();
        const masonry = kind.lessThan(2.5).or(within(kind, 4.5, 6.5)).or(within(kind, 9.5, 10.5));
        If(c.wall.and(masonry), () => {
            const foot = one(ss(0, 0.9, select(above.lessThan(8), above, w.y.sub(2.75))));
            const streak = ss(0.58, 0.92, bldNoise(vec2(c.h.mul(2.4), w.y.mul(0.11)))).mul(0.13);
            out.mulAssign(one(foot.mul(0.15)).mul(one(streak)));
        });
        // (Dirt and algae at the foot of anything standing on the ground: not the leaves, not a roof.)
        If(above.lessThan(0.9).and(kind.greaterThan(11.5).or(masonry)), () => detailFoot(c, above));
    });
    void n;
}

export type TownBuildingsParams = {kind?: number};

/** "calls:town-buildings": a material's tagged faces draw their surfaces (in place; under the town kit where it has one). */
export function callsTownBuildings(material: object, params: TownBuildingsParams | undefined): void {
    const m = material as MeshStandardNodeMaterial & {isNodeMaterial?: boolean};
    if (!m.isNodeMaterial) return;
    const kit = townWeatherOf(m);
    const colourBefore = kit ? kit.colorNode : m.colorNode;
    const roughBefore = kit ? kit.roughnessNode : m.roughnessNode;
    const metalBefore = m.metalnessNode;
    const normalBefore = m.normalNode;
    const vertexColours = m.vertexColors;
    // (Three's own vertex-colour step is off: the surfaces work on the colour × the vertex colour, as the GLSL.)
    m.vertexColors = false;
    const relief = float(0).toVar();
    const rough = float(-1).toVar();
    const metal = float(-1).toVar();
    const fixedKind = params?.kind;
    m.colorNode = (Fn((builder: {geometry?: {hasAttribute: (name: string) => boolean}}) => {
        const base0 = (colourBefore ? vec4(colourBefore) : vec4(materialColor as unknown as N)).toVar();
        const tint = kit ? townTint(kit.params) : null;
        // (The GLSL's USE_COLOR: no vertex colours, no surfaces; the kit's own colour step only.)
        if (!(vertexColours && builder.geometry?.hasAttribute("color") === true)) {
            if (kit) townCutDiscard();
            return tint ? vec4(base0.rgb.mul(tint), base0.a) : base0;
        }
        // The derivatives, in uniform control flow (before any discard or branch).
        const w = positionWorld as unknown as N;
        const n = normalize(normalWorld as unknown as N).toVar();
        const t = normalize(vec2(n.z.negate(), n.x).add(vec2(1e-5, 0))).toVar();
        const h = dot(w.xz, t).toVar();
        const fw = fwidth(w).toVar();
        const px = fw.y.add(fwidth(h)).toVar();
        const dnx = dFdx(n).toVar();
        const dny = dFdy(n).toVar();
        relief.assign(0);
        rough.assign(-1);
        metal.assign(-1);
        if (kit) townCutDiscard();
        const vcol = attribute("color", "vec3");
        const base = base0.rgb.mul(vcol).toVar();
        const out = vec3(base).toVar();
        let kind: N;
        let tagged: N;
        if (fixedKind !== undefined) {
            kind = float(fixedKind);
            tagged = float(1).greaterThan(0);
        } else {
            const f = fract(vcol.mul(255)).toVar();
            const slot = f.r.mul(16).sub(0.5).toVar();
            const greenLow = abs(f.g.sub(0.25)).lessThan(tol).toVar();
            const blueHigh = abs(f.b.sub(0.75)).lessThan(tol).toVar();
            tagged = abs(f.g.sub(0.5)).lessThan(tol).or(greenLow).and(abs(f.b.sub(0.25)).lessThan(tol).or(blueHigh)).and(abs(slot.sub(floor(slot.add(0.5)))).div(16).lessThan(tol));
            kind = floor(slot.add(0.5)).add(select(greenLow, float(32), float(0))).add(select(blueHigh, float(16), float(0))).toVar();
        }
        const viewD = length(positionView as unknown as N).toVar();
        const ctx: Ctx = {
            kind, n, w, h, px, fade: one(ss(0.014, 0.05, px)).toVar(), wall: abs(n.y).lessThan(0.5).toVar(), base, out, viewD, near: one(ss(12, 34, viewD)).toVar(),
            relief, rough, metal, fw, dnx, dny
        };
        buildingMain(ctx, tagged);
        return vec4(tint ? out.mul(tint) : out, base0.a);
    }) as unknown as () => N)();
    const surfaceRough = select(rough.greaterThanEqual(0), rough, float((roughBefore ?? materialRoughness) as unknown as N));
    m.roughnessNode = kit && kit.params.roughness !== false ? townWetRoughness(surfaceRough, kit.params) : surfaceRough;
    m.metalnessNode = select(metal.greaterThanEqual(0), metal, float((metalBefore ?? materialMetalness) as unknown as N));
    // DETAIL_RELIEF: the relief as a bump on the shading normal (three's surface-gradient method).
    m.normalNode = (Fn(() => {
        const normal = vec3((normalBefore ?? normalView) as unknown as N).toVar();
        const pv = positionView as unknown as N;
        const bdx = dFdx(pv).toVar();
        const bdy = dFdy(pv).toVar();
        const rx = dFdx(relief).toVar();
        const ry = dFdy(relief).toVar();
        If(detailOn.greaterThan(0.5), () => {
            const r1 = cross(bdy, normal).toVar();
            const r2 = cross(normal, bdx).toVar();
            const det = dot(bdx, r1).toVar();
            const grad = sign(det).mul(rx.mul(r1).add(ry.mul(r2)));
            normal.assign(normalize(abs(det).mul(normal).sub(grad)));
        });
        return normal;
    }) as unknown as () => N)();
    m.needsUpdate = true;
}
