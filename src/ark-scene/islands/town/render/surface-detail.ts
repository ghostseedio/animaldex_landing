/**
 * ZOO-GRAPHICS (2026-12-01; the owner: "1000x better ... texture / graphics on everything from fences, climbing frames
 * ..., sheds / barns / huts, doors, aquarium walls and enclosure walls"): the close-up surfaces of the zoo's and the
 * town's built things, as more kinds for the building shader (`buildings.ts` patchBuildingSurfaces, the town's shared
 * solid material), in the vertex colour's tag (`kit.ts` encodeColourTag):
 *
 * - **Timber**: sawn (posts, rails, boards, decks: fibres and late-wood lines along the grain, checks, knots, end grain
 *   with rings where the member's axis meets a face square on) and round with its bark (poles: furrows along it, cracks
 *   across, lichen). The grain runs along the member's own axis (`kit.ts` woodTag: upright, or level at a bearing).
 * - **Cast concrete** (the zoo's plinths, kerbs, copings): mottled, pores, formwork panel joints and tie holes, lime
 *   streaks under the top.
 * - **Dry stone** (rubble walls): stones in rough courses, each its own shade and bulge, dark gaps.
 * - **Painted steel** (posts, frames): satin paint (its own roughness), scratches and chips, rust creeping at the foot.
 * - **Rockwork** (sculpted concrete rock): beds and joints, relief, darker in the cracks.
 * - **Corrugated sheet** (roofs): the corrugation down the slope, laps, rust runs.
 * - **Straw** (bales): a tangle of stalks.
 *
 * Every surface's detail is relief on the shading normal as well as colour (three's surface-gradient bump, as the wild
 * island's logs and bark), fading with distance so a far wall is not noise. With the ground's height map
 * (`TOWN_GROUND`), each wall knows how high over the ground it is: dirt splashed at its foot, green algae on the damp
 * bottom, rust at a post's foot (it was a fixed height for the town, `bldW.y - 2.75`).
 *
 * No textures: noise only. The only new input is the ground's height map, 433² half floats (0.4 MB).
 */

import {DataTexture, DataUtils, HalfFloatType, LinearFilter, RedFormat, Vector4, type Texture} from "three";

/** Surface kinds this module adds (family 0's free slots, then family 2: `kit.ts`). The timber kinds are `kit.ts`'s. */
export const DETAIL_SURFACE = {
    sawn: 12,
    plinth: 13,
    rubble: 14,
    bark: 15,
    steel: 32,
    rockwork: 33,
    corrugated: 34,
    straw: 35,
    /** Loose ground on a hall's floor and its patches: grass sward, sand or soil with leaf litter, by its colour. */
    ground: 36,
    /** A cactus's (an aloe's, a euphorbia's) waxy skin; the areoles along a rib's crest; a prickly pear's pad (`desert-plants.ts`). */
    cactus: 37,
    areoles: 38,
    pad: 39,
    /** Glazed ceramic tiles, 15 cm square with pale grout (the aquarium hall's foot bands). */
    tiles: 40,
    /**
     * Laid rope, three strands twisted (ZOO-GRAPHICS pass 2, the climbing frames): `rope` a thick one (4–6 cm, a 15 cm
     * lay), `cord` a thin one (a cargo net's, 2–3 cm, a 7.5 cm lay). Drawn on a smooth tube: its axis read from how the
     * normal turns across the pixel, so a rope needs no axis in its tag and bends as it likes.
     */
    rope: 41,
    cord: 42,
    /** Woven fire hose (a hammock's): a fabric jacket, a fine twill, a rubbery sheen, worn pale on its crowns. */
    hose: 43,
    /**
     * Mortared random rubble (ZOO-GRAPHICS pass 2, the savanna's ha-ha wall): stones 6–40 cm long in irregular courses
     * 5–28 cm high, snecks between, lime mortar joints recessed, rock-faced (a tilt each, a rough grain, the arris rolled
     * only in its last cm), moss in the joints and on the stones' upper edges on the shaded side.
     */
    masonry: 44,
    /** Dressed (tooled) stone: a coping's faces, its joints in the geometry: tooling, lichen, a dark drip under it. */
    dressed: 45
} as const;

/** The ground's height map, shared by every material the building surfaces patch (`render/index.ts` sets it). */
export const TOWN_GROUND = {
    map: {value: null as Texture | null},
    /** The map's square in the town's own frame: x0, z0 (the first texel's corner), side (m), ready (1 once set). */
    rect: {value: new Vector4(0, 0, 1, 0)},
    /** The town root's world position (its frame's origin): the map is in the town's own frame. */
    origin: {value: new Vector4(0, 0, 0, 0)},
    /** 1: the close-up detail drawn; 0: the buildings' surfaces as before it (a tier's switch, and the A/B measure). */
    detail: {value: 1}
};

// (For the frame-time A/B in one page: `globalThis.__arkTownGround.detail.value = 0`.)
(globalThis as {__arkTownGround?: typeof TOWN_GROUND}).__arkTownGround = TOWN_GROUND;

/** The ground's heights (a `groundGrid`'s, `size` × `size` vertices over the town's square of side `span`) as the map. */
export function groundHeightMap(heights: Float32Array, size: number, half: number): DataTexture {
    const data = new Uint16Array(size * size);
    for (let i = 0; i < data.length; i++) data[i] = DataUtils.toHalfFloat(heights[i]);
    const texture = new DataTexture(data, size, size, RedFormat, HalfFloatType);
    texture.magFilter = LinearFilter;
    texture.minFilter = LinearFilter;
    texture.needsUpdate = true;
    // Vertex i sits at -half + i·step; texel i's middle is at (i + 0.5) / size of the map.
    const step = (half * 2) / (size - 1);
    TOWN_GROUND.map.value = texture;
    TOWN_GROUND.rect.value.set(-half - step / 2, -half - step / 2, step * size, 1);
    return texture;
}

/** The uniforms (bound to the shared objects). */
export const DETAIL_UNIFORMS = {
    bldGround: TOWN_GROUND.map,
    bldGroundRect: TOWN_GROUND.rect,
    bldGroundOrigin: TOWN_GROUND.origin,
    bldDetailOn: TOWN_GROUND.detail
};

