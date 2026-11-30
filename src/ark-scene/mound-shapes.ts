/**
 * Termite mounds, made here in code (the mounds lane; the owner: "hyper realistic termite mounds"). No downloaded
 * models and no baked textures: like the island's rocks (`rock-shapes.ts`), every mound is built from a few numbers.
 *
 * A mound is a solid of fused parts (a cone, spires, turrets, buttresses, lobes; a slab for the magnetic kind), written
 * as a distance field and joined smoothly the way packed earth is built up, with vents and a burrow cut out of it. The
 * field is roughened by lumps of construction and small pits, then turned into triangles (surface nets). On that
 * surface the rain is run downhill: each point passes its water to the points below it, and where the water gathers
 * the surface is cut into rills that join as they fall, as on a real mound. Colour is per vertex: the soil's tone,
 * paler and dustier up the spires, darker and damp at the foot, darker in the rills and the crevices (how closed in a
 * point is, measured on the field), near black down a vent or a burrow, straw and green where an old mound has
 * grassed over. Round its foot lies the outwash: a thin apron of washed soil that dips under the ground at its rim,
 * with clods and a few tufts of dry grass.
 *
 * Three levels of detail from the same field: close (rills as real relief), mid, and a far hull of about 150
 * triangles. The material (`props/mound-batch.ts`) adds the fine crust from the ground's own photo textures.
 *
 * The forms and their sizes are real ones, sourced in `mounds.ts` (MOUND_FORMS). Pure (no three.js, no DOM) and
 * deterministic: a mound is a function of its kind, variant and level.
 */

export type MoundKind = "cathedral" | "old" | "slumped" | "dome" | "blade";
/** 0 close (full relief), 1 mid, 2 far (a hull). */
export type MoundLevel = 0 | 1 | 2;

export type MoundMesh = {
    /** xyz per vertex (m, the mound's own frame: y up, the ground at y = 0, its foot's middle at the origin). */
    positions: Float32Array;
    normals: Float32Array;
    /** Linear rgb per vertex and, in alpha, how much of it is bare soil (1) or a plant or loose fleck (0). */
    colors: Float32Array;
    index: Uint32Array;
    bounds: {min: [number, number, number]; max: [number, number, number]};
    triangles: number;
};

/** A kind's own measures at the size it is modelled (m): what the footprints and the scale of an instance read. */
export type MoundMeasure = {
    /** The top of the mound above the ground. */
    height: number;
    /** The radius of its solid foot (what nothing stands inside). */
    foot: number;
    /** How many different mounds of the kind there are. */
    variants: number;
};

export const MOUND_MEASURES: Record<MoundKind, MoundMeasure> = {
    // A standing Macrotermes mound: 2.2 m with a foot 0.55 of its height each way (2.1 m tall on a 2.4 m base, Turner 2000).
    cathedral: {height: 2.2, foot: 1.21, variants: 3},
    old: {height: 2.0, foot: 1.1, variants: 2},
    // What is left of one: the same foot, under half the height.
    slumped: {height: 0.86, foot: 1.1, variants: 2},
    // Macrotermes gilvus, the largest class measured on Penang: 60 cm high, 120 cm across (Lee et al. 2012).
    dome: {height: 0.6, foot: 0.6, variants: 2},
    // Amitermes meridionalis at its largest: 4 m tall, 2.5 m long, 1 m thick.
    blade: {height: 4.0, foot: 1.25, variants: 2}
};

// MARK: - Noise (seeded, smooth, pure)

function hash3(x: number, y: number, z: number, seed: number): number {
    let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(z | 0, 2147483647) ^ Math.imul(seed | 0, 1274126177);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
}

/** Value noise in 3D, 0…1. */
function noise3(x: number, y: number, z: number, seed: number): number {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const zi = Math.floor(z);
    let fx = x - xi;
    let fy = y - yi;
    let fz = z - zi;
    fx = fx * fx * (3 - 2 * fx);
    fy = fy * fy * (3 - 2 * fy);
    fz = fz * fz * (3 - 2 * fz);
    const a = hash3(xi, yi, zi, seed);
    const b = hash3(xi + 1, yi, zi, seed);
    const c = hash3(xi, yi + 1, zi, seed);
    const d = hash3(xi + 1, yi + 1, zi, seed);
    const e = hash3(xi, yi, zi + 1, seed);
    const f = hash3(xi + 1, yi, zi + 1, seed);
    const g = hash3(xi, yi + 1, zi + 1, seed);
    const h = hash3(xi + 1, yi + 1, zi + 1, seed);
    const x00 = a + (b - a) * fx;
    const x10 = c + (d - c) * fx;
    const x01 = e + (f - e) * fx;
    const x11 = g + (h - g) * fx;
    const y0 = x00 + (x10 - x00) * fy;
    const y1 = x01 + (x11 - x01) * fy;
    return y0 + (y1 - y0) * fz;
}

function fbm3(x: number, y: number, z: number, seed: number, octaves: number): number {
    let sum = 0;
    let amp = 0.5;
    let f = 1;
    for (let o = 0; o < octaves; o++) {
        sum += amp * noise3(x * f, y * f, z * f, seed + o * 101);
        amp *= 0.5;
        f *= 2.03;
    }
    return sum / (1 - 0.5 ** octaves);
}

