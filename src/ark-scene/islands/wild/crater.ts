/**
 * The old volcano behind the waterfall (p5 CRATER; the owner, 2026-11-17: "the waterfall in the wild island looks like
 * it's coming from nowhere so we need a big lake at the top of the mountain … make the lake an old volcano which has
 * collected the water in it which is causing the waterfall and we can have it inhabit animals up there too").
 *
 * The high summit north-east of the falls becomes a broad extinct cone with a caldera: a broken rim (highest at its
 * back, in the north-north-east, lowest toward the falls), steep inner walls with ledges, a bench of alpine meadow and
 * reed beds round a crater lake some 60 m across (shallow shelves, a deep middle, a small island and two islets), old
 * lava flows down its south-east and east flanks. The rim is breached in the south-south-west: the lake drains through
 * that notch as an outlet stream that widens over a sill to the waterfall's lip (`falls.ts`), so the water is level or
 * falling all the way: lake ≥ outlet ≥ lip. Snowmelt rills run down the inner walls (`render/falls.ts` draws them).
 * The caldera's floor is still warm (an old volcano's ground): the snow line stands higher inside it (`craterWarmth`,
 * read by the ground shader and `snow.ts`), so its meadows and shore are green under a snowy rim.
 *
 * Pure functions of (x, z), the island's frame (x east, z south, y up, metres): the same on every device and for the
 * server's atlas. `fields.ts` reads the cone into the elevation (and widens the coast behind it); `ground.ts` cuts the
 * lake and the outlet into the height and gives their water.
 */

import {fbm, smoothstep} from "@/ark-scene/world";
import {onWildLayout, wildV3} from "@/ark-scene/islands/wild/layout";

/** The caldera: its middle, its lake's shore and rim crest radii before they wander (m), the lake's surface (m above the sea). */
export let CRATER = {x: -84, z: -132, shore: 30.5, rim: 44, level: 53.6};
/** The rim's crest: its mean height (m above the sea) and how much higher its back (north-north-east) stands than its front. */
let RIM_MEAN = 70;
let RIM_BACK = 13;
/** The rim is never lower than this over the lake (m), but at the breach. */
const RIM_LEAST = 6.5;
/** The cone's outer flank: how far it runs out from the rim (m). */
const FLANK = 62;
/** The inner wall's width (m): the rim's crest down to the bench. */
const WALL = 7.5;

/** The lake's island and islets: middle, radius, how far its top stands over the water (m). */
export let CRATER_ISLANDS: ReadonlyArray<{x: number; z: number; r: number; top: number}> = [
    // (Broad and low, so their shores rise under 0.7 in 1: a turtle basks on them, not on a face.)
    {x: CRATER.x + 8, z: CRATER.z - 6, r: 9, top: 2.4},
    {x: CRATER.x - 13, z: CRATER.z + 7, r: 4.5, top: 0.7},
    {x: CRATER.x + 2, z: CRATER.z + 15, r: 3.8, top: 0.6}
];

/**
 * The outlet: from the lake's south-south-west shore, through the breach, widening over the sill to the falls' lip.
 * `width` is its half-width (as the river's is); the last point is the lip's line (the falls' sheet is 21 m across there).
 */
export let OUTLET: ReadonlyArray<{x: number; z: number; level: number; width: number; depth: number}> = [
    {x: -94, z: -108, level: CRATER.level, width: 2.6, depth: 0.7},
    {x: -97.6, z: -102.2, level: 53.45, width: 3.4, depth: 0.55},
    {x: -101, z: -97, level: 53.2, width: 6.5, depth: 0.4},
    {x: -101, z: -91.2, level: 52.75, width: 10.6, depth: 0.3}
];

/**
 * The falls' plunge pool (`falls.ts` POOL): real water since p5 (the first pass drew it over dry ground, and the mayflies'
 * home lay under it): a basin cut into the flat at the cliff's foot, its banks standing over it, a gap in them where it
 * spills to the river's spring.
 */
