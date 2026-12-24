/**
 * Rigged clips (the rig pipeline, AnimalDex `scripts/talking-models/rig/`)
 * in the scene: which clips of a species may ever play.
 *
 * The contract is AnimalDex `docs/ark/rig-v2-manifest.md` (branch
 * `ark-rigging`). A rig set is `ark-rig/<vN>/`: its `manifest.json`
 * (written by `publish_rig.py`) is small: per species, its rig file's
 * version, and (v2) the set-wide `flight` switch. Each rig file carries its
 * own entry (`extras.ark_rig.rig`: state, plan, pose, facing, the clips that
 * passed their own checks, and in v2 `flight_approved`,
 * `flight_fallback_open` and the `look` chain). The manifest is read at
 * runtime, so a rig republish needs no web deploy, and an empty manifest
 * turns every rig off.
 *
 * The scene reads v2 first and v1 for every species v2 does not list
 * (`rigBasesFrom`, `RigLibrary`): v1 files are never removed, and each file
 * is self-contained.
 *
 * `rigClip` is the one rule every player reads, whatever a manifest says:
 *   - only a rig whose state is `passed`, or `partial` (then only its
 *     individually passing clips);
 *   - only a clip listed with its frames and marked `pass: true`;
 *   - a flight clip (flap, glide, soar, bank_l, bank_r, hover, takeoff,
 *     land) only when the set's manifest says `flight: true` AND the
 *     species' own entry says `flight_approved: true` (the owner's approval,
 *     `ARK_FLIGHT_APPROVED`); a v1 set or entry never has either;
 *   - never a movement clip (flight and water clips included) of a rig whose
 *     rest pose is sitting (`pose`): it keeps its idle.
 * Anything else (no manifest, a fallback rig, a clip that is not there) is
 * null, and the scene keeps its procedural motion.
 */

export type RigClip = {
    frames: number;
    loop: boolean;
    seconds: number;
    /** Model units a second the root moves at (the feet stay planted at this speed). */
    ground_speed?: number;
    stride?: number;
    /** walk, run, climb: the share of the cycle each foot is planted, and how far it sweeps back then (v2: `stride` = sweep / duty). */
    duty?: number;
    sweep?: number;
    /** Whether the clip passed its own checks (a partial rig's other clips are false or absent). */
    pass?: boolean;
    /** The clip's first row in the rig's bone texture, and how many rows (its frames plus the closing one). */
    row?: number;
    rows?: number;
    held?: string;
    /** flap, hover: wing beats a second. */
    flap_hz?: number;
    /** glide, soar: the share of the time the species glides (soar 1). */
    glide_share?: number;
    /** bank_l (+25), bank_r (−25): the roll into the turn (degrees). */
    bank_deg?: number;
    /** takeoff, land: the body rises this many mesh heights by the end of takeoff (land: from there to the ground). */
    rise_h?: number;
    /** graze: how far the head goes down (degrees). */
    head_down_deg?: number;
    /** enter_water, exit_water: wade, slide or launch. */
    mode?: string;
    /** enter_water, exit_water: the body ends (enter) or starts (exit) this many mesh heights below the bank. */
    depth_h?: number;
    /** v6 (contract 8.1): the base pose a loop is held in (lying, side, leaning), a transition's start and end, the posture. */
    base?: string;
    starts?: string;
    ends?: string;
    posture?: string;
    /** v6 (contract 8.1): how far the lying clips lower the body (mesh heights), and a sleep or rest loop's breaths a second. */
    drop_h?: number;
    breath_hz?: number;
    /** v3 (rig code v7, MA2, section 9): flap: the downstroke's share of the beat; every flight clip: how far it tucks the legs itself; takeoff: the lift-off; land: the touch-down (clip phases). */
    downstroke?: number;
    tuck?: number;
    liftoff?: number;
    touchdown?: number;
};

/** One bone of the look chain, in the rig's rest pose (glTF space: +y up, the animal faces +z, its left is +x). */
export type RigLookBone = {head: [number, number, number]; axis?: [number, number, number]; up?: [number, number, number]};

