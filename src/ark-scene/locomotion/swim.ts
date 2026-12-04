/**
 * Swimming bodies (motion pass lane L2): how each kind of swimmer bends, and how fast it beats for how fast it goes.
 *
 * The wave: a lateral (or, for whales, dolphins, manatees and flatfish, up-and-down) bend that runs from the head to
 * the tail, `envelope(s) · sin 2π(phase − s · waves)` with s = 0 at the head and 1 at the tail tip. Its shape is the
 * swimming mode's (Lindsey 1978; Sfakiotakis 1999):
 * - anguilliform (eels, lampreys, sea snakes): the whole body, a wave and a bit on it;
 * - subcarangiform (most fish): the rear half;
 * - carangiform (jacks, herring): the rear third;
 * - thunniform (tuna, mako, swordfish): only the peduncle and the crescent tail;
 * - fin-driven (boxfish, puffers, seahorses) and labriform (wrasses, damsels): the body nearly still, a light tail;
 * - flatfish: lying on its side, the whole flat body ripples up and down;
 * - rajiform (stingrays): a wave runs front to back along the fin's edge; mobuliform (mantas, eagle rays): big slow
 *   flaps of the wing-like fins;
 * - cetacean and sirenian: up and down, the flukes.
 *
 * Soft bodies (no body wave: `body`, drawn by the near shader's own branch, `softBody` below is its reference):
 * - medusoid (jellyfish): the bell pulses: a quick contraction (the bell narrows and lengthens along its axis, the
 *   rim drawn in) and a slower relaxation, about a third of the cycle in the power stroke (Colin & Costello 2002;
 *   Gemmell 2013, Aurelia ~0.5-1 Hz); the tentacles and oral arms follow the rim late and trail;
 * - octopod (octopuses, the vampire squid, the nautilus): the arms wave, each by its distance from the mantle (the
 *   tips most), a wave running out along them, each arm on its own phase; the mantle breathes slowly;
 * - teuthoid (squids, cuttlefish, the ram's horn squid): the fins ripple front to back along the mantle (Hoar 1994:
 *   fins carry slow swimming), twice a beat, and once a beat the mantle contracts in a jet, the arms drawn together;
 * - hippocampine (seahorses: SEAHORSE, owner 12-05): upright, the body still, driven by the dorsal fin, whose rays beat
 *   side to side 30-42 times a second (Ashley-Ross 2002, J. Exp. Zool. 293:561; Consi et al. 2001), a wave running up
 *   the fin: far past what a frame shows, so drawn as a shimmer at the shown cap. Still (holding on by its tail, or
 *   resting) the fin rests and the tail draws in its curl (`dorsalGain`: the channel's gain is its fin, 0 held).
 *
 * The rate: a beat carries the body a stride of 0.4 (eels) to 0.9 (tuna, dolphins) body lengths (Bainbridge 1958:
 * speed ∝ tail-beat rate; Videler 1993), so f = f_hold + speed / (stride · L). Played by the distance swum
 * (`swimCycles`), a burst beats faster by itself and a still fish only fins.
 *
 * Visual only; nothing here moves an animal.
 */

import type {SwimStyle} from "@/ark-scene/locomotion/styles";

export type SwimParams = {
    /** Bend side to side (x) or up and down (y, in the model's space). */
    axis: "x" | "y";
    /** The envelope h + (1 - h) s^p: the head's share and how fast it grows to the tail. */
    head: number;
    power: number;
    /** Wavelengths on the body (a ray's: along its fin, front to back). */
    waves: number;
    /** Body lengths a beat carries it. */
    stride: number;
    /** The tail tip's swing (share of the length, half of side to side); a ray's: of its half span. */
    tip: number;
    /** Beats a second when it holds still (fins), and the fastest beat it makes. */
    hold: number;
    maxHz: number;
    /** A ray's fins: the wave runs along the fin's edge (`wave`) or the fin flaps as a wing (`flap`). */
    fin?: "wave" | "flap";
    /** A soft body (`softBody`): a jelly's bell, an octopus's arms, a squid's fins and mantle jet; its default shape. */
    body?: "bell" | "arms" | "jet" | "dorsal";
    shape?: number;
};

