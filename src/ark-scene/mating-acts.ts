/**
 * MATING ACTS (owner via coordinator 70, 2026-12-05: "show actual mating for each animal like real animations: ostriches
 * go left and right behind one another with the male's head; dogs 'doggy style', same with some beetles; snakes entangle
 * with each other, etc."): how a pair of each kind is posed through its mating, by family (`mating-acts.json`, built by
 * scripts/ark-mating-acts.mts from the taxonomy, the ways of breeding and the rigs' plans).
 *
 * Documentary style: a natural distance, the bodies' postures only, no anatomy. The log line is unchanged ("Two X mated").
 *
 * Each family says
 *   - the posture: where he is on or beside her (along her heading, to her side, up), how both are turned, pitched and
 *     rolled, and what each is doing (their clip states) through the act;
 *   - how long the act lasts in life (`real`, seconds, a range) with its source; ESTIMATE where no measured figure was read;
 *   - how long it is shown (`shownSeconds`): the real length when it is short, else compressed, and then the act carries
 *     a visible cue of its real length (`cue`: "minutes" or "hours"), never a fabricated one;
 *   - who calls (CALLS' `who` hook: the one that vocalises in it, where any does; the sound rule is ark-mating-sounds.ts).
 *
 * The ways of breeding that are not a mating (spawning nights, a fish pair over its eggs, a frog's clasp, a seahorse's
 * pouch, a sessile animal's reach, a newt's packet) are repro.ts's own acts: their families here only name them.
 * Pure; three-free.
 */

import table from "@/ark-scene/mating-acts.json";

export const MATING_FAMILY_NAMES = [
    "mount",
    "canid_tie",
    "bird",
    "ratite",
    "waterfowl",
    "lizard",
    "snake",
    "turtle",
    "croc",
    "on_top",
    "end_to_end",
    "wheel",
    "spider",
    "spawn",
    "belly",
    "hermaphrodite",
    "reach",
    "private",
    "amplexus",
    "spawn_night",
    "spawn_pair",
    "pouch",
    "in_place",
    "spermatophore"
] as const;
export type MatingFamily = (typeof MATING_FAMILY_NAMES)[number];

/** The families repro.ts acts (a way of breeding, not a mount). */
export const REPRO_FAMILIES: ReadonlySet<MatingFamily> = new Set<MatingFamily>(["amplexus", "spawn_night", "spawn_pair", "pouch", "in_place", "spermatophore"]);

const KINDS = (table as {kinds: Record<string, number>}).kinds;

/** A kind's mating family by its model slug, or null (none known: the body plan's mount kind as before). */
export function matingFamilyOf(slug: string | null | undefined): MatingFamily | null {
    if (!slug) return null;
    const i = KINDS[slug];
    return i === undefined ? null : MATING_FAMILY_NAMES[i] ?? null;
}

/**
 * RATITE SIT (12-05): how high he squats on her back, a share of her standing height, by kind: where his underside rests
 * on her sitting back with him a third of her length behind her middle (`along` -0.3), measured on each kind's posed sit
 * (`locomotion/ratite-sit.ts`, the live rigs: the 90th percentile of his underside's points under her top, so a few of
 * his feathers sink into hers: emu 0.26, rhea 0.25, cassowary 0.32, ostrich 0.38), then checked on the drawn pair
 * (`scripts/ark-behaviours-clips.mjs` materatite..matecassowary): the ostrich's measure is set by her raised tail plume
 * and drawn at it he floated over her back (0.28: the plume in his feathers); the cassowary at 0.30 was drawn a quarter
 * inside her (0.34). Others: the family's lift.
 */
export const RATITE_MOUNT_LIFT: Readonly<Record<string, number>> = {ostrich: 0.28, "southern-cassowary": 0.34, "dwarf-cassowary": 0.34, emu: 0.26, "greater-rhea": 0.25};

