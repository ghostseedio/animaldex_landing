/**
 * Kangaroos and wallabies: a slow walk on five legs, the hop when faster (lane SURFACES, resume14 item 2.2; PC-FEEL
 * resume8 item 2). One module for the mover's speeds (`ark-control/species.ts`, the page's practice and live and the
 * server's check alike) and the scene's clip (`index.ts` rigFor, steered and wild alike). Pure.
 *
 * Which kinds: `macropod-gaits.json` (`scripts/ark-macropod-gaits.mts`, the stored taxonomy): `pentapedal` the large
 * kangaroos and wallabies (Macropus, Osphranter, Notamacropus), `hop` the rest of the family and the potoroids.
 *
 * The figures (Dawson & Taylor 1973, Nature 246:313-314, two female red kangaroos of 18 and 28 kg on a treadmill):
 * - "At low speeds the kangaroo does not hop but moves by what can perhaps best be described as a 'pentapedal type' of
 *   locomotion": it "swings its hind limbs forward together while supporting itself on its front limbs and tail", from
 *   1 to 6 km/h, faster "primarily by increasing stride frequency", the stride "increased only slightly" (Fig. 1b, c:
 *   45 to 110 strides a minute, about 0.65 to 0.95 m a stride for the 18 kg animal, 0.8 to 1.1 m for the 28 kg one).
 * - "The kangaroos changed from the 'pentapedal type' of locomotion to bipedal hopping between 6 and 7 km h-1": here at
 *   6.5 km/h, for a red kangaroo of the length the catalogue stores for it (1.2 m), and for any other kind at the speed
 *   with the same Froude number (Alexander & Jayes 1983: dynamically similar bodies change gait at the same v²/(g·L)),
 *   v ∝ √L, on its head and body (the catalogue's length, no tail: `macropodBodyLength`; the drawn length with the tail,
 *   1.94 m for the red kangaroo, put its switch at 8.3 km/h, ANIMATIONS via coordinator 70, 12-04).
 * - Hopping, "the number of hops min-1 ... was nearly the same over a wide range of speeds" (Fig. 1b: about 130 to 155
 *   a minute for the 18 kg animal, the hop from about 1.05 to 2.8 m between 8 and 25 km/h): it goes faster by longer
 *   hops (the scene's hop clip, played by the distance it covers, does just that).
 */

import table from "@/ark-scene/locomotion/macropod-gaits.json";

export type MacropodGait = "pentapedal" | "hop";
const SPECIES = (table as {species: Record<string, MacropodGait>}).species;

/** How a macropod gets about (null: not a macropod, or one that never hops). */
export function macropodGait(slug: string): MacropodGait | null {
    return SPECIES[slug] ?? null;
}

/** Five legs to the hop: 6.5 km/h, the middle of Dawson & Taylor's 6 to 7, for a red kangaroo of `PENTAPEDAL_REF_M`. */
export const PENTAPEDAL_TO_HOP_MS = 6.5 / 3.6;
/** The red kangaroo's length as the catalogue stores it (m): the body the switch speed was measured on stands for. */
export const PENTAPEDAL_REF_M = 1.2;
/** Its stride on five legs (m, Fig. 1c: about 0.65 to 0.95 m over 2 to 6 km/h for the 18 kg animal), for the same body. */
export const PENTAPEDAL_STRIDE_M = 0.8;

/**
 * Its head and body (m, no tail) for a body drawn `drawn` m long, tail and all: the drawn length in its kind's proportion
 * (`stats.ts` arkBody: `metres` head and body, `display` drawn). The length every figure here is for.
 */
export function macropodBodyLength(drawn: number, body: {metres: number; display: number}): number {
    return body.display > 0 ? (drawn * body.metres) / body.display : drawn;
}

/** The speed (m/s) a body with this head and body (m, `macropodBodyLength`) changes from five legs to the hop: the same Froude number. */
export function hopSwitchSpeed(lengthM: number): number {
    return PENTAPEDAL_TO_HOP_MS * Math.sqrt(Math.max(lengthM, 0.05) / PENTAPEDAL_REF_M);
}

/** Its stride on five legs (m) for a body with this head and body (m): the same share of its length. */
export function pentapedalStride(lengthM: number): number {
    return PENTAPEDAL_STRIDE_M * (Math.max(lengthM, 0.05) / PENTAPEDAL_REF_M);
}

/**
 * Whether it hops at this speed (m/s), for a body with this head and body (m), going from what it did (`hopping`): five-legged kinds
 * hop past the switch speed and walk again under 0.85 of it (no flicker at the edge); `hop` kinds hop whenever they move
 * faster than a slow bound would (half the switch speed).
 */
export function macropodHops(gait: MacropodGait, speedMs: number, lengthM: number, hopping: boolean): boolean {
    const at = hopSwitchSpeed(lengthM) * (gait === "hop" ? 0.5 : 1);
    return hopping ? speedMs > at * 0.85 : speedMs > at;
}

/**
 * The mover's walk and run for a macropod (m/s), from what the kind's data gives (`walk`, `run`: its clips' paces; a
 * rig whose only travelling clip is its bound has no run of its own): its walk stays under the switch (a five-legged
 * walk, 0.85 of it), its run a hop (1.25 times the switch at least, else the profile's usual 2.2 times its walk).
 */
export function macropodPaces(gait: MacropodGait, walk: number, run: number, lengthM: number): {walk: number; run: number} {
    const at = hopSwitchSpeed(lengthM);
    const slow = gait === "pentapedal" ? Math.min(walk, 0.85 * at) : walk;
    const fast = Math.max(run > slow ? run : slow * 2.2, 1.25 * at);
    return {walk: slow, run: fast};
}