/**
 * The head and neck chain for look-at (contract section 5): yaw about +y
 * (positive toward the animal's left, +x), pitch about +x (positive down),
 * clamped to `limits_deg`, split between the bones by `share`.
 */
export type RigLook = {
    bones: string[];
    rest: Record<string, RigLookBone>;
    limits_deg: {yaw: number; pitch_up: number; pitch_down: number};
    share: Record<string, number>;
};

export type RigEntry = {
    /** Entry format: 2 in a v2 file, absent in a v1 file (then: no flight, no look, v1 gait numbers). */
    version?: number;
    code?: string;
    state?: string;
    plan?: string | null;
    clips?: Record<string, RigClip> | string[];
    /** The rig file's version: `<rigBase>/<slug>/<v>.rig.glb`. */
    v?: string;
    /** A sitting (or upright) rest pose: movement held, idle only. */
    pose?: string | null;
    /** Degrees about up the rig's mesh is turned from the Ark model as first exported. */
    facing_deg?: number;
    bones?: number;
    bytes?: number;
    /** v2: this species' flight clips are approved and in the file (`false` or absent: none play). */
    flight_approved?: boolean;
    /** v2: a flyer with no playable flap: in the air its wings are drawn open, never the closed rest pose. */
    flight_fallback_open?: boolean;
    /** v2: the head and neck chain for look-at; absent in v1. */
    look?: RigLook | null;
    /** v6: a clip this species was meant to have that failed, and the clip that stands in for it (`{"sleep": "sleep_stand"}`). */
    alias?: Record<string, string> | null;
    /** Lane BAKEOFF (the skin pass): "dq" skins with dual quaternions (the shader's ARK_DQ); absent: matrices (linear). */
    skin?: "dq" | "linear";
};

/** A rig set's manifest as the rules read it: `flight` is the set-wide switch (v2; absent or false: no flight anywhere). */
export type RigManifest = {flight?: boolean; species: Record<string, RigEntry | undefined>};

/** Flight clips: played only when the set and the species' entry both say flight is approved. */
// (Lane TURKEY: `fly_up` and `fly_down`, a burst flyer's steep flight up into its roost tree and down off it, are flight
// clips too: played only where the species' flight is approved.)
export const FLIGHT_CLIPS: ReadonlySet<string> = new Set(["flap", "glide", "soar", "bank_l", "bank_r", "hover", "takeoff", "land", "fly_up", "fly_down"]);
/** Clips that move the animal along (water clips included): held on a sitting rig, with the flight clips. */
export const MOVING_CLIPS: ReadonlySet<string> = new Set(["walk", "trot", "run", "climb", "climb_down", "leap", "hop", "hang", "burrow", "emerge", "slither", "swim", "surface", "enter_water", "exit_water", "dive", "paddle"]);
/** What the rig pipeline holds on a sitting rest pose (contract section 4: the moving clips and every flight clip). */
const SIT_HELD: ReadonlySet<string> = new Set(Array.from(MOVING_CLIPS).concat(Array.from(FLIGHT_CLIPS)));

/**
 * gfx (fauna): rig clips held back for a species whose clips passed the pipeline's numeric checks but read wrong on
 * screen (the owner, 2026-11-16, of the domestic cat: "weird poses"). The domestic cat's Ark model stands mid-stride (a
 * forepaw lifted, `rig-v3/domestic-cat/sheet.png`), and every lying clip the pipeline bends from that rest pose
 * (`v6_sheet.png`) keeps the stride: its "sleep_curl" is a hunched crouch with the head down and the legs splayed, its
 * "lie" and "sleep" a low creep, its "sleep_side" a run on its side. Held, the scene draws its own postures instead
 * (`sleep.ts`: the catalogue's curl for a cat, `data/ark/sleep-styles.json`), as it does for every animal without a rig.
 * Its standing clips (idle, walk, run, groom, call, strike, fight, display, dig) play. Remove a row when a re-rigged file
 * with a true lying pose is published.
 */
export const RIG_CLIPS_HELD: Readonly<Record<string, ReadonlySet<string>>> = {
    "domestic-cat": new Set(["lie_down", "lie", "sleep", "sleep_curl", "sleep_side", "side_down", "side_up", "get_up", "get_up_fast", "roll", "wallow"])
};