/** His lift on her for a kind whose own is measured (`RATITE_MOUNT_LIFT`), or null: the family's posture's. */
export function mountLiftOf(slug: string | null | undefined): number | null {
    return slug ? RATITE_MOUNT_LIFT[slug] ?? null : null;
}

/**
 * His place and both bodies' turn through the act, as shares of the two's sizes (the scene scales them by the pair's
 * lengths and heights): `along` + ahead of her middle along her heading (shares of her length), `side` + to her right
 * (shares of her length), `lift` up (shares of her height), his `yaw` from her heading (radians: pi faces away), his
 * `pitch` (- nose up) and `roll`; her own `lift`, `pitch` and `roll` (never down: a crouch is her clip's own, `rest`,
 * so nothing is pushed into the ground; up only for a body rolled onto its side, by half its height); the clip states.
 */
export type MatingPosture = {
    along: number;
    side: number;
    lift: number;
    yaw: number;
    pitch: number;
    roll: number;
    her: {lift: number; pitch: number; roll: number; state: string};
    his: string;
    /** A slow motion through the act (radians of his yaw or roll, metres-shares of his place), see `postureAt`. */
    sway?: {roll?: number; yaw?: number; side?: number; hz: number};
    /** Canid tie: he turns to face away (`yaw` pi, rumps together) this share of the act in. */
    turnAt?: number;
};

export type FamilySpec = {
    posture: MatingPosture | null;
    /** The act's length in life, seconds [least, most]. */
    real: readonly [number, number];
    /** Where the posture and the length come from; ESTIMATE where none was read. */
    source: string;
    estimate: boolean;
    /** Who calls in it (CALLS' hook), or null: quiet. */
    who: "male" | "female" | null;
    /** The display before it, where the family has its own (the ratite's kantling: he sits and sways his wings left and right). */
    display?: "kantling";
};

const P = (p: Partial<MatingPosture>): MatingPosture => ({along: 0, side: 0, lift: 0, yaw: 0, pitch: 0, roll: 0, her: {lift: 0, pitch: 0, roll: 0, state: "scan"}, his: "scan", ...p});