/** Declarations and helpers (after the building GLSL's own noise). */
export const DETAIL_GLSL = `
uniform sampler2D bldGround;
uniform vec4 bldGroundRect;
uniform vec4 bldGroundOrigin;
uniform float bldDetailOn;
float bldRelief = 0.0;
float bldRough = -1.0;
float bldMetal = -1.0;
float bldAboveGround(vec3 w) {
    if (bldGroundRect.w < 0.5) return 9.0;
    vec2 uv = (w.xz - bldGroundOrigin.xz - bldGroundRect.xy) / bldGroundRect.z;
    if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return 9.0;
    return w.y - bldGroundOrigin.y - texture(bldGround, uv).r;
}
// Cells (stones): the nearest point's distance, the gap to the second (0 on a joint) and the cell's id.
vec3 bldCells(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    float d1 = 8.0;
    float d2 = 8.0;
    vec2 id = vec2(0.0);
    for (int y = -1; y <= 1; y++) {
        for (int x = -1; x <= 1; x++) {
            vec2 o = vec2(float(x), float(y));
            vec2 h = vec2(bldHash(i + o), bldHash(i + o + 17.31));
            vec2 r = o + 0.15 + 0.7 * h - f;
            float d = dot(r, r);
            if (d < d1) {
                d2 = d1;
                d1 = d;
                id = i + o;
            } else if (d < d2) {
                d2 = d;
            }
        }
    }
    return vec3(sqrt(d1), sqrt(d2) - sqrt(d1), bldHash(id * 1.37 + 4.1));
}
float bldFbm(vec2 p) {
    return bldNoise(p) * 0.5 + bldNoise(p * 2.07 + 3.1) * 0.3 + bldNoise(p * 4.3 - 1.7) * 0.2;
}
`;

/**
 * The new kinds, inside the building shader's tagged branch (`bldKind` 12–15 or 16+): reads `bldN`, `bldW`, `bldBase`,
 * `bldPx` (metres a pixel), `bldWall`, `bldT`/`bldH` (a wall's level tangent and the distance along it); writes
 * `bldOut`, `bldRelief` (m), `bldRough`.
 */