/**
 * p2 (contact; the owner, 2026-11-16: "the lions and tigers are sinking into the ground same with bears etc. and sleeping
 * poses look bad"): the v6 lying and sleeping clips of every four-legged rig (the rig's plan "quadruped"), held. The
 * pipeline bends them all from the model's rest pose, and the Ark's models stand mid-stride (`rig-v3/<slug>/sheet.png`:
 * the lion, the tiger, the bears, the dog, the cat), so they come out as the domestic cat's did (held above): "sleep" and
 * "lie" a low creep on stiff legs, "sleep_side" a run tipped part way over, "sleep_curl" a hunched crouch (the lion's
 * sleep_curl failed its own ground check, 6.1% in the ground). On screen the lion lay as a crumpled runner half in the sand.
 * Held, the scene draws the posture itself (`sleep.ts`: on its chest, on its side, curled; the belly on the ground, the
 * legs folded under or out along it). Their standing clips play.
 */
export const QUADRUPED_LYING_HELD: ReadonlySet<string> = new Set(["lie_down", "lie", "sleep", "sleep_curl", "sleep_side", "side_down", "side_up", "get_up", "get_up_fast"]);

/**
 * BIG-CATS (the owner, 2026-11-29: the tiger and lion animations "need to be 1000x better and way more realistic"): a
 * rig whose `code` starts "bigcat" is made by the big-cat gait solver (app repo `scripts/talking-models/rig/bigcats/`):
 * shoulder blades, toes, a spine and a tail chain, muscle helper bones, and a walk, trot, gallop and idle baked with
 * the paws pinned to the ground. Its gaits play straight from its rows (`BAKED_GAIT_CLIPS`): the locomotion layer's
 * legged driver knows three bones a leg and would drive only those, leaving the blades and toes behind.
 */
export function bakedGaitRig(code: unknown): boolean {
    // (PETS-RIG: the pets' rigs, code "baked…", come from the same solver: the dog first, then the cat, horse and rabbits.)
    return typeof code === "string" && (code.startsWith("bigcat") || code.startsWith("baked"));
}
/** The clips such a rig plays from its own rows, on the GPU, with no driver and no foot planting. */
export const BAKED_GAIT_CLIPS: ReadonlySet<string> = new Set(["idle", "stroll", "walk", "trot", "canter", "run", "gallop", "stalk", "hop", "bound"]);
/**
 * The gaits such a rig travels in, slowest first (`rig-player.ts` bakedPaceClip). Its `walk` and `run` are baked at
 * the species' own paces in the scene's table (`behaviours.json` walkPace and runPace, which stay as they are), its
 * `trot` between them. `stroll` is the same walk at a shorter stride and a slower beat, for a pace well under a
 * trip's: a baked clip cannot change its stride, so the rig carries both. (Coordinator 70, 2026-11-30: real tigers
 * walk on ordinary trips, so a trip plays a walk and the trot only when it hurries.)
 */
export const BAKED_STRIDES: readonly string[] = ["stroll", "walk", "hop", "trot", "canter", "run", "gallop", "bound"];
// (STRUGGLE, coordinator 70, 2026-12-03: the dog, cat and horse carry a `gallop` at the sprint stride, struggle/gallop/pet_gallop.py on
// their own skeleton, and the rabbits a `bound` likewise; the picker takes it once the pace is past the run's, so a chase's
// paws stay planted. A rig without one plays exactly as before.)
// (PETS-RIG: a rabbit's rig travels in a hop and a half-bound, `hop` and `bound`; the pace picker orders whichever
// strides a rig carries by their own baked pace, so a rig with no hop or bound plays exactly as before. The horse adds a `canter`,
// baked just under 1/1.35 of its run pace, so an ordinary run plays the gallop and a hurried move between trot and run the canter.)
/**
 * Such a rig is bound in a neutral stand, not in the stance its near model was made in, and carries that stance as a
 * one-frame clip. The rig's weight blends from it (`animal-material.ts` arkRigRest), so the near model hands over to
 * the rig, and back, without a jump.
 */