export const FAMILIES: Record<MatingFamily, FamilySpec> = {
    // Most mammals: he mounts from behind, his chest over her hips, forelegs at her flanks, rhythmic.
    mount: {posture: P({along: -0.5, lift: 0.5, pitch: -0.55, his: "scan"}), real: [5, 600], source: "dorsal mount from behind (the usual mammal posture). Length by body: seconds in most, minutes in some; ESTIMATE (the scene's body-size rule)", estimate: true, who: "male"},
    // Dogs and their kin: the mount, then he lifts a hind leg over and they stand rump to rump, tied.
    canid_tie: {posture: P({along: -0.5, lift: 0.5, pitch: -0.55, turnAt: 0.15, his: "scan"}), real: [300, 1800], source: "Canidae: mount, then the copulatory tie back to back, 5-30 min (the brief's figure; veterinary texts give up to about an hour)", estimate: false, who: "female"},
    // Birds: he balances on her back, she crouches, their tails twisted together for the cloacal contact: seconds.
    bird: {posture: P({along: -0.15, lift: 1, pitch: 0.05, roll: 0.25, her: {lift: 0, pitch: -0.15, roll: 0, state: "rest"}, sway: {roll: 0.12, hz: 2.2}, his: "flap"}), real: [1, 10], source: "Aves: the cloacal contact about a second, the mount a few seconds (Birkhead & Møller 1992, Sperm Competition in Birds); ESTIMATE of the range", estimate: true, who: "male"},
    // Ostrich, emu, rhea, cassowary: she sits; he sits behind her swaying his wings left and right (kantling), then mounts her.
    // (RATITE SIT, 12-05: both on the posed sit, `locomotion/ratite-sit.ts`, her `rest` and his: she sits, he squats on her back.)
    ratite: {posture: P({along: -0.3, lift: 0.26, pitch: -0.06, her: {lift: 0, pitch: 0, roll: 0, state: "rest"}, sway: {yaw: 0.2, hz: 0.5}, his: "rest"}), real: [20, 60], source: "ratites: the female sits on her hocks; the male's kantling display (seated, wings swung alternately, neck twisting: Sauer & Sauer 1966 on the ostrich), then he mounts her from behind, squatting on her back with his legs folded (Bertram 1992, The Ostrich Communal Nesting System). Placement and length ESTIMATES (under a minute)", estimate: true, who: null, display: "kantling"},
    // Ducks, geese, swans: in the water, he on her back holding her nape, she pressed low, often under.
    waterfowl: {posture: P({along: -0.2, lift: 0.5, pitch: 0, her: {lift: 0, pitch: -0.1, roll: 0, state: "rest"}, his: "scan"}), real: [5, 30], source: "Anatidae: on the water, the male on her back holding her nape, the female pressed low, often submerged; seconds (McKinney 1975 on dabbling ducks); ESTIMATE of the range", estimate: true, who: "male"},
    // Lizards: he bites her neck or shoulder and curls his tail under hers, side by side.
    lizard: {posture: P({along: -0.05, side: 0.35, lift: 0.15, yaw: 0.45, roll: -0.35, her: {lift: 0, pitch: 0, roll: 0.1, state: "rest"}, his: "rest"}), real: [120, 1800], source: "Squamata (lizards): the neck bite and the tail wrap beneath her, side by side; minutes (Anolis tens of minutes); ESTIMATE of the range", estimate: true, who: null},
    // Snakes: bodies lying entwined along their length, tails aligned: hours.
    snake: {posture: P({along: 0, side: 0.06, lift: 0.02, yaw: 0, her: {lift: 0, pitch: 0, roll: 0, state: "rest"}, sway: {side: 0.08, hz: 0.15}, his: "entwine"}), real: [1800, 36000], source: "snakes: bodies entwined along their length, tails aligned; minutes to many hours, some a day (Shine 2003, Proc R Soc B 270:995, on snake reproduction); ESTIMATE of the range", estimate: true, who: null},
    // Tortoises and turtles: he climbs on her shell from behind, steeply.
    turtle: {posture: P({along: -0.75, lift: 0.9, pitch: -0.7, his: "scan"}), real: [300, 3600], source: "Testudines: the male mounts the female's carapace from behind, steeply raised; minutes (tortoises up to an hour); ESTIMATE of the range", estimate: true, who: "male"},
    // Crocodilians: in the water, he on her back, tails twisted beneath.
    croc: {posture: P({along: -0.15, lift: 0.65, pitch: 0, roll: 0.2, her: {lift: 0, pitch: 0, roll: -0.1, state: "rest"}, his: "scan"}), real: [300, 900], source: "Crocodylia: in the water, the male on the female's back, tails twisted beneath (Lang 1989, in Crocodiles and Alligators); minutes, ESTIMATE", estimate: true, who: "male"},
    // Beetles, flies, grasshoppers, mantises, stick insects, isopods, sea snails: he rides on her back.
    on_top: {posture: P({along: -0.1, lift: 0.75, pitch: -0.05, his: "rest"}), real: [60, 7200], source: "most insects with the male on the female's back (beetles, flies, grasshoppers, mantises, stick insects; isopods; a sea snail on her shell); minutes to hours; ESTIMATE of the range", estimate: true, who: "male"},
    // Butterflies, moths, true bugs, cockroaches: joined end to end, facing away from each other.
    end_to_end: {posture: P({along: -1.0, lift: 0, yaw: Math.PI, his: "rest", her: {lift: 0, pitch: 0, roll: 0, state: "rest"}}), real: [1800, 14400], source: "Lepidoptera, Hemiptera, Blattodea, Mecoptera, Trichoptera, Dermaptera: joined at the abdomen tips, facing away; half an hour to hours (bugs sometimes days); ESTIMATE of the range", estimate: true, who: null},
    // Dragonflies and damselflies: the wheel: he holds her by the neck with his tail, she curls hers up to him.
    wheel: {posture: P({along: 0.75, lift: 0.4, pitch: -0.35, her: {lift: 0.1, pitch: -0.9, roll: 0, state: "rest"}, his: "rest"}), real: [10, 1800], source: "Odonata: the copulatory wheel, the male holding the female behind the head with his claspers, her abdomen curled to his; seconds in many dragonflies to half an hour in damselflies (Corbet 1999, Dragonflies: Behavior and Ecology of Odonata); ESTIMATE of the range", estimate: true, who: null},
    // Spiders: he climbs on her front, facing the other way, and reaches under her to each side in turn.
    spider: {posture: P({along: 0.15, lift: 0.6, yaw: Math.PI, sway: {roll: 0.25, hz: 0.1}, his: "rest", her: {lift: 0, pitch: 0, roll: 0, state: "rest"}}), real: [60, 3600], source: "Araneae: the male on the female's front facing the other way, his palps inserted on each side in turn (one of three positions in Foelix 2011, Biology of Spiders); minutes to an hour; ESTIMATE of the range", estimate: true, who: null},
    // Fish that spawn in pairs without a nest: side by side, quivering, no contact for most.
    spawn: {posture: P({along: 0, side: 0.25, lift: 0, sway: {roll: 0.08, hz: 6}, his: "swim", her: {lift: 0, pitch: 0, roll: 0, state: "swim"}}), real: [2, 10], source: "fish: side by side, quivering as eggs and milt are released; seconds a spawning; ESTIMATE", estimate: true, who: null},
    // Whales, dolphins, sirenians, sharks and rays, crabs, millipedes, ticks: belly to belly.
    belly: {posture: P({along: 0, side: 0, lift: 1.2, her: {lift: 0.5, pitch: 0, roll: Math.PI, state: "rest"}, his: "rest"}), real: [10, 3600], source: "belly to belly, drawn with the female turned on her back under the male: crabs and lobsters (so in Carcinus), cetaceans and sirenians in the water (seconds), sharks and rays, millipedes coiled together; seconds to hours by group; ESTIMATE", estimate: true, who: null},
    // Snails, slugs, earthworms: two hermaphrodites side by side, head to tail, bodies pressed together.
    hermaphrodite: {posture: P({along: 0, side: 0.5, lift: 0, yaw: Math.PI, sway: {side: 0.03, hz: 0.05}, his: "rest", her: {lift: 0, pitch: 0, roll: 0, state: "rest"}}), real: [1800, 36000], source: "hermaphrodites: land snails and slugs entwined side by side, earthworms head to tail with their undersides pressed together; hours (the leopard slug hangs on a mucus thread: not drawn); ESTIMATE of the range", estimate: true, who: null},
    // Octopus and squid: he reaches one arm to her, an arm's length apart.
    reach: {posture: P({along: 0, side: 0.9, lift: 0, yaw: -0.4, his: "rest", her: {lift: 0, pitch: 0, roll: 0, state: "rest"}}), real: [600, 3600], source: "Cephalopoda: the male passes a spermatophore with one arm (the hectocotylus), often an arm's length away; minutes to an hour; ESTIMATE", estimate: true, who: null},
    // People: never shown (the two stay together, resting).
    private: {posture: null, real: [0, 0], source: "people: not shown (they rest together)", estimate: false, who: null},
    // repro.ts's own acts (timings there).
    amplexus: {posture: null, real: [3600, 86400], source: "Anura: amplexus, the male clasping from behind, hours to days (repro.ts AMPLEXUS)", estimate: false, who: "male"},
    spawn_night: {posture: null, real: [0, 0], source: "repro.ts spawn_night", estimate: false, who: null},
    spawn_pair: {posture: null, real: [0, 0], source: "repro.ts spawn_pair", estimate: false, who: null},
    pouch: {posture: null, real: [0, 0], source: "repro.ts pouch (seahorses: the dance, the female's eggs into his pouch)", estimate: false, who: null},
    in_place: {posture: null, real: [0, 0], source: "repro.ts in_place", estimate: false, who: null},
    spermatophore: {posture: null, real: [0, 0], source: "repro.ts spermatophore", estimate: false, who: null}
};

