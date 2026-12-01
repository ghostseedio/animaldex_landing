/**
 * Legless bodies on land (motion pass lane L2): snakes, legless lizards, caecilians, worms, millipedes.
 *
 * - Lateral undulation (serpentine): the body follows its own track. A wave of 1.6 lengths' worth of bends runs back
 *   along the body exactly as fast as the body goes forward (no slip: a cycle carries it one wavelength), so every
 *   point traces the same S-curve on the ground (Gray 1946; Hu et al. 2009).
 * - Sidewinding (only where the stored text says: the sidewinder, the desert horned viper): the body lies across its
 *   way, about 55° to it; a sideways wave and a lifting wave a quarter beat apart, so only short sections touch the
 *   sand while the rest is carried over (Marvi et al. 2014). A cycle carries it about 0.45 body lengths.
 * - Rectilinear (heavy pythons, boas and vipers when slow; stored text for the rock python): straight, the belly's
 *   muscles ripple from head to tail, a cycle carries it a tenth of a length; faster, it undulates.
 * - Peristalsis (earthworms, leeches): waves of stretching and squeezing run back along the body.
 * - Glide (millipedes, flatworms): straight, a fine ripple of its many legs or cilia.
 *
 * All played by the distance the animal moves (`leglessCycles`), so a still snake is still and a fast one undulates
 * fast; the shader and the chain driver read `leglessShape` for one frame. Visual only.
 *
 * PETS-RIG stage 9 (the snakes; pets REFERENCE section 10): the numbers are measured ones now.
 * - Lateral undulation: wavelength 0.4 ± 0.1 body lengths and amplitude 0.1 ± 0.03 (Hu et al. 2009, PNAS 106:10081,
 *   juvenile milk snakes, L 30 cm, period 2 s); Marvi et al. 2013 give 0.1-0.14 L for slithering. On the Ark's ground
 *   (grass, stones: push points) no slip (Gray 1946; Gray & Lissmann 1950), so a cycle carries it one wavelength and
 *   the beat is its speed over 0.4 L. A rigged snake's chain lies on the head's own trail (`SnakeTrail`): every point
 *   where the head was, on the ground under it, so a turn is traced, never spun.
 * - Rectilinear (Marvi, Bridges & Hu 2013, J R Soc Interface 10:20130188; boas 53-176 cm, a Gaboon viper 120 cm):
 *   the body straight; waves of stretching run back along it at a wavelength of 0.35 ± 0.14 L (two to three on the
 *   body), amplitude 0.01 L (a strain of 2π·0.01/0.35 ≈ 0.18); speed 0.0275·L cm/s and frequency 0.0028·L Hz (L in
 *   cm), so a cycle carries it V/f ≈ 9.8 cm whatever its size (`rectilinearAdvance`).
 */

import type {LeglessMode} from "@/ark-scene/locomotion/styles";

export type LeglessParams = {
    /** Bends on the body (wavelengths). */
    waves: number;
    /** The sideways swing (share of the length) and the envelope's head share (the wave is nearly even along it). */
    side: number;
    head: number;
    /** The lifting wave (share of the length) and its lead on the sideways one (beats). */
    lift: number;
    liftLead: number;
    /** The stretch-and-squeeze wave's size (share of each part's length). */
    stretch: number;
    /** Body lengths a cycle carries it. */
    advance: number;
    /** The body's angle to its way (radians; sidewinding). */
    across: number;
};

export const LEGLESS: Readonly<Record<LeglessMode, LeglessParams>> = {
    lateral: {waves: 2.5, side: 0.1, head: 0.85, lift: 0, liftLead: 0, stretch: 0, advance: 0.4, across: 0},
    sidewind: {waves: 1.3, side: 0.12, head: 0.7, lift: 0.045, liftLead: 0.25, stretch: 0, advance: 0.45, across: 0.95},
    rectilinear: {waves: 1 / 0.35, side: 0, head: 1, lift: 0.008, liftLead: 0, stretch: 0.18, advance: 0.1, across: 0},
    peristaltic: {waves: 2, side: 0.01, head: 1, lift: 0.004, liftLead: 0, stretch: 0.09, advance: 0.12, across: 0},
    glide: {waves: 6, side: 0, head: 1, lift: 0.003, liftLead: 0, stretch: 0, advance: 0.35, across: 0}
};

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);
const smooth = (v: number) => {
    const c = clamp(v, 0, 1);
    return c * c * (3 - 2 * c);
};

