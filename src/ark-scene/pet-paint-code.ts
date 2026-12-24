/**
 * Lane PET-LOOK (the owner, 2026-12-24: "make cats and dogs arrive in 3D looking like the photo"): what a cat or dog looks
 * like, as the server stored it when it came aboard (`coat.look`): the body it is drawn on, up to three coat colours, a
 * pattern, and which colour each part of it is. This file is the plain side, with no three.js, so the snapshot decoder can
 * use it: the read's check and the packing into the per-instance `arkVary`. `pet-paint.ts` draws it.
 *
 * The lists are the server's own (AnimalDex supabase/functions/_shared/pet-look.ts): a place in a list is its code, so they
 * only ever grow at the end.
 */

import {PAINT_BODIES} from "@/ark-scene/pet-paint-bodies";
import type {ArkPetLook} from "@/ark-scene/types";

/** The coat colours, as they are drawn (sRGB): a photo's own light never gets in. */
export const PAINT_COLOURS = {
    black: "#262322",
    charcoal: "#45413f",
    grey: "#6f7175",
    silver: "#a5a49f",
    white: "#dfd9ce",
    chocolate: "#48301f",
    brown: "#73593f",
    red_brown: "#7f4323",
    ginger: "#c6813f",
    light_ginger: "#d8a76c",
    golden: "#bf8d4c",
    tan: "#b0824f",
    fawn: "#c2a176",
    cream: "#dcc8a4",
    seal: "#3a2a22",
    lilac: "#97877f"
} as const;
export type PaintColour = keyof typeof PAINT_COLOURS;
export const PAINT_COLOUR_LIST = Object.keys(PAINT_COLOURS) as PaintColour[];

export const PAINT_PATTERNS = ["solid", "tabby", "ticked", "spotted", "brindle", "merle", "tortie", "patches"] as const;
export type PaintPattern = (typeof PAINT_PATTERNS)[number];

/** The parts of the body, in the order `on` spells them, one digit each: 0 main, 1 second, 2 third, 3 white. */
export const PAINT_PARTS = ["back", "sides", "belly", "chest", "neck", "muzzle", "blaze", "face", "crown", "ears", "front_legs", "front_paws", "hind_legs", "hind_paws", "tail", "tail_tip"] as const;

const ON = /^[0-3]{16}$/;

/** The read's `coat.look`, checked: a body we have a paint map of, known colours and pattern; else null (the plain model). */
export function petLookOf(coat: unknown): ArkPetLook | null {
    const raw = coat && typeof coat === "object" ? (coat as Record<string, unknown>).look : null;
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const row = raw as Record<string, unknown>;
    const colour = (value: unknown): PaintColour | null => (typeof value === "string" && Object.hasOwn(PAINT_COLOURS, value) ? (value as PaintColour) : null);
    const main = colour(row.main);
    if (typeof row.body !== "string" || !Object.hasOwn(PAINT_BODIES, row.body)) return null;
    const length = typeof row.length_m === "number" && row.length_m >= 0.2 && row.length_m <= 1.6 ? row.length_m : null;
    // Its body's own skin is its coat (a Beagle in a Beagle's colours).
    if (row.own === true) return {body: row.body, own: true, main: main ?? "tan", second: null, third: null, pattern: "solid", on: "0".repeat(16), length};
    if (!main) return null;
    return {
        body: row.body,
        own: false,
        main,
        second: colour(row.second),
        third: colour(row.third),
        pattern: PAINT_PATTERNS.includes(row.pattern as PaintPattern) ? (row.pattern as PaintPattern) : "solid",
        on: typeof row.on === "string" && ON.test(row.on) ? row.on : "0".repeat(16),
        length
    };
}

/**
 * A look in `arkVary`'s x, y and z (w, the animal's seed, is kept). x: 0 (a coat of `pet-coat-colour.ts` is never nearer 0
 * than 0.05; its Power's whole turns are added after); y: the three colours, the pattern and the first four parts; z: minus
 * one minus the other twelve parts, so negative as every coat's is. Both are whole numbers under 2^24, exact in a float.
 */
export function paintVary(look: ArkPetLook): [number, number, number] {
    const at = (colour: PaintColour | null) => PAINT_COLOUR_LIST.indexOf(colour ?? look.main);
    const part = (i: number) => look.on.charCodeAt(i) - 48;
    let y = ((at(look.main) * 16 + at(look.second)) * 16 + at(look.third)) * 16 + PAINT_PATTERNS.indexOf(look.pattern);
    let z = 0;
    for (let i = 0; i < 4; i++) y = y * 4 + part(i);
    for (let i = 4; i < 16; i++) z = z * 4 + part(i);
    return [0, y, -1 - z];
}

/** The inverse of `paintVary` (tests, and the shader's own decode written out). */
export function paintUnvary(y: number, z: number): {main: PaintColour; second: PaintColour; third: PaintColour; pattern: PaintPattern; on: string} {
    const digits = (value: number, n: number) => Array.from({length: n}, (_, i) => Math.floor(value / 4 ** (n - 1 - i)) % 4).join("");
    const nibble = (shift: number) => Math.floor(y / 2 ** shift) % 16;
    return {main: PAINT_COLOUR_LIST[nibble(20)], second: PAINT_COLOUR_LIST[nibble(16)], third: PAINT_COLOUR_LIST[nibble(12)], pattern: PAINT_PATTERNS[nibble(8)], on: digits(y % 256, 4) + digits(-1 - z, 12)};
}