/** The most an act is shown on the scene (s); longer in life, it is compressed and carries its cue. */
export const SHOWN_MOST = 45;
/** The least (s): an act is seen. */
export const SHOWN_LEAST = 3;

/** How long the act is shown (s) and the cue of its real length when compressed (null: shown at its real length). */
export function shownSeconds(family: MatingFamily, bodySeconds: number): {seconds: number; cue: "minutes" | "hours" | null; real: readonly [number, number]} {
    const spec = FAMILIES[family];
    const [lo, hi] = spec.real;
    if (!spec.posture || hi <= 0) return {seconds: bodySeconds, cue: null, real: spec.real};
    // (A mammal's mount keeps the body's own length, the scene's rule; the others their family's, at its geometric middle.)
    const mid = family === "mount" ? bodySeconds : Math.sqrt(Math.max(lo, 0.5) * hi);
    const seconds = Math.min(Math.max(mid, SHOWN_LEAST), SHOWN_MOST);
    const cue = mid <= seconds * 1.5 ? null : hi >= 3600 ? "hours" : "minutes";
    return {seconds, cue, real: spec.real};
}

/** The posture at `u` (0..1 through the act) and `t` seconds into it: its sway, and the canid's turn. Pure. */
export function postureAt(p: MatingPosture, u: number, t: number): MatingPosture {
    let yaw = p.yaw;
    let along = p.along;
    let lift = p.lift;
    let pitch = p.pitch;
    if (p.turnAt !== undefined) {
        // (He lifts a leg over and turns: from the mount to rump to rump over a short while, then held.)
        const k = Math.min(Math.max((u - p.turnAt) / 0.08, 0), 1);
        const e = 0.5 - 0.5 * Math.cos(Math.PI * k);
        yaw = p.yaw + Math.PI * e;
        along = p.along + (-1.0 - p.along) * e;
        lift = p.lift * (1 - e);
        pitch = p.pitch * (1 - e);
    }
    const w = p.sway ? Math.sin(t * Math.PI * 2 * p.sway.hz) : 0;
    return {
        ...p,
        along,
        lift,
        pitch,
        yaw: yaw + (p.sway?.yaw ?? 0) * w,
        roll: p.roll + (p.sway?.roll ?? 0) * w,
        side: p.side + (p.sway?.side ?? 0) * w
    };
}

