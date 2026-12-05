/**
 * CARCASSES (owner, 2026-12-02: "how about dead bodies, some animals feed off them and carcasses - is that in place?"):
 * how a carcass the engine keeps (`ark_food_only`, AnimalDex docs/ark/ark-food-only.md 3.4) is drawn, and a scavenger's
 * visit to it from a carrion `meal` record (`when: 'carrion'`, `carcassOf`, `encounter.prey` the carcass's spot).
 *
 * - **Decay** by the engine's own clock: the carcass's death and its end (Ark days, the record's `encounter.carcass`
 *   {died, until}; the engine's carcassDays: 3·kg^0.25 days, ×0.7 hot, ×2 polar). Stages after Payne 1965 (Ecology
 *   46:592, the carrion stages): fresh, bloated, flattened (active and advanced decay: deflated, the skin drying down
 *   onto the frame), bones (dry remains). With no clock on the record the carcass is drawn as it lies (no stage made up).
 * - **The visit**: a walker walks in; a flyer (a vulture, a crow) comes in high, circles down over it and lands
 *   (Houston 1979: Gyps vultures find carcasses by sight, circling down). It feeds with glances up, then goes.
 *
 * Pure: the same for every viewer. No position is made up: the spot and the scavenger's start are the record's.
 */

export type CarcassStage = "fresh" | "bloated" | "flattened" | "bones";

/** Where the stages begin, as shares of its life (death to its end on the engine's clock): a reading of Payne 1965's timings. */
export const STAGE_FROM: Record<CarcassStage, number> = {fresh: 0, bloated: 0.12, flattened: 0.35, bones: 0.8};

/** The stage at `arkDay` (and how far into its life, 0–1), or null with no clock (drawn as it lies). */
export function carcassStage(clock: {died: number; until: number} | null | undefined, arkDay: number): {stage: CarcassStage; k: number} | null {
    if (!clock || !(clock.until > clock.died) || !Number.isFinite(arkDay)) return null;
    const k = Math.min(Math.max((arkDay - clock.died) / (clock.until - clock.died), 0), 1);
    const stage: CarcassStage = k >= STAGE_FROM.bones ? "bones" : k >= STAGE_FROM.flattened ? "flattened" : k >= STAGE_FROM.bloated ? "bloated" : "fresh";
    return {stage, k};
}

/** How the carcass is drawn at its stage: its girth, sunk into the ground, darkened, or gone to bones (its model hidden). */
export function carcassLook(at: {stage: CarcassStage; k: number} | null): {scale: number; flatten: number; dim: number; sink: number; bones: boolean} {
    if (!at) return {scale: 1, flatten: 1, dim: 0, sink: 0, bones: false};
    switch (at.stage) {
        case "fresh":
            return {scale: 1, flatten: 1, dim: 0, sink: 0, bones: false};
        case "bloated": {
            const u = (at.k - STAGE_FROM.bloated) / (STAGE_FROM.flattened - STAGE_FROM.bloated);
            return {scale: 1 + 0.08 * Math.sin(Math.PI * Math.min(u * 1.2, 1)), flatten: 1, dim: 0.12, sink: 0, bones: false};
        }
        case "flattened": {
            const u = (at.k - STAGE_FROM.flattened) / (STAGE_FROM.bones - STAGE_FROM.flattened);
            return {scale: 1, flatten: 1 - 0.5 * u, dim: 0.25 + 0.25 * u, sink: 0.15 + 0.2 * u, bones: false};
        }
        case "bones":
            return {scale: 1, flatten: 0.4, dim: 0.6, sink: 0.4, bones: true};
    }
}

/** The golden angle (rad): successive places round a carcass never fall on one side. */
export const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

export type CarrionVisit = {
    id: string;
    flies: boolean;
    from: {x: number; z: number; base: number};
    /** Where it feeds: at the carcass's edge, facing it. */
    at: {x: number; z: number; base: number; yaw: number};
    spot: {x: number; z: number; base: number};
    /** s after the record's step: on its way until `arrive` (a flyer circling down over its last part), feeding to `leave`. */
    arrive: number;
    leave: number;
    /** A flyer's circling: its radius at the start of it and the turns. */
    circle: {from: number; radius: number; turns: number} | null;
};

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (t: number) => {
    const c = Math.min(Math.max(t, 0), 1);
    return c * c * (3 - 2 * c);
};
const heading = (dx: number, dz: number) => Math.atan2(dx, dz);

