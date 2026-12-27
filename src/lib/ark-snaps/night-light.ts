/**
 * NIGHT-LIGHT (owner 2026-12-24, "washed out at night"): a still's light after dark, as a camera takes it. The Ark's night
 * is already lit to be read (its moon is as strong as the noon sun: `src/lib/ark-daylight.ts` NIGHT), so the moment
 * clips' lift (exposure × 2.6, sky × 3.2, then 1.6 stops on the finished picture) burned every pale thing white. A still
 * keeps the scene's own moon and lamps, adds a little of the sky's light, and meters: the exposure (the renderer's, so
 * highlights still roll off) is set from what the picture shows, the animal readable first, nothing bright burned.
 * By day (`dark` 0) nothing here changes anything.
 */

export type StillLook = {exposure: number; fill: number};
/** What the meter reads, on the encoded picture (0-255): the subject's middle tone, the whole picture's, and its bright end. */
export type LightReading = {subject: number; whole: number; high: number};

/** Full night's own look before metering: gains on the Ark's exposure and on its sky light. */
export const STILL_NIGHT: StillLook = {exposure: 1, fill: 1.5};
/** Someone asleep in a lamp-lit room: more of the room's own soft light, so the bed is seen beside the bright wall. */
export const STILL_ROOM: StillLook = {exposure: 1, fill: 2.8};
/** The subject's middle tone is brought inside this (a black animal stays dark, a white one pale, both seen). */
export const SUBJECT = {least: 76, most: 132};
/** The picture's bright end (its 98th percentile) is held under this: a night has no white but a lamp or the moon. */
export const HIGH_MOST = 205;
/** The highlights never push the subject under this. */
export const SUBJECT_FLOOR = 46;
/** The whole picture's middle tone is brought up to this when the subject has room for it (a pale one in a dark place). */
export const WHOLE_LEAST = 52;
/** And held under this: past it a street at 2 am looks like a grey afternoon. */
export const WHOLE_MOST = 82;
/** As far as the meter may go from the look, down and up. */
export const METER = {least: 0.75, most: 4.5};

const clamp = (v: number, a: number, b: number) => Math.min(Math.max(v, a), b);

/** How far into real night, 0-1: dusk and dawn (`dark` under 0.35, the sun still near the horizon) are 0. */
export function nightShare(dark: number): number {
    const t = clamp((dark - 0.35) / 0.3, 0, 1);
    return t * t * (3 - 2 * t);
}

/**
 * The look before metering. Dusk and dawn keep the gentle lift they always had (small there, and good), now all of it in
 * the exposure; it gives way to the night's own as the dark comes on.
 */
export function stillLook(dark: number, night: StillLook = STILL_NIGHT): StillLook {
    const d = clamp(dark, 0, 1);
    const n = nightShare(d);
    const dusk = {exposure: (1 + 1.6 * d) * 2 ** (0.9 * d), fill: 1 + 2.2 * d};
    return {exposure: dusk.exposure + (night.exposure - dusk.exposure) * n, fill: dusk.fill + (night.fill - dusk.fill) * n};
}

/** An encoded tone's light, near enough for a meter that looks again: on the low side, so it closes in and never swings. */
const light = (tone: number) => Math.pow(clamp(tone, 2, 250) / 255, 1.5);

/**
 * The gain for the next look, from the gain the reading was taken at. The meter comes in
 * with the night (`nightShare`): by day and at dusk the gain is 1 whatever is read.
 */
export function meterGain(reading: LightReading, gain: number, dark: number): number {
    const want = clamp(reading.subject, SUBJECT.least, SUBJECT.most);
    let k = light(want) / light(reading.subject);
    if (reading.whole < WHOLE_LEAST) k = Math.max(k, Math.min(light(WHOLE_LEAST) / light(reading.whole), light(SUBJECT.most) / light(reading.subject)));
    const room = Math.min(light(HIGH_MOST) / light(reading.high), light(WHOLE_MOST) / light(reading.whole));
    if (room < k) k = Math.max(room, Math.min(k, light(SUBJECT_FLOOR) / light(reading.subject)));
    const full = clamp(gain * k, METER.least, METER.most);
    return Math.pow(full, nightShare(dark));
}
