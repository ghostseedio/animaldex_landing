/**
 * The antler cycle (3.3 batch, lane C; owner 2026-11-16), for the deer whose own catalogue row says how their antlers
 * come and go (`young-life.json` antlers, built by scripts/ark-young-life.mts): an elk bull's grow in velvet each summer
 * and are gone from early winter; a reindeer bull's are gone in winter while the cows keep theirs; a red deer's grow
 * in velvet before the rut; a chital stag's each on his own year. The months are the Ark year's (`seasonMonthAt`).
 *
 * The models carry their antlers in the mesh (one piece with the head). The look shader folds the points above the
 * antlers' start (`cut`, measured per model) to the skull: smaller while they grow, gone when shed; velvet tints them.
 * An animal's state rides in its `arkCoat.y` above the young coat's bits (`packAntler`): 0 as drawn (hard antler),
 * 1-14 growing in velvet (the size), 15 none. Pure in the month and the animal's id.
 */
import table from "@/ark-scene/young-life.json";
import type {ArkSex} from "@/ark-scene/behaviour-recipes";
import {unit} from "@/lib/ark-clock";
import {SEX_COATS} from "@/ark-scene/sex-coat";

export type AntlerSpec = {
    name: string;
    line: string;
    /** Only the males carry them (the row names bulls or stags). */
    males: boolean;
    velvet?: number[];
    bare?: number[];
    bareMales?: number[];
    /** Each on his own year: this many months bare, then this many in velvet, the rest hard. */
    unsynced?: {bare: number; velvet: number};
    /** When the row's sentence is true of the animal: in velvet; in hard antler; a female keeping hers while the males are bare. */
    say: "velvet" | "hard" | "kept";
    cut: [number, number, number];
};

const SPECS = (table as unknown as {antlers: Record<string, AntlerSpec>}).antlers;

export function antlerOf(slug: string | null | undefined): AntlerSpec | null {
    return (slug && SPECS[slug]) || null;
}

/**
 * Lane STRUGGLE (coordinator 70, 2026-12-03): among deer only Rangifer's females grow antlers. The antlered kinds with no
 * antler cycle of their own (no catalogue row for one, so no months) still draw a hind without them: the same fold as a
 * shed antler takes them off her, her stag's as drawn. `cut` as `AntlerSpec.cut` (y, zMin, zBase; model units of its
 * near.glb, the rig's rest space), measured where the antlers leave the skull (the forehead's top on the midline, a
 * little over it), each checked on a still of a hind beside her stag. The fold is the look pass's: a shadow keeps the
 * model's antlers. Models drawn with no antlers (fallow, hog, sika, the muntjacs, pudu, tufted deer; Bawean deer's are
 * stubs: their stags are drawn as hinds) and kinds not yet checked (`ANTLERS_UNCUT`) are not here.
 */
const HINDS: Record<string, [number, number, number]> = {
    "elk": [0.255, -0.05, 0.33],
    "javan-rusa-deer": [0.35, -0.05, 0.376],
    "marsh-deer": [0.35, -0.05, 0.33],
    "pere-davids-deer": [0.34, -0.05, 0.31],
    "white-tailed-deer": [0.33, -0.05, 0.32],
    "roe-deer": [0.39, -0.05, 0.3],
    "sambar-deer": [0.33, -0.05, 0.3],
    "mule-deer": [0.32, -0.05, 0.3],
};

/** Antlered kinds whose hinds still draw the stag's antlers, and why. */
export const ANTLERS_UNCUT: Record<string, string> = {
};

/** Where a hind's antlers start on a kind with no antler cycle (null: none, or its own cycle in `antlerOf`). */
export function hindCutOf(slug: string | null | undefined): [number, number, number] | null {
    return (slug && !SPECS[slug] && HINDS[slug]) || null;
}

export const ANTLER_NONE = 15;
const VELVET_MOST = 14;

export type AntlerState = {code: number; phase: "hard" | "velvet" | "bare"; say: boolean};

/** An animal's antlers in a month (1-12) of the Ark year. */
export function antlerState(spec: AntlerSpec, month: number, sex: ArkSex, id: string): AntlerState {
    const bare = (say = false): AntlerState => ({code: ANTLER_NONE, phase: "bare", say});
    if (spec.males && sex !== "male") return bare();
    let m = month;
    let velvet = spec.velvet ?? [];
    let gone = spec.bare ?? [];
    if (spec.unsynced) {
        // His own year: the months turned by his id (the same for every viewer).
        const offset = Math.floor(unit(id, "antler-year") * 12);
        m = ((month - 1 - offset + 24) % 12) + 1;
        gone = Array.from({length: spec.unsynced.bare}, (_, k) => k + 1);
        velvet = Array.from({length: spec.unsynced.velvet}, (_, k) => spec.unsynced!.bare + k + 1);
    }
    if (gone.includes(m)) return bare();
    if (sex === "male" && spec.bareMales?.includes(m)) return bare();
    const v = velvet.indexOf(m);
    if (v >= 0) return {code: 1 + Math.round(((VELVET_MOST - 1) * (v + 1)) / velvet.length), phase: "velvet", say: spec.say === "velvet"};
    const kept = spec.say === "kept" && sex === "female" && Boolean(spec.bareMales?.includes(m));
    return {code: 0, phase: "hard", say: spec.say === "hard" || kept};
}

