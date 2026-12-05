/**
 * STRUGGLE (owner, 2026-12-02: "maybe should red or blood for visuals"): the `arkBlood` scene setting. Restrained, at a
 * nature documentary's level: a darkened mark at the bite on the prey's coat (`blood-marks.ts`) and a small dark stain
 * where a carcass is fed on (`meal-traces.ts`); never for a swallowed catch, an insect or a fish in the water; no spray,
 * no wounds opened.
 *
 * The owner, 2026-12-05: "REMOVE the show blood toggle. Blood always shows." No setting: always on for everyone (a
 * browser's old "off", kept under `ark-blood-v1`, is no longer read).
 *
 * Note for the stores: the age-rating answers on violence may need re-answering with this on
 * (~/AnimalDex-work/pc/AGE-RATING-ANSWERS.md; lane STRUGGLE's report).
 */

/** Blood shows: the rollback flag (false hides every mark and stain for everyone). */
export const ARK_BLOOD_DEFAULT = true;

/** Whether marks and stains are drawn now (`__arkBlood` for the harness). */
export function arkBloodOn(): boolean {
    const forced = (globalThis as {__arkBlood?: boolean}).__arkBlood;
    return typeof forced === "boolean" ? forced : ARK_BLOOD_DEFAULT;
}

/**
 * How fresh a kill's blood is (1 at the bite, 0 dried), by its age (s on the scene's clock): the owner, 12-05 (via
 * coordinator 70, the buzzard's kill): "no blood": a mark and a stain that read at a normal camera distance, a fresh red
 * that darkens. Blood clots in minutes and dries to a dark red-brown as its haemoglobin oxidises (est.); here a fresh
 * red for the first half minute, darkening over two.
 */
export const BLOOD_DRIES_S = 120;
export function bloodFresh(ageS: number): number {
    if (!(ageS > 30)) return 1;
    return Math.max(1 - (ageS - 30) / (BLOOD_DRIES_S - 30), 0);
}
/** A fresh kill's red, the mark's and the stain's (sRGB). */
export const BLOOD_FRESH_HEX = 0x9a1510;