export const SWIM: Readonly<Record<SwimStyle, SwimParams>> = {
    anguilliform: {axis: "x", head: 0.3, power: 1.2, waves: 1.2, stride: 0.42, tip: 0.08, hold: 0.25, maxHz: 6},
    subcarangiform: {axis: "x", head: 0.1, power: 2, waves: 0.9, stride: 0.6, tip: 0.1, hold: 0.35, maxHz: 14},
    carangiform: {axis: "x", head: 0.05, power: 2.6, waves: 0.8, stride: 0.7, tip: 0.1, hold: 0.35, maxHz: 16},
    thunniform: {axis: "x", head: 0.03, power: 4, waves: 0.65, stride: 0.85, tip: 0.09, hold: 0.3, maxHz: 12},
    ostraciiform: {axis: "x", head: 0, power: 5, waves: 0.3, stride: 0.22, tip: 0.05, hold: 0.6, maxHz: 6},
    labriform: {axis: "x", head: 0.05, power: 3, waves: 0.5, stride: 0.3, tip: 0.04, hold: 0.7, maxHz: 6},
    flatfish: {axis: "y", head: 0.25, power: 1.3, waves: 1.1, stride: 0.45, tip: 0.07, hold: 0.2, maxHz: 6},
    rajiform: {axis: "y", head: 0.1, power: 2, waves: 1.3, stride: 0.45, tip: 0.1, hold: 0.25, maxHz: 3, fin: "wave"},
    mobuliform: {axis: "y", head: 0.05, power: 2, waves: 0.35, stride: 0.9, tip: 0.32, hold: 0.15, maxHz: 1.5, fin: "flap"},
    cetacean: {axis: "y", head: 0.04, power: 3, waves: 0.6, stride: 0.85, tip: 0.1, hold: 0.08, maxHz: 3},
    sirenian: {axis: "y", head: 0.05, power: 2.5, waves: 0.55, stride: 0.55, tip: 0.08, hold: 0.06, maxHz: 1.2},
    // (Soft bodies: `tip` is the pulse's or the wave's size, `waves` how far the wave runs along the arms or tentacles;
    // `head`, `power` unused. A pulse carries a jelly about a third of its length; an octopus hovering waves its arms
    // slowly; a squid's beat is its jet, the fins rippling twice a beat, 1-3 Hz cruising. Only whole multiples of the
    // beat: the body channel's phase wraps every beat.)
    medusoid: {axis: "x", head: 0, power: 1, waves: 1.2, stride: 0.35, tip: 0.22, hold: 0.6, maxHz: 1.6, body: "bell", shape: 0.3},
    octopod: {axis: "x", head: 0, power: 1, waves: 1.0, stride: 0.5, tip: 0.14, hold: 0.3, maxHz: 1.5, body: "arms", shape: 0.5},
    teuthoid: {axis: "x", head: 0, power: 1, waves: 1.5, stride: 0.6, tip: 0.1, hold: 0.5, maxHz: 1.5, body: "jet", shape: 0.72},
    // (A seahorse: `tip` the fin rays' swing over their length, `waves` the ripples up the fin's base; the beat always at
    // the shown cap (its true 30-42 Hz is a shimmer), its size by how it swims, `dorsalGain`. `shape` the trunk's back edge.)
    hippocampine: {axis: "x", head: 0, power: 1, waves: 2.5, stride: 0.02, tip: 0.45, hold: 30, maxHz: 70, body: "dorsal", shape: 0.45}
};

/** The shader's mode per soft body (`motionFin` 3, 4, 5; 0-2 are the rays' fins). */
export const SOFT_BODY_FIN: Readonly<Record<"bell" | "arms" | "jet" | "dorsal", number>> = {bell: 3, arms: 4, jet: 5, dorsal: 6};

/** SEAHORSE: the dorsal fin's band, a share of the model's height (measured on the three live models: 0.35-0.65). */
export const DORSAL_BAND: readonly [number, number] = [0.33, 0.66];
/** SEAHORSE: how far a held seahorse's tail draws in its curl (radians at the tip), and where the tail starts (share of the height). */
export const TAIL_CURL = 0.45;
export const TAIL_TOP = 0.3;

/**
 * A seahorse's fin by how it swims (body lengths a second): still (holding on, resting) it rests (0); off its hold,
 * hovering or drifting a hundredth of a length a second or more, it beats, full from a tenth of a length a second.
 */
export function dorsalGain(speedBLs: number): number {
    return clamp((speedBLs - 0.02) / 0.08, 0, 1);
}

/** The fastest beat shown (Hz): six or more frames a beat at 60 fps. */
export const SWIM_DISPLAY_HZ = 8;

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);

/** The wave's size along the body (0 at the head end ... 1 at the tail): h + (1 - h) s^p. */
export function swimEnvelope(style: SwimStyle, s: number): number {
    const p = SWIM[style];
    return p.head + (1 - p.head) * clamp(s, 0, 1) ** p.power;
}