/** The visit from the record (pure): from its foray's place (`encounter.predator`) to the carcass (`encounter.prey`). */
export function carrionVisit(input: {id: string; flies: boolean; length: number; walk: number; from: {x: number; z: number; base: number}; spot: {x: number; z: number; base: number}; carcassLength: number; feedSeconds: number; ground: (x: number, z: number) => number; /** SCAVENGER CROWDS: its place in the crowd at the carcass (1: the first, or alone). */ place?: number}): CarrionVisit {
    const dx = input.spot.x - input.from.x;
    const dz = input.spot.z - input.from.z;
    const d = Math.max(Math.hypot(dx, dz), 0.01);
    // (SCAVENGER CROWDS, app DECISIONS 650: the ones after the first round the carcass by the golden angle from the side
    // it came in on, so no two feed on the same side; the first, or one alone, at its own side.)
    const towards = heading(dx, dz) + ((input.place ?? 1) - 1) * GOLDEN_ANGLE;
    const stop = input.carcassLength * 0.5 + input.length * 0.45;
    const at = {x: input.spot.x - Math.sin(towards) * stop, z: input.spot.z - Math.cos(towards) * stop, yaw: towards};
    const pace = input.flies ? Math.max(input.walk * 6, 6) : Math.max(input.walk, 0.4);
    const travel = Math.min(Math.max(Math.max(d - stop, 0) / pace, 3), 25);
    // (A flyer: the circling down, about two turns over the carcass, after its way there.)
    const circle = input.flies ? {from: travel, radius: Math.max(4, input.length * 6), turns: 1.75} : null;
    const arrive = travel + (circle ? 9 : 0);
    return {id: input.id, flies: input.flies, from: input.from, at: {...at, base: input.ground(at.x, at.z)}, spot: input.spot, arrive, leave: arrive + input.feedSeconds, circle};
}

/** The scavenger's place and doing on its way in (u from 0 to `arrive`); feeding is the meals' `feedBeatAt` after that. */
export function carrionApproachAt(v: CarrionVisit, u: number): {x: number; z: number; base: number; yaw: number; state: string; speed: number; pitch: number} {
    if (!v.circle || u < v.circle.from) {
        // Straight in (a flyer high, a walker on the ground) to the circle's start or the carcass.
        const end = v.circle ? v.circle.from : v.arrive;
        const k = ease(u / Math.max(end, 0.1));
        const target = v.circle ? {x: v.spot.x + v.circle.radius, z: v.spot.z} : v.at;
        const x = lerp(v.from.x, target.x, k);
        const z = lerp(v.from.z, target.z, k);
        const high = v.circle ? Math.max(12, v.circle.radius * 2.5) : 0;
        const base = v.circle ? lerp(v.from.base, v.spot.base + high, Math.min(k * 1.6, 1)) : lerp(v.from.base, v.at.base, k);
        const speed = Math.hypot(target.x - v.from.x, target.z - v.from.z) / Math.max(end, 0.1);
        return {x, z, base, yaw: heading(target.x - v.from.x + 1e-9, target.z - v.from.z), state: v.circle ? "fly" : "walk", speed, pitch: 0};
    }
    // Circling down over it on still wings, the circle closing in, then the landing at its edge.
    const span = v.arrive - v.circle.from;
    const k = Math.min(Math.max((u - v.circle.from) / span, 0), 1);
    const a = k * v.circle.turns * Math.PI * 2;
    const r = lerp(v.circle.radius, 0.2, ease(k / 0.9));
    const high = Math.max(12, v.circle.radius * 2.5);
    const land = ease((k - 0.82) / 0.18);
    const cx = v.spot.x + Math.cos(a) * r;
    const cz = v.spot.z + Math.sin(a) * r;
    const x = lerp(cx, v.at.x, land);
    const z = lerp(cz, v.at.z, land);
    const base = lerp(v.spot.base + high * (1 - ease(k / 0.85)) + 0.6, v.at.base, land);
    // (Its heading along the circle: the tangent.)
    const yaw = land > 0.5 ? v.at.yaw : heading(-Math.sin(a), Math.cos(a));
    return {x, z, base, yaw, state: k > 0.85 ? "land" : "glide", speed: (r * v.circle.turns * Math.PI * 2) / Math.max(span, 0.1), pitch: k > 0.85 ? -0.15 : 0.05};
}