export const NEAR_STANCE_CLIP = "near";

/** A Power act on a rig: the clip that plays first, how long it runs (s), and the loop it ends in (null: it loops itself). */
export type RigPowerAct = {main: string; seconds: number; hold: string | null};
const OWN_POWER_ACTS = new WeakMap<object, RigPowerAct | null>();
/**
 * BIG-CATS: the Power act such a rig carries among its own clips. The Power clips ride on the v3 rigs they were made
 * on (`power-clips.ts`); a re-made rig has other bones, so its species' Power clips are made again on it and baked
 * into its own file, under the Power clips' names and keys (lane POWERCLIPS-SHIP's FORMAT.md 4b: `power_crouch`,
 * `ends` "crouched", then the loop whose `base` is that, `power_crouched`; a way back, `starts`, is not the act).
 * Null: it carries none (the list's clips, or the coded act).
 */
export function ownPowerAct(code: unknown, clips: Record<string, {loop?: boolean; seconds?: number; base?: string; starts?: string; ends?: string} | undefined>): RigPowerAct | null {
    if (!bakedGaitRig(code)) return null;
    const known = OWN_POWER_ACTS.get(clips);
    if (known !== undefined) return known;
    const names = Object.keys(clips).filter((name) => name.startsWith("power_") && clips[name]);
    // The act: the one that leads into a held pose; else a loop that is nobody's held pose (a stand, a display).
    const lead = names.find((name) => !clips[name]!.loop && typeof clips[name]!.ends === "string" && !clips[name]!.starts);
    // (PETS-RIG: else a one-shot that ends where it began, the cottontail's `power_burst`, a sprint off and back.)
    const main = lead ?? names.find((name) => clips[name]!.loop && !clips[name]!.base && !clips[name]!.starts) ?? names.find((name) => !clips[name]!.loop && !clips[name]!.base && !clips[name]!.ends && !clips[name]!.starts);
    const hold = lead ? (names.find((name) => clips[name]!.loop && clips[name]!.base === clips[lead]!.ends) ?? null) : null;
    const act = main ? {main, seconds: clips[main]!.seconds ?? 0, hold} : null;
    OWN_POWER_ACTS.set(clips, act);
    return act;
}
/**
 * The species whose big-cat rigs may play lying clips of their own (coordinator decision, 2026-11-30): only these five,
 * only on a "bigcat" rig, and only clips that passed the picture check before the rig was published. Every other
 * four-legged rig stays held (`QUADRUPED_LYING_HELD`).
 */
export const OWN_LYING_SPECIES: ReadonlySet<string> = new Set(["bengal-tiger", "indochinese-tiger", "sumatran-tiger", "malayan-tiger", "african-lion", "domestic-dog",
    // PETS-RIG (lean stage 3): the baked domestic cat and its six coat looks (one rig, the same rest mesh and texture layout)
    "domestic-cat", "domestic-cat-bicolor", "domestic-cat-black", "domestic-cat-brown-tabby", "domestic-cat-calico", "domestic-cat-dilute-calico", "domestic-cat-tortoiseshell",
    // PETS-RIG (lean stage 4): the baked domestic horse (sternal lying, the forelegs folded under the chest)
    "domestic-horse",
    // PETS-RIG (lean stage 5): the baked rabbits (a loaf: sternal, the legs tucked; the sit-up is their `sitting` set)
    "domestic-rabbit", "eastern-cottontail", "european-rabbit",
    // PETS-RIG (lean stage 17): the baked ring-tailed lemur sleeps sitting, in its own huddle (`sleep`, base "sitting"),
    // and rests sunning (`bask`); never the posed lie, which laid it flat.
    "ring-tailed-lemur",
    // STRUGGLE (12-03): the lioness's own model (`sex-models.ts`), baked as a cat by the standing route (sternal, the
    // forelegs out, the hind legs folded; the sleep with the head down on the paws).
    "african-lion-female"]);