export let PLUNGE_POOL = {x: -99.6, z: -82.4, rx: 10.5, rz: 3.2, level: 24.9};
/** `w`: the notch's half-width in the pool's bank (m). */
export let PLUNGE_SPILL = {x: -100.2, z: -79.3, w: 0.9};

const TAU = Math.PI * 2;

function angleOf(x: number, z: number): number {
    return Math.atan2(z - CRATER.z, x - CRATER.x);
}

/** The lake's shore (m from the middle) at an angle: an irregular round. */
export function craterShore(a: number): number {
    return CRATER.shore + 2.4 * Math.sin(2 * a + 0.7) + 1.7 * Math.sin(3 * a - 1.1) + 1.0 * Math.sin(7 * a + 2);
}

/** The rim crest's radius at an angle. */
function rimRadius(a: number): number {
    return CRATER.rim + 1.6 * Math.sin(2 * a - 0.4) + 1.1 * Math.sin(5 * a + 1.3);
}

/** The rim crest's height at an angle (m above the sea): highest at its back, broken into towers and saddles. */
export function rimHeight(a: number): number {
    const back = Math.cos(a + 1.07);
    const broken = fbm(Math.cos(a) * 2.6 + 5.2, Math.sin(a) * 2.6 - 2.1) - 0.5;
    const towers = Math.max(0, Math.sin(9 * a + 4 * broken) - 0.55);
    return Math.max(RIM_MEAN + RIM_BACK * back + 11 * broken + 4.5 * towers, CRATER.level + RIM_LEAST);
}

export type OutletHit = {d: number; level: number; width: number; depth: number; /** 0 at the lake … 1 at the lip. */ along: number; dx: number; dz: number; /** Past its ends (m along its line beyond the lake's end or the lip): 0 beside it. */ beyond: number};

/** The outlet's segments, worked out once (each sample asks for its nearest point up to three times). */
let OUTLET_SEGMENTS = outletSegments();
function outletSegments() {
    return (() => {
    let total = 0;
    for (let i = 1; i < OUTLET.length; i++) total += Math.hypot(OUTLET[i].x - OUTLET[i - 1].x, OUTLET[i].z - OUTLET[i - 1].z);
    let before = 0;
    const out: Array<{a: (typeof OUTLET)[number]; b: (typeof OUTLET)[number]; dx: number; dz: number; seg: number; before: number}> = [];
    for (let i = 1; i < OUTLET.length; i++) {
        const a = OUTLET[i - 1];
        const b = OUTLET[i];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const seg = Math.hypot(dx, dz);
        out.push({a, b, dx, dz, seg, before});
        before += seg;
    }
    return {list: out, total};
    })();
}
/** The box round the outlet's line: no point of the line is nearer than the box. */
let OUTLET_BOX = outletBox();
function outletBox() {
    return {
        x0: Math.min(...OUTLET.map((p) => p.x)),
        x1: Math.max(...OUTLET.map((p) => p.x)),
        z0: Math.min(...OUTLET.map((p) => p.z)),
        z1: Math.max(...OUTLET.map((p) => p.z))
    };
}

/** A lower bound of `outletAt(x, z).d`: the distance to the outlet's box (m). */
export function outletFloor(x: number, z: number): number {
    return Math.hypot(Math.max(OUTLET_BOX.x0 - x, 0, x - OUTLET_BOX.x1), Math.max(OUTLET_BOX.z0 - z, 0, z - OUTLET_BOX.z1));
}