/** The tail-beat rate (Hz, true) for a speed in body lengths a second. */
export function tailBeatHz(speedBLs: number, style: SwimStyle): number {
    const p = SWIM[style];
    return clamp(p.hold + Math.max(speedBLs, 0) / p.stride, p.hold, p.maxHz);
}

/**
 * Cruise and burst paces (body lengths a second and m/s) for a swimmer of this length (m) and style (L7's chases read
 * these). Cruise U = 1.1 L^0.45 m/s, at most 4 (small fish 3-4 body lengths a second, a dolphin 0.7, a blue whale
 * 0.15); tuna and mako 1.5 times that. A burst 6 times cruise for a small fish down to twice for a whale.
 */
export function swimPaces(lengthM: number, style: SwimStyle): {cruiseBLs: number; burstBLs: number; cruise: number; burst: number} {
    const L = Math.max(lengthM, 0.01);
    const fast = style === "thunniform" ? 1.5 : style === "ostraciiform" || style === "labriform" ? 0.6 : style === "sirenian" ? 0.5 : style === "medusoid" || style === "hippocampine" ? 0.15 : style === "octopod" ? 0.5 : 1;
    const cruise = clamp(1.1 * L ** 0.45 * fast, 0.08, 4);
    const burst = cruise * clamp(4 * L ** -0.2, 1.8, 6);
    return {cruiseBLs: cruise / L, burstBLs: burst / L, cruise, burst};
}

/**
 * The bend at a point of the body (share of the body length), for a phase in beats: the reference the shader's GLSL
 * mirrors (`animal-material.ts` MOTION_BODY) and the tests measure.
 */
export function swimBend(style: SwimStyle, s: number, phase: number, gain = 1): number {
    const p = SWIM[style];
    return p.tip * gain * swimEnvelope(style, s) * Math.sin(2 * Math.PI * (phase - clamp(s, 0, 1) * p.waves));
}

/** The model's box the soft-body shader reads (the near material's motion uniforms: `motionUniforms`). */
export type SoftBox = {rear: number; mid: number; bottom: number; top: number; span: number};

const smooth = (a: number, b: number, x: number) => {
    const t = clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
};

/** A jelly's pulse over one beat (0..1 of the cycle): a quick contraction (0 -> 1 in 0.3), a slow relaxation. */
export function bellPulse(u: number): number {
    const f = u - Math.floor(u);
    return f < 0.3 ? smooth(0, 0.3, f) : 1 - smooth(0.3, 1, f);
}

/**
 * A soft body's point moved (model space), at `beat` radians, `gain` its size (the channel's gain): the reference the
 * near shader's GLSL mirrors (`animal-material.ts` MOTION_BODY, `motionFin` 3-5) and the tests measure.
 */