/**
 * Clips held on such a rig all the same: looked at asleep in both Arks (2026-12-25), the baked cat's and dog's curl leaves a
 * hind leg over the back and the body off the ground, and on its side the body does not reach the ground either. Without them
 * a cat and a dog sleep on the chest, the head down (`sleep`), as they lay down. The way onto the side and back goes too, or
 * they would turn over for nothing. Take a row out once its re-made file has been looked at on screen.
 */
const CURL_AND_SIDE: ReadonlySet<string> = new Set(["sleep_curl", "sleep_side", "side_down", "side_up", "lie_side"]);
export const OWN_LYING_HELD: Readonly<Record<string, ReadonlySet<string>>> = {
    "domestic-dog": CURL_AND_SIDE,
    "domestic-cat": CURL_AND_SIDE,
    "domestic-cat-bicolor": CURL_AND_SIDE,
    "domestic-cat-black": CURL_AND_SIDE,
    "domestic-cat-brown-tabby": CURL_AND_SIDE,
    "domestic-cat-calico": CURL_AND_SIDE,
    "domestic-cat-dilute-calico": CURL_AND_SIDE,
    "domestic-cat-tortoiseshell": CURL_AND_SIDE
};
/**
 * PETS-RIG lean stage 12 (the owner, 2026-12-01: "capybara's do not sleep standing up - we need sleeping positions for
 * it"; "same for kangaroos - they sleep lying down"): live v3 rigs whose lying set was made again (app repo
 * `scripts/talking-models/rig/pets/lying.py`, code "lying…"): the belly re-weighted onto the body, the legs folded above
 * the ground at every frame (checked numerically), every other live clip carried. Only these species, only on such a rig.
 */
// (PETS-RIG lean stage 13: the parma wallaby, quokka and Tasmanian pademelon passed from every side; the dusky pademelon and
// yellow-footed rock wallaby held, a hind foot raised; the agile and red-necked wallabies not mapped.)
export const OWN_LYING_V3: ReadonlySet<string> = new Set(["capybara", "red-kangaroo", "parma-wallaby", "quokka", "tasmanian-pademelon"]);
/** A v3 rig whose lying set `lying.py` re-made (its code), of a species allowed above. */
export function lyingV3Rig(code: unknown, slug: string): boolean {
    return typeof code === "string" && code.startsWith("lying") && OWN_LYING_V3.has(slug);
}
/**
 * STRUGGLE (coordinator 70, 2026-12-03): live v3 felid rigs that lie in the scene's posed lie (their own v6 lying clips
 * held, `QUADRUPED_LYING_HELD`: the side ones never lay down, the rump at 75-116% of its standing height) with a side set
 * baked from that posed lie (code "+side1", struggle/felids/felid_side_on_posed.py): side_down from it, sleep_side and
 * lie_side flat on the side, side_up back to it. Only these clips are let through; the rest of the lying set stays held.
 */
export const SIDE_ON_POSED: ReadonlySet<string> = new Set(["amur-leopard", "andean-mountain-cat", "bay-cat", "bengal-tiger", "black-footed-cat", "canada-lynx",
    "caracal", "cheetah", "clouded-leopard", "eurasian-lynx", "european-wildcat", "fishing-cat", "geoffroys-cat", "indochinese-tiger", "kodkod",
    "malayan-tiger", "marbled-cat", "sand-cat", "sumatran-tiger",
    // (And the felids that slept standing, their `sleep` an alias of `sleep_stand`, so the posed lie was never tried: a
    // side set rig tries it, and lies in it where it passes.)
    "cougar", "flat-headed-cat", "iberian-lynx", "jaguar", "jaguarundi", "leopard-cat", "ocelot", "oncilla", "persian-leopard", "rusty-spotted-cat",
    "sunda-clouded-leopard",
    // (And the four whose one hind leg the auto-rig placed as a sprawled leg from the top of the rump, so their posed
    // lie failed: re-rigged with the legs placed as mirror pairs, ARK_LEG_SYM=1, struggle/rerig/.)
    "bobcat", "margay", "serval", "snow-leopard"]);