/** The nearest point of the outlet stream's line. */
export function outletAt(x: number, z: number): OutletHit {
    const {list, total} = OUTLET_SEGMENTS;
    let bestD = Infinity;
    let bestWidth = 2;
    let best = -1;
    let bestT = 0;
    let bestRaw = 0;
    for (let i = 0; i < list.length; i++) {
        const {a, b, dx, dz, seg} = list[i];
        const raw = ((x - a.x) * dx + (z - a.z) * dz) / (seg * seg);
        const t = Math.min(Math.max(raw, 0), 1);
        const d = Math.hypot(x - a.x - dx * t, z - a.z - dz * t);
        // (Nearest by the water's edge, not its centre line: the stream widens to the lip, and its banks are its edges.)
        const width = a.width + (b.width - a.width) * t;
        if (d - width < bestD - bestWidth) {
            bestD = d;
            bestWidth = width;
            best = i;
            bestT = t;
            bestRaw = raw;
        }
    }
    if (best < 0) return {d: Infinity, level: CRATER.level, width: 2, depth: 0.5, along: 0, dx: 0, dz: 1, beyond: 0};
    const {a, b, dx, dz, seg, before} = list[best];
    const t = bestT;
    const beyond = best === 0 && bestRaw < 0 ? -bestRaw * seg : best === list.length - 1 && bestRaw > 1 ? (bestRaw - 1) * seg : 0;
    return {d: bestD, level: a.level + (b.level - a.level) * t, width: bestWidth, depth: a.depth + (b.depth - a.depth) * t, along: (before + t * seg) / total, dx: dx / seg, dz: dz / seg, beyond};
}

/**
 * The lava tongues: the bearing of each one's axis (rad), its half-width there (rad) and how far it runs (of the flank).
 * `reachOff`: past this angle from its axis a tongue is nothing (its axis wanders ≤0.245 rad, its width ≤1.495×, its
 * levee ends at 1.15 widths), so it is not worked out.
 */
const LAVA_TONGUES = ([[0.92, 0.2, 0.9], [0.1, 0.16, 0.78], [2.55, 0.14, 0.6]] as const).map(([axis, wide, reach]) => ({axis, wide, reach, reachOff: 0.25 + 1.75 * wide}));

/** How much a point is the lava flows' (0…1): two old tongues down the south-east and the east flanks, levees at their edges. */
export function lavaFlow(x: number, z: number): {flow: number; levee: number} {
    const d = Math.hypot(x - CRATER.x, z - CRATER.z);
    const a = angleOf(x, z);
    const out = d - rimRadius(a);
    if (out < -2 || out > FLANK * 0.95) return {flow: 0, levee: 0};
    let flow = 0;
    let levee = 0;
    for (const {axis, wide, reach, reachOff} of LAVA_TONGUES) {
        // (Nothing of it here: past its end, or too far round from its axis.)
        if (out >= FLANK * reach) continue;
        let from = a - axis;
        while (from > Math.PI) from -= TAU;
        while (from < -Math.PI) from += TAU;
        if (Math.abs(from) >= reachOff) continue;
        // (The tongue wanders as it runs out, and widens.)
        const centre = axis + 0.12 * Math.sin(out * 0.07 + axis * 5) + 0.25 * (fbm(out * 0.03 + axis * 3, axis) - 0.5);
        let off = a - centre;
        while (off > Math.PI) off -= TAU;
        while (off < -Math.PI) off += TAU;
        const w = wide * (0.7 + 0.6 * smoothstep(0, FLANK * 0.6, out)) * (1 + 0.3 * (fbm(out * 0.08, axis * 7 + a * 2) - 0.5));
        const q = Math.abs(off) / w;
        const along = smoothstep(-2, 6, out) * smoothstep(FLANK * reach, FLANK * reach * 0.7, out);
        flow = Math.max(flow, smoothstep(1, 0.7, q) * along);
        levee = Math.max(levee, smoothstep(1.15, 0.9, q) * smoothstep(0.55, 0.9, q) * along);
    }
    return {flow, levee};
}

export type CraterShape = {
    /** Metres from the caldera's middle, and outside the lake's shore (negative in the lake). */
    d: number;
    shore: number;
    /** Metres outside the rim's crest (negative inside it). */
    rim: number;
    /** 0…1: inside the caldera (1 from the rim's crest inward). */
    inside: number;
    /** 0…1: how much the ground is the cone's (its flanks and walls: dark basalt and scoria). */
    volcanic: number;
};

/** Far from the volcano: nothing of it. */
const NONE: CraterShape = {d: Infinity, shore: Infinity, rim: Infinity, inside: 0, volcanic: 0};