/** A seeded stream of 0…1 (mulberry32). */
function stream(seed: number): () => number {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const smoothstep = (a: number, b: number, v: number) => {
    const t = clamp((v - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
};

// MARK: - The field's parts

/** A rounded cone from a (radius ra) to b (radius rb): the part every spire, turret, buttress and lobe is. */
type Cone = {ax: number; ay: number; az: number; bx: number; by: number; bz: number; ra: number; rb: number; /** How softly it joins (m). */ k: number; l2: number; rr: number; a2: number; il2: number; cx: number; cy: number; cz: number; reach: number};

function cone(ax: number, ay: number, az: number, ra: number, bx: number, by: number, bz: number, rb: number, k: number): Cone {
    const dx = bx - ax;
    const dy = by - ay;
    const dz = bz - az;
    const l2 = Math.max(dx * dx + dy * dy + dz * dz, 1e-6);
    const rr = ra - rb;
    return {ax, ay, az, bx, by, bz, ra, rb, k, l2, rr, a2: l2 - rr * rr, il2: 1 / l2, cx: (ax + bx) / 2, cy: (ay + by) / 2, cz: (az + bz) / 2, reach: Math.sqrt(l2) / 2 + Math.max(ra, rb)};
}

/** The distance to a rounded cone (Quilez's exact form). */
function coneDistance(c: Cone, x: number, y: number, z: number): number {
    const pax = x - c.ax;
    const pay = y - c.ay;
    const paz = z - c.az;
    const bax = c.bx - c.ax;
    const bay = c.by - c.ay;
    const baz = c.bz - c.az;
    const yy = pax * bax + pay * bay + paz * baz;
    const zz = yy - c.l2;
    const qx = pax * c.l2 - bax * yy;
    const qy = pay * c.l2 - bay * yy;
    const qz = paz * c.l2 - baz * yy;
    const x2 = qx * qx + qy * qy + qz * qz;
    const y2 = yy * yy * c.l2;
    const z2 = zz * zz * c.l2;
    const k = Math.sign(c.rr) * c.rr * c.rr * x2;
    if (Math.sign(zz) * c.a2 * z2 > k) return Math.sqrt(x2 + z2) * c.il2 - c.rb;
    if (Math.sign(yy) * c.a2 * y2 < k) return Math.sqrt(x2 + y2) * c.il2 - c.ra;
    return (Math.sqrt(x2 * c.a2 * c.il2) + yy * c.rr) * c.il2 - c.ra;
}

/** The smooth join of two distances (a polynomial minimum, `k` m wide). */
function smin(a: number, b: number, k: number): number {
    const h = Math.max(k - Math.abs(a - b), 0) / k;
    return Math.min(a, b) - h * h * k * 0.25;
}

function smax(a: number, b: number, k: number): number {
    return -smin(-a, -b, k);
}

/** A hole into the mound: a vent's shaft or a burrow, darker the further down it. */
type Hole = {cone: Cone; /** Its mouth (where the dark starts) and its way in (unit). */ mx: number; my: number; mz: number; dx: number; dy: number; dz: number; /** How far in it is black (m). */ depth: number};

type Soil = {
    /** The packed earth of the walls (linear rgb). */
    wall: [number, number, number];
    /** Sun-dried and dusty: the upper spires. */
    dry: [number, number, number];
    /** Fresh, damp building (an active mound's newest work) or nothing. */
    fresh: [number, number, number] | null;
    /** Washed out at the foot: the apron's sediment. */
    wash: [number, number, number];
    /** How far an old mound has grassed over (0…1). */
    grassed: number;
    /** Grey crusts of lichen and algae on the weathered faces (0…1). */
    lichen: number;
};

type Shape = {
    kind: MoundKind;
    variant: number;
    seed: number;
    height: number;
    foot: number;
    /** The box the body is meshed in (m). */
    box: {x0: number; x1: number; z0: number; z1: number; y1: number};
    /** The solid, without its fine relief (m; negative inside). */
    field: (x: number, y: number, z: number) => number;
    holes: Hole[];
    /** Relief (m): lumps of building, the rounded nodules each load of earth leaves, small knobs, pits; and how deep the rain cuts. */
    lumps: number;
    lumpSize: number;
    nodules: number;
    knobs: number;
    pits: number;
    rills: number;
    /** Where the relief is held back (0…1 of it at a point): a thin crest stays whole. */
    calm?: (x: number, y: number, z: number) => number;
    /** How wide the outwash apron lies beyond the foot (m). */
    apron: number;
    soil: Soil;
    /** Tufts of dry grass: round the foot, and on the mound itself. */
    tuftsFoot: number;
    tuftsOn: number;
    clods: number;
};

const srgb = (hex: string): [number, number, number] => {
    const v = parseInt(hex.slice(1), 16);
    const lin = (c: number) => Math.pow(c / 255, 2.2);
    return [lin((v >> 16) & 255), lin((v >> 8) & 255), lin(v & 255)];
};

/** The soils (the instance's tint then turns them to the place's own earth: `props/mound-batch.ts`). */
const SOILS = {
    // Red-ochre savanna subsoil: the clay a Macrotermes mound is built of is richer than the topsoil round it.
    active: {wall: srgb("#a8704a"), dry: srgb("#c59a72"), fresh: srgb("#7d4a2c"), wash: srgb("#b08a66"), grassed: 0, lichen: 0.12},
    old: {wall: srgb("#9c7150"), dry: srgb("#bfa283"), fresh: null, wash: srgb("#a88c6c"), grassed: 0.25, lichen: 0.5},
    slumped: {wall: srgb("#8f6c4f"), dry: srgb("#b39a7c"), fresh: null, wash: srgb("#9c8466"), grassed: 0.75, lichen: 0.4},
    // Hard yellow-brown clay (Macrotermes gilvus, Southeast Asia).
    clay: {wall: srgb("#9a7446"), dry: srgb("#bd9c68"), fresh: srgb("#6f4d2c"), wash: srgb("#a68a5e"), grassed: 0.1, lichen: 0.15},
    // "Hard grey mound walls of cemented soil" (the magnetic termite's floodplain clay).
    grey: {wall: srgb("#8e867a"), dry: srgb("#b3ada1"), fresh: srgb("#5f574c"), wash: srgb("#9a9183"), grassed: 0.05, lichen: 0.45}
} satisfies Record<string, Soil>;

/** The parts joined, then the holes cut. */
function solid(cones: Cone[], holes: Hole[]): (x: number, y: number, z: number) => number {
    return (x, y, z) => {
        let d = 1e9;
        for (let i = 0; i < cones.length; i++) {
            const c = cones[i];
            // (Far from a part, its bound is enough: it cannot be the nearest.)
            const dx = x - c.cx;
            const dy = y - c.cy;
            const dz = z - c.cz;
            const far = Math.sqrt(dx * dx + dy * dy + dz * dz) - c.reach;
            if (far > d + c.k) continue;
            d = smin(d, coneDistance(c, x, y, z), c.k);
        }
        for (let i = 0; i < holes.length; i++) d = smax(d, -coneDistance(holes[i].cone, x, y, z), 0.05);
        return d;
    };
}

function hole(mx: number, my: number, mz: number, ex: number, ey: number, ez: number, r: number, depth: number): Hole {
    const l = Math.hypot(ex - mx, ey - my, ez - mz) || 1;
    return {cone: cone(mx, my, mz, r, ex, ey, ez, r * 0.8, 0.04), mx, my, mz, dx: (ex - mx) / l, dy: (ey - my) / l, dz: (ez - mz) / l, depth};
}

/**
 * A standing Macrotermes mound (the savanna's, 2.2 m as modelled): a broad cone with buttresses down its flanks, a main
 * spire and turrets fused to it.
 * - variant 0: one tall closed spire leaning toward the midday sun (M. michaelseni: a "cone-shaped base, topped by a thin
 *   inclined cylindrical spire that is about twice the height of the base", with a "tilt of approximately 19°", "at an
 *   angle equal to the local Sun's average zenith angle", Turner 2000 as Fagundes et al. 2020 give it; northward in
 *   Namibia, and the Ark's midday sun is in the south, +z);
 * - variant 1: a cathedral of turrets and ridges ("more complex with many ridges and thin walls", M. bellicosus in
 *   the savanna, Korb & Linsenmair 1998);
 * - variant 2: open chimneys at different heights ("multiple large ventilation shafts at different elevations", M.
 *   subhyalinus, Darlington 1984).
 * `worn` (0…1) rounds it off into an old mound: shorter turrets, softer buttresses.
 */
function standing(kind: "cathedral" | "old", variant: number): Shape {
    const old = kind === "old";
    const measure = MOUND_MEASURES[kind];
    const H = measure.height;
    const R = measure.foot;
    const seed = (old ? 7300 : 7100) + variant * 37;
    const random = stream(seed);
    const cones: Cone[] = [];
    const holes: Hole[] = [];
    // The cone: its foot below the ground, its shoulder under the spires.
    cones.push(cone(0, -0.3, 0, R * 0.96, 0, H * (!old && variant === 0 ? 0.36 : 0.42), 0, R * 0.4, 0.2));
    const lean = !old && variant === 0 ? Math.tan((19 * Math.PI) / 180) : 0;
    if (!old && variant === 0) {
        // The closed spire, a thick finger leaning to the sun, with two lesser knobs at its shoulder.
        const length = H * 0.66;
        cones.push(cone(0, H * 0.3, 0.0, R * 0.36, 0.03, H - 0.15, lean * length, 0.15, 0.26));
        cones.push(cone(-0.26, H * 0.28, -0.14, R * 0.25, -0.36, H * 0.64, -0.08, 0.13, 0.2));
        cones.push(cone(0.3, H * 0.26, -0.22, R * 0.22, 0.4, H * 0.5, -0.26, 0.12, 0.18));
    } else if (!old && variant === 1) {
        // The cathedral: a central spire and a ring of turrets, each its own height.
        cones.push(cone(0, H * 0.34, 0, R * 0.33, 0.04, H - 0.12, -0.03, 0.12, 0.22));
        const turrets = 5;
        for (let i = 0; i < turrets; i++) {
            const a = (i / turrets) * Math.PI * 2 + random() * 0.7;
            const d = R * (0.34 + random() * 0.14);
            const top = H * (0.55 + random() * 0.3);
            const out = 1.05 + random() * 0.18;
            cones.push(cone(Math.cos(a) * d * 0.8, H * 0.22, Math.sin(a) * d * 0.8, R * (0.2 + random() * 0.06), Math.cos(a) * d * out, top - 0.1, Math.sin(a) * d * out, 0.09 + random() * 0.03, 0.16));
        }
    } else if (!old) {
        // The chimneys: three stout shafts, open at the top, their mouths at different heights.
        const shafts: Array<[number, number, number]> = [[0.05, 0.02, H - 0.19], [-0.4, 0.3, H * 0.74], [0.42, -0.26, H * 0.58]];
        for (const [sx, sz, top] of shafts) {
            cones.push(cone(sx * 0.6, H * 0.24, sz * 0.6, R * 0.3, sx, top, sz, 0.19, 0.2));
            // Its shaft: 15 cm across, dark from a hand down.
            holes.push(hole(sx, top + 0.24, sz, sx * 0.9, top - 0.6, sz * 0.9, 0.075, 0.3));
        }
    } else if (variant === 0) {
        // An old mound: the spire blunted to a stump, two turrets worn to shoulders.
        cones.push(cone(0, H * 0.3, 0, R * 0.34, 0.06, H - 0.17, 0.05, 0.17, 0.26));
        cones.push(cone(-0.3, H * 0.24, 0.1, R * 0.24, -0.4, H * 0.6, 0.14, 0.14, 0.22));
        cones.push(cone(0.3, H * 0.22, -0.24, R * 0.22, 0.4, H * 0.47, -0.3, 0.13, 0.22));
    } else {
        // Twin worn pinnacles, one fallen short.
        cones.push(cone(-0.14, H * 0.3, -0.04, R * 0.32, -0.2, H - 0.16, -0.08, 0.16, 0.26));
        cones.push(cone(0.3, H * 0.26, 0.12, R * 0.28, 0.4, H * 0.72, 0.18, 0.15, 0.24));
        cones.push(cone(0.02, H * 0.2, -0.4, R * 0.22, 0.04, H * 0.42, -0.5, 0.13, 0.22));
    }
    // Buttresses: ridges from the shoulder down to the foot, so the base is a star, not a disc.
    const ridges = old ? 5 : variant === 1 ? 7 : 6;
    const turn = random() * 6.28;
    for (let i = 0; i < ridges; i++) {
        const a = turn + (i / ridges) * Math.PI * 2 + (random() - 0.5) * 0.5;
        const from = H * (0.34 + random() * 0.2) * (old ? 0.8 : 1);
        const out = R * (0.9 + random() * 0.16);
        cones.push(cone(Math.cos(a) * R * 0.26, from, Math.sin(a) * R * 0.26, old ? 0.13 : 0.085, Math.cos(a) * out, -0.1, Math.sin(a) * out, R * (old ? 0.3 : 0.22 + random() * 0.07), old ? 0.3 : 0.2));
    }
    return {
        kind,
        variant,
        seed,
        height: H,
        foot: R,
        box: {x0: -R * 1.28, x1: R * 1.28, z0: -R * 1.28, z1: Math.max(R * 1.28, lean * H * 0.62 + 0.3), y1: H + 0.12},
        field: solid(cones, holes),
        holes,
        lumps: old ? 0.075 : 0.06,
        lumpSize: 0.42,
        nodules: old ? 0.03 : 0.045,
        knobs: old ? 0.016 : 0.022,
        pits: old ? 0.02 : 0.012,
        rills: old ? 0.05 : 0.034,
        apron: old ? 1.0 : 0.85,
        soil: old ? SOILS.old : SOILS.active,
        tuftsFoot: old ? 26 : 14,
        tuftsOn: old ? 10 : 0,
        clods: old ? 26 : 34
    };
}

/**
 * What is left of an abandoned mound: slumped to a low dome on the same foot, its lobes sagging, grassed over.
 * - variant 0: the dome alone;
 * - variant 1: a burrow dug into its side by an aardvark (taken over, once it is left, by a warthog): about 40 cm
 *   across (Grzimek's, "Tubulidentata": "a diameter of about 16 in (40 cm)"), its spoil thrown out in a fan before it.
 *   The mouth faces +z.
 */
function slumped(variant: number): Shape {
    const measure = MOUND_MEASURES.slumped;
    const H = measure.height;
    const R = measure.foot;
    const seed = 7500 + variant * 37;
    const random = stream(seed);
    const cones: Cone[] = [];
    const holes: Hole[] = [];
    cones.push(cone(0, -0.36, 0, R * 0.95, 0.06, H - 0.4, -0.04, 0.4, 0.3));
    const lobes = 4;
    for (let i = 0; i < lobes; i++) {
        const a = 0.9 + (i / lobes) * Math.PI * 2 + (random() - 0.5) * 0.6;
        const d = R * (0.5 + random() * 0.14);
        // (None over the burrow's mouth.)
        if (variant === 1 && Math.abs(Math.atan2(Math.sin(a - Math.PI / 2), Math.cos(a - Math.PI / 2))) < 0.7) continue;
        cones.push(cone(Math.cos(a) * d, -0.2, Math.sin(a) * d, 0.42 + random() * 0.1, Math.cos(a) * d * 0.8, 0.12 + random() * 0.16, Math.sin(a) * d * 0.8, 0.24 + random() * 0.07, 0.3));
    }
    let z1 = R * 1.25;
    if (variant === 1) {
        // The burrow: in at the flank and gently down; its floor stays over the ground as far as it can be seen in.
        holes.push(hole(0.02, 0.3, R * 1.02, 0.1, 0.23, R * 0.12, 0.2, 0.42));
        // Its spoil: a low fan of thrown earth before the mouth, with a sill at it.
        cones.push(cone(0.0, -0.1, R * 1.04, 0.3, 0.06, -0.14, R * 1.52, 0.24, 0.24));
        cones.push(cone(-0.34, -0.14, R * 1.2, 0.22, 0.38, -0.15, R * 1.3, 0.22, 0.2));
        z1 = R * 1.82;
    }
    return {
        kind: "slumped",
        variant,
        seed,
        height: H,
        foot: R,
        box: {x0: -R * 1.25, x1: R * 1.25, z0: -R * 1.25, z1, y1: H + 0.14},
        field: solid(cones, holes),
        holes,
        lumps: 0.085,
        lumpSize: 0.5,
        nodules: 0.03,
        knobs: 0.02,
        pits: 0.024,
        rills: 0.04,
        apron: 0.95,
        soil: SOILS.slumped,
        tuftsFoot: 30,
        tuftsOn: 34,
        clods: variant === 1 ? 44 : 20
    };
}

/**
 * Macrotermes gilvus (the repo's Mound-building Termite): "dome-shaped or conical mounds of hard clay soil", with "no
 * clear air passage system in the mound" (Inoue, Vijarnsorn & Abe 1997): no vents, no chimneys. Modelled at the largest
 * class measured on Penang, 60 cm high and 120 cm across, with a smaller mound beside it (their middle class: under
 * 40 cm high, under 80 cm across; Lee et al. 2012).
 */
function dome(variant: number): Shape {
    const measure = MOUND_MEASURES.dome;
    const H = measure.height;
    const R = measure.foot;
    const seed = 7700 + variant * 37;
    const random = stream(seed);
    const cones: Cone[] = [];
    // variant 0 a dome, variant 1 a steeper cone.
    cones.push(variant === 0 ? cone(0, -0.16, 0, R * 0.99, 0, H - 0.24, 0, 0.24, 0.16) : cone(0, -0.16, 0, R * 0.97, 0.02, H - 0.13, 0.02, 0.13, 0.16));
    for (let i = 0; i < 4; i++) {
        const a = random() * 6.28;
        const d = R * (0.42 + random() * 0.2);
        cones.push(cone(Math.cos(a) * d, -0.1, Math.sin(a) * d, 0.2 + random() * 0.06, Math.cos(a) * d * 0.7, H * (0.3 + random() * 0.25), Math.sin(a) * d * 0.7, 0.09 + random() * 0.04, 0.12));
    }
    // The smaller mound beside it.
    const a = 0.8 + variant * 2.1;
    const d = 0.88;
    cones.push(cone(Math.cos(a) * d, -0.14, Math.sin(a) * d, 0.31, Math.cos(a) * d, 0.14, Math.sin(a) * d, 0.12, 0.1));
    const far = d + 0.42;
    return {
        kind: "dome",
        variant,
        seed,
        height: H,
        foot: R,
        box: {x0: -Math.max(R * 1.3, far), x1: Math.max(R * 1.3, far), z0: -Math.max(R * 1.3, far), z1: Math.max(R * 1.3, far), y1: H + 0.1},
        field: solid(cones, []),
        holes: [],
        lumps: 0.035,
        lumpSize: 0.26,
        nodules: 0.028,
        knobs: 0.012,
        pits: 0.008,
        rills: 0.014,
        apron: 0.5,
        soil: SOILS.clay,
        tuftsFoot: 16,
        tuftsOn: 0,
        clods: 22
    };
}

/**
 * Amitermes meridionalis, the magnetic termite: a flat slab "up to 4 m tall, 2.5 m wide and 1 m deep", "wedge-shaped",
 * "aligned with its main axis running north and south" (here along z; the broad faces look east and west, ±x), thin
 * along its crest, ribbed down its faces, the crest broken into small pinnacles. Modelled at that largest size.
 */
function blade(variant: number): Shape {
    const measure = MOUND_MEASURES.blade;
    const H = measure.height;
    const half = measure.foot;
    const thick = 0.5;
    const seed = 7900 + variant * 37;
    const p1 = variant * 2.7 + 0.4;
    const field = (x: number, y: number, z: number): number => {
        const t = clamp(y / H, -0.1, 1.05);
        const up = Math.max(t, 0);
        // The slab: its half-length and half-thickness at this height (the foot spread, the crest a hand thick).
        const a = half * (1 - 0.22 * Math.pow(up, 1.6));
        // Buttress ribs down the broad faces, a stride or so apart, fading toward the crest.
        const ribs = 1 + (1 - up * 0.75) * (0.3 * (Math.abs(2 * noise3(z * 1.7 + p1, 0.5, 3.1, seed) - 1) - 0.5) + 0.12 * (Math.abs(2 * noise3(z * 4.3 - p1, 1.5, 0.7, seed + 3) - 1) - 0.5));
        const b = (thick * 0.9 * Math.pow(1 - Math.min(up, 0.985), 0.8) + 0.07 + 0.14 * Math.exp(-up * 13)) * ribs;
        // A lens in plan: the north and south ends drawn to an edge.
        const e = Math.pow(Math.pow(Math.abs(x) / b, 1.7) + Math.pow(Math.abs(z) / a, 1.7), 1 / 1.7);
        const side = (e - 1) * b;
        // The crest: highest off its middle, falling to the ends, notched into pinnacles.
        const u = z / half - (variant === 0 ? 0.18 : -0.12);
        const teeth = 0.5 * (0.5 - 0.5 * Math.cos(z * 5.3 + p1 * 3)) * (0.3 + 0.7 * noise3(z * 1.1, 1.7, p1, seed + 5)) + 0.22 * noise3(z * 3.3, 4.1, p1, seed + 9);
        const top = H * (1 - 0.15 * u * u) - 0.05 - teeth;
        return smax(side, y - top, 0.09);
    };
    return {
        kind: "blade",
        variant,
        seed,
        height: H,
        foot: half,
        box: {x0: -0.82, x1: 0.82, z0: -half * 1.14, z1: half * 1.14, y1: H + 0.12},
        field,
        calm: (_x, y) => 1 - 0.8 * smoothstep(0.5, 0.92, y / H),
        holes: [],
        lumps: 0.05,
        lumpSize: 0.5,
        nodules: 0.04,
        knobs: 0.02,
        pits: 0.016,
        rills: 0.04,
        apron: 0.75,
        soil: SOILS.grey,
        tuftsFoot: 22,
        tuftsOn: 0,
        clods: 24
    };
}

function shapeOf(kind: MoundKind, variant: number): Shape {
    const v = ((variant % MOUND_MEASURES[kind].variants) + MOUND_MEASURES[kind].variants) % MOUND_MEASURES[kind].variants;
    if (kind === "cathedral" || kind === "old") return standing(kind, v);
    if (kind === "slumped") return slumped(v);
    if (kind === "dome") return dome(v);
    return blade(v);
}

/** The fine relief pushed out of (or into) the solid at a point (m): lumps of building, knobs, pits. */
function relief(shape: Shape, x: number, y: number, z: number): number {
    const s = shape.seed;
    const f = 1 / shape.lumpSize;
    let out = shape.lumps * 2 * (fbm3(x * f, y * f * 0.8, z * f, s + 11, 3) - 0.5);
    // Nodules: each load of wet earth sets as a rounded boss, creased where it meets the next.
    const n1 = 1 - Math.abs(2 * noise3(x * 4.4, y * 4.4, z * 4.4, s + 17) - 1);
    const n2 = 1 - Math.abs(2 * noise3(x * 9.1 + 5, y * 9.1, z * 9.1, s + 19) - 1);
    out += shape.nodules * (n1 * n1 - 0.36) + shape.nodules * 0.4 * (n2 * n2 - 0.36);
    out += shape.knobs * 2 * (noise3(x * 7.3, y * 7.3, z * 7.3, s + 23) - 0.5);
    // Pits: where a patch of the crust has fallen away.
    const pit = noise3(x * 4.6 + 3.1, y * 4.6, z * 4.6 - 1.7, s + 31);
    if (pit > 0.7) out -= shape.pits * smoothstep(0.7, 0.86, pit) * 2.5;
    // Calm by a vent or a burrow: its wall is a hand thick, and stays whole.
    for (let i = 0; i < shape.holes.length; i++) {
        const d = coneDistance(shape.holes[i].cone, x, y, z);
        if (d < 0.2) out *= smoothstep(0.0, 0.2, d) * 0.85 + 0.15;
    }
    if (shape.calm) out *= shape.calm(x, y, z);
    return out;
}

// MARK: - The surface

type Body = {positions: number[]; quads: number[]};

/** Surface nets over the field in the shape's box, `cell` m a side: a vertex in every cell the surface crosses, a quad across every edge it cuts. */
function* bodySteps(shape: Shape, cell: number, inflate: number): Generator<void, Body, void> {
    const {x0, x1, z0, z1, y1} = shape.box;
    const y0 = -0.16;
    const nx = Math.ceil((x1 - x0) / cell) + 1;
    const ny = Math.ceil((y1 - y0) / cell) + 1;
    const nz = Math.ceil((z1 - z0) / cell) + 1;
    const values = new Float32Array(nx * ny * nz);
    // Past this far from the plain solid, the relief cannot bring the surface: the plain distance is enough.
    const band = shape.lumps + shape.nodules * 0.9 + shape.knobs + shape.pits * 2.5 + cell * 1.8 + inflate;
    // A coarse pass first: whole blocks far from the surface take one sample.
    const block = 4;
    const reachOf = cell * block * 0.5 * Math.sqrt(3) * 1.6 + band;
    let work = 0;
    for (let bz = 0; bz < nz; bz += block) {
        for (let by = 0; by < ny; by += block) {
            for (let bx = 0; bx < nx; bx += block) {
                const mx = x0 + (Math.min(bx + block, nx) - 1 + bx) * 0.5 * cell;
                const my = y0 + (Math.min(by + block, ny) - 1 + by) * 0.5 * cell;
                const mz = z0 + (Math.min(bz + block, nz) - 1 + bz) * 0.5 * cell;
                const centre = shape.field(mx, my, mz);
                const fine = Math.abs(centre) < reachOf;
                for (let k = bz; k < Math.min(bz + block, nz); k++) {
                    for (let j = by; j < Math.min(by + block, ny); j++) {
                        for (let i = bx; i < Math.min(bx + block, nx); i++) {
                            let v = centre;
                            if (fine) {
                                const x = x0 + i * cell;
                                const y = y0 + j * cell;
                                const z = z0 + k * cell;
                                v = shape.field(x, y, z);
                                if (Math.abs(v) < band) v -= relief(shape, x, y, z);
                                v -= inflate;
                            }
                            values[(k * ny + j) * nx + i] = v;
                        }
                    }
                }
                work += fine ? block * block * block : 1;
                if (work > 6000) {
                    work = 0;
                    yield;
                }
            }
        }
    }
    yield;
    // A vertex per crossed cell: the mean of where the surface cuts the cell's edges.
    const cx = nx - 1;
    const cy = ny - 1;
    const cz = nz - 1;
    const vertexOf = new Int32Array(cx * cy * cz).fill(-1);
    const positions: number[] = [];
    const corner = new Float32Array(8);
    for (let k = 0; k < cz; k++) {
        for (let j = 0; j < cy; j++) {
            for (let i = 0; i < cx; i++) {
                let mask = 0;
                for (let c = 0; c < 8; c++) {
                    const v = values[((k + ((c >> 2) & 1)) * ny + (j + ((c >> 1) & 1))) * nx + (i + (c & 1))];
                    corner[c] = v;
                    if (v < 0) mask |= 1 << c;
                }
                if (mask === 0 || mask === 255) continue;
                let sx = 0;
                let sy = 0;
                let sz = 0;
                let n = 0;
                for (let e = 0; e < 12; e++) {
                    const a = EDGE_A[e];
                    const b = EDGE_B[e];
                    const va = corner[a];
                    const vb = corner[b];
                    if (va < 0 === vb < 0) continue;
                    const t = va / (va - vb);
                    sx += (a & 1) + ((b & 1) - (a & 1)) * t;
                    sy += ((a >> 1) & 1) + (((b >> 1) & 1) - ((a >> 1) & 1)) * t;
                    sz += ((a >> 2) & 1) + (((b >> 2) & 1) - ((a >> 2) & 1)) * t;
                    n++;
                }
                vertexOf[(k * cy + j) * cx + i] = positions.length / 3;
                positions.push(x0 + (i + sx / n) * cell, y0 + (j + sy / n) * cell, z0 + (k + sz / n) * cell);
            }
        }
        if (k % 6 === 5) yield;
    }
    // A quad across every grid edge the surface cuts, facing out of the solid.
    const quads: number[] = [];
    const at = (i: number, j: number, k: number) => (i < 0 || j < 0 || k < 0 || i >= cx || j >= cy || k >= cz ? -1 : vertexOf[(k * cy + j) * cx + i]);
    for (let k = 0; k < nz; k++) {
        for (let j = 0; j < ny; j++) {
            for (let i = 0; i < nx; i++) {
                const v = values[(k * ny + j) * nx + i];
                // Along x.
                if (i + 1 < nx) {
                    const w = values[(k * ny + j) * nx + i + 1];
                    if (v < 0 !== w < 0) {
                        const a = at(i, j - 1, k - 1);
                        const b = at(i, j, k - 1);
                        const c = at(i, j, k);
                        const d = at(i, j - 1, k);
                        if (a >= 0 && b >= 0 && c >= 0 && d >= 0) v < 0 ? quads.push(a, b, c, d) : quads.push(d, c, b, a);
                    }
                }
                // Along y.
                if (j + 1 < ny) {
                    const w = values[(k * ny + j + 1) * nx + i];
                    if (v < 0 !== w < 0) {
                        const a = at(i - 1, j, k - 1);
                        const b = at(i - 1, j, k);
                        const c = at(i, j, k);
                        const d = at(i, j, k - 1);
                        if (a >= 0 && b >= 0 && c >= 0 && d >= 0) v < 0 ? quads.push(a, b, c, d) : quads.push(d, c, b, a);
                    }
                }
                // Along z.
                if (k + 1 < nz) {
                    const w = values[((k + 1) * ny + j) * nx + i];
                    if (v < 0 !== w < 0) {
                        const a = at(i - 1, j - 1, k);
                        const b = at(i, j - 1, k);
                        const c = at(i, j, k);
                        const d = at(i - 1, j, k);
                        if (a >= 0 && b >= 0 && c >= 0 && d >= 0) v < 0 ? quads.push(a, b, c, d) : quads.push(d, c, b, a);
                    }
                }
            }
        }
        if (k % 8 === 7) yield;
    }
    return {positions, quads};
}

const EDGE_A = [0, 2, 4, 6, 0, 1, 4, 5, 0, 1, 2, 3];
const EDGE_B = [1, 3, 5, 7, 2, 3, 6, 7, 4, 5, 6, 7];

/** Each vertex's neighbours along the quads' edges (a flat list and where each vertex's start). */
function neighbours(count: number, quads: number[]): {start: Int32Array; list: Int32Array} {
    const degree = new Int32Array(count + 1);
    const seen = new Set<number>();
    const pairs: number[] = [];
    for (let q = 0; q < quads.length; q += 4) {
        for (let e = 0; e < 4; e++) {
            const a = quads[q + e];
            const b = quads[q + ((e + 1) & 3)];
            const key = a < b ? a * 1048576 + b : b * 1048576 + a;
            if (seen.has(key)) continue;
            seen.add(key);
            pairs.push(a, b);
            degree[a + 1]++;
            degree[b + 1]++;
        }
    }
    for (let i = 0; i < count; i++) degree[i + 1] += degree[i];
    const start = degree;
    const fill = start.slice(0, count);
    const list = new Int32Array(pairs.length);
    for (let p = 0; p < pairs.length; p += 2) {
        list[fill[pairs[p]]++] = pairs[p + 1];
        list[fill[pairs[p + 1]]++] = pairs[p];
    }
    return {start, list};
}

/** Smooth vertex normals from the quads (each quad's normal added to its corners). */
function normalsOf(positions: ArrayLike<number>, quads: ArrayLike<number>, count: number): Float32Array {
    const normals = new Float32Array(count * 3);
    for (let q = 0; q < quads.length; q += 4) {
        const a = quads[q] * 3;
        const b = quads[q + 1] * 3;
        const c = quads[q + 2] * 3;
        const d = quads[q + 3] * 3;
        // The quad's diagonals' cross product: its area-weighted normal.
        const ux = positions[c] - positions[a];
        const uy = positions[c + 1] - positions[a + 1];
        const uz = positions[c + 2] - positions[a + 2];
        const vx = positions[d] - positions[b];
        const vy = positions[d + 1] - positions[b + 1];
        const vz = positions[d + 2] - positions[b + 2];
        const nx = uy * vz - uz * vy;
        const ny = uz * vx - ux * vz;
        const nz = ux * vy - uy * vx;
        for (const i of [a, b, c, d]) {
            normals[i] += nx;
            normals[i + 1] += ny;
            normals[i + 2] += nz;
        }
    }
    for (let i = 0; i < count * 3; i += 3) {
        const l = Math.hypot(normals[i], normals[i + 1], normals[i + 2]) || 1;
        normals[i] /= l;
        normals[i + 1] /= l;
        normals[i + 2] /= l;
    }
    return normals;
}

/**
 * The rain run down the surface: every vertex starts with its own share and passes what it holds to its lower
 * neighbours, the steeper the more (so the water gathers into lines that join as they fall). Returns 0…1 a vertex: how
 * much of a rill it is.
 */
function rainOn(positions: number[], near: {start: Int32Array; list: Int32Array}, count: number, cell: number): Float32Array {
    const order = Array.from({length: count}, (_, i) => i).sort((a, b) => positions[b * 3 + 1] - positions[a * 3 + 1]);
    const water = new Float32Array(count).fill(1);
    const drops = new Float32Array(12);
    for (const v of order) {
        const vy = positions[v * 3 + 1];
        let total = 0;
        const from = near.start[v];
        const to = near.start[v + 1];
        for (let n = from; n < to && n - from < 12; n++) {
            const w = near.list[n];
            const fall = vy - positions[w * 3 + 1];
            if (fall <= 0) {
                drops[n - from] = 0;
                continue;
            }
            const run = Math.hypot(positions[w * 3] - positions[v * 3], fall, positions[w * 3 + 2] - positions[v * 3 + 2]) || 1;
            // (The fifth power: nearly all down the steepest way, a little spread so the lines do not follow the grid.)
            const share = Math.pow(fall / run, 5);
            drops[n - from] = share;
            total += share;
        }
        if (total <= 0) continue;
        for (let n = from; n < to && n - from < 12; n++) if (drops[n - from] > 0) water[near.list[n]] += (water[v] * drops[n - from]) / total;
    }
    // A rill where the water of a few hands' breadths of surface has gathered; deepest where a square metre's has.
    const one = Math.max(cell * cell, 1e-6);
    const out = new Float32Array(count);
    for (let v = 0; v < count; v++) out[v] = smoothstep(Math.log(0.012 / one), Math.log(0.5 / one), Math.log(water[v]));
    return out;
}

/** How open a point is to the sky (1) or closed in by the mound round it (0): the field felt along the normal. */
function openness(shape: Shape, x: number, y: number, z: number, nx: number, ny: number, nz: number): number {
    let closed = 0;
    let weight = 0.5;
    for (const h of [0.07, 0.18, 0.4]) {
        const d = shape.field(x + nx * h, y + ny * h, z + nz * h);
        closed += (weight * Math.max(h - d, 0)) / h;
        weight *= 0.62;
    }
    return clamp(1 - closed * 1.25, 0, 1);
}

/** How far down a hole a point is (0 outside, 1 where it is black). */
function downHole(shape: Shape, x: number, y: number, z: number): number {
    let deep = 0;
    for (const h of shape.holes) {
        const inside = coneDistance(h.cone, x, y, z);
        if (inside > 0.09) continue;
        const along = (x - h.mx) * h.dx + (y - h.my) * h.dy + (z - h.mz) * h.dz;
        deep = Math.max(deep, smoothstep(-0.02, h.depth, along) * smoothstep(0.09, -0.01, inside));
    }
    return deep;
}

/** The soil's colour at a point of the surface (linear rgb), from where it is, how open, how much of a rill. */
function soilAt(shape: Shape, x: number, y: number, z: number, ny: number, open: number, rill: number, out: number[]): void {
    const s = shape.soil;
    const seed = shape.seed;
    const t = clamp(y / shape.height, 0, 1);
    // Dry and dusty up the spires and on the faces that look up; the wall's own earth below.
    const dust = clamp(0.2 + 0.75 * t + 0.25 * Math.max(ny, 0) + 0.5 * (fbm3(x * 1.7, y * 1.7, z * 1.7, seed + 41, 2) - 0.5), 0, 1);
    let r = s.wall[0] + (s.dry[0] - s.wall[0]) * dust;
    let g = s.wall[1] + (s.dry[1] - s.wall[1]) * dust;
    let b = s.wall[2] + (s.dry[2] - s.wall[2]) * dust;
    // An active mound's newest work: dark, damp patches of fresh building, mostly high up.
    if (s.fresh) {
        const fresh = smoothstep(0.6, 0.78, fbm3(x * 2.3 + 9, y * 1.5, z * 2.3, seed + 53, 2) + 0.16 * t) * (0.35 + 0.65 * t);
        r += (s.fresh[0] - r) * fresh * 0.8;
        g += (s.fresh[1] - g) * fresh * 0.8;
        b += (s.fresh[2] - b) * fresh * 0.8;
    }
    // Grey crusts on the weathered faces, in patches.
    const crust = s.lichen * smoothstep(0.52, 0.72, fbm3(x * 3.1 - 4, y * 2.2, z * 3.1, seed + 61, 2)) * (0.4 + 0.6 * t);
    const grey = (r + g + b) / 3;
    r += (grey * 1.08 - r) * crust * 0.7;
    g += (grey * 1.1 - g) * crust * 0.7;
    b += (grey * 1.06 - b) * crust * 0.7;
    // Grassed over: straw and a little green on what looks up, in patches (an old mound's).
    if (s.grassed > 0) {
        const cover = s.grassed * smoothstep(0.42, 0.62, fbm3(x * 2.1 + 2, y * 2.1, z * 2.1 + 7, seed + 71, 2) + 0.3 * (ny - 0.5));
        const green = noise3(x * 5, y * 5, z * 5, seed + 73);
        r += (0.3 + 0.1 * green - r) * cover * 0.7;
        g += (0.29 + 0.03 * green - g) * cover * 0.7;
        b += (0.1 - b) * cover * 0.7;
    }
    // Damp at the foot: darker for a hand or two up, in tongues.
    const wick = 0.2 + 0.26 * noise3(x * 2.6, 0.3, z * 2.6, seed + 83);
    const damp = 1 - smoothstep(wick * 0.35, wick, y);
    let shade = (1 - 0.3 * damp) * (1 - 0.3 * rill) * (0.42 + 0.58 * open);
    // Down a vent or a burrow: into the dark.
    const deep = downHole(shape, x, y, z);
    shade *= 1 - 0.965 * deep;
    out[0] = r * shade;
    out[1] = g * shade;
    out[2] = b * shade;
}

// MARK: - The whole mound

type Build = {positions: number[]; normals: number[]; colors: number[]; index: number[]};

function pushTriangle(build: Build, a: number, b: number, c: number) {
    build.index.push(a, b, c);
}

/** The foot's reach along a heading (m): where the solid's surface is, a hand over the ground. */
function footReach(shape: Shape, angle: number): number {
    const cx = Math.cos(angle);
    const cz = Math.sin(angle);
    const far = Math.max(shape.box.x1, shape.box.z1, -shape.box.x0, -shape.box.z0) * 1.2;
    let inside = 0;
    for (let r = far; r > 0; r -= 0.05) {
        if (shape.field(cx * r, 0.06, cz * r) < 0) {
            inside = r;
            break;
        }
    }
    return inside;
}

/**
 * The outwash apron: a ring of washed soil from under the mound's flank out past its foot, a hand deep by the wall and
 * dipping under the ground at its rim (so its edge is wherever the ground meets it: never a line). `sides` round,
 * `rings` out.
 */
function addApron(shape: Shape, build: Build, sides: number, rings: number, clods: boolean) {
    const seed = shape.seed;
    const base = build.positions.length / 3;
    const colour = [0, 0, 0];
    for (let i = 0; i < sides; i++) {
        const angle = (i / sides) * Math.PI * 2;
        const reach = footReach(shape, angle);
        const wide = shape.apron * (0.62 + 0.76 * noise3(Math.cos(angle) * 1.6 + 5, Math.sin(angle) * 1.6, 0.4, seed + 91));
        const inner = reach * 0.72;
        const outer = reach + wide;
        for (let k = 0; k <= rings; k++) {
            const u = k / rings;
            const r = inner + (outer - inner) * Math.pow(u, 0.85);
            const x = Math.cos(angle) * r;
            const z = Math.sin(angle) * r;
            // A hand and a half deep under the wall, thinning out and under the ground at the rim.
            const along = clamp((r - reach * 0.8) / Math.max(outer - reach * 0.8, 1e-3), 0, 1);
            let y = 0.17 * Math.pow(1 - along, 1.7) - 0.13 * along * along;
            if (clods) y += 0.022 * (noise3(x * 6.5, 0.7, z * 6.5, seed + 97) - 0.5) * smoothstep(0, 0.25, along);
            build.positions.push(x, y, z);
            build.normals.push(0, 1, 0);
            // The wash: sediment by the wall, greyer and duller toward the rim, speckled.
            const s = shape.soil;
            const speck = 0.88 + 0.24 * noise3(x * 9, 1.3, z * 9, seed + 101);
            const dull = 0.92 - 0.2 * along;
            colour[0] = s.wash[0] * speck * dull;
            colour[1] = s.wash[1] * speck * dull;
            colour[2] = s.wash[2] * speck * dull;
            // Closed in under the wall.
            const shade = 0.55 + 0.45 * smoothstep(-0.02, 0.3, shape.field(x, y + 0.12, z));
            build.colors.push(colour[0] * shade, colour[1] * shade, colour[2] * shade, 1);
        }
    }
    for (let i = 0; i < sides; i++) {
        const j = (i + 1) % sides;
        for (let k = 0; k < rings; k++) {
            const a = base + i * (rings + 1) + k;
            const b = base + j * (rings + 1) + k;
            pushTriangle(build, a, b, a + 1);
            pushTriangle(build, b, b + 1, a + 1);
        }
    }
}

/** A tuft of dry grass: a few thin blades fanned from a point, each two triangles back to back. */
function addTuft(build: Build, x: number, y: number, z: number, size: number, blades: number, random: () => number, green: number) {
    for (let b = 0; b < blades; b++) {
        const a = random() * Math.PI * 2;
        const lean = 0.18 + random() * 0.5;
        const tall = size * (0.6 + random() * 0.7);
        const wide = size * 0.045;
        const tx = x + Math.cos(a) * lean * tall;
        const tz = z + Math.sin(a) * lean * tall;
        const sx = -Math.sin(a) * wide;
        const sz = Math.cos(a) * wide;
        const base = build.positions.length / 3;
        build.positions.push(x - sx, y - 0.02, z - sz, x + sx, y - 0.02, z + sz, tx, y + tall, tz);
        // Lit as grass is: from above, whichever way a blade faces.
        for (let k = 0; k < 3; k++) build.normals.push(Math.cos(a) * 0.25, 0.94, Math.sin(a) * 0.25);
        const tone = 0.75 + random() * 0.4;
        const r = (0.5 - 0.22 * green) * tone;
        const g = (0.42 + 0.02 * green) * tone;
        const bl = (0.17 - 0.06 * green) * tone;
        build.colors.push(r * 0.6, g * 0.6, bl * 0.6, 0, r * 0.6, g * 0.6, bl * 0.6, 0, r, g, bl, 0);
        pushTriangle(build, base, base + 1, base + 2);
        pushTriangle(build, base + 1, base, base + 2);
    }
}

/** A clod of loose earth: a squashed, lopsided octahedron. */
function addClod(build: Build, x: number, y: number, z: number, size: number, random: () => number, colour: [number, number, number]) {
    const base = build.positions.length / 3;
    const sx = size * (0.7 + random() * 0.6);
    const sy = size * (0.4 + random() * 0.35);
    const sz = size * (0.7 + random() * 0.6);
    const points = [[sx, 0, 0], [-sx, 0, 0], [0, sy, 0], [0, -sy, 0], [0, 0, sz], [0, 0, -sz]];
    const tone = 0.75 + random() * 0.4;
    for (const p of points) {
        build.positions.push(x + p[0] + (random() - 0.5) * size * 0.3, y + sy * 0.4 + p[1], z + p[2] + (random() - 0.5) * size * 0.3);
        const l = Math.hypot(p[0], p[1], p[2]) || 1;
        build.normals.push(p[0] / l, p[1] / l, p[2] / l);
        const shade = tone * (p[1] < 0 ? 0.55 : 1);
        build.colors.push(colour[0] * shade, colour[1] * shade, colour[2] * shade, 1);
    }
    for (const [a, b, c] of [[0, 2, 4], [4, 2, 1], [1, 2, 5], [5, 2, 0], [4, 3, 0], [1, 3, 4], [5, 3, 1], [0, 3, 5]]) pushTriangle(build, base + a, base + b, base + c);
}

/** How fine each level is meshed (m a cell at the modelled size), by kind: a small mound is meshed finer. */
function cellOf(kind: MoundKind, level: MoundLevel, light: boolean): number {
    const size = kind === "dome" ? 0.5 : kind === "blade" ? 1.25 : kind === "slumped" ? 0.9 : 1;
    if (level === 0) return (light ? 0.062 : 0.04) * size;
    return 0.105 * size;
}

/**
 * A mound's mesh, a step at a time (the close level is tens of milliseconds of work: the scene runs it in slices,
 * `props/kit.ts` runSliced). `light`: the close level on the phone tier, coarser.
 */
export function* moundMeshSteps(kind: MoundKind, variant: number, level: MoundLevel, light = false): Generator<void, MoundMesh, void> {
    const shape = shapeOf(kind, variant);
    const build: Build = {positions: [], normals: [], colors: [], index: []};
    const colour = [0, 0, 0];
    if (level === 2) {
        farHull(shape, build);
        return finish(build);
    }
    const cell = cellOf(kind, level, light);
    // (The mid level a little fat, so a thin spire or crest is not lost between its samples.)
    const steps = bodySteps(shape, cell, level === 1 ? cell * 0.22 : 0);
    let step = steps.next();
    while (!step.done) {
        yield;
        step = steps.next();
    }
    const body = step.value;
    const count = body.positions.length / 3;
    const near = neighbours(count, body.quads);
    yield;
    let normals = normalsOf(body.positions, body.quads, count);
    // The rain's rills, cut into the surface (less where it is nearly level, none down a hole).
    const rain = rainOn(body.positions, near, count, cell);
    // (Smoothed once along the surface, so a rill is a groove and not a row of dents.)
    const rill = new Float32Array(count);
    for (let v = 0; v < count; v++) {
        let sum = rain[v] * 2;
        let n = 2;
        for (let k = near.start[v]; k < near.start[v + 1]; k++) {
            sum += rain[near.list[k]];
            n++;
        }
        rill[v] = sum / n;
    }
    for (let v = 0; v < count; v++) {
        const steep = 1 - Math.abs(normals[v * 3 + 1]) * 0.6;
        const cut = shape.rills * rill[v] * steep * (level === 0 ? 1 : 0.6);
        body.positions[v * 3] -= normals[v * 3] * cut;
        body.positions[v * 3 + 1] -= normals[v * 3 + 1] * cut;
        body.positions[v * 3 + 2] -= normals[v * 3 + 2] * cut;
    }
    normals = normalsOf(body.positions, body.quads, count);
    yield;
    for (let v = 0; v < count; v++) {
        const x = body.positions[v * 3];
        const y = body.positions[v * 3 + 1];
        const z = body.positions[v * 3 + 2];
        const nx = normals[v * 3];
        const ny = normals[v * 3 + 1];
        const nz = normals[v * 3 + 2];
        soilAt(shape, x, y, z, ny, openness(shape, x, y, z, nx, ny, nz), rill[v], colour);
        build.positions.push(x, y, z);
        build.normals.push(nx, ny, nz);
        build.colors.push(colour[0], colour[1], colour[2], 1);
        if (v % 1500 === 1499) yield;
    }
    for (let q = 0; q < body.quads.length; q += 4) {
        const a = body.quads[q];
        const b = body.quads[q + 1];
        const c = body.quads[q + 2];
        const d = body.quads[q + 3];
        // Split along the shorter diagonal.
        const ac = Math.hypot(body.positions[a * 3] - body.positions[c * 3], body.positions[a * 3 + 1] - body.positions[c * 3 + 1], body.positions[a * 3 + 2] - body.positions[c * 3 + 2]);
        const bd = Math.hypot(body.positions[b * 3] - body.positions[d * 3], body.positions[b * 3 + 1] - body.positions[d * 3 + 1], body.positions[b * 3 + 2] - body.positions[d * 3 + 2]);
        if (ac <= bd) {
            pushTriangle(build, a, b, c);
            pushTriangle(build, a, c, d);
        } else {
            pushTriangle(build, a, b, d);
            pushTriangle(build, b, c, d);
        }
    }
    yield;
    addApron(shape, build, level === 0 ? 44 : 22, level === 0 ? 6 : 3, level === 0);
    // The flecks: tufts of dry grass round the foot and on an old mound's back, clods of loose earth on the apron.
    const random = stream(shape.seed + 500);
    const share = level === 0 ? 1 : 0.4;
    for (let i = 0; i < Math.round(shape.tuftsFoot * share); i++) {
        const angle = random() * Math.PI * 2;
        const reach = footReach(shape, angle);
        const r = reach + shape.apron * (0.12 + random() * 0.75);
        addTuft(build, Math.cos(angle) * r, -0.02, Math.sin(angle) * r, 0.2 + random() * 0.2, level === 0 ? 5 : 3, random, random() * 0.5);
    }
    if (shape.tuftsOn > 0) {
        // On the mound: where it looks up, off the steep faces.
        let placed = 0;
        const wanted = Math.round(shape.tuftsOn * share);
        for (let tries = 0; tries < wanted * 30 && placed < wanted; tries++) {
            const v = Math.floor(random() * count);
            if (normals[v * 3 + 1] < 0.62 || body.positions[v * 3 + 1] < 0.1 || body.positions[v * 3 + 1] > shape.height * 0.8 || downHole(shape, body.positions[v * 3], body.positions[v * 3 + 1], body.positions[v * 3 + 2]) > 0.05) continue;
            addTuft(build, body.positions[v * 3], body.positions[v * 3 + 1], body.positions[v * 3 + 2], 0.16 + random() * 0.2, level === 0 ? 5 : 3, random, 0.2 + random() * 0.6);
            placed++;
        }
    }
    if (level === 0) {
        const burrow = shape.holes.find((h) => Math.abs(h.dy) < 0.5);
        for (let i = 0; i < shape.clods; i++) {
            // Round the foot; before a burrow, most of them on its fan.
            const onFan = burrow && random() < 0.6;
            const angle = onFan ? Math.atan2(burrow.mz, burrow.mx) + (random() - 0.5) * 0.9 : random() * Math.PI * 2;
            const reach = footReach(shape, angle);
            const r = reach + shape.apron * (0.05 + random() * 0.6);
            const x = Math.cos(angle) * r;
            const z = Math.sin(angle) * r;
            addClod(build, x, Math.max(0.17 * Math.pow(1 - clamp((r - reach * 0.8) / (shape.apron + reach * 0.2), 0, 1), 1.7) - 0.02, 0), z, 0.025 + random() * 0.045, random, shape.soil.wash);
        }
    }
    return finish(build);
}

/**
 * The far mound: a hull of the solid seen from its axis (`sides` round, `rings` high), about 150 triangles, in the
 * same colours. A turret's gap is filled; from where it is drawn (a few pixels high) the outline is the same.
 */
function farHull(shape: Shape, build: Build) {
    const sides = 10;
    const rings = 7;
    const colour = [0, 0, 0];
    const far = Math.max(shape.box.x1, shape.box.z1, -shape.box.x0, -shape.box.z0);
    // The axis: over the foot's middle, leaning with the highest part.
    let topX = 0;
    let topZ = 0;
    let top = 0;
    for (let x = shape.box.x0; x <= shape.box.x1; x += 0.08) {
        for (let z = shape.box.z0; z <= shape.box.z1; z += 0.08) {
            for (let y = shape.height + 0.05; y > top; y -= 0.05) {
                if (shape.field(x, y, z) < 0) {
                    top = y;
                    topX = x;
                    topZ = z;
                    break;
                }
            }
        }
    }
    const ys: number[] = [-0.12];
    for (let k = 0; k < rings; k++) ys.push(0.04 + (top - 0.1) * Math.pow(k / (rings - 1), 0.9));
    const rows: number[][] = [];
    for (let k = 0; k < ys.length; k++) {
        const y = ys[k];
        const t = clamp(y / top, 0, 1);
        const ax = topX * t * t;
        const az = topZ * t * t;
        const row: number[] = [];
        for (let i = 0; i < sides; i++) {
            const angle = (i / sides) * Math.PI * 2;
            const cx = Math.cos(angle);
            const cz = Math.sin(angle);
            let r = 0.03;
            if (k === 0) {
                // The apron's rim, under the ground.
                r = footReach(shape, angle) + shape.apron * 0.7;
            } else {
                for (let d = far * 1.3; d > 0; d -= 0.04) {
                    if (shape.field(ax + cx * d, y, az + cz * d) < 0) {
                        r = d + 0.02;
                        break;
                    }
                }
            }
            row.push(build.positions.length / 3);
            const x = ax + cx * r;
            const z = az + cz * r;
            build.positions.push(x, y, z);
            build.normals.push(cx, 0.3, cz);
            if (k === 0) {
                const s = shape.soil;
                build.colors.push(s.wash[0] * 0.8, s.wash[1] * 0.8, s.wash[2] * 0.8, 1);
            } else {
                soilAt(shape, x, y, z, 0.3, 0.9, 0.2, colour);
                build.colors.push(colour[0], colour[1], colour[2], 1);
            }
        }
        rows.push(row);
    }
    for (let k = 0; k + 1 < rows.length; k++) {
        for (let i = 0; i < sides; i++) {
            const j = (i + 1) % sides;
            pushTriangle(build, rows[k][i], rows[k + 1][i], rows[k][j]);
            pushTriangle(build, rows[k][j], rows[k + 1][i], rows[k + 1][j]);
        }
    }
    // The tip.
    const tip = build.positions.length / 3;
    build.positions.push(topX, top, topZ);
    build.normals.push(0, 1, 0);
    soilAt(shape, topX, top, topZ, 1, 1, 0, colour);
    build.colors.push(colour[0], colour[1], colour[2], 1);
    const last = rows[rows.length - 1];
    for (let i = 0; i < sides; i++) pushTriangle(build, last[i], tip, last[(i + 1) % sides]);
    // Its own smooth normals.
    const normals = new Float32Array(build.positions.length);
    for (let t = 0; t < build.index.length; t += 3) {
        const a = build.index[t] * 3;
        const b = build.index[t + 1] * 3;
        const c = build.index[t + 2] * 3;
        const ux = build.positions[b] - build.positions[a];
        const uy = build.positions[b + 1] - build.positions[a + 1];
        const uz = build.positions[b + 2] - build.positions[a + 2];
        const vx = build.positions[c] - build.positions[a];
        const vy = build.positions[c + 1] - build.positions[a + 1];
        const vz = build.positions[c + 2] - build.positions[a + 2];
        for (const i of [a, b, c]) {
            normals[i] += uy * vz - uz * vy;
            normals[i + 1] += uz * vx - ux * vz;
            normals[i + 2] += ux * vy - uy * vx;
        }
    }
    for (let i = 0; i < normals.length; i += 3) {
        const l = Math.hypot(normals[i], normals[i + 1], normals[i + 2]) || 1;
        build.normals[i] = normals[i] / l;
        build.normals[i + 1] = normals[i + 1] / l;
        build.normals[i + 2] = normals[i + 2] / l;
    }
}

function finish(build: Build): MoundMesh {
    const positions = new Float32Array(build.positions);
    const min: [number, number, number] = [Infinity, Infinity, Infinity];
    const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < positions.length; i += 3) {
        for (let k = 0; k < 3; k++) {
            if (positions[i + k] < min[k]) min[k] = positions[i + k];
            if (positions[i + k] > max[k]) max[k] = positions[i + k];
        }
    }
    return {positions, normals: new Float32Array(build.normals), colors: new Float32Array(build.colors), index: new Uint32Array(build.index), bounds: {min, max}, triangles: build.index.length / 3};
}

const cache = new Map<string, MoundMesh>();

/** A mound's mesh, kept once made (pure: the same for every viewer). */
export function moundMesh(kind: MoundKind, variant: number, level: MoundLevel, light = false): MoundMesh {
    const key = `${kind}:${variant}:${level}:${level === 0 && light ? "light" : "full"}`;
    let mesh = cache.get(key);
    if (!mesh) {
        const steps = moundMeshSteps(kind, variant, level, light);
        let step = steps.next();
        while (!step.done) step = steps.next();
        mesh = step.value;
        cache.set(key, mesh);
    }
    return mesh;
}

/** The mesh if it is made already (the close level is made in slices, on demand). */
export function madeMoundMesh(kind: MoundKind, variant: number, level: MoundLevel, light = false): MoundMesh | null {
    return cache.get(`${kind}:${variant}:${level}:${level === 0 && light ? "light" : "full"}`) ?? null;
}

/** Keep a mesh made in slices (`moundMeshSteps`). */
export function keepMoundMesh(kind: MoundKind, variant: number, level: MoundLevel, light: boolean, mesh: MoundMesh): MoundMesh {
    cache.set(`${kind}:${variant}:${level}:${level === 0 && light ? "light" : "full"}`, mesh);
    return mesh;
}

/** The solid's distance at a point of a mound's own frame (m; negative inside): what the checks measure a mound by. */
export function moundField(kind: MoundKind, variant: number): (x: number, y: number, z: number) => number {
    return shapeOf(kind, variant).field;
}