/**
 * The mode it moves in now: a rectilinear snake creeps straight only when barely moving and undulates from a tenth of
 * a length a second (blended from 0.03), so `blend` is the share of lateral undulation. (ARK-ANIM, decision 447: at
 * the Ark's walking paces the pythons, boas and vipers crept straight, and read as sliding along the floor.)
 */
export function leglessMode(mode: LeglessMode, speedBLs: number): {mode: LeglessMode; blend: number} {
    if (mode !== "rectilinear") return {mode, blend: mode === "lateral" ? 1 : 0};
    const blend = smooth((speedBLs - 0.03) / 0.07);
    return {mode: blend > 0.5 ? "lateral" : "rectilinear", blend};
}

/** Marvi et al. 2013: a rectilinear cycle carries a snake V/f = 0.0275 L / 0.0028 L ≈ 0.098 m (their 0.5-1.8 m snakes). */
export const RECTILINEAR_STEP_M = 0.0275 / 0.0028 / 100;

/** A rectilinear cycle's advance in body lengths for a snake `lengthM` long (held to their range's 0.05-0.2). */
export function rectilinearAdvance(lengthM?: number): number {
    if (!(lengthM && lengthM > 0)) return LEGLESS.rectilinear.advance;
    return clamp(RECTILINEAR_STEP_M / lengthM, 0.05, 0.2);
}

/** One frame's wave constants for a mode and a lateral blend (rectilinear to lateral); `lengthM` its true length. */
export function leglessShape(mode: LeglessMode, blend = mode === "lateral" ? 1 : 0, lengthM?: number): LeglessParams {
    if (mode !== "rectilinear") return LEGLESS[mode];
    const a = {...LEGLESS.rectilinear, advance: rectilinearAdvance(lengthM)};
    const b = LEGLESS.lateral;
    const k = clamp(blend, 0, 1);
    const mix = (x: number, y: number) => x + (y - x) * k;
    return {waves: mix(a.waves, b.waves), side: mix(a.side, b.side), head: mix(a.head, b.head), lift: mix(a.lift, b.lift), liftLead: 0, stretch: mix(a.stretch, b.stretch), advance: mix(a.advance, b.advance), across: 0};
}

/** Per animal, per viewer (visual only): cycles moved, its eased speed (body lengths a second). */
export type LeglessMemory = {cycles: number; speed: number};

export function newLeglessMemory(seed = 0): LeglessMemory {
    return {cycles: seed, speed: 0};
}

/** Cycles on after moving `distance` metres in `dt` seconds at length `lengthM` (by the distance: no slip). */
export function leglessCycles(memory: LeglessMemory, mode: LeglessMode, distance: number, dt: number, lengthM: number): LeglessMemory {
    const L = Math.max(lengthM, 0.01);
    const moved = Math.max(distance, 0) / L;
    if (dt > 0) memory.speed += (moved / dt - memory.speed) * Math.min(dt * 3, 1);
    const shape = leglessShape(mode, leglessMode(mode, memory.speed).blend, L);
    // (A jump to a new spot is no crawl: at most two cycles in a frame.)
    memory.cycles = (memory.cycles + Math.min(moved / shape.advance, 2)) % 4096;
    return memory;
}

/**
 * The body at a point s (0 head ... 1 tail, share of the length) for `cycles`: its sideways offset and lift (shares of
 * the length) and its local stretch. The wave travels back along the body one wavelength a cycle.
 */
export function leglessPoint(shape: LeglessParams, s: number, cycles: number): {side: number; lift: number; stretch: number} {
    const t = clamp(s, 0, 1);
    const env = shape.head + (1 - shape.head) * t;
    const a = 2 * Math.PI * (cycles - t * shape.waves);
    return {
        side: shape.side * env * Math.sin(a),
        lift: shape.lift * Math.max(Math.sin(a + 2 * Math.PI * shape.liftLead), 0),
        stretch: shape.stretch * Math.sin(a)
    };
}