/** Where a point is on the volcano. */
export function craterAt(x: number, z: number): CraterShape {
    const d = Math.hypot(x - CRATER.x, z - CRATER.z);
    if (d > CRATER.rim + FLANK + 12) return NONE;
    const a = angleOf(x, z);
    const rim = d - rimRadius(a);
    return {d, shore: d - craterShore(a), rim, inside: smoothstep(3, -3, rim), volcanic: smoothstep(FLANK, FLANK * 0.45, rim) * (1 - 0.35 * smoothstep(-WALL, -WALL - 6, rim))};
}

/**
 * How much warmer the caldera's ground is (0…1): 1 over its floor and lake, easing to 0 at the rim's crest. The snow
 * line stands `CRATER_SNOW_LIFT` m higher where it is 1 (the ground shader and `snow.ts` read the same number).
 */
export function craterWarmth(x: number, z: number): number {
    const d = Math.hypot(x - CRATER.x, z - CRATER.z);
    return smoothstep(CRATER.rim + 1, CRATER.rim - 9, d);
}
export const CRATER_SNOW_LIFT = 16;

/** v3: how far the massif's skirt reaches past the cone's (its spurs' longest, as a share of `FLANK`). */
const MASSIF_REACH = 2.25;
/** v3: a spur's strength at an angle round the cone (0 a gully … 1 a ridge's line), ridged noise round the circle. */
function spurOf(a: number): number {
    const r = 1 - Math.abs(2 * fbm(Math.cos(a) * 2.6 + 17, Math.sin(a) * 2.6 - 5) - 1);
    return r * r * r;
}
/** v3: the shoulder peaks on the massif's flanks: angle (rad, from +x toward +z), metres out from the rim, height share of the crest, radii. */
const SHOULDERS: ReadonlyArray<{a: number; out: number; h: number; r: number; w: number}> = [
    {a: -2.4, out: 34, h: 0.72, r: 16, w: 0.28},
    {a: -0.9, out: 28, h: 0.8, r: 14, w: 0.24},
    {a: 0.5, out: 40, h: 0.58, r: 18, w: 0.3}
];

/** A smooth highest of two heights (k: how soft the join, m). */
function smoothMax(a: number, b: number, k: number): number {
    const h = Math.min(Math.max(0.5 + (a - b) / (2 * k), 0), 1);
    return b + (a - b) * h + k * h * (1 - h);
}

/**
 * The land's elevation with the volcano (`fields.ts` elevationOf): the cone's outer flank over the land as it was
 * (never under it), and inside the rim the caldera itself: the wall, the bench, the lake's bed with its shelves, its
 * island and islets. `inland` eases the flank to the sea as cliffs; `smooth` leaves out the broken rock (the regional
 * height the biomes read).
 */