/**
 * A peacock's train (lane BAKEOFF, coordinator 70, 2026-12-01): only the males carry one; a peahen's tail is short. The
 * models carry the male's train in the mesh, so the same fold as the antlers' takes it off a hen: the points behind
 * `zMin` (the model's rest space, z forward) fold to (0, yBase, zBase) inside the rump, leaving her short tail. Measured on
 * the standing-route rig (`pets/bakeoff/standing/peafowl/rig28u`: the train's base at z -0.22, the rump's back at -0.33);
 * measure again on the published model. No antlered kind has a train, so the two share the uniform (w -1: behind).
 */
export type TrainSpec = {zMin: number; yBase: number; zBase: number};
const TRAINS: Record<string, TrainSpec> = {
    "indian-peafowl": {zMin: -0.36, yBase: -0.06, zBase: -0.3},
    "green-peafowl": {zMin: -0.36, yBase: -0.06, zBase: -0.3},
    // Lane STRUGGLE (coordinator 70, 2026-12-03): a cock's long tail folded off the hen at zMin (its near.glb: the
    // tail's cross-section there, yBase), kept where her still reads right (common and silver pheasants: her tail about
    // half his; red junglefowl: no sickle feathers). Not: Swinhoe's (the cock's white back and tail fold into a pale
    // sheet), golden and Lady Amherst's (not yet seen on a still), the birds-of-paradise (their stills too far to read).
    "common-pheasant": {zMin: -0.3, yBase: 0.159, zBase: -0.28},
    "silver-pheasant": {zMin: -0.3, yBase: -0.061, zBase: -0.28},
    "red-junglefowl": {zMin: -0.22, yBase: 0.042, zBase: -0.2},
    // (2026-12-03, with their hens' own maps, judged on renders of the folded model wearing it: the golden pheasant's
    // tail to a hen's length; the birds-of-paradise's wires and flank plumes off, yBase the cross-section at zMin. Not:
    // twelve-wired and red (wires and plumes hang below the cut), magnificent, standardwing, king of Saxony.)
    "golden-pheasant": {zMin: -0.3, yBase: -0.147, zBase: -0.28},
    "wilsons-bird-of-paradise": {zMin: -0.27, yBase: -0.203, zBase: -0.25},
    "king-bird-of-paradise": {zMin: -0.25, yBase: -0.154, zBase: -0.23},
    "blue-bird-of-paradise": {zMin: -0.18, yBase: -0.092, zBase: -0.16},
    "greater-bird-of-paradise": {zMin: -0.12, yBase: -0.042, zBase: -0.1},
    "lesser-bird-of-paradise": {zMin: -0.15, yBase: -0.105, zBase: -0.13},
    "raggiana-bird-of-paradise": {zMin: -0.08, yBase: -0.168, zBase: -0.06}
};

export function trainOf(slug: string | null | undefined): TrainSpec | null {
    return (slug && TRAINS[slug]) || null;
}

/**
 * A kind with a train: none on a female (folded away, the antlers' "none" code); a male's or an unknown's as drawn.
 * Lane BAKEOFF (2026-12-02): a kind with a female map (sex-coat.ts SEX_COATS, e.g. the red kangaroo's blue-grey
 * females) and no antlers is marked the same way: on a kind with no antlers or train the code folds nothing (its cut is
 * out of reach), and the shader reads it as "her own map".
 */
export function trainCode(slug: string | null | undefined, sex: ArkSex | null): number {
    if (sex !== "female") return 0;
    return trainOf(slug) || hindCutOf(slug) || (SEX_COATS.has(slug ?? "") && !antlerOf(slug)) ? ANTLER_NONE : 0;
}

/** The look shader's `arkAntler` for a species: where its antlers start (y, zMin, zBase, 1), or its train (yBase, zMin, zBase, -1: the points behind); none: never above the model. */
export function antlerUniform(slug: string | null | undefined): [number, number, number, number] {
    const spec = antlerOf(slug);
    if (spec) return [spec.cut[0], spec.cut[1], spec.cut[2], 1];
    const hind = hindCutOf(slug);
    if (hind) return [hind[0], hind[1], hind[2], 1];
    const train = trainOf(slug);
    return train ? [train.yBase, train.zMin, train.zBase, -1] : [1e4, 1e4, 0, 0];
}

/** `arkCoat.y` with the antler code above the dust and young coat (which keep their 0-32). */
export function packAntler(y: number, code: number): number {
    const low = y - 32 * Math.floor(y / 32 + 1e-6);
    return Math.max(low, 0) + 32 * Math.min(Math.max(Math.round(code), 0), ANTLER_NONE);
}

/** Writes an animal's antler code into the look pass's `arkCoat` (after the young coat). */
export function applyAntler(geometry: {getAttribute(name: string): unknown}, index: number, code: number): void {
    if (code <= 0) return;
    const attribute = geometry.getAttribute("arkCoat") as {count: number; getY(i: number): number; setY(i: number, y: number): void; needsUpdate: boolean} | undefined;
    if (!attribute || index >= attribute.count) return;
    attribute.setY(index, packAntler(attribute.getY(index), code));
    attribute.needsUpdate = true;
}

/** The same fold as the shader (for the tests): a rest point of the model with the antler code. */
export function foldAntler(p: [number, number, number], cut: [number, number, number], code: number, behind = false): [number, number, number] {
    if (code <= 0 || (behind ? p[2] >= cut[1] : p[1] <= cut[0] || p[2] <= cut[1])) return p;
    const k = code >= ANTLER_NONE ? 0 : 0.35 + (0.65 * (code - 1)) / (VELVET_MOST - 1);
    return [p[0] * k, cut[0] + (p[1] - cut[0]) * k, cut[2] + (p[2] - cut[2]) * k];
}