/**
 * How much the body slips sideways against its own track (0: every point on the head's S-curve), for the CI's
 * no-slip check: the body moves forward `advance` lengths a cycle; each point's sideways offset is compared with the
 * head's when the head was where that point is now, over a cycle; the mean difference over the wave's own swing.
 */
export function leglessSlip(mode: LeglessMode, samples = 24): number {
    const shape = leglessShape(mode);
    if (shape.side <= 0 || shape.across !== 0) return 0;
    let sum = 0;
    let n = 0;
    for (let i = 0; i < samples; i++) {
        const c = i / samples;
        for (let k = 1; k <= 8; k++) {
            const s = k / 8;
            // When the head was s lengths back along the way, it was s / advance cycles ago.
            const head = leglessPoint(shape, 0, c - s / shape.advance).side / (shape.head || 1);
            const here = leglessPoint(shape, s, c).side / (shape.head + (1 - shape.head) * s);
            sum += Math.abs(here - head);
            n++;
        }
    }
    return sum / n / shape.side;
}

/** The shader's constants for a mode (`animal-material.ts` MOTION_BODY, the legless branch). */
export function leglessUniforms(mode: LeglessMode): {motionHead: number; motionPower: number; motionWaves: number; motionTip: number; motionLift: number; motionStretch: number} {
    const p = LEGLESS[mode];
    return {motionHead: p.head, motionPower: 1, motionWaves: p.waves, motionTip: p.side, motionLift: p.lift, motionStretch: p.stretch};
}

/** A sidewinder's heading offset: its body lies across its way (radians, to the side its seed picks). */
export function sidewindYaw(seed: number): number {
    return (seed < 0.5 ? 1 : -1) * LEGLESS.sidewind.across;
}

/**
 * PETS-RIG stage 9: the head's way on the ground (world x, z), newest last, points `spacing` metres apart, long enough
 * for the body; a rigged snake's chain is laid along it (`trailAt`), each point where the head was. Preallocated.
 */
export type SnakeTrail = {x: Float64Array; z: Float64Array; start: number; count: number; spacing: number; headX: number; headZ: number; has: boolean};

export function newSnakeTrail(capacity = 160): SnakeTrail {
    return {x: new Float64Array(capacity), z: new Float64Array(capacity), start: 0, count: 0, spacing: 0.01, headX: 0, headZ: 0, has: false};
}

const trailIndex = (trail: SnakeTrail, k: number) => (trail.start + k) % trail.x.length;

/** Start the trail afresh: the body laid straight back from the head along `yaw` (atan2(dx, dz)), `bodyM` long. */
export function resetSnakeTrail(trail: SnakeTrail, headX: number, headZ: number, yaw: number, bodyM: number): void {
    const cap = trail.x.length;
    trail.spacing = Math.max((bodyM * 1.15) / (cap - 2), 1e-4);
    trail.start = 0;
    trail.count = cap - 1;
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    // Oldest first: the tail end furthest back.
    for (let k = 0; k < trail.count; k++) {
        const back = (trail.count - 1 - k) * trail.spacing;
        trail.x[k] = headX - fx * back;
        trail.z[k] = headZ - fz * back;
    }
    trail.headX = headX;
    trail.headZ = headZ;
    trail.has = true;
}

/** The head now at (x, z): a point laid every `spacing` metres it has come since the last (the oldest dropped). */
export function pushSnakeTrail(trail: SnakeTrail, x: number, z: number): void {
    trail.headX = x;
    trail.headZ = z;
    const cap = trail.x.length;
    for (let guard = 0; guard < cap; guard++) {
        const last = trailIndex(trail, trail.count - 1);
        const dx = x - trail.x[last];
        const dz = z - trail.z[last];
        const d = Math.hypot(dx, dz);
        if (d < trail.spacing) return;
        const nx = trail.x[last] + (dx / d) * trail.spacing;
        const nz = trail.z[last] + (dz / d) * trail.spacing;
        if (trail.count < cap) trail.count++;
        else trail.start = (trail.start + 1) % cap;
        const at = trailIndex(trail, trail.count - 1);
        trail.x[at] = nx;
        trail.z[at] = nz;
    }
}