export function volcanoElevation(x: number, z: number, land: number, inland: number, smooth = false): number {
    const d = Math.hypot(x - CRATER.x, z - CRATER.z);
    const v3 = wildV3();
    if (d > CRATER.rim + FLANK * (v3 ? MASSIF_REACH : 1) + 12) return land;
    const a = angleOf(x, z);
    const rimR = rimRadius(a);
    const crest = smooth ? Math.max(RIM_MEAN + RIM_BACK * Math.cos(a + 1.07), CRATER.level + RIM_LEAST) : rimHeight(a);
    const out = d - rimR;
    // The outer flank: concave, steeper toward the rim, gullied; old lava tongues stand a little proud of it.
    let flank = 0;
    if (out > -4) {
        // (Toward the falls the cone is cut back to a headwall: the valley's own steep face is its flank there.)
        // (Further than 36 m from it the cut is nothing: the outlet's box says so without its nearest point.)
        const cut = outletFloor(x, z) >= 36 ? 0 : smoothstep(36, 17, outletAt(x, z).d) * smoothstep(-8, 10, out);
        // (v3, the coordinator 2026-12-02: "a real mountain massif, not a cylinder with a ring wall": spurs run out
        // along ridges, longer and higher, gullies between; shoulder peaks stand on the flanks; the skirt is broad.)
        const spur = v3 ? spurOf(a) : 0;
        const run = FLANK * (1 + 0.16 * Math.sin(3 * a + 0.4)) * (1 - 0.86 * cut) * (v3 ? 1.25 + 0.95 * spur : 1);
        const t = Math.min(Math.max(out, 0) / run, 1);
        flank = crest * Math.pow(1 - t, v3 ? 2.1 - 0.75 * spur : 1.55);
        if (v3 && !smooth) {
            for (const p of SHOULDERS) {
                const da = Math.abs(((a - p.a + Math.PI * 3) % TAU) - Math.PI);
                flank = smoothMax(flank, crest * p.h * Math.exp(-((out - p.out) ** 2) / (p.r * p.r) - (da * da) / (p.w * p.w)), 4);
            }
            const rugged = 1 - Math.abs(2 * fbm(x * 0.045 + 5, z * 0.045 - 2) - 1);
            flank += 5 * rugged * rugged * smoothstep(0, 0.15, t) * smoothstep(1, 0.6, t) * (1 - cut);
        }
        if (!smooth) {
            const gully = 1 - Math.abs(2 * fbm(Math.cos(a) * 5.5 + 3, Math.sin(a) * 5.5 - 8) - 1);
            const lava = lavaFlow(x, z);
            flank += (-3.2 * gully * gully * smoothstep(0, 0.25, t) * (1 - lava.flow) + 1.6 * lava.flow + 1.5 * lava.levee) * smoothstep(1, 0.75, t);
        }
        flank *= smoothstep(0, 26, Math.max(inland, 0));
    }
    const outer = smoothMax(land, flank, 3);
    if (out > 4) return outer;
    // Inside the rim.
    const shoreR = craterShore(a);
    const foot = Math.max(rimR - WALL, shoreR + 1.5);
    let inner: number;
    if (d >= foot) {
        // The wall: from the bench's back up to the crest, in two steps with a ledge between (cliffs with ledges).
        const back = CRATER.level + 0.45 + 0.24 * (foot - shoreR);
        const t = Math.min((d - foot) / Math.max(rimR - foot, 1), 1);
        const stepped = smooth ? t : 0.5 * smoothstep(0, 0.42, t) + 0.5 * smoothstep(0.58, 1, t) + 0.05 * Math.sin(t * 9 + a * 6);
        inner = back + (crest - back) * Math.min(Math.max(stepped, 0), 1);
    } else if (d >= shoreR) {
        // The bench: meadow rising gently from the shore to the wall's foot.
        inner = CRATER.level + 0.45 + 0.24 * (d - shoreR) + (smooth ? 0 : 0.5 * (fbm(x * 0.16 + 2, z * 0.16 - 5) - 0.5));
    } else {
        // The lake's bed: a shelf under a metre and a half of water (wider on some shores), then the deep middle.
        const q = d / shoreR;
        const shelf = 0.74 + 0.1 * Math.sin(3 * a + 1.0);
        const depth = 0.3 + 1.15 * smoothstep(1, shelf, q) + 8.8 * smoothstep(shelf - 0.06, 0.28, q);
        inner = CRATER.level - depth;
        for (const isle of CRATER_ISLANDS) {
            const r = Math.hypot(x - isle.x, z - isle.z) / isle.r;
            if (r < 1.6) inner = Math.max(inner, CRATER.level + isle.top - (isle.top + 1.6) * r * r);
        }
    }
    return outer + (inner - outer) * smoothstep(4, -2, out);
}

/**
 * Snowmelt rills down the caldera's inner walls (drawn by `render/falls.ts`: thin running water from the rim's snow to
 * the lake, the lake's visible feed): each a line of points down the wall and across the bench, a hand over the ground
 * (`height`), never climbing, ending on the lake.
 */