/** The side set such a rig brings (above). */
export const SIDE_SET: ReadonlySet<string> = new Set(["side_down", "side_up", "sleep_side", "lie_side"]);
/** A v3 rig with a side set baked from the scene's posed lie, of a species allowed above. */
export function sideOnPosedRig(code: unknown, slug: string): boolean {
    return typeof code === "string" && code.includes("+side1") && SIDE_ON_POSED.has(slug);
}
/** Whether a species' rig lies down in clips of its own (above): a baked rig of one of those species, or a re-made v3 lying rig. */
export function ownLyingRig(code: unknown, slug: string): boolean {
    return (bakedGaitRig(code) && OWN_LYING_SPECIES.has(slug)) || lyingV3Rig(code, slug);
}

/** Whether a rig set and a species' entry both approve flight (contract 3.1, rule 4). */
export function flightApproved(manifest: RigManifest | null | undefined, slug: string): boolean {
    return manifest?.flight === true && manifest.species?.[slug]?.flight_approved === true;
}

/** A species' clip, when the rules above allow it; else null (procedural motion). */
export function rigClip(manifest: RigManifest | null | undefined, slug: string, clip: string): RigClip | null {
    const entry = manifest?.species?.[slug];
    if (!entry || (entry.state !== "passed" && entry.state !== "partial")) return null;
    if (FLIGHT_CLIPS.has(clip) && !flightApproved(manifest, slug)) return null;
    if (!entry.clips || Array.isArray(entry.clips) || typeof entry.clips !== "object") return null;
    if (entry.pose && SIT_HELD.has(clip)) return null;
    // A pilot rig (`code` "pilot…", rig-pilot/: a neutral rest pose and hand-authored lying clips) is not held.
    const pilot = typeof entry.code === "string" && entry.code.startsWith("pilot");
    // (BIG-CATS: the five big cats' re-made rigs lie down in clips of their own, see `OWN_LYING_SPECIES`; so do the
    // baked pets, and the live cat's held lying clips (`RIG_CLIPS_HELD`) are not held on its baked rig.)
    const ownLying = ownLyingRig(entry.code, slug);
    if (!pilot && !ownLying && RIG_CLIPS_HELD[slug]?.has(clip)) return null;
    if (ownLying && OWN_LYING_HELD[slug]?.has(clip)) return null;
    if (!pilot && !ownLying && entry.plan === "quadruped" && QUADRUPED_LYING_HELD.has(clip) && !(SIDE_SET.has(clip) && sideOnPosedRig(entry.code, slug))) return null;
    const found = entry.clips[clip];
    if (!found || typeof found !== "object") return null;
    if (found.pass !== true) return null;
    if (!Number.isFinite(found.frames) || found.frames <= 0 || !Number.isFinite(found.seconds) || found.seconds <= 0) return null;
    return found;
}

/**
 * The climbing clip on a steep surface (its normal's up part under 0.6): going down it, head first, its climb_down
 * where the rig has one (a squirrel down a trunk, the hind feet turned back), else its climb. Null on gentler ground
 * or with neither clip.
 */
export function climbClipName(up: number, descending: boolean, has: (name: string) => boolean): string | null {
    if (up >= 0.6) return null;
    if (descending && has("climb_down")) return "climb_down";
    return has("climb") ? "climb" : null;
}

/** Whether a species has any clip the scene may play (a rig worth loading). */
export function rigPlayable(manifest: RigManifest | null | undefined, slug: string): boolean {
    const entry = manifest?.species?.[slug];
    if (!entry?.clips || Array.isArray(entry.clips)) return false;
    return Object.keys(entry.clips).some((name) => rigClip(manifest, slug, name) !== null);
}

/**
 * The rig set the scene reads first: `ark-rig/<version>/`. A re-made set
 * (new strides, more clips) goes up under a new version beside the old one
 * (`publish_rig.py --version v3`), and the release that is made for
 * it moves this, so a web build never reads a set it was not made for.
 * Until that set is up (its manifest missing, malformed or not its version)
 * every species reads the fallback set, and a species the new set does not
 * list reads it too.
 */