/** The point `back` metres behind the head along its way (the oldest point if the trail is shorter). */
export function trailAt(trail: SnakeTrail, back: number, out: {x: number; z: number}): {x: number; z: number} {
    let px = trail.headX;
    let pz = trail.headZ;
    let walked = 0;
    for (let k = trail.count - 1; k >= 0; k--) {
        const i = trailIndex(trail, k);
        const seg = Math.hypot(trail.x[i] - px, trail.z[i] - pz);
        if (walked + seg >= back && seg > 0) {
            const t = (back - walked) / seg;
            out.x = px + (trail.x[i] - px) * t;
            out.z = pz + (trail.z[i] - pz) * t;
            return out;
        }
        walked += seg;
        px = trail.x[i];
        pz = trail.z[i];
    }
    out.x = px;
    out.z = pz;
    return out;
}

/**
 * The head's sideways weave off its course (metres, to its right) after `travelled` metres: amplitude `amp`, wavelength
 * `wavelength` (lateral undulation, Hu et al. 2009: 0.1 L and 0.4 L). The body lies on the head's path, so this is
 * the S every point of it traces.
 */
export function headWeave(travelled: number, amp: number, wavelength: number): number {
    return amp * Math.sin((2 * Math.PI * travelled) / Math.max(wavelength, 1e-4));
}

/** The rectilinear stretch wave: point `s` (share of the length from the head) displaced forward by this share of the length. */
export function rectilinearShift(shape: LeglessParams, s: number, cycles: number): number {
    // Strain amplitude `stretch` over a wavelength of 1 / waves lengths: displacement amplitude stretch / (2π waves).
    const amp = shape.stretch / (2 * Math.PI * Math.max(shape.waves, 0.1));
    return amp * Math.sin(2 * Math.PI * (cycles - s * shape.waves));
}

/**
 * Start the trail from a body as it lies now: `xs`, `zs` its points head first (world), the way on straight back past
 * the last for a share more, resampled every `spacing`. A coiled or resting snake sets off from its own shape.
 */
export function seedSnakeTrail(trail: SnakeTrail, xs: readonly number[], zs: readonly number[], bodyM: number): void {
    const n = xs.length;
    const cap = trail.x.length;
    trail.spacing = Math.max((bodyM * 1.15) / (cap - 2), 1e-4);
    // Walk the polyline from the head back, a point every `spacing`, newest (the head) last in the buffer.
    const pts: number[] = [];
    let k = 0;
    let px = xs[0];
    let pz = zs[0];
    let need = 0;
    const extend = n >= 2 ? {x: xs[n - 1] - xs[n - 2], z: zs[n - 1] - zs[n - 2]} : {x: 0, z: -1};
    const el = Math.hypot(extend.x, extend.z) || 1;
    while (pts.length / 2 < cap - 1) {
        const nx = k + 1 < n ? xs[k + 1] : px + (extend.x / el) * trail.spacing * 4;
        const nz = k + 1 < n ? zs[k + 1] : pz + (extend.z / el) * trail.spacing * 4;
        const seg = Math.hypot(nx - px, nz - pz);
        if (seg < 1e-9) {
            k++;
            px = nx;
            pz = nz;
            if (k > n + cap) break;
            continue;
        }
        if (need <= seg) {
            px += ((nx - px) * need) / seg;
            pz += ((nz - pz) * need) / seg;
            pts.push(px, pz);
            need = trail.spacing;
        } else {
            need -= seg;
            px = nx;
            pz = nz;
            k++;
        }
    }
    const count = pts.length / 2;
    trail.start = 0;
    trail.count = count;
    for (let i = 0; i < count; i++) {
        // pts[0] is the head: newest last.
        trail.x[count - 1 - i] = pts[2 * i];
        trail.z[count - 1 - i] = pts[2 * i + 1];
    }
    trail.headX = xs[0];
    trail.headZ = zs[0];
    trail.has = true;
}