export function rillPaths(height: (x: number, z: number) => number): Array<Array<{x: number; y: number; z: number; width: number}>> {
    const out: Array<Array<{x: number; y: number; z: number; width: number}>> = [];
    for (const a0 of [-2.75, -2.05, -1.35, -0.62, 0.22, 2.95]) {
        const path: Array<{x: number; y: number; z: number; width: number}> = [];
        const from = rimRadius(a0) - 2.2;
        const to = craterShore(a0) - 0.6;
        const steps = Math.ceil((from - to) / 0.9);
        let last = Infinity;
        for (let k = 0; k <= steps; k++) {
            const t = k / steps;
            const d = from + (to - from) * t;
            // (It wanders a little on its way down.)
            const a = a0 + 0.035 * Math.sin(d * 0.7 + a0 * 9) * t;
            const x = CRATER.x + Math.cos(a) * d;
            const z = CRATER.z + Math.sin(a) * d;
            const y = k === steps ? CRATER.level + 0.03 : Math.max(Math.min(height(x, z) + 0.07, last), CRATER.level + 0.03);
            last = y;
            path.push({x, y, z, width: 0.2 + 0.25 * t});
        }
        out.push(path);
    }
    return out;
}

/** The old volcano's last warmth: two vents at the foot of the back wall, a wisp of steam each (`render/falls.ts`). */
export function steamVents(height: (x: number, z: number) => number): Array<{x: number; y: number; z: number}> {
    return [-1.62, -0.2].map((a) => {
        const d = rimRadius(a) - WALL - 0.8;
        const x = CRATER.x + Math.cos(a) * d;
        const z = CRATER.z + Math.sin(a) * d;
        return {x, y: height(x, z) + 0.1, z};
    });
}

// MARK: - The layouts (WORLD-LAYOUT v3)

/**
 * v3 (docs/ark/world-layout/PLAN.md §3.1, coordinator ruling 3: the volcano on the spine): the same volcano moved whole
 * onto the spine's middle, its highest summit, (−20, −172): every shape here is drawn from CRATER's middle, so the
 * caldera, its lake and islets, the breach, the outlet, the falls (`falls.ts`) and the plunge pool move together and the
 * water still runs from the crater lake over the falls to the river's spring. Its rim stands higher (a stratovolcano of
 * about 100 m, its back the north face: the glacier's), the lake at the same 53.6 m.
 */
export const VOLCANO_SHIFT_V3 = {x: 64, z: -40};
/** v3's plunge pool's water (m): the ground's height at the falls' foot. The river leaves it a hand under. */
export const PLUNGE_POOL_LEVEL_V3 = 20.2;
const V2_VOLCANO = {CRATER, RIM_MEAN, RIM_BACK, CRATER_ISLANDS, OUTLET, PLUNGE_POOL, PLUNGE_SPILL};
const shift = <T extends {x: number; z: number}>(p: T): T => ({...p, x: p.x + VOLCANO_SHIFT_V3.x, z: p.z + VOLCANO_SHIFT_V3.z});
const V3_VOLCANO: typeof V2_VOLCANO = {
    CRATER: shift(V2_VOLCANO.CRATER),
    RIM_MEAN: 77,
    RIM_BACK: 17,
    CRATER_ISLANDS: V2_VOLCANO.CRATER_ISLANDS.map(shift),
    OUTLET: V2_VOLCANO.OUTLET.map(shift),
    // WORLD-ART (the owner: "bottom of waterfall looks real bad"): v2's pool carried over stood 3 m over v3's ground at
    // the cliff's foot (22 m there, the pool's water 24.9), its banks a ledge in the air and its 1.8 m spill a ribbon
    // falling off it. v3's pool is at the foot's own height, wider than the sheet (32 m against 21–24), deep under where
    // the sheet strikes, and it spills over a notch as wide as the river it feeds (`fields.ts` UPPER_COURSE_V3).
    PLUNGE_POOL: {x: -36.8, z: -122.6, rx: 16, rz: 6.2, level: PLUNGE_POOL_LEVEL_V3},
    PLUNGE_SPILL: {x: -36.6, z: -116.9, w: 6}
};
onWildLayout((layout) => {
    ({CRATER, RIM_MEAN, RIM_BACK, CRATER_ISLANDS, OUTLET, PLUNGE_POOL, PLUNGE_SPILL} = layout === "v3" ? V3_VOLCANO : V2_VOLCANO);
    OUTLET_SEGMENTS = outletSegments();
    OUTLET_BOX = outletBox();
});