export const DETAIL_MAIN = `
{
    float near = 1.0 - smoothstep(12.0, 34.0, length(vViewPosition));
    // Fine detail (fibres, pores) fades by its own size on the screen; coarse (panels, stones) by the larger.
    float fineFade = (1.0 - smoothstep(0.0025, 0.009, bldPx)) * near;
    float coarseFade = 1.0 - smoothstep(0.02, 0.07, bldPx);
    float family = floor(bldKind / 16.0);
    float slot = bldKind - family * 16.0;
    bool sawn = bldKind > 11.5 && bldKind < 12.5 || family > 0.5 && family < 1.5;
    bool round_ = bldKind > 14.5 && bldKind < 15.5 || family > 2.5;
    vec2 fp = bldWall ? vec2(bldH, bldW.y) : bldW.xz;
    if (sawn || round_) {
        // The member's axis: upright, or level at its bearing (sixteenths of a half turn from +x toward +z).
        float a = slot * 3.14159265 / 16.0;
        vec3 axis = family > 0.5 ? vec3(cos(a), 0.0, sin(a)) : vec3(0.0, 1.0, 0.0);
        float along = dot(axis, bldN);
        vec3 g = axis - bldN * along;
        vec3 gd = g / max(length(g), 1e-4);
        vec3 cd = cross(bldN, gd);
        float u = dot(bldW, gd);
        float v = dot(bldW, cd);
        float endFace = smoothstep(0.7, 0.9, abs(along));
        if (sawn) {
            float warp = bldNoise(vec2(u * 0.8, v * 2.5)) * 0.9 + bldNoise(vec2(u * 3.1, v * 9.0)) * 0.15;
            float fibre = bldNoise(vec2(u * 2.2, v * 110.0)) * 0.6 + bldNoise(vec2(u * 7.0, v * 260.0)) * 0.4;
            float late = smoothstep(0.62, 0.96, abs(sin(v * 46.0 + warp * 4.0)));
            float streak = bldNoise(vec2(u * 0.3, v * 7.0));
            float check = smoothstep(0.935, 0.985, bldNoise(vec2(u * 0.55, v * 70.0))) * smoothstep(0.4, 0.65, bldNoise(vec2(u * 0.2 + 7.0, v * 1.5)));
            vec2 kq = vec2(u * 2.4, v * 7.0);
            vec2 kf = fract(kq) - 0.5;
            float knot = step(0.88, bldHash(floor(kq) + 3.7)) * (1.0 - smoothstep(0.08, 0.26, length(kf * vec2(1.0, 0.55))));
            float tone = (0.86 + 0.2 * streak) * (1.0 - 0.12 * late * coarseFade) * mix(1.0, 0.9 + 0.2 * fibre, fineFade);
            // (ZOO-GRAPHICS pass 2: seasoning splits, a few mm wide and up to a metre long, that read from the path.)
            float split = smoothstep(0.87, 0.96, bldNoise(vec2(u * 0.32, v * 20.0))) * smoothstep(0.38, 0.62, bldNoise(vec2(u * 0.22 + 3.0, v * 1.7)));
            vec3 wood = bldBase * tone * (1.0 - 0.5 * check * fineFade) * (1.0 - 0.45 * knot * coarseFade) * (1.0 - 0.6 * split * coarseFade);
            // Weathered timber greys where the rain and sun reach (its upward faces most).
            float grey = smoothstep(0.2, 0.9, bldN.y) * 0.25 + 0.08 * bldNoise(vec2(u * 0.5, v * 3.0));
            wood = mix(wood, vec3(dot(wood, vec3(0.333))) * vec3(1.02, 1.0, 0.96), grey);
            // End grain: rings round a heart near the middle of the member, darker, radial checks.
            vec2 ep = vec2(u, v) * 1.0;
            float ring = sin((length(fract(ep * 1.6) - 0.5) * 2.0 + bldNoise(ep * 9.0) * 0.08) * 120.0) * 0.5 + 0.5;
            vec3 endC = bldBase * (0.72 + 0.12 * ring);
            // (ZOO-GRAPHICS pass 2: end checks, splits running out from the heart, dark and open.)
            vec2 eq = fract(ep * 1.6) - 0.5;
            float eang = atan(eq.y, eq.x);
            float echeck = (1.0 - smoothstep(0.0, 0.09, abs(sin(eang * 1.5 + bldHash(floor(ep * 1.6)) * 6.0 + bldNoise(ep * 25.0) * 0.8)))) * smoothstep(0.02, 0.12, length(eq)) * coarseFade;
            endC *= 1.0 - 0.65 * echeck;
            bldOut = mix(wood, endC, endFace);
            bldRelief = mix((fibre - 0.5) * 0.0006 - late * 0.0004 - check * 0.003 - knot * 0.0015, ring * 0.0005, endFace) * fineFade - split * 0.004 * coarseFade * near * (1.0 - endFace);
            bldRough = 0.86;
        } else {
            // Bark: furrows along the grain with finer ones in them, cracks across, lichen flecks; worn smooth on a
            // climbed upper face.
            float furrows = bldNoise(vec2(u * 1.7, v * 26.0));
            float fine = bldNoise(vec2(u * 6.0, v * 85.0));
            float cracks = smoothstep(0.8, 0.94, bldNoise(vec2(u * 8.0, v * 14.0)));
            float bark = furrows * 0.65 + fine * 0.35 - cracks * 0.55;
            vec3 barkC = bldBase * (0.62 + 0.75 * clamp(bark, 0.0, 1.0));
            float lichen = smoothstep(0.8, 0.92, bldNoise(vec2(u * 9.0, v * 30.0) + 5.0)) * smoothstep(0.4, 0.7, bldNoise(vec2(u * 0.6, v * 2.0)));
            barkC = mix(barkC, vec3(0.45, 0.48, 0.38), lichen * 0.5);
            float ring = sin(bldNoise(vec2(u, v) * 7.0) * 30.0) * 0.5 + 0.5;
            bldOut = mix(mix(bldBase, barkC, coarseFade), bldBase * vec3(1.25, 1.15, 0.95) * (0.8 + 0.15 * ring), endFace);
            bldRelief = mix(bark * 0.006, ring * 0.001, endFace) * near;
            bldRough = 0.95;
        }
    } else if (bldKind > 12.5 && bldKind < 13.5) {
        // Cast concrete (ZOO-GRAPHICS pass 2: "real concrete"): on a wall, cast against boards: 15 cm boards, each its own
        // shade and a hair proud or shy of the next, the timber's grain printed in it, a fine bleed line where two boards
        // met; pours 2.4 m long with a joint between, a shade each; tie holes plugged dark every 0.6 m on every third
        // board, a rust run under some; chips where the arris or a knock spalled the skin off to the aggregate; lime and
        // dirt run down it. Level faces (copings, kerbs): a trowelled mottle with pores, bleached.
        float mott = bldFbm(fp * 0.9);
        float pore = step(0.965, bldHash(floor(fp * 220.0))) * fineFade;
        vec3 c = bldBase * ((bldWall ? 0.92 : 0.86) + (bldWall ? 0.1 : 0.2) * mott) * (1.0 - 0.3 * pore);
        float relief = (mott - 0.5) * 0.002 - pore * 0.0012;
        if (bldWall) {
            float pour = floor(bldH / 2.4 + 0.5);
            float jx = abs(fract(bldH / 2.4 + 0.5) - 0.5) * 2.4;
            float joint = (1.0 - smoothstep(0.003, 0.011, jx)) * coarseFade;
            float bq = bldW.y / 0.15;
            float board = floor(bq);
            float bf = fract(bq);
            float bid = bldHash(vec2(board, pour * 3.1 + floor(bldH / 0.9)));
            float bleed = (1.0 - smoothstep(0.0, 0.035, min(bf, 1.0 - bf))) * coarseFade;
            float grainB = bldNoise(vec2(bldH * 2.5 + bid * 9.0, bldW.y * 70.0 + bldNoise(vec2(bldH * 0.7, board)) * 6.0));
            float knotB = step(0.975, bldHash(floor(vec2(bldH * 3.0, board)) + 2.3)) * (1.0 - smoothstep(0.02, 0.05, length(vec2(fract(bldH * 3.0) - 0.5, (bf - 0.5) * 0.5))));
            vec2 tg = (fract(vec2(bldH / 0.6, bldW.y / 0.45) + 0.5) - 0.5) * vec2(0.6, 0.45);
            float tie = (1.0 - smoothstep(0.011, 0.016, length(tg))) * fineFade;
            // (A rust run under one tie hole in three.)
            float runs = step(0.66, bldHash(floor(vec2(bldH / 0.6, bldW.y / 0.45) + 0.5) + 7.7));
            float rust = runs * (1.0 - smoothstep(0.003, 0.009, abs(tg.x + 0.002 * sin(tg.y * 60.0)))) * step(tg.y, -0.01) * (1.0 - smoothstep(0.03, 0.2, -tg.y)) * coarseFade;
            vec3 chipC = bldCells(fp * vec2(4.0, 5.0));
            float chip = (1.0 - smoothstep(0.2, 0.34, chipC.x)) * step(0.955, chipC.z) * coarseFade;
            float agg = bldHash(floor(fp * 160.0));
            float streak = smoothstep(0.55, 0.95, bldNoise(vec2(bldH * 3.2, bldW.y * 0.25))) * 0.14;
            float lime = smoothstep(0.7, 0.95, bldNoise(vec2(bldH * 1.3 + 5.0, bldW.y * 0.4))) * 0.12;
            c *= (0.93 + 0.1 * bldHash(vec2(pour, 1.3))) * (0.92 + 0.14 * bid) * mix(1.0, 0.92 + 0.14 * grainB, coarseFade);
            c *= (1.0 - 0.3 * joint) * (1.0 - 0.2 * bleed) * (1.0 - 0.12 * knotB * coarseFade);
            c = mix(c, vec3(0.12, 0.11, 0.1), tie * 0.75);
            c = mix(c, vec3(0.42, 0.24, 0.12), rust * 0.55);
            c = mix(c, bldBase * (0.78 + 0.5 * agg), chip * 0.8);
            c = c * (1.0 - streak) + lime * vec3(0.9, 0.9, 0.86) * 0.3;
            relief += (bid - 0.5) * 0.0012 * coarseFade + grainB * 0.0006 * fineFade - bleed * 0.0008 - joint * 0.004 - tie * 0.006 - chip * (0.004 + 0.002 * agg) + knotB * 0.0006;
        }
        // A bleached, rougher top (copings weather paler).
        c = mix(c, c * 1.06 + 0.015, smoothstep(0.6, 0.95, bldN.y) * 0.6);
        bldOut = c;
        bldRelief = relief * near;
        bldRough = 0.92;
    } else if (bldKind > 13.5 && bldKind < 14.5) {
        // Dry stone (coursed rubble): courses a hand high, wavering, each stone its own length, shade and bevelled
        // edge; thin dark gaps between, pinned here and there with a sliver.
        float rowH = bldWall ? 0.14 : 0.3;
        float rowJ = fp.y / rowH + (bldNoise(vec2(fp.x * 1.4, 0.3)) - 0.5) * 0.5;
        float row = floor(rowJ);
        float fy = fract(rowJ);
        float len = (bldWall ? 0.2 : 0.25) + 0.32 * bldHash(vec2(row, 2.0));
        float sx = fp.x / len + bldHash(vec2(row, 5.0)) * 7.0 + (bldNoise(vec2(fp.y * 6.0, row)) - 0.5) * 0.25;
        float si = floor(sx);
        float fx = fract(sx);
        float id = bldHash(vec2(si, row) + 0.7);
        // (Metres to the stone's edge, its corners rounded.)
        vec2 e2 = vec2(min(fx, 1.0 - fx) * len, min(fy, 1.0 - fy) * rowH);
        float e = min(e2.x, e2.y) - 0.012 * (1.0 - smoothstep(0.0, 0.03, max(e2.x, e2.y) - min(e2.x, e2.y)));
        float gap = 1.0 - smoothstep(0.003, 0.009 + 0.008 * id, e);
        float bevel = smoothstep(0.0, 0.035, e);
        float grain = bldNoise(fp * 16.0) * 0.6 + bldNoise(fp * 47.0) * 0.4;
        vec3 stone = bldBase * (0.7 + 0.5 * id) * mix(1.0, 0.86 + 0.24 * grain, fineFade) * (0.85 + 0.15 * bevel);
        stone = mix(stone, stone * vec3(1.08, 1.0, 0.86), step(0.72, bldHash(vec2(id * 91.0, 3.0))) * 0.7);
        stone = mix(stone, stone * vec3(0.86, 0.92, 1.0), step(0.8, bldHash(vec2(id * 37.0, 9.0))) * 0.6);
        float lichen = smoothstep(0.68, 0.84, bldFbm(fp * 3.0 + id * 9.0)) * smoothstep(0.0, 0.6, bldN.y + 0.5);
        stone = mix(stone, mix(vec3(0.62, 0.64, 0.5), vec3(0.72, 0.6, 0.32), step(0.6, id)), lichen * 0.4);
        bldOut = mix(bldBase, mix(stone, bldBase * 0.28, gap * 0.85), coarseFade);
        bldRelief = (bevel * 0.014 + (id - 0.5) * 0.004 + grain * 0.0015) * near;
        bldRough = 0.9;
    } else if (bldKind > 31.5 && bldKind < 32.5) {
        // Painted steel: satin paint, a faint orange peel, scratches and chips to grey primer, rust at the foot.
        float peel = bldNoise(fp * 30.0);
        vec2 sq = vec2(dot(fp, vec2(0.8, 0.6)), dot(fp, vec2(-0.6, 0.8)));
        float scratch = smoothstep(0.965, 0.995, bldNoise(vec2(sq.x * 2.0, sq.y * 120.0))) * fineFade;
        float chip = smoothstep(0.82, 0.9, bldFbm(fp * 11.0)) * coarseFade;
        vec3 c = bldBase * (0.95 + 0.08 * peel);
        c = mix(c, vec3(0.42, 0.42, 0.4), chip * 0.8);
        c = mix(c, c * 1.5 + 0.05, scratch * 0.5);
        bldOut = c;
        bldRelief = (-chip * 0.0004 + peel * 0.0002) * near;
        bldRough = mix(0.42, 0.8, chip);
    } else if (bldKind > 32.5 && bldKind < 33.5) {
        // Rockwork (sculpted concrete rock): beds a hand to a foot thick, joints across them, darker in the cracks.
        float bed = bldW.y * 3.1 + bldNoise(fp * 0.6) * 1.6;
        float layer = fract(bed);
        float step_ = smoothstep(0.0, 0.18, layer) * (1.0 - smoothstep(0.82, 1.0, layer));
        vec3 cell = bldCells(fp * vec2(1.1, 1.6) + floor(bed) * 3.7);
        float crack = 1.0 - smoothstep(0.02, 0.12, cell.y);
        float grain = bldFbm(fp * 6.0);
        vec3 c = bldBase * (0.78 + 0.32 * bldHash(vec2(floor(bed), 7.0))) * (0.82 + 0.3 * grain);
        c *= 1.0 - 0.45 * crack * coarseFade - 0.2 * (1.0 - step_) * coarseFade;
        float lichen = smoothstep(0.7, 0.85, bldFbm(fp * 2.5 + 11.0)) * smoothstep(0.1, 0.7, bldN.y + 0.4);
        c = mix(c, vec3(0.5, 0.52, 0.42), lichen * 0.4);
        bldOut = c;
        bldRelief = (step_ * 0.03 - crack * 0.02 + grain * 0.012) * near;
        bldRough = 0.9;
    } else if (bldKind > 33.5 && bldKind < 34.5) {
        // Corrugated sheet: the corrugation runs down the slope, 76 mm pitch; laps every 0.9 m; rust running down.
        vec3 down_ = normalize(vec3(0.0, -1.0, 0.0) - bldN * -bldN.y + vec3(1e-4, 0.0, 0.0));
        vec3 across = normalize(cross(bldN, down_));
        float x = dot(bldW, across);
        float y = dot(bldW, down_);
        float wave = sin(x * 82.7);
        float lap = 1.0 - smoothstep(0.004, 0.02, abs(fract(x / 0.9) - 0.5) * 0.9 - 0.43);
        float rust = smoothstep(0.55, 0.9, bldNoise(vec2(x * 4.0, y * 0.5))) * smoothstep(0.3, 0.8, bldNoise(vec2(x * 0.7, y * 0.7) + 3.0));
        vec3 c = bldBase * (0.9 + 0.1 * wave * coarseFade);
        c = mix(c, vec3(0.42, 0.22, 0.1), rust * 0.6);
        bldOut = c;
        bldRelief = wave * 0.006 * coarseFade * near + lap * 0.003;
        bldRough = mix(0.45, 0.85, rust);
        bldMetal = 0.25 * (1.0 - rust);
    } else if (bldKind > 34.5 && bldKind < 35.5) {
        // Straw: stalks lying every way in the bale's layers, pale tips, darker hollows.
        float s1 = bldNoise(vec2(dot(fp, vec2(0.9, 0.44)) * 9.0, dot(fp, vec2(-0.44, 0.9)) * 140.0));
        float s2 = bldNoise(vec2(dot(fp, vec2(0.3, -0.95)) * 9.0, dot(fp, vec2(0.95, 0.3)) * 140.0) + 7.0);
        float stalk = max(s1, s2);
        float hollow = smoothstep(0.55, 0.85, bldFbm(fp * 5.0));
        vec3 c = bldBase * (0.78 + 0.38 * stalk * fineFade + 0.12 * (1.0 - fineFade)) * (1.0 - 0.3 * hollow);
        bldOut = c;
        bldRelief = (stalk * 0.004 - hollow * 0.01) * near;
        bldRough = 0.95;
    } else if (bldKind > 35.5 && bldKind < 36.5) {
        // Loose ground (ZOO-GRAPHICS milestone 5: a hall's floor and its patches, which blend into it by colour): what it
        // is made of follows its colour, so a patch fading into the floor changes material as it goes. Green: a sward,
        // blades lying every way in clumps, bare soil between. Pale: sand, grains, wind ripples and pebbles. Otherwise
        // soil under leaf litter, crumbs between the leaves.
        // (Its own pixel size: level faces have no wall height to measure by.)
        float gPx = length(fwidth(bldW.xz));
        float gFine = (1.0 - smoothstep(0.002, 0.008, gPx)) * near;
        float gMid = 1.0 - smoothstep(0.01, 0.04, gPx);
        vec2 gp = bldW.xz;
        float lum = dot(bldBase, vec3(0.3, 0.59, 0.11));
        float green = smoothstep(0.005, 0.04, bldBase.g - bldBase.r * 1.02);
        float sand = (1.0 - green) * smoothstep(0.16, 0.28, lum);
        float soil = (1.0 - green) * (1.0 - sand);
        float mott = bldFbm(gp * 0.8);
        vec3 c = bldBase * (0.86 + 0.28 * mott);
        float relief = (mott - 0.5) * 0.01;
        // (Each material only where it has a share: a pixel is nearly always one of them.)
        vec3 grass = vec3(0.0);
        vec3 sandC = vec3(0.0);
        vec3 soilC = vec3(0.0);
        if (green > 0.001) {
            // A sward: blades lying along a direction that turns slowly over the ground, clumps darker and lighter, bare soil
            // showing through here and there.
            float ang = bldNoise(gp * 0.45) * 6.2832;
            vec2 bd = vec2(cos(ang), sin(ang));
            float blade = bldNoise(vec2(dot(gp, bd) * 9.0, dot(gp, vec2(-bd.y, bd.x)) * 120.0));
            float clump = bldFbm(gp * 2.3 + 2.0);
            float bare = smoothstep(0.64, 0.82, bldFbm(gp * 1.7 + 4.0));
            grass = bldBase * (0.78 + 0.4 * blade * gFine + 0.2 * (1.0 - gFine)) * (0.8 + 0.4 * clump);
            grass = mix(grass, bldBase * vec3(1.15, 0.82, 0.62), bare * 0.55);
            relief += green * (blade * 0.004 * gFine + clump * 0.006 - bare * 0.004);
        }
        if (sand > 0.001) {
            // Sand: grains, wind ripples, a few pebbles.
            float grainS = bldHash(floor(gp * 140.0));
            float ripple = sin(dot(gp, vec2(0.8, 0.6)) * 11.0 + bldNoise(gp * 0.9) * 5.0);
            vec3 peb = bldCells(gp * 6.0);
            float pebble = (1.0 - smoothstep(0.08, 0.13, peb.x)) * step(0.92, peb.z) * gMid;
            sandC = c * (0.94 + 0.12 * grainS * gFine + 0.04 * ripple * gMid);
            sandC = mix(sandC, bldBase * mix(0.6, 1.1, bldHash(peb.xy + peb.z)), pebble);
            relief += sand * (ripple * 0.002 * gMid + pebble * 0.004);
        }
        if (soil > 0.001) {
            // Soil under leaf litter: where the litter lies, leaves scattered in two loose layers (each an oval at its own
            // turn, the layers turned slowly over the ground), their hues a little off the floor's own (a dark floor has dark
            // leaves), a thin shadow on the soil beside each.
            float lang = bldNoise(gp * 0.6 + 2.0) * 6.2832;
            mat2 lrot = mat2(cos(lang), sin(lang), -sin(lang), cos(lang));
            vec2 lp = lrot * gp * 10.0;
            vec3 l1 = bldCells(lp * vec2(1.0, 1.7));
            vec3 l2 = bldCells(lp * vec2(1.7, 1.0) * 0.8 + 7.3);
            float litter = smoothstep(0.4, 0.6, bldFbm(gp * 0.9 + 6.0)) * gMid;
            float leaf1 = (1.0 - smoothstep(0.24, 0.3, l1.x)) * step(0.45, l1.z);
            float leaf2 = (1.0 - smoothstep(0.22, 0.28, l2.x)) * step(0.55, l2.z) * (1.0 - leaf1);
            float shade = (1.0 - smoothstep(0.3, 0.4, l1.x)) * step(0.45, l1.z) * (1.0 - leaf1);
            float pick = bldHash(vec2(leaf1 > 0.5 ? l1.z : l2.z, 3.0));
            vec3 hue = pick < 0.45 ? vec3(1.18, 1.0, 0.78) : pick < 0.75 ? vec3(1.05, 1.02, 0.9) : pick < 0.92 ? vec3(0.8, 0.74, 0.68) : vec3(1.3, 1.12, 0.72);
            vec3 leafC = bldBase * hue * (0.9 + 0.2 * pick);
            float leaf = (leaf1 + leaf2) * litter;
            float crumb = bldHash(floor(gp * 90.0));
            soilC = c * (0.88 + 0.2 * crumb * gFine);
            soilC *= 1.0 - 0.25 * shade * litter;
            soilC = mix(soilC, leafC, leaf);
            relief += soil * leaf * 0.002;
            bldRough = mix(0.95, 0.88, leaf * soil);
        }
        bldOut = grass * green + sandC * sand + soilC * soil;
        bldRelief = relief * near;
        if (bldRough < 0.0) bldRough = 0.95;
    } else if (bldKind > 36.5 && bldKind < 39.5) {
        // ZOO-GRAPHICS milestone 8, the desert plants (\`desert-plants.ts\`). The skin: waxy, a faint bloom mottling it,
        // a fine stipple, a corky scar here and there. (The pixel's size from the world position: stems are round.)
        float cPx = length(fwidth(bldW));
        float cFine = (1.0 - smoothstep(0.002, 0.008, cPx)) * near;
        float cMid = 1.0 - smoothstep(0.008, 0.03, cPx);
        float bloom = bldNoise3(bldW * 5.0);
        float stipple = bldNoise3(bldW * 60.0);
        float scar = smoothstep(0.8, 0.9, bldNoise3(bldW * 2.7 + 5.0)) * cMid;
        vec3 c = bldBase * (0.9 + 0.2 * bloom) * mix(1.0, 0.93 + 0.14 * stipple, cFine);
        c = mix(c, bldBase * vec3(1.3, 1.08, 0.76) * 0.9, scar * 0.45);
        float relief = bloom * 0.0015 + stipple * 0.0004 * cFine - scar * 0.001;
        float rough = mix(0.5, 0.85, scar);
        if (bldKind > 37.5 && bldKind < 38.5) {
            // Areoles along a crest: a felted cushion every 3.5 cm (along the stem: up, or along a level stretch's run),
            // pale on a green crest; a dark pair of spine bases on a horny (brown) one, as a euphorbia's.
            float t = bldW.y + 0.3 * (bldW.x * 0.8 + bldW.z * 0.6);
            float k = fract(t / 0.035 + bldNoise(vec2(bldW.x, bldW.z) * 3.0) * 0.5);
            float lum = dot(bldBase, vec3(0.3, 0.59, 0.11));
            bool horny = bldBase.r > bldBase.g * 0.9;
            float felt = (1.0 - smoothstep(0.12, 0.2, abs(k - 0.5))) * cMid;
            vec3 feltC = horny ? bldBase * 0.35 : mix(bldBase, vec3(lum * 1.4 + 0.18) * vec3(1.0, 0.97, 0.88), 0.75);
            c = mix(c, feltC, felt * 0.9);
            relief += felt * 0.0025 * near;
            rough = mix(rough, 0.95, felt);
        } else if (bldKind > 38.5) {
            // A pad's areoles: on a diagonal lattice 3 cm apart, each a brown felt dot in a halo of yellow glochids.
            vec3 g = vec3(0.0, 1.0, 0.0) - bldN * bldN.y;
            vec3 gd = length(g) > 0.2 ? normalize(g) : normalize(cross(bldN, vec3(1.0, 0.0, 0.0)));
            vec3 cd = cross(bldN, gd);
            vec2 q = vec2(dot(bldW, gd), dot(bldW, cd)) / 0.03;
            q = vec2(q.x + q.y, q.x - q.y) * 0.7071;
            vec3 cell = bldCells(q);
            float dotA = (1.0 - smoothstep(0.1, 0.16, cell.x)) * cMid;
            float halo = (1.0 - smoothstep(0.16, 0.27, cell.x)) * (1.0 - dotA) * cFine;
            c = mix(c, vec3(0.62, 0.56, 0.36) * (0.8 + 0.4 * bldBase.g), halo * 0.5);
            c = mix(c, vec3(0.36, 0.3, 0.22), dotA * 0.85);
            relief += dotA * 0.002 * near;
        }
        bldOut = c;
        bldRelief = relief * near;
        bldRough = rough;
    } else if (bldKind > 40.5 && bldKind < 42.5) {
        // Laid rope (ZOO-GRAPHICS pass 2): three strands, each turning once round the rope every lay length, a dark groove
        // between them, fibres along each strand, a fuzz of loose hairs. The rope's axis: across the normal's turn (on a
        // tube the normal turns only round it), its sign fixed one way so the strands run on along a bent rope.
        vec3 dnx = dFdx(bldN);
        vec3 dny = dFdy(bldN);
        vec3 dn = dot(dnx, dnx) > dot(dny, dny) ? dnx : dny;
        vec3 ax = cross(bldN, dn);
        float al = length(ax);
        ax = al > 1e-6 ? ax / al : vec3(0.0, 1.0, 0.0);
        ax *= dot(ax, vec3(0.83, 0.47, 0.31)) < 0.0 ? -1.0 : 1.0;
        vec3 rr = abs(ax.y) > 0.9 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
        rr = normalize(rr - ax * dot(rr, ax));
        float th = atan(dot(bldN, cross(ax, rr)), dot(bldN, rr)) / 6.2832;
        float lay = bldKind < 41.5 ? 0.15 : 0.075;
        float u = dot(bldW, ax);
        float phase = (th - u / lay) * 3.0;
        float f = fract(phase);
        float strand = floor(phase);
        float rPx = length(fwidth(bldW));
        float rMid = 1.0 - smoothstep(lay * 0.06, lay * 0.2, rPx);
        float rFine = (1.0 - smoothstep(0.002, 0.007, rPx)) * near;
        float crown = sin(3.14159 * f);
        float groove = 1.0 - smoothstep(0.0, 0.22, crown);
        float fibre = bldNoise(vec2(f * 9.0 + strand * 3.7, (u + th * lay) * 140.0));
        float fuzz = step(0.9, bldNoise(vec2(u * 90.0, th * 60.0)));
        vec3 c = bldBase * mix(1.0, (0.7 + 0.42 * crown) * (1.0 - 0.45 * groove), rMid);
        c *= mix(1.0, 0.86 + 0.26 * fibre, rFine);
        c = mix(c, bldBase * 1.25 + 0.03, fuzz * rFine * 0.35);
        // Grime where hands and feet hold it: darker on its upper side.
        c *= 1.0 - 0.12 * smoothstep(0.2, 0.9, bldN.y) * bldNoise(vec2(u * 2.0, 3.0));
        bldOut = c;
        bldRelief = (crown * 0.004 * rMid + fibre * 0.0005 * rFine) * near;
        bldRough = 0.96;
    } else if (bldKind > 42.5 && bldKind < 43.5) {
        // Fire hose: a woven jacket (a fine twill across the strip), worn smooth and paler on what stands proud, a
        // rubbery sheen where the weave is worn through, scuffs and dirt.
        float hPx = length(fwidth(bldW));
        float hFine = (1.0 - smoothstep(0.0015, 0.006, hPx)) * near;
        vec3 hp = bldW * 160.0;
        float twill = abs(fract((hp.x + hp.y + hp.z) * 0.5 + 0.25 * sin((hp.x - hp.z) * 0.5)) - 0.5) * 2.0;
        float wear = smoothstep(0.55, 0.85, bldNoise3(bldW * 6.0));
        float dirt = smoothstep(0.5, 0.9, bldNoise3(bldW * 2.3 + 4.0));
        vec3 c = bldBase * mix(1.0, 0.85 + 0.25 * twill, hFine);
        c = mix(c, bldBase * 1.18 + 0.04, wear * 0.45);
        c = mix(c, c * vec3(0.62, 0.55, 0.48), dirt * 0.35);
        bldOut = c;
        bldRelief = (twill * 0.0004 * hFine - dirt * 0.0005) * near;
        bldRough = mix(0.78, 0.55, wear);
    } else if (bldKind > 43.5 && bldKind < 44.5) {
        // Mortared random rubble (ZOO-GRAPHICS pass 2): courses of 1–5 units of 5.5 cm (a course ends where a unit's hash
        // says so), stones along a course of 1–7 units of 6 cm (the short ones snecks), the joints wandering a little.
        vec2 mp = bldWall ? vec2(bldH, bldW.y) : bldW.xz;
        mp += vec2(bldNoise(vec2(mp.y * 6.0, 1.3)) - 0.5, bldNoise(vec2(mp.x * 4.0, 4.1)) - 0.5) * vec2(0.03, 0.02) + vec2(bldNoise(mp * 19.0) - 0.5, bldNoise(mp * 17.0 + 3.0) - 0.5) * 0.008;
        float yu = mp.y / 0.075;
        float yk = floor(yu);
        // (A course starts at a unit whose hash says so, and at every third unit at the latest: the search always ends.)
        float c0 = yk - 2.0;
        for (int i = 0; i < 2; i++) { float k = yk - float(i); if (bldHash(vec2(k, 3.7)) > 0.6 || mod(k, 3.0) < 0.5) { c0 = k; break; } }
        float c1 = yk + 1.0;
        for (int i = 1; i <= 3; i++) { float k = yk + float(i); c1 = k; if (bldHash(vec2(k, 3.7)) > 0.6 || mod(k, 3.0) < 0.5) break; }
        float xu = mp.x / 0.1 + bldHash(vec2(c0, 8.1)) * 13.0;
        float xk = floor(xu);
        float s0 = xk - 3.0;
        for (int i = 0; i < 3; i++) { float k = xk - float(i); if (bldHash(vec2(k, c0 + 0.5)) > 0.55 || mod(k, 4.0) < 0.5) { s0 = k; break; } }
        float s1 = xk + 1.0;
        for (int i = 1; i <= 4; i++) { float k = xk + float(i); s1 = k; if (bldHash(vec2(k, c0 + 0.5)) > 0.55 || mod(k, 4.0) < 0.5) break; }
        // (Metres to the stone's nearest edge, its corners well rounded: field stone, not sawn.)
        float ex = min(xu - s0, s1 - xu) * 0.1;
        float ey = min(yu - c0, c1 - yu) * 0.075;
        float rc = 0.022;
        float e = ex < rc && ey < rc ? rc - length(vec2(rc - ex, rc - ey)) : min(ex, ey);
        float id = bldHash(vec2(s0, c0) + 0.37);
        float mortar = 1.0 - smoothstep(0.004, 0.009 + 0.004 * id, e);
        // Rock-faced: a tilt of its own, a rough grain, the arris rolled in its last centimetre or so.
        vec2 tilt = vec2(bldHash(vec2(id, 1.0)) - 0.5, bldHash(vec2(id, 2.0)) - 0.5);
        vec2 local = vec2(xu - (s0 + s1) * 0.5, yu - (c0 + c1) * 0.5) * vec2(0.1, 0.075);
        float grain = bldNoise(mp * 23.0 + id * 17.0) * 0.6 + bldNoise(mp * 71.0) * 0.4;
        float roll = smoothstep(0.0, 0.012, e);
        float pitch = bldNoise(mp * 9.0 + id * 31.0);
        // Stones of three kinds: buff sandstone, grey limestone, a brown ironstone now and then.
        float pick = bldHash(vec2(id, 5.0));
        vec3 kindC = pick < 0.5 ? vec3(1.05, 1.0, 0.88) : pick < 0.85 ? vec3(0.92, 0.94, 0.95) : vec3(1.0, 0.82, 0.66);
        vec3 stone = bldBase * kindC * (0.74 + 0.42 * id) * mix(1.0, 0.86 + 0.26 * grain, coarseFade);
        // Lime mortar: paler than the stones, gritty, darker for dirt low down and in the shade.
        vec3 mortC = mix(vec3(dot(bldBase, vec3(0.333))) * vec3(1.06, 1.03, 0.95), bldBase, 0.35) * (0.93 + 0.1 * bldHash(floor(mp * 300.0)));
        float shadeSide = smoothstep(-0.2, 0.6, -bldN.z * 0.7 - bldN.x * 0.3 + 0.3);
        float topEdge = bldWall ? (1.0 - smoothstep(0.0, 0.02, (c1 - yu) * 0.075)) * (1.0 - mortar) : 0.0;
        float mossPatch = smoothstep(0.45, 0.75, bldFbm(mp * 3.2 + 9.0));
        float moss = shadeSide * mossPatch * clamp(mortar * 0.9 + topEdge * 0.8, 0.0, 1.0);
        float lichen = smoothstep(0.72, 0.86, bldFbm(mp * 4.0 + id * 9.0)) * (1.0 - shadeSide * 0.6) * (1.0 - mortar);
        stone = mix(stone, mix(vec3(0.64, 0.66, 0.54), vec3(0.74, 0.64, 0.36), step(0.6, id)), lichen * 0.35);
        vec3 c = mix(stone, mortC, mortar * coarseFade);
        c = mix(c, vec3(0.22, 0.28, 0.12), moss * 0.6 * coarseFade);
        // Rain run-off: faint darker streaks down the face.
        c *= 1.0 - 0.1 * smoothstep(0.6, 0.95, bldNoise(vec2(mp.x * 2.6, mp.y * 0.3)));
        bldOut = mix(bldBase * 0.92, c, 1.0 - smoothstep(0.03, 0.09, bldPx));
        bldRelief = (dot(local, tilt) * 0.05 * roll + roll * 0.002 + pitch * 0.004 * roll + grain * 0.0016 * roll - mortar * 0.002 + moss * 0.001) * near;
        bldRough = mix(0.88, 0.95, mortar);
    } else if (bldKind > 44.5 && bldKind < 45.5) {
        // Dressed stone (a coping): fine tooling lines across it, a stipple, lichen rosettes on top, the underside darker.
        vec2 dp = bldWall ? vec2(bldH, bldW.y) : bldW.xz;
        float tool = sin((dp.x * 0.7 + dp.y * 0.7) * 520.0) * 0.5 + 0.5;
        float stip = bldNoise(dp * 90.0);
        float mott = bldFbm(dp * 2.0);
        vec3 c = bldBase * (0.88 + 0.18 * mott) * mix(1.0, 0.93 + 0.08 * tool + 0.06 * stip, fineFade);
        float lich = smoothstep(0.74, 0.86, bldFbm(dp * 5.0 + 3.0)) * smoothstep(0.3, 0.9, bldN.y);
        c = mix(c, vec3(0.7, 0.7, 0.58), lich * 0.45);
        c *= 1.0 - 0.25 * smoothstep(-0.2, -0.8, bldN.y);
        bldOut = c;
        bldRelief = (tool * 0.0003 * fineFade + stip * 0.0004 * fineFade + lich * 0.0006 + mott * 0.001) * near;
        bldRough = 0.9;
    } else if (bldKind > 39.5 && bldKind < 40.5) {
        // Glazed tiles (ZOO-GRAPHICS milestone 8, the aquarium hall): 15 cm squares, each a touch its own shade, a glossy
        // glaze with a faint wave in it, pale grout lines sunk between them.
        vec2 tp = fp / 0.15;
        vec2 tf = fract(tp);
        vec2 tid = floor(tp);
        float gx = min(tf.x, 1.0 - tf.x);
        float gy = min(tf.y, 1.0 - tf.y);
        float grout = 1.0 - smoothstep(0.025, 0.05, min(gx, gy));
        float tint = bldHash(tid + 3.3);
        float wave = bldNoise(tp * 3.0 + tid * 7.1);
        vec3 tile = bldBase * (0.9 + 0.18 * tint) * (0.97 + 0.06 * wave);
        // (The grout a lighter shade of the tile's own colour, not white: a pale grid read as a swimming pool from the path.)
        bldOut = mix(bldBase, mix(tile, bldBase * 1.45 + 0.07, grout * 0.6), 1.0 - smoothstep(0.012, 0.04, bldPx));
        bldRelief = (-grout * 0.0025 + wave * 0.0003) * coarseFade * near;
        bldRough = mix(0.16, 0.85, grout);
    }
}
`;