export function softBody(style: SwimStyle, p: [number, number, number], beat: number, box: SoftBox, gain = 1, shape?: number | null): [number, number, number] {
    const prm = SWIM[style];
    if (!prm.body) return p;
    let [x, y, z] = p;
    const amp = prm.tip * gain;
    const j = shape ?? prm.shape ?? 0.5;
    const H = Math.max(box.top - box.bottom, 1e-3);
    const Lz = Math.max(2 * (box.mid - box.rear), 1e-3);
    const ym = (box.top + box.bottom) / 2;
    if (prm.body === "bell") {
        const h = (y - box.bottom) / H;
        const hb = 1 - j;
        const u = beat / (2 * Math.PI);
        const c = bellPulse(u);
        const bell = smooth(hb - 0.04, hb + 0.04, h);
        const rim = 1 - clamp((h - hb) / Math.max(j, 0.01), 0, 1);
        let rz = z - box.mid;
        const k = amp * c * bell * (0.35 + 0.65 * rim);
        const dist = clamp((hb - h) / Math.max(hb, 0.01), 0, 1);
        const cl = bellPulse(u - dist * prm.waves * 0.5);
        const k2 = amp * cl * (1 - bell) * (1 - dist) * 0.8;
        const ang = Math.atan2(rz, x);
        const sway = amp * 0.12 * H * dist ** 1.5;
        x = x * (1 - k - k2) + sway * Math.sin(beat - dist * prm.waves * 2 * Math.PI + ang * 2);
        rz = rz * (1 - k - k2) + 0.7 * sway * Math.cos(beat + 1.1 - dist * prm.waves * 2 * Math.PI + ang * 2);
        y = box.top - (box.top - y) * (1 + 0.5 * amp * c * bell) - j * H * 0.5 * amp * cl * (1 - bell) * (1 - 0.5 * dist);
        z = box.mid + rz;
        return [x, y, z];
    }
    if (prm.body === "dorsal") {
        // The fin: the thin plane behind the trunk's back edge (j of the length), in its band of the height; each ray
        // swings side to side by its distance from the base, a ripple running up the fin. Held (gain 0): the fin
        // still, the tail's curl drawn in (below TAIL_TOP of the height, more toward its tip).
        const h = (y - box.bottom) / H;
        const zf = (z - box.rear) / Lz;
        const span = Math.max(box.span, 1e-3);
        const band = smooth(DORSAL_BAND[0] - 0.03, DORSAL_BAND[0] + 0.03, h) * (1 - smooth(DORSAL_BAND[1] - 0.03, DORSAL_BAND[1] + 0.03, h));
        const fin = band * smooth(0, 0.03, j - zf) * (1 - smooth(0.04, 0.1, Math.abs(x) / span));
        x += amp * Math.max(j - zf, 0) * Lz * fin * Math.sin(2 * beat - h * prm.waves * 2 * Math.PI);
        const held = 1 - clamp(gain / 0.15, 0, 1);
        if (held > 0 && h < TAIL_TOP) {
            const pivotY = box.bottom + TAIL_TOP * H;
            const pivotZ = box.rear + j * Lz;
            const th = TAIL_CURL * held * ((TAIL_TOP - h) / TAIL_TOP);
            const dy = y - pivotY;
            const dz = z - pivotZ;
            y = pivotY + dy * Math.cos(th) - dz * Math.sin(th);
            z = pivotZ + dy * Math.sin(th) + dz * Math.cos(th);
        }
        return [x, y, z];
    }
    const zj = box.rear + j * Lz;
    if (prm.body === "arms") {
        const fw = Math.max(z - zj, 0);
        const d = Math.hypot(x, fw) / Lz;
        const w = smooth(0.08, 0.45, d) * smooth(zj - 0.06 * Lz, zj + 0.02 * Lz, z);
        const ph = beat - d * prm.waves * 2 * Math.PI + Math.atan2(x, fw + 0.001) * 2;
        y += amp * Lz * w ** 1.5 * Math.sin(ph);
        const th = amp * 1.5 * w * Math.sin(ph + 1.3);
        const dx = x;
        const dz = z - zj;
        x = dx * Math.cos(th) - dz * Math.sin(th);
        z = zj + dx * Math.sin(th) + dz * Math.cos(th);
        const q = clamp((zj - z) / Math.max(zj - box.rear, 1e-3), 0, 1);
        const breath = 1 + 0.25 * amp * q * Math.sin(beat);
        x *= breath;
        y = ym + (y - ym) * breath;
        return [x, y, z];
    }
    // jet
    const span = Math.max(box.span, 1e-3);
    const fin = smooth(0.35, 0.9, Math.abs(x) / span) * (1 - smooth(zj - 0.05 * Lz, zj, z));
    y += amp * span * 1.2 * fin ** 1.5 * Math.sin(2 * beat - ((zj - z) / Lz) * prm.waves * 2 * Math.PI);
    const cj = bellPulse(beat / (2 * Math.PI));
    const mantle = (1 - smooth(zj - 0.15 * Lz, zj, z)) * (1 - fin);
    const J = 0.8 * amp * cj * mantle;
    const arms = smooth(zj, zj + 0.25 * Lz, z);
    x *= 1 - J - 0.3 * amp * cj * arms;
    y = ym + (y - ym) * (1 - J);
    y += amp * 0.3 * Lz * arms * arms * Math.sin(beat - ((z - zj) / Lz) * 4);
    x += amp * 0.2 * Lz * arms * arms * Math.sin(beat + 1 - ((z - zj) / Lz) * 3);
    return [x, y, z];
}

/** Per animal, per viewer (visual only): beats swum so far. */
export type SwimMemory = {cycles: number; speed: number};

export function newSwimMemory(seed = 0): SwimMemory {
    return {cycles: seed, speed: 0};
}

/**
 * Beats on after swimming `distance` metres in `dt` seconds, at length `lengthM`: the distance over the stride, plus
 * the holding fin beat, never faster than the shown cap. The speed is eased (for the gain).
 */