export const ARK_RIG_VERSION = "v3";   // v3 (MA2): the birds re-rigged (rig code v7: bills and skulls on the head bone, folding wings); every other species' file as v2
/** The set every species falls back to: v1 is never overwritten or removed (contract section 6). */
export const ARK_RIG_FALLBACK = "v1";
/**
 * BIG-CATS: a set read before the release's own, for the few species re-made since (`publish_rig.py --version v5`,
 * the five big cats). It lists only those; every other species reads `ARK_RIG_VERSION` as before, and so does every
 * species while this set is not up (its manifest missing). A build that does not know this set never reads it, so
 * it keeps today's rigs: the new files need this build's `bakedGaitRig` handling.
 */
export const ARK_RIG_OVERLAY = "v5";
/**
 * PETS-RIG: the overlay sets read first, newest first: `v6` the pets' baked rigs (code "baked1", the dog first), then
 * the big cats' `v5`. A build that predates v6 never reads it, so it never meets a "baked" code it does not know.
 */
export const ARK_RIG_OVERLAYS: readonly string[] = ["v6", ARK_RIG_OVERLAY];

/**
 * The rig folder for a model folder: `…/talking-models/v1/ark` →
 * `…/talking-models/ark-rig/<version>` (the dev route's `/api/dev/ark-models/v1/ark`
 * likewise). Null when the model folder has another shape.
 */
export function rigBaseFrom(modelBase: string, version: string = ARK_RIG_VERSION): string | null {
    const trimmed = modelBase.replace(/\/+$/, "");
    if (!/^v[0-9]{1,3}$/.test(version)) return null;
    return /\/v1\/ark$/.test(trimmed) ? trimmed.replace(/\/v1\/ark$/, `/ark-rig/${version}`) : null;
}

/**
 * The rig sets the scene reads, in order: `first` (the page's own folder,
 * or the release's set beside the model set), then the fallback set beside
 * the model set. Empty when rigs are off (`first` null).
 */
export function rigBasesFrom(modelBase: string, first?: string | null): string[] {
    if (first === null) return [];
    const main = first === undefined ? rigBaseFrom(modelBase) : first.replace(/\/+$/, "");
    // (The overlay set goes with the release's own set only: a page that names its folder reads that one.)
    const overlays = first === undefined ? ARK_RIG_OVERLAYS.map((version) => rigBaseFrom(modelBase, version)) : [];
    const fallback = rigBaseFrom(modelBase, ARK_RIG_FALLBACK);
    const out: string[] = [];
    for (const base of [...overlays, main, fallback]) if (base && !out.includes(base)) out.push(base);
    return out;
}

