/**
 * Lane LOOK, item 7 (coordinator 70, 2026-12-04, taken by PERF): low mist, the high and medium tiers. At dawn a mist
 * lies in the valleys and over the water and burns off as the sun climbs; in the evening a thin one gathers over the
 * water after the sun has set. Calm air keeps it; wind and rain clear it. All from the weather clock (the hour's sun,
 * the environment's wind, rain and wetness), never a fixed look.
 *
 * Drawn in the materials' fog chunk (`air.ts`, after the aerial perspective): an exponential layer over a base, the
 * local low surface round the view (the lake's or the sea's top, or a valley's floor: `stepMist`'s base, eased), its
 * thickness in the light along the view ray worked out exactly for that layer (two exps a pixel), so a far valley
 * floor or the water's surface goes white while a ridge stands out of it. From `start` metres out: an animal close by
 * keeps its own colours. Off on the low tier (no cost there), and under water (the air is off).
 */
import {ARK_AIR} from "@/ark-scene/air";
import type {ArkDaylight} from "@/lib/ark-daylight";

/** On for the tier drawn now (`post.ts` build: high and medium). */
export const MIST_TIER = {on: false};

export type ArkMist = {
    /** 0…1 the most it may cover. */
    strength: number;
    /** Density at the base (per metre). */
    density: number;
    /** It thins by e every this many metres up. */
    height: number;
};

/** Within this distance the mist adds nothing. */
export const MIST_START = 12;

const smooth = (e0: number, e1: number, x: number) => {
    const t = Math.min(Math.max((x - e0) / (e1 - e0), 0), 1);
    return t * t * (3 - 2 * t);
};

/**
 * The mist for an hour and the weather. Dawn: from an hour or so before sunrise (the sun 10° under) to its burning off
 * as the sun climbs past about 12°, thickest at sunrise, a layer some 6 m thick (valleys and the water). Evening: after
 * the sun is down to 2°, thickest around dusk and lingering thinner into the night, a shallow 2.5 m over the water and
 * the lowest ground. Wind over a breeze and rain clear it; wet ground (the dew, a past shower) thickens it. A rainy or foggy
 * morning: a taller, thicker mist of its own that lasts longer.
 */
export function mistAt(day: Pick<ArkDaylight, "elevation" | "hours">, weather: {wind: number; rain: number; wetness: number; fog?: number}): ArkMist {
    const e = day.elevation;
    const morning = day.hours < 12;
    const dawn = morning ? smooth(-10, -2, e) * (1 - smooth(4, 12, e)) : 0;
    const evening = morning ? 0 : (1 - smooth(-2, 2, e)) * (0.45 + 0.55 * smooth(-16, -6, e));
    const calm = 1 - smooth(0.45, 0.8, weather.wind);
    const dry = 1 - 0.8 * smooth(0.1, 0.6, weather.rain);
    const damp = 0.85 + 0.3 * Math.min(Math.max(weather.wetness, 0), 1);
    const amount = Math.max(dawn * 0.75, evening * 0.65) * calm * dry * damp;
    const thick = dawn >= evening ? 6 : 2.5;
    // LOOK brief 3: a rainy or foggy morning (the weather's fog: the clock's fog mornings, the thin dawn mist; its rain) has
    // its own mist: low cloud and drizzle-haze, taller (up to 16 m), thicker, lasting until the sun is well up (gone by
    // 28°), still under anything short of a gale. Rain on an evening clears the dusk mist as before.
    const rainy = smooth(0.15, 0.6, weather.rain);
    const fog = Math.min(Math.max(weather.fog ?? 0, 0), 1);
    const longMorning = morning ? smooth(-10, -2, e) * (1 - smooth(14, 28, e)) : 0;
    const wet = longMorning * (1 - smooth(0.6, 0.95, weather.wind)) * Math.max(fog * 0.8, rainy * 0.55);
    if (wet > amount) return {strength: Math.min(wet, 0.85), density: Math.LN2 / (30 - 12 * fog), height: 6 + 10 * Math.max(fog, rainy * 0.6)};
    // (Half of what lies 35 m off along the layer's floor is the mist's at dawn, 25 m in the evening: a lake's far bank
    // pales, a valley's floor goes white a few hundred metres out; the evening's lies thin, so it is denser in it.)
    return {strength: Math.min(amount, 0.8), density: Math.LN2 / (dawn >= evening ? 35 : 25), height: thick};
}

/**
 * Each frame: the mist into the shared air uniform (`arkAir[6]` its colour and amount, `arkAir[7]` its base height,
 * thickness, density and start). Its colour is the air's own haze, lighter, with the sun's light in it: grey-gold at
 * sunrise, lilac at dusk, a dark blue-grey at night.
 */
export function stepMist(mist: ArkMist, base: number): void {
    const v = ARK_AIR.value;
    const on = MIST_TIER.on && v[3] > 0 && mist.strength > 0.005 && !(process.env.NODE_ENV !== "production" && (globalThis as {__arkMistOff?: boolean}).__arkMistOff === true);
    if (!on) {
        v[27] = 0;
        return;
    }
    v[24] = Math.min(v[0] * 1.3 + v[4] * 0.45, 4);
    v[25] = Math.min(v[1] * 1.3 + v[5] * 0.45, 4);
    v[26] = Math.min(v[2] * 1.3 + v[6] * 0.45, 4);
    v[27] = mist.strength;
    v[28] = base;
    v[29] = mist.height;
    v[30] = mist.density;
    v[31] = MIST_START;
    if (process.env.NODE_ENV !== "production") (globalThis as {__arkMistNow?: unknown}).__arkMistNow = {base, ...mist};
}

/** The local low surface round a point (the top of the ground or the water at it and at 8 points `r` off): the mist's base. */
export function mistBaseAround(x: number, z: number, surfaceAt: (x: number, z: number) => number, r = 25): number {
    let low = surfaceAt(x, z);
    for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        low = Math.min(low, surfaceAt(x + Math.cos(a) * r, z + Math.sin(a) * r));
    }
    return low;
}