export function swimCycles(memory: SwimMemory, style: SwimStyle, distance: number, dt: number, lengthM: number): SwimMemory {
    const p = SWIM[style];
    const L = Math.max(lengthM, 0.01);
    const moved = Math.max(distance, 0) / L;
    const most = SWIM_DISPLAY_HZ * dt;
    memory.cycles = (memory.cycles + Math.min(moved / p.stride + p.hold * dt, most)) % 4096;
    if (dt > 0) memory.speed += (moved / dt - memory.speed) * Math.min(dt * 3, 1);
    return memory;
}

/** The wave's size for a speed (body lengths a second): half its full swing when it holds still (a soft body three
 * quarters), full from cruise up. */
export function swimGain(speedBLs: number, style: SwimStyle, lengthM: number): number {
    const cruise = swimPaces(lengthM, style).cruiseBLs;
    // (A seahorse's fin rests while it holds on: `dorsalGain`.)
    if (SWIM[style].body === "dorsal") return dorsalGain(speedBLs);
    // (A soft body keeps most of its pulse or wave holding still: a jelly pulses, an octopus's arms wave, at rest.)
    const still = SWIM[style].body ? 0.75 : 0.45;
    return still + (1 - still) * clamp(speedBLs / Math.max(cruise, 0.02), 0, 1);
}

// MARK: The body channel (`arkLook.w`)

/**
 * The near model's per-instance body channel (`arkLook.w`, motion pass decision 30): 0 is nothing (the material's own
 * clock), w ≥ 1 a wave: 1 + round(gain · 254) + phase (fraction of a beat, below 1), so one float carries both
 * exactly (a gain step of 1/254, a phase step of 1/32768 at the top). Negative w is the wing fold (flight).
 */
export function waveChannel(phase: number, gain: number): number {
    const g = Math.round(clamp(gain, 0, 1) * 254);
    const f = phase - Math.floor(phase);
    return 1 + g + Math.min(f, 0.99998);
}

/** The channel read back (the shader's `arkBodyWave`, for the tests). */
export function readWaveChannel(w: number): {phase: number; gain: number} | null {
    if (w < 1) return null;
    const whole = Math.floor(w);
    return {phase: w - whole, gain: (whole - 1) / 254};
}

/** The shader's per-style constants (the material's uniforms): envelope head and power, waves, tip, the fin mode. */
export function swimUniforms(style: SwimStyle): {motionHead: number; motionPower: number; motionWaves: number; motionTip: number; motionAxis: number; motionFin: number} {
    const p = SWIM[style];
    return {motionHead: p.head, motionPower: p.power, motionWaves: p.waves, motionTip: p.tip, motionAxis: p.axis === "y" ? 1 : 0, motionFin: p.fin === "wave" ? 1 : p.fin === "flap" ? 2 : 0};
}

/**
 * How high above its middle the wave can lift any part of an up-and-down swimmer (share of its length), so its depth
 * fit keeps the flukes under the surface (the CI's water-surface check): the tip swing for a y-axis swimmer, 0 for the
 * side-to-side ones.
 */
export function swimHeadroom(style: SwimStyle): number {
    const p = SWIM[style];
    return p.axis === "y" ? p.tip : 0;
}

/** The depth fit's clearance under the surface (m): `sea-depth.ts` SURFACE_CLEAR. */
export const SWIM_SURFACE_CLEAR = 0.08;

/**
 * The surface guard: a swimming body's base (its lowest point, m) lowered so that its top, the flukes' up-swing
 * (`swimHeadroom`, at the gain it swims with) and the tail's rise from its pitch all stay `SWIM_SURFACE_CLEAR` under
 * the surface. Not while it breathes (it comes up on purpose) nor for a floater. `height` and `length` are as drawn
 * (m); `pitch` the body's (radians); `sea` the surface's height.
 */
export function swimSurfaceGuard(base: number, height: number, length: number, style: SwimStyle, pitch: number, sea: number, gain = 1): number {
    const wave = swimHeadroom(style) * length * Math.min(Math.max(gain, 0), 1);
    const tilt = Math.abs(Math.sin(pitch)) * length * 0.5;
    const top = base + height + wave + tilt;
    const limit = sea - SWIM_SURFACE_CLEAR;
    return top > limit ? base - (top - limit) : base;
}

/** The L2 uniforms the near material takes (0 power: the talking model's own motion, as before). */
export type L2BodyUniforms = {motionHead: number; motionPower: number; motionTip: number; motionLift: number; motionStretch: number; motionFin: number; motionWavesL2: number; motionAxisL2: number};

export const L2_BODY_NONE: L2BodyUniforms = {motionHead: 0, motionPower: 0, motionTip: 0, motionLift: 0, motionStretch: 0, motionFin: 0, motionWavesL2: 0, motionAxisL2: 0};