/** The set version a rig folder names (`…/ark-rig/v2` → 2); null for another folder (a development override). */
export function rigSetVersion(base: string): number | null {
    const found = /\/ark-rig\/v([0-9]{1,3})\/*$/.exec(base);
    return found ? Number(found[1]) : null;
}

/** The published manifest: each species' rig file version (`<rigBase>/<slug>/<version>.rig.glb`). */
export type RigIndex = Record<string, string>;

const VERSION = /^[0-9a-f]{12}$/;
const SLUG = /^[a-z0-9][a-z0-9-]{0,120}$/;

/** The manifest as read from the network: anything malformed is no manifest (every animal procedural); a bad row is left out. */
export function decodeRigIndex(raw: unknown): RigIndex | null {
    if (!raw || typeof raw !== "object") return null;
    const species = (raw as {species?: unknown}).species;
    if (!species || typeof species !== "object" || Array.isArray(species)) return null;
    const index: RigIndex = {};
    for (const [slug, version] of Object.entries(species as Record<string, unknown>)) {
        if (SLUG.test(slug) && typeof version === "string" && VERSION.test(version)) index[slug] = version;
    }
    return index;
}

/** A rig set's manifest: its rig files, and whether the set publishes flight. */
export type RigSetIndex = {version: number; flight: boolean; index: RigIndex};

/**
 * A set's manifest, read for the version its folder names (`expected`):
 * a v2 folder's manifest counts only when it says `version: 2` (anything
 * else is no manifest: the species fall back to v1). Flight is on only when
 * a v2-or-later manifest says `flight: true`. A folder with no version in
 * its name (a development override) takes the manifest's own.
 */
export function decodeRigSet(raw: unknown, expected: number | null): RigSetIndex | null {
    const index = decodeRigIndex(raw);
    if (!index) return null;
    const stated = (raw as {version?: unknown}).version;
    const version = typeof stated === "number" && Number.isInteger(stated) ? stated : 1;
    if (expected !== null && expected >= 2 && version !== expected) return null;
    if ((raw as {kind?: unknown}).kind !== undefined && (raw as {kind?: unknown}).kind !== "ark-rig") return null;
    const flight = version >= 2 && (raw as {flight?: unknown}).flight === true;
    return {version: expected ?? version, flight, index};
}

/** A rig file's own entry (`extras.ark_rig.rig`), when it is one. */
export function decodeRigEntry(raw: unknown): RigEntry | null {
    if (!raw || typeof raw !== "object") return null;
    const entry = raw as RigEntry;
    if (typeof entry.state !== "string" || !entry.clips || typeof entry.clips !== "object" || Array.isArray(entry.clips)) return null;
    return entry;
}

const finite3 = (value: unknown): value is [number, number, number] =>
    Array.isArray(value) && value.length === 3 && value.every((n) => typeof n === "number" && Number.isFinite(n));

/** An entry's look chain (contract section 5) when it is whole: the bones, each one's rest pivot, the limits. Else null. */
export function decodeRigLook(raw: unknown): RigLook | null {
    if (!raw || typeof raw !== "object") return null;
    const look = raw as Partial<RigLook>;
    if (!Array.isArray(look.bones) || !look.bones.length || look.bones.length > 2 || !look.bones.every((b) => typeof b === "string")) return null;
    if (!look.rest || typeof look.rest !== "object") return null;
    for (const bone of look.bones) if (!finite3(look.rest[bone]?.head)) return null;
    const limits = look.limits_deg;
    if (!limits || ![limits.yaw, limits.pitch_up, limits.pitch_down].every((n) => typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 180)) return null;
    const share = look.share && typeof look.share === "object" ? look.share : {};
    return {bones: look.bones, rest: look.rest, limits_deg: limits, share};
}

/**
 * The look limits per body plan (contract section 5; `rig_ark.py`
 * LOOK_LIMITS): yaw either way, pitch up, pitch down (degrees) and the
 * neck's share. A v1 file has no `look`; its `neck` and `head` bones are
 * turned within these.
 */
export const RIG_LOOK_LIMITS: Record<string, [number, number, number, number]> = {
    quadruped: [70, 30, 45, 0.45],
    primate: [80, 40, 40, 0.4],
    // (Birds 30°, owls 170° below: the clips turn the head up to 70° from the body already, `bird-neck.ts`.)
    flying_bird: [30, 45, 60, 0.25],
    walking_bird: [30, 45, 60, 0.25],
    flightless_bird: [30, 45, 60, 0.25],
    bat: [45, 30, 30, 0.4],
    lizard: [35, 25, 20, 0.5],
    turtle: [45, 30, 30, 0.6],
    amphibian: [20, 15, 15, 0.5],
    legless: [45, 30, 30, 0],
    flying_insect: [25, 15, 15, 0.3],
    insect: [25, 15, 15, 0.3],
    arachnid: [10, 8, 8, 0],
    crustacean: [15, 10, 10, 0]
};
/** Owls (Strigidae, Tytonidae) by name: they end in "owl" or "owlet" (an owlet-nightjar is not one). */
const OWL = /(^|-)owl(et)?$/;

/** The limits for a plan (owls turn furthest), as the contract's `limits_deg` and `share`. */
export function rigLookLimits(plan: string | null | undefined, slug: string): {limits_deg: RigLook["limits_deg"]; neck: number} {
    const row = RIG_LOOK_LIMITS[plan ?? ""] ?? [40, 25, 25, 0.5];
    if ((plan === "flying_bird" || plan === "walking_bird") && OWL.test(slug)) return {limits_deg: {yaw: 170, pitch_up: 45, pitch_down: 60}, neck: 0.7};
    return {limits_deg: {yaw: row[0], pitch_up: row[1], pitch_down: row[2]}, neck: row[3]};
}