/**
 * MATING PLAN (CALLS hangs the calls on it): a mating's family and its parts on the shared clock, seconds after the
 * mating's t0 (`live-matings.ts` matingScript, plus a rival contest's lead): approach (they meet, court), the act (the try
 * that took: on to off), after (resting together to parting); its real length and cue; who calls. Pure.
 */
export type MatingPlan = {
    family: MatingFamily | null;
    approach: readonly [number, number];
    act: readonly [number, number];
    after: readonly [number, number];
    real: readonly [number, number] | null;
    cue: "minutes" | "hours" | null;
    who: "male" | "female" | null;
};

export function matingPlan(family: MatingFamily | null, script: {walk: number; courted: number; mounted: number; paired: number; attempts: ReadonlyArray<{on: number; off: number; took: boolean}>; cue?: "minutes" | "hours" | null}, lead = 0): MatingPlan {
    const took = script.attempts.find((a) => a.took) ?? script.attempts[script.attempts.length - 1];
    const spec = family ? FAMILIES[family] : null;
    return {
        family,
        approach: [lead, lead + script.courted],
        act: took ? [lead + took.on, lead + took.off] : [lead + script.courted, lead + script.mounted],
        after: [lead + script.mounted, lead + script.paired],
        real: spec && spec.real[1] > 0 ? spec.real : null,
        cue: script.cue ?? null,
        who: spec?.who ?? null
    };
}