/**
 * At a wall's foot (reads \`bldAbove\`, under 0.9 m: any kind that stands on the ground: masonry, concrete, timber, steel, rockwork): dirt splashed up
 * from the ground, darker and browner low down; green algae in a damp band on the faces that see least sun.
 */
export const DETAIL_FOOT = `
{
    float above = bldAbove;
    if (bldWall) {
        float wob = bldNoise(vec2(bldH * 2.3, 1.7)) * 0.18 + bldNoise(vec2(bldH * 9.0, 4.2)) * 0.06;
        float splash = 1.0 - smoothstep(0.0, 0.3 + wob, above);
        float grime = 1.0 - smoothstep(0.0, 0.75 + wob, above);
        float speck = step(0.62, bldNoise(vec2(bldH, bldW.y) * 34.0)) * (1.0 - smoothstep(0.1, 0.45 + wob, above));
        bldOut *= 1.0 - 0.14 * grime;
        bldOut = mix(bldOut, bldOut * vec3(0.55, 0.47, 0.37), clamp(splash * splash * 0.85 + speck * 0.3, 0.0, 0.85));
        float damp = (1.0 - smoothstep(0.05, 0.45 + wob * 2.0, above)) * smoothstep(-0.2, 0.6, -bldN.z * 0.7 - bldN.x * 0.3 + 0.3);
        bldOut = mix(bldOut, bldOut * vec3(0.55, 0.68, 0.42), damp * 0.35);
    }
}
`;

/** Before `lights_fragment_begin`: the relief as a bump on the shading normal (three's surface-gradient method). */
export const DETAIL_RELIEF = `
if (bldDetailOn > 0.5) {
    vec3 bdx = dFdx(-vViewPosition);
    vec3 bdy = dFdy(-vViewPosition);
    vec3 r1 = cross(bdy, normal);
    vec3 r2 = cross(normal, bdx);
    float det = dot(bdx, r1);
    vec3 grad = sign(det) * (dFdx(bldRelief) * r1 + dFdy(bldRelief) * r2);
    // (GPU-BLACK: zero screen derivatives leave the normal as it was: normalize(0) is a NaN, a black block on NVIDIA.)
    vec3 bldBent = abs(det) * normal - grad;
    normal = dot(bldBent, bldBent) > 0.0 ? normalize(bldBent) : normal;
}
`;
