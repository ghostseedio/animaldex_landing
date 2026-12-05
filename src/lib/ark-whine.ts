/**
 * The MOSQUITO WHINE (coordinator 70, mosquito brief item 6): a female in flight near the camera heard as her own wingbeat,
 * synthesised (no recording: the tone is the wings' own fundamental and its harmonics), louder and higher as she comes
 * at you, lower as she passes away. Pure: the scene passes who is flying where, `ark-audio.ts` keeps one voice each.
 *
 * Wingbeat (the whine's fundamental), females:
 * - Aedes aegypti about 400 Hz, males about 600 Hz (Cator, Arthur, Harrington & Hoy 2009, Science 323:1077, "Harmonic
 *   convergence in the love songs of the dengue vector mosquito").
 * - The others: AN ESTIMATE of 450 Hz, within the females' range measured across species (Kim et al. 2021, Sci Rep
 *   11:10427, 29 North American species, e.g. Culex coronator about 393 Hz); Anopheles gambiae females match their
 *   flight tones to males' near this (Pennetier et al. 2010, Curr Biol 20:131).
 * - Single females beat faster than in groups and by day than by night (Kim et al. 2024, J Vector Ecol 49:R70): a few
 *   per cent, each her own pitch here (`whineHz`'s seed).
 *
 * Doppler: f = f0 · c / (c + v), v her speed away from the listener (m/s), c 343 m/s. At a mosquito's half a metre a
 * second that is a tenth of a per cent; the sense of her passing an ear is mostly her loudness, so the shift is
 * exaggerated `WHINE_DOPPLER` times for the screen (a documented liberty, not her physics).
 */

export const SPEED_OF_SOUND = 343;
/** The screen's exaggeration of the Doppler shift (see above). */
export const WHINE_DOPPLER = 24;
/** Heard out to this far (m): a mosquito is a whisper beyond a couple of metres. */
export const WHINE_HEARD = 3;
/** Full loudness within this (m): at the ear. */
export const WHINE_REF = 0.25;

const AEDES_AEGYPTI = "ae0dee7b-b4cf-439e-ba20-b274c52c5280";

/** Her whine's fundamental (Hz): her kind's (above) and a seeded few per cent of her own. */
export function whineHz(speciesProfileId: string | null | undefined, seed = 0.5): number {
    const base = speciesProfileId === AEDES_AEGYPTI ? 400 : 450;
    const own = (Math.min(Math.max(seed, 0), 1) - 0.5) * 0.06;
    return base * (1 + own);
}

/** The pitch heard (Hz) as she moves away (+) or toward (-) the listener at `away` m/s, exaggerated for the screen. */
export function whineDoppler(hz: number, away: number): number {
    const v = Math.min(Math.max(away * WHINE_DOPPLER, -SPEED_OF_SOUND * 0.3), SPEED_OF_SOUND * 0.3);
    return (hz * SPEED_OF_SOUND) / (SPEED_OF_SOUND + v);
}

/** How loud she is at `distance` m (0-1): full at the ear, falling as 1/d, nothing past `WHINE_HEARD`. */
export function whineLevel(distance: number): number {
    if (!(distance < WHINE_HEARD)) return 0;
    const near = Math.min(WHINE_REF / Math.max(distance, 1e-3), 1);
    const edge = 1 - Math.max(0, distance - WHINE_HEARD * 0.7) / (WHINE_HEARD * 0.3);
    return near * Math.min(Math.max(edge, 0), 1);
}

/** Her speed away from the listener (m/s) from two of her distances `dt` s apart; 0 with no time between. */
export function radialSpeed(before: number, now: number, dt: number): number {
    return dt > 1e-4 ? (now - before) / dt : 0;
}
