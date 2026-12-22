/**
 * BROODS drawn in the world (AnimalDex docs/ark/broods.md section 7; owner 2026-11-27: "make sure it's drawn on the
 * world and not just a log"). The engine keeps a clutch or a litter as ONE record with a count; this layer draws it
 * from the public brood read (`src/lib/ark-broods.ts`) and nothing else:
 *
 *   EGGS where they were laid (the brood's `nest`: the copied home slot, placed by the scene's own home function), with
 *   the record's count: a bird's nest, a scrape, spawn in the water that lasts as long as the record does (a clump, a
 *   toad's string, a patch on a rock), a spider's sac. The attending parent (`carer`, `hold`) sits on them, guards
 *   beside them or fans them for as long as the read says it attends.
 *   YOUNG as STAND-INS: up to a tier's few members a brood are roster animals made from the record (the kind's own
 *   model, born on the brood's stage day, its parents the brood's), so every system that already draws young draws
 *   them: young scale (`ark-age.ts`), following, lying up, riding, lines and clumps (`liveliness-scene.ts`). They are
 *   ordinary roster animals, not pins, so they count against the live budget (`live-budget.ts`). The rest of the count
 *   is instanced specks (a trail behind the carer, a cluster at the nest, a school in the water). Never more than
 *   `count` is drawn; a count above what is drawn is the card's number.
 *   TAKES acted: each `taken` loss of the read is acted once, on the shared clock, held as a meal is
 *   (`ark-act-hold.ts`): young that can run are chased by `live-meals.ts` (the prey a stand-in), eggs and young that
 *   cannot are RAIDED here: the hunter goes to the brood's place, feeds there, and the record's count of eggs or young
 *   goes one by one while it does; the attending parent gives way.
 *   LOSSES WITH NO CAUSE ("did not survive", "failed", "did not settle"): the members fade where they are. No death
 *   act, no carcass, nothing made up. A failed nest stands empty a while, then fades.
 *   RECRUITMENT: the survivors' stand-ins hand over to the new animals where they stand (`recruited`).
 *
 * Nothing here decides anything: every count, time, hunter and place is the record's. With the read off the layer is
 * never made (`index.ts` loads this file only for a read that says `on: true`).
 *
 * Pure in the shared clock: no three.js, no DOM. The scene gives it entries through a host; it gives back act poses,
 * the roster's stand-ins, and what to draw through a sink (`brood-draw.ts`).
 */

import type {ActPose} from "@/ark-scene/acts";
import type {ArkAnimal, ArkSnapshot, ArkZone} from "@/ark-scene/types";
import type {QualityTier} from "@/ark-scene/post";
import type {ArkAct, ArkEventAnimal} from "@/lib/ark-life";
import {arkActStart} from "@/lib/ark-act-hold";
import type {ArkBroodHeldOff} from "@/ark-scene/live/brood-lines";
import {ARK_DAY_MS} from "@/lib/ark-clock";
import {ARK_BROOD_MEMBER_PREFIX, arkBroodLossStage, arkBroodMemberId, arkBroodOfMember, type ArkBrood, type ArkBroodLoss, type ArkBroodsRead} from "@/lib/ark-broods";
import {waysOf} from "@/ark-scene/young-ways";
import {sexLook, speciesRecipes} from "@/ark-scene/behaviour-recipes";
import {reproOf} from "@/ark-scene/repro";

type MealAct = Extract<ArkAct, {kind: "meal"}>;
type Point = {x: number; z: number};

/** Stand-ins drawn with the kind's own model, per brood and in all (a fifth of the tier's live budget at most). */
export const BROOD_MODELS: Record<QualityTier, number> = {high: 6, medium: 4, low: 2};
export const BROOD_MODELS_MOST: Record<QualityTier, number> = {high: 240, medium: 80, low: 40};
/** Instanced members a brood, at most. */
export const BROOD_SPECKS: Record<QualityTier, number> = {high: 40, medium: 24, low: 12};
/** Eggs drawn in a nest or a scrape, and beads of spawn, at most. */
export const BROOD_EGGS_DRAWN = 24;
export const BROOD_SPAWN_DRAWN = 60;

/** A raid: the hunter's way to the brood (s), its feeding there per member taken (s, within bounds), its way back (s). */
export const RAID_WALK = 14;
const RAID_PER = 1.3;
const RAID_FEED_MIN = 4;
const RAID_FEED_MAX = 12;
const RAID_BACK = 12;
/** A take whose act would have begun this long ago (s) is not acted: the members are simply gone. */
const ACT_LATE = 150;
/** A chase's catch, until `live-meals` says when it is (s after its start). */
const CATCH_GUESS = 8;
/** Members that go with no cause fade over this long (s); a taken one over this. */
const QUIET_FADE = 4;
const TAKEN_FADE = 0.7;
/** The deepest water a clump of frog spawn is laid in (m): the margin's warm shallows. */
const SPAWN_SHALLOW = 0.08;
/** A failed nest stands empty this long (s), then fades over this. */
export const NEST_EMPTY_SECONDS = 600;
const NEST_FADE = 8;
/** The eggs come one by one over this long (s) when the laying is seen; a hatching's rock and split. */
const LAY_SECONDS = 2.4;
export const HATCH_ROCK = 0.9;
const HATCH_GONE = 1.6;
/** The hatchlings stay round the nest this long before the young systems have them (s). */
const HATCH_STAY = 12;
/** PERF (FABLE-UX-PERF): a brood out of the camera's reach that is doing nothing is stepped one frame in this many (`step`). */
const FAR_EVERY = 4;
/** The parent's way back onto its eggs after something else had it (s). */
const SETTLE = 5;
/** A recruit takes over its stand-in's place over this long (s); stand-ins wait for their recruits this long. */
const HANDOVER = 3;
const HANDOVER_WAIT = 120;

/** A brood's place: the surface its eggs lie on (`y`: the ground, the bed, a limb), the water's top there, and whether it is in water. */
export type BroodPlace = {x: number; z: number; y: number; top: number; yaw: number; water: boolean};
export type BroodBody = {x: number; z: number; base: number; yaw: number; length: number};

export type EggLook = "shell" | "speckled" | "spawn" | "sac";
export type NestLook = "nest" | "scrape";
export type SpeckLook = "oval" | "four" | "fry" | "tadpole" | "grub" | "scaly";

/** What the layer draws, a frame: the drawer (`brood-draw.ts`) writes each straight into an instanced mesh. */
export type BroodSink = {
    nest: (look: NestLook, x: number, y: number, z: number, size: number, alpha: number) => void;
    egg: (look: EggLook, x: number, y: number, z: number, size: number, roll: number, slug?: string) => void;
    speck: (look: SpeckLook, slug: string, x: number, y: number, z: number, yaw: number, length: number, scale: number) => void;
    /** A nestling in the cup (its body at x, y, z): its head up and its gape open as far as `beg` (0 low in the cup … 1 stretched up begging). */
    nestling: (x: number, y: number, z: number, yaw: number, length: number, beg: number, scale: number) => void;
};

export type LiveBroodsHost<E> = {
    /** A drawn living animal's entry (a stand-in's too), or null: not out, held by another act's stand-in, or not aboard. */
    find: (id: string) => E | null;
    /** Whether the live set has it at all (out, even if another act's stand-in holds it now). */
    out: (id: string) => boolean;
    /** The model's body plan (`ark.json` behaviour.plan: mammal, bird, reptile, snake, frog, fish, arthropod...), or null: not in yet. */
    plan: (slug: string) => string | null;
    /**
     * Where the scene's home function puts each of these (a nest's slot as an animal's): from the record alone. Null
     * (PERF 12-18): being worked out aside (a places worker); the layer asks again for the very same nests once told
     * (`placeSoon`), or at its next try.
     */
    place: (animals: ArkAnimal[]) => Map<string, BroodPlace> | null;
    /** The water's edge near a point (a land-layer whose home is in the water lays on the shore), or null: none near. */
    shore?: (x: number, z: number) => Point | null;
    /** Water near a point (spawn is laid in it, whatever damp ground the parent's home is on), or null: none near. */
    wet?: (x: number, z: number) => Point | null;
    /**
     * A bird's nest where its kind builds it (`brood-sites.ts`): a site up in a tree or a shrub, in a hole, on a ledge or
     * under eaves within reach of the parent's home; null: such a kind with none in reach (nothing drawn); undefined: a
     * kind that nests on the ground or the water (its home is its place). `props`: the props' own nest is there;
     * `hidden`: its eggs and young are inside, out of sight.
     */
    raisedSite?: (brood: ArkBrood, home: Point, drawn: number) => {x: number; y: number; z: number; props: boolean; hidden: boolean} | null | undefined;
    /** Whether it is awake now (a parent feeds its nestlings only then). Absent: always. */
    awake?: (entry: E) => boolean;
    /** Its kind's drive-off clip (`drive_charge`, `drive_mob`, `drive_distract`) when it is on its rig now (`drive-clips.ts`), else null. */
    driveClip?: (entry: E, name: string) => DriveClip | null;
    /** An adult of the kind's drawn length (m). */
    adultLength: (brood: ArkBrood) => number;
    /** Where an entry is drawn now, and where its day has it at a time (null: off its day). */
    body: (entry: E) => BroodBody;
    /**
     * Whether it was drawn as a model this frame: its `body` is then where it was drawn, cheap; one not drawn has its
     * pose worked out whole. Absent: every entry is (a test's world).
     */
    drawn?: (entry: E) => boolean;
    scheduleAt: (entry: E, epoch: number) => {x: number; z: number; y: number; yaw: number} | null;
    ground: (x: number, z: number) => number;
    waterTop: (x: number, z: number) => number;
    walk: (entry: E) => number;
    flies: (entry: E) => boolean;
    /** Whether it goes in the water (its day has it swim): a hunter that does not is never acted over open water. Absent: it does not. */
    swims?: (entry: E) => boolean;
    setAct: (entry: E, pose: ActPose | null) => void;
    /** Held by something else now (a meal, a mating, a replay, a moment): left alone. */
    busy: (entry: E) => boolean;
    /** A take of young that can run: `live-meals.ts` acts the chase and the meal. */
    addMeals: (acts: MealAct[]) => void;
    /** When that chase's catch is (s, shared clock), once `live-meals` has built it; else null. */
    catchAt: (predator: string, prey: string) => number | null;
    /** A chase `live-meals` could not act (a hunter that cannot follow its prey where it is): it lets it go; the take is then a raid here. */
    dropMeal: (predator: string, prey: string) => void;
    /** The roster's stand-ins changed: the scene lays its animals out again. */
    relayout: () => void;
};

type LossAct = {
    loss: ArkBroodLoss;
    stage: "egg" | "young";
    /** `raid`: acted here at the brood's place. `meal`: a chase by `live-meals`. `quiet`: a fade. `none`: already over. */
    kind: "raid" | "meal" | "quiet" | "none";
    /** The act's start (s). */
    t0: number;
    /** When the members are gone from the count (s); they go over `span` seconds before it (a raid's feeding). */
    effectAt: number;
    span: number;
    /** (meal) the eaten one's id, given to `live-meals`; sent once. */
    prey?: string;
    sent?: boolean;
    /** (raid) where the hunter's day had it when it set out, and whether it was ever found. */
    from?: {x: number; z: number; y: number; yaw: number} | null;
    /** (raid) where the brood was when it began: its nest, or with the parent its young follow. */
    at?: BroodPlace;
    /**
     * (raid of young) acted away from where the brood is drawn now: young with their parent on the water and a hunter that
     * cannot go there are taken at the record's own place of the take (its encounter's spot, else the nest, on the
     * shore). Those it took come to that place from the brood, and go there one by one as it feeds.
     */
    apart?: {from: Map<string, BroodBody>};
    acted?: boolean;
    over?: boolean;
    /**
     * (raid, meal) Its place came within the camera's reach in its time (`nearAct`): its hunter is pinned, a chase handed
     * to `live-meals`, a raid acted. Kept once set, so the pins do not come and go as the camera moves. Never set: the
     * take is the record's all the same, its members gone at its time, nobody acted for it out of sight.
     */
    near?: boolean;
};

/** A raid the parent held off (`heldOff`), acted at the brood: the hunter comes, the parent drives it off, it goes. */
type DriveAct = {
    key: string;
    hunter: string;
    /** The record's guard (`brood.guard`), else whoever attends the brood when it is acted. */
    guard: string | null;
    t0: number;
    style?: DriveStyle;
    /** Where the hunter's day had it when it set out; where the stand is (the nest, or the parent its young are with). */
    from?: {x: number; z: number; y: number; yaw: number} | null;
    at?: BroodPlace;
    /** The parent's place when the hunter came, and where it was posed last (a plover's lure for the hunter). */
    home?: BroodBody | null;
    lure?: Point | null;
    acted?: boolean;
    over?: boolean;
    /** Its place came within the camera's reach in its time (`nearDrive`), as a take's (`LossAct.near`): acted and pinned. */
    near?: boolean;
};

type Live = {
    brood: ArkBrood;
    ended: boolean;
    /** When this page first saw it (s), first saw it ended, and saw it hatch (null: not seen). */
    seenAt: number;
    endedAt: number | null;
    hatchAt: number | null;
    /** Its eggs come one by one from here (s), when its laying was seen; else -Infinity. */
    layAt: number;
    /**
     * LAYING-DELAY (app repo docs/ark/laying-delay.md): its laying day is still ahead of the clock, so its eggs are inside
     * the mother: no eggs, no clutch, no sitter. As the clock reaches the day its eggs come one by one (`layAt`).
     */
    awaiting?: boolean;
    /** Its kind's own nesting recipe its parents act until the laying day (`preLayRecipe`), worked out once; null: none fits. */
    preLay?: string | null;
    place: BroodPlace | null;
    placed: boolean;
    size: number;
    adult: number;
    acts: Map<string, LossAct>;
    /** Model stand-ins in the roster now. */
    models: number;
    /** The carer as last posed by this layer, and since when it has had it (s). */
    sitter: {id: string; since: number; from: BroodBody} | null;
    /** Recruits that take over from its stand-ins: the new animal, the stand-in's last place, when it began. */
    recruits: Array<{id: string; from: BroodBody | null; since: number | null; done: boolean}>;
    /** Where each stand-in was last drawn (for a hand-over). */
    last: Map<string, BroodBody>;
    /** Worked out once: each egg's place in the clutch (x, y, z by threes), and each instanced member's two own numbers. */
    spots?: {all: number; layout: string; at: Float32Array};
    rand?: Float32Array;
    /**
     * Each speck's ground where it was last asked (x, z, ground, water's top), asked again once it has moved a tenth of its
     * length from there (PERF 12-04: the ground sample per speck per frame was most of the layer's time on a phone).
     */
    specksGround?: Float64Array;
    /** The ground under the place its specks cluster at (asked once a place). */
    nestGround?: {at: BroodPlace; y: number};
    /** When something else last held its attending parent (s): it then walks back onto its eggs. */
    heldAt?: number;
    /**
     * PERF (FABLE-UX-PERF, 2026-12-22): its last step posed nobody, drew nothing and changed nothing (`step`). Such a brood
     * out of the camera's reach is stepped one frame in `FAR_EVERY`.
     */
    quiet?: boolean;
    /** How many stand-ins it had when it ended with survivors (they wait for their recruits). */
    handing?: number;
    /** Which sex of its kind attends it (`broodCareSex`), worked out once; null: either. */
    careSex?: "male" | "female" | null;
    /** The attending parent as worked out this frame (`attendant`). */
    attendFrame?: number;
    attendId?: string | null;
    /** Its nest's contents are out of sight (a hole in a trunk, a burrow, a barn's gable): the eggs and nestlings are not drawn. */
    hidden?: boolean;
    /** Its nest is the props' own (`props/homes.ts` draws it in season): its eggs and young go in it, no ring of this layer's. */
    propsNest?: boolean;
    /** The water its hatchlings make for (`hatchToward`), worked out once; null: none near or none sought. */
    water?: Point | null;
    /** Whether its nest is up off the ground (a limb, a ledge), worked out once for the place it has (`raisedAt`). */
    raised?: boolean;
    raisedAt?: BroodPlace;
    /** Its eggs' look, worked out once for its record, its model's plan and its place (`lookFor`). */
    look?: ReturnType<typeof broodEggLook>;
    lookFor?: {brood: ArkBrood; plan: string | null; place: BroodPlace};
    /** Its place in the order the stand-ins are dealt in (`unit` of its id), worked out once. */
    order?: number;
    /** Raids held off at it (`heldOff`), by the record row's key. */
    drives?: Map<string, DriveAct>;
    /** This frame's feeding visit to its nestlings: how hard they beg, which one is fed, where the parent is at the rim (null: none). */
    feeding?: {beg: number; fed: number; from: Point} | null;
};

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);
const ease = (u: number) => {
    const c = clamp(u, 0, 1);
    return c * c * (3 - 2 * c);
};
function unit(key: string): number {
    let h = 2166136261;
    for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
    return ((h >>> 0) % 100000) / 100000;
}

/**
 * A pose on a raised surface (a nest on a limb, a perch, a rock's top): the scene stands an act on the ground unless it
 * is given the surface it is on (`acts.ts` ActPose.surface, as a perched bird's own place has).
 */
export function onSurface(pose: ActPose): ActPose {
    return {...pose, pitch: 0, surface: {nx: 0, ny: 1, nz: 0, tx: Math.sin(pose.yaw), ty: 0, tz: Math.cos(pose.yaw)}};
}

/**
 * The models' plans (`ark.json` behaviour.plan, counted over the 2,632 local models 2026-11-27): mammal 696, bird 680,
 * arthropod 413, fish 265, reptile 129, butterfly 103, turtle 64, snake 61, slow_invertebrate 55, frog 47, cetacean 27,
 * sessile 18, cephalopod 17, eel 16, ray 13, jellyfish 11, worm 8, flatfish 7. (`shark`, `lizard`, `crocodile` are kept
 * for a plan the models may yet carry; a shark is `fish` today, a crocodile `reptile`.)
 */
const WATER_PLAN = /^(fish|flatfish|eel|ray|shark|cetacean|jellyfish|cephalopod)$/;
const LEGGED_PLAN = /^(mammal)$/;
/** Plans that lay on land whatever water their home is in (a turtle, a crocodile, a water snake). */
const LAND_LAYER = /^(reptile|turtle|snake|crocodile|lizard|mammal)$/;
/** Insects and the other small invertebrates on land: their eggs are hidden (in wood, soil, bark or on a leaf). */
const INVERTEBRATE_PLAN = /^(arthropod|butterfly|slow_invertebrate|worm|insect|flying_insect)$/;
const MODEL_PLAN = /^(mammal|cetacean|bird|reptile|turtle|snake|crocodile|lizard|fish|flatfish|eel|ray|shark)$/;

/**
 * Birds whose female alone sits the eggs and keeps the young (by the species' head noun): ducks and geese (the drake
 * leaves, the gander stands guard), gamebirds, hummingbirds, thrushes and robins, crows and their kin (the male feeds
 * her on the nest), owls, and the songbirds whose males never sit (cardinals, tanagers, finches, buntings, orioles,
 * weavers, sunbirds, bowerbirds, lyrebirds, manakins). Where both sexes sit (pigeons, gulls, plovers, herons, penguins,
 * woodpeckers, grebes, the whistling ducks, a black swan, a rose-breasted grosbeak), either parent: the record's.
 */
const FEMALE_SITS = /(?:^|-)(?:mallard|duck|teal|wigeon|pintail|eider|merganser|goose|shelduck|scaup|pochard|goldeneye|bufflehead|canvasback|smew|garganey|gadwall|shoveler|pheasant|grouse|quail|partridge|peafowl|peacock|turkey|guineafowl|ptarmigan|capercaillie|junglefowl|hummingbird|robin|thrush|blackbird|crow|raven|magpie|jay|jackdaw|rook|owl|cardinal|tanager|finch|goldfinch|chaffinch|bunting|oriole|weaver|sunbird|bowerbird|lyrebird|manakin)$/;
const BOTH_SIT = /(whistling-duck|magpie-goose|black-swan)$/;
/** Of those, the ones whose male brings no food either (the female alone feeds the nestlings). */

/**
 * Which sex of a kind attends its eggs and young, or null: either parent (the record's `carer` as it is). The engine's
 * care has no sexes (docs/ark/broods.md 3.8: the carer set is the brood's parents present in its place; mammals need the
 * mother); which of that set sits or leads is drawn here from what each kind does: a male alone where its kind's row says
 * so (an emu's, a rhea's: `speciesRecipes` `maleSits`), the guarding sex of a fish or a frog (`reproduction-ways.json`),
 * the mother for a mammal, a reptile and a spider, the female of the birds above. Pure.
 */
export function broodCareSex(brood: Pick<ArkBrood, "model_slug" | "kind">, plan: string | null): "male" | "female" | null {
    const slug = brood.model_slug;
    if (speciesRecipes(slug).maleSits) return "male";
    const guard = reproOf(brood.kind)?.guard ?? null;
    if (guard === "male" || guard === "female") return guard;
    if (plan === "mammal" || LAND_LAYER.test(plan ?? "") || plan === "arthropod") return "female";
    if (plan === "bird" && FEMALE_SITS.test(slug) && !BOTH_SIT.test(slug)) return "female";
    return null;
}

/**
 * How many of `count` are drawn when at most `cap` can be: all of them while the stage began within the cap; else in
 * proportion to what is left of the stage's start, so a take from a clutch of thousands is still seen. Never more
 * than `count`. Pure, monotone in `count`.
 */
export function broodDrawn(count: number, of: number, cap: number): number {
    if (count <= 0 || cap <= 0) return 0;
    if (of <= cap) return Math.min(count, cap);
    return Math.max(Math.min(count, Math.round((cap * Math.min(count, of)) / of)), 1);
}

/** How a brood's eggs are drawn: the nest's kind (null: none under them), the eggs' look, and how many at most; null: not drawn (carried in a mouth or a pouch, or drifting spawn). */
export function broodEggLook(brood: Pick<ArkBrood, "way" | "way_detail" | "care" | "hold" | "model_slug">, plan: string | null, water: boolean): {nest: NestLook | null; egg: EggLook; cap: number; layout: "heap" | "clump" | "string" | "patch"} | null {
    const detail = brood.way_detail ?? "";
    // (Nothing lasting is honest for drifting spawn; a mouthbrooder's and a pouch's eggs are inside the parent.)
    if (brood.way === "broadcast" || brood.way === "brooding" || brood.way === "male_pregnancy" || /mouth|pouch/.test(detail)) return null;
    const slug = brood.model_slug;
    if (plan === "bird") return brood.care === "follow" ? {nest: "scrape", egg: "speckled", cap: BROOD_EGGS_DRAWN, layout: "heap"} : {nest: "nest", egg: "speckled", cap: BROOD_EGGS_DRAWN, layout: "heap"};
    if (plan === "frog" || /(frog|toad|newt|salamander|axolotl|caecilian)/.test(slug)) return {nest: null, egg: "spawn", cap: BROOD_SPAWN_DRAWN, layout: /toad/.test(slug) ? "string" : "clump"};
    if (WATER_PLAN.test(plan ?? "") || (water && !LAND_LAYER.test(plan ?? ""))) return {nest: null, egg: "spawn", cap: BROOD_SPAWN_DRAWN, layout: detail === "scatter" ? "clump" : "patch"};
    if (/(spider|tarantula)/.test(slug)) return {nest: null, egg: "sac", cap: 1, layout: "heap"};
    // (The owner, 2026-12-01, a golden stag beetle beside a bare earth dish: "whats this round circle". An insect's or
    // another small invertebrate's eggs are laid out of sight: a stag beetle's in rotting wood under the ground, a
    // beetle's or a moth's in soil, under bark or on a leaf, a snail's in a hole it digs; never a vertebrate's scrape
    // with shelled eggs in it. Its card still says it has eggs; nothing is drawn for them.)
    if (INVERTEBRATE_PLAN.test(plan ?? "")) return null;
    return {nest: "scrape", egg: "shell", cap: BROOD_EGGS_DRAWN, layout: "heap"};
}

/** LAYING-DELAY: a kind's recipes that are its nesting before the laying, in the order looked for. */
const PRE_LAY_RECIPES = ["nest_build", "beach_nest", "beach_nest~bank", "dig_burrow~nest"];

/**
 * LAYING-DELAY: the recipe a kind's parents act from the mating to the laying day, from its own recipes
 * (`behaviour-recipes.ts`): a bird's or an alligator's nest-building (`nest_build`), a sea turtle's haul-out up the beach
 * (`beach_nest`), a crocodile's bank hole, a tortoise's pit. Null: its recipes have none (nothing extra is acted).
 */
export function preLayRecipe(slug: string): string | null {
    const own = speciesRecipes(slug).recipes;
    return PRE_LAY_RECIPES.find((id) => own.some((r) => r.id === id)) ?? null;
}

/**
 * Whether a brood's young are drawn with the kind's own model (else as specks only: a tadpole is not a small frog, and a
 * nestling, all head and gape in the cup, is not a small bird: `broodNestlings`).
 */
export function broodModels(brood: Pick<ArkBrood, "care">, plan: string | null): boolean {
    if (plan === "bird" && brood.care === "nest") return false;
    return MODEL_PLAN.test(plan ?? "") || brood.care === "carry";
}

/** Whether a brood's young are nestlings in a bird's nest: drawn as heads and gapes over its rim, fed by their parents. */
export function broodNestlings(brood: Pick<ArkBrood, "care">, plan: string | null): boolean {
    return plan === "bird" && brood.care === "nest";
}

/** A nestling's drawn length (m) for an adult of `adult` m, `u` through its young stage (0 hatched … 1 on its own): about a quarter of the adult's at hatching, most of it by fledging (its tail not yet grown). */
export function nestlingLength(adult: number, u: number): number {
    return adult * (0.26 + 0.44 * clamp(u, 0, 1));
}

/** Where the female alone feeds the young (the males' part done at the lek or the bower). */
const FEMALE_FEEDS = /(?:^|-)(?:hummingbird|bowerbird|lyrebird|manakin|pheasant|grouse|peafowl|peacock|turkey|capercaillie|junglefowl)$/;

/** Feeding visits to nestlings (s): one each `FEED_CYCLE`, a parent coming in, feeding one, staying a little, going. */
export const FEED_CYCLE = 80;
/**
 * The most feeding visits acted at once, by tier: those under way first, then the nearest nests. Each is a parent drawn
 * and posed every frame of its 24 s (with 237 broods, a phone-low frame paid for every visit due within reach).
 */
export const BROOD_FEEDS: Record<QualityTier, number> = {high: 4, medium: 2, low: 1};
const FEED_ARRIVE = 50;
const FEED_IN = 4;
const FEED_FEED = 8;
const FEED_STAY = 8;
const FEED_OUT = 4;

/**
 * Where a feeding visit is `t` seconds into its cycle: `away` (its day has it), `in` (coming to the rim, 0..1), `feed`
 * (at the rim, its head down into a gape), `stay` (at the rim, looking about), `out` (going, 0..1). And how hard the
 * nestlings beg (0..1): from when they hear it coming until it has fed. Pure.
 */
export function feedPhase(t: number): {phase: "away" | "in" | "feed" | "stay" | "out"; k: number; beg: number} {
    const c = ((t % FEED_CYCLE) + FEED_CYCLE) % FEED_CYCLE;
    const a = FEED_ARRIVE;
    const beg = c < a - 1.5 ? 0 : c < a + FEED_IN ? clamp((c - (a - 1.5)) / 1.5, 0, 1) : c < a + FEED_IN + FEED_FEED ? 1 : clamp(1 - (c - (a + FEED_IN + FEED_FEED)) / 1.2, 0, 1);
    if (c < a) return {phase: "away", k: 0, beg};
    if (c < a + FEED_IN) return {phase: "in", k: (c - a) / FEED_IN, beg};
    if (c < a + FEED_IN + FEED_FEED) return {phase: "feed", k: (c - a - FEED_IN) / FEED_FEED, beg};
    if (c < a + FEED_IN + FEED_FEED + FEED_STAY) return {phase: "stay", k: (c - a - FEED_IN - FEED_FEED) / FEED_STAY, beg};
    if (c < a + FEED_IN + FEED_FEED + FEED_STAY + FEED_OUT) return {phase: "out", k: (c - a - FEED_IN - FEED_FEED - FEED_STAY) / FEED_OUT, beg};
    return {phase: "away", k: 0, beg};
}

/** When a brood's feeding visits start on the shared clock (s, modulo `FEED_CYCLE`): each its own, seeded by its id. */
export function feedCycleStart(broodId: string): number {
    return unit(`${broodId}:feed`) * FEED_CYCLE;
}

/** The parents' turns at feeding: visit `n`'s parent (both feed, by turns; where the female alone does, she). Pure. */
export function feederOf(n: number, attending: string, other: string | null, slug: string): string {
    return other && !FEMALE_FEEDS.test(slug) && n % 2 === 1 ? other : attending;
}

/** Whether its young can run from a hunter (a chase), or are taken where they are (a raid). */
export function broodFlees(brood: Pick<ArkBrood, "care">, plan: string | null): boolean {
    return MODEL_PLAN.test(plan ?? "") && brood.care !== "nest" && brood.care !== "carry";
}

/** A member's speck by its kind's plan. */
export function broodSpeck(plan: string | null, water: boolean): SpeckLook {
    if (plan === "frog") return "tadpole";
    if (WATER_PLAN.test(plan ?? "")) return "fry";
    if (plan === "bird") return "oval";
    if (LEGGED_PLAN.test(plan ?? "")) return "four";
    // (A hatchling crocodile, lizard, snake or turtle: a slim, flat body in its kind's own colour, never a grub.)
    if (LAND_LAYER.test(plan ?? "")) return "scaly";
    return water ? "fry" : "grub";
}

/** The k-th egg's place in a clutch of `n` (unit: the nest's size), by its layout. Pure. */
export function eggSpot(layout: "heap" | "clump" | "string" | "patch", k: number, n: number, seed: number): {x: number; y: number; z: number} {
    if (layout === "string") {
        // A toad's string: beads along a line wound through the weed.
        const u = n > 1 ? k / (n - 1) : 0.5;
        const along = (u - 0.5) * 3.2;
        const c = Math.cos(seed * 6.283);
        const s = Math.sin(seed * 6.283);
        const side = Math.sin(u * 9 + seed * 20) * 0.28;
        return {x: along * c - side * s, y: Math.sin(u * 14 + seed * 9) * 0.05, z: along * s + side * c};
    }
    const angle = k * 2.39996 + seed * 6.283;
    const spread = layout === "heap" ? 0.2 + 0.035 * Math.sqrt(n) : layout === "patch" ? 0.5 : 0.42;
    const r = n === 1 ? 0 : spread * Math.sqrt((k + 0.5) / n);
    // (A clump of spawn is a mass: a second layer above the first.)
    const y = layout === "clump" ? (k % 3) * 0.05 : layout === "heap" && n > 9 ? (k % 2) * 0.04 : 0;
    return {x: Math.cos(angle) * r, y, z: Math.sin(angle) * r};
}

/** The carer's pose on, beside or over its eggs. Pure. */
export function carerPose(hold: "sit" | "guard", water: boolean, nest: BroodPlace, length: number, key: string, epoch: number): ActPose {
    const yaw0 = unit(`${key}:yaw`) * Math.PI * 2;
    const mk = (x: number, z: number, base: number, yaw: number, state: string, pitch = 0): ActPose => ({x, z, base, yaw, pitch, roll: 0, scale: 1, dim: 0, hidden: false, state, speed: 0, meal: "resting"});
    if (water) {
        // Fanning: over the eggs, head to them, its body rocking as its fins beat.
        const off = length * 0.35;
        return mk(nest.x - Math.sin(yaw0) * off, nest.z - Math.cos(yaw0) * off, nest.y + Math.max(length * 0.12, 0.02), yaw0 + Math.sin(epoch * 0.7) * 0.18, "swim", 0.14 + 0.07 * Math.sin(epoch * 5.2));
    }
    // Sitting: low in the cup, its legs under it.
    if (hold === "sit") return mk(nest.x, nest.z, nest.y - length * 0.1, yaw0, "rest", 0.04 * Math.sin(epoch * 0.5));
    // Guarding: a body length off, turned outward, looking about.
    return mk(nest.x + Math.sin(yaw0) * length * 0.9, nest.z + Math.cos(yaw0) * length * 0.9, nest.y, yaw0 + Math.sin(epoch * 0.23) * 0.9, "scan");
}

/** The hunter at a raid, `s` seconds into it: to the brood, feeding there, and away; null once it is back at its day. Pure. */
export function raidPose(s: number, feed: number, from: {x: number; z: number; y: number; yaw: number} | null, back: {x: number; z: number; y: number; yaw: number} | null, nest: BroodPlace, length: number, size: number, walk: number, flies: boolean, ground: (x: number, z: number) => number): ActPose | null {
    const mk = (x: number, z: number, base: number, yaw: number, state: string, speed = 0, extra: Partial<ActPose> = {}): ActPose => ({x, z, base, yaw, pitch: 0, roll: 0, scale: 1, dim: 0, hidden: false, state, speed, ...extra});
    // It stands at the nest's edge, its head over the eggs.
    const reach = Math.max(length * 0.45, size * 0.5);
    const dir = from && Math.hypot(nest.x - from.x, nest.z - from.z) > 0.05 ? Math.atan2(nest.x - from.x, nest.z - from.z) : nest.yaw;
    const at = {x: nest.x - Math.sin(dir) * reach, z: nest.z - Math.cos(dir) * reach};
    const base = nest.water ? nest.y + Math.max(length * 0.1, 0.02) : nest.y;
    const go = (a: {x: number; z: number; y: number}, b: {x: number; z: number; y: number}, k: number, seconds: number): ActPose => {
        const e = ease(k);
        const x = a.x + (b.x - a.x) * e;
        const z = a.z + (b.z - a.z) * e;
        const d = Math.hypot(b.x - a.x, b.z - a.z);
        const yaw = d > 0.05 ? Math.atan2(b.x - a.x, b.z - a.z) : dir;
        const air = flies && d > Math.max(length * 6, 3);
        const y = air ? a.y + (b.y - a.y) * e + Math.sin(Math.PI * clamp(k, 0, 1)) * clamp(d * 0.2, 1, 8) : nest.water ? a.y + (b.y - a.y) * e : Math.abs(a.y - ground(a.x, a.z)) < 0.3 && Math.abs(b.y - ground(b.x, b.z)) < 0.3 ? ground(x, z) : a.y + (b.y - a.y) * e;
        return mk(x, z, y, yaw, air ? "fly" : nest.water ? "swim" : d < 0.05 ? "scan" : "walk", (d / Math.max(seconds, 0.5)) * 6 * clamp(k, 0, 1) * (1 - clamp(k, 0, 1)), {meal: "hunting"});
    };
    const here = {x: at.x, z: at.z, y: base};
    if (s < RAID_WALK) {
        // (Too far to come in the time, or its day unknown: it is at the brood's edge from the start, as a meal's hunter is at its chase's.)
        const far = !from || Math.hypot(at.x - from.x, at.z - from.z) > Math.max(walk, 0.3) * RAID_WALK * (flies ? 8 : 2.5);
        return far ? mk(at.x, at.z, base, dir, "scan", 0, {meal: "hunting"}) : go(from!, here, s / RAID_WALK, RAID_WALK);
    }
    const f = s - RAID_WALK;
    // Feeding: its head down into the nest, a dip for each one it takes.
    if (f < feed) return mk(at.x, at.z, base, dir, "eat", 0, {pitch: 0.1 + 0.06 * Math.sin(f * (Math.PI * 2 / RAID_PER)), meal: "eating"});
    const b = f - feed;
    if (!back || b >= RAID_BACK) return null;
    return {...go(here, back, b / RAID_BACK, RAID_BACK), meal: undefined};
}

/** A drive-off (a raid the parent held off, docs/ark/broods.md 7.2 `escaped` with a `brood`): the parent's stand against the hunter after the hunter's way in (s). */
export const DRIVE_SECONDS = 9;
/** The parent's way back to its brood after it (s); and how long before the hunter is there it stops and faces it. */
const DRIVE_HOME = 2.4;
const DRIVE_ALERT = 5;
export type DriveStyle = "mob" | "charge" | "distract";

/** Birds that lead a hunter off their nest or young with a distraction display (a broken wing, a crouched run): the plovers and other shorebirds, the nightjars, the grouse and their kin. */
const DISTRACT = /(?:^|-)(?:plover|killdeer|lapwing|dotterel|stilt|avocet|sandpiper|curlew|godwit|whimbrel|snipe|woodcock|oystercatcher|turnstone|thick-knee|stone-curlew|courser|pratincole|nightjar|nighthawk|whip-poor-will|poorwill|sandgrouse|grouse|ptarmigan|quail|partridge|bustard)$/;
/** Waterfowl: on the water with their young, they charge (a duck's rush, a swan's or a goose's hiss and wings). */
const WATERFOWL = /(?:^|-)(?:mallard|duck|teal|wigeon|pintail|eider|merganser|goose|swan|shelduck|scaup|pochard|goldeneye|bufflehead|canvasback|smew|garganey|gadwall|shoveler|coot|moorhen|gallinule|grebe|loon|diver)$/;

/**
 * How a parent drives a hunter off its brood, by what its kind does: a shorebird, a nightjar or a grouse LEADS IT OFF
 * with the distraction display (`DISTRACT`); waterfowl, birds that do not fly, and every other animal (a mammal at its
 * den, a crocodile at its mound, a guarding fish) CHARGE it; any other bird that flies MOBS it (scolding and jabbing
 * close in, swooping at its head, as songbirds and crows do). Pure.
 */
export function driveStyle(plan: string | null, slug: string, flies: boolean): DriveStyle {
    if (plan !== "bird") return "charge";
    if (DISTRACT.test(slug)) return "distract";
    if (WATERFOWL.test(slug) || !flies) return "charge";
    return "mob";
}

/** A drive-off clip as the act uses it (`drive-clips.ts`): its length, and the share of it it moves on over, and how far. */
export type DriveClip = {seconds: number; moving: [number, number] | null; distance: number};
type Spot = {x: number; z: number; y: number; yaw: number};
type Being = {x: number; z: number; base: number; yaw: number; length: number};

/**
 * The parent `d` seconds into its stand (d < 0: the hunter still coming; it stops where it is and faces it), then its
 * way back to `home`, where it was when the hunter came; null once it is back. `hunter`: where the hunter is now;
 * `surface`: what it stands on there (the water's top, else the ground), `afloat`: whether that is water; `clip`: its
 * kind's Blender clip for the style where its rig has one (null: the pose's own threat, a lunge or a jab of the head,
 * on its ordinary clips; on the water always, as the clips are made on foot). Pure.
 */
export function driveGuardPose(d: number, style: DriveStyle, home: Being, hunter: Being, surface: (x: number, z: number) => number, clip: DriveClip | null, afloat: (x: number, z: number) => boolean = () => false): ActPose | null {
    const mk = (x: number, z: number, base: number, yaw: number, state: string, speed = 0, extra: Partial<ActPose> = {}): ActPose => ({x, z, base, yaw, pitch: 0, roll: 0, scale: 1, dim: 0, hidden: false, state, speed, ...extra});
    const toward = Math.atan2(hunter.x - home.x, hunter.z - home.z);
    if (d < 0) return mk(home.x, home.z, home.base, toward, "scan");
    const L = Math.max(home.length, 0.05);
    // (Just short of it, on its side: where a stand is made.)
    // (Centre to centre: half their lengths each and a third again, so face to face they meet nose to nose, not through.)
    const gap = Math.max((L + hunter.length) * 0.65, 0.15);
    const near = {x: hunter.x - Math.sin(toward) * gap, z: hunter.z - Math.cos(toward) * gap};
    const after = d - DRIVE_SECONDS;
    // Then back to its brood, as the hunter goes.
    const homeFrom = (from: {x: number; z: number; base: number}, flying: boolean): ActPose | null => {
        if (after >= DRIVE_HOME) return null;
        const e = ease(after / DRIVE_HOME);
        const x = from.x + (home.x - from.x) * e;
        const z = from.z + (home.z - from.z) * e;
        const far = Math.hypot(home.x - from.x, home.z - from.z);
        const lift = flying ? Math.sin(Math.PI * e) * clamp(far * 0.3, 0.4, 2) : 0;
        const base = flying ? from.base + (home.base - from.base) * e + lift : e < 1 ? surface(x, z) + (home.base - surface(home.x, home.z)) * e : home.base;
        return mk(x, z, base, far > 0.05 ? Math.atan2(home.x - from.x, home.z - from.z) : home.yaw, flying ? "fly" : "walk", far / DRIVE_HOME);
    };
    if (style === "mob" && hunter.base - surface(hunter.x, hunter.z) > 0.3) {
        // At a raised nest (the hunter up beside it): from the rim on the nest's far side it scolds and jabs at it
        // (`drive_mob`), then a pass low over its head and round back to the rim, and scolds again; then onto its eggs.
        // (`home`: where it sat, the nest; its rim faces the hunter across the cup.)
        const away = Math.atan2(home.x - hunter.x, home.z - hunter.z);
        const rimR = Math.max(L * 0.5, 0.08);
        const rim = {x: home.x + Math.sin(away) * rimR, z: home.z + Math.cos(away) * rimR};
        const level = home.base;
        const head = hunter.base + Math.max(hunter.length * 0.6, 0.15);
        const high = Math.max(head, level) + clamp(hunter.length * 1.2, 0.6, 2);
        const beyond = {x: hunter.x - Math.sin(away) * clamp(hunter.length * 1.5, 0.6, 3), z: hunter.z - Math.cos(away) * clamp(hunter.length * 1.5, 0.6, 3)};
        const HOP = 0.6;
        const PASS = 2.4;
        const passAt = HOP + 2.4;
        const face = away + Math.PI;
        const scold = (t: number): ActPose => mk(rim.x, rim.z, level, face, "drive_mob", 0, {pitch: clip ? 0 : 0.22 * Math.max(Math.sin(t * Math.PI * 3), 0)});
        if (d < HOP) return mk(home.x + (rim.x - home.x) * ease(d / HOP), home.z + (rim.z - home.z) * ease(d / HOP), level, face, "walk", rimR / HOP);
        if (d < passAt) return scold(d - HOP);
        if (d < passAt + PASS) {
            const k = (d - passAt) / PASS;
            const half = k < 0.5;
            const u = half ? k * 2 : k * 2 - 1;
            const a = half ? rim : beyond;
            const b = half ? beyond : rim;
            const x = a.x + (b.x - a.x) * u;
            const z = a.z + (b.z - a.z) * u;
            // (Out low over its head; round and back above it.)
            const y = level + ((half ? head + 0.2 : high) - level) * Math.sin(Math.PI * u);
            return mk(x, z, y, Math.atan2(b.x - a.x, b.z - a.z), "fly", Math.hypot(b.x - a.x, b.z - a.z) / (PASS / 2), {pitch: half ? (u < 0.5 ? 0.3 : -0.2) : 0});
        }
        if (after < 0) return scold(d - passAt - PASS);
        if (after < DRIVE_HOME) return mk(rim.x + (home.x - rim.x) * ease(after / DRIVE_HOME), rim.z + (home.z - rim.z) * ease(after / DRIVE_HOME), level, face, "walk", rimR / DRIVE_HOME);
        return null;
    }
    if (style === "mob") {
        // Close in by air, scold and jab at it from the ground beside it (`drive_mob`), a swoop low over its head to its
        // other side, and again; then away home.
        const IN = 1.2;
        const SWOOP = 1.8;
        const swoopAt = (DRIVE_SECONDS - IN - SWOOP) / 2 + IN;
        const side = (n: number) => toward + (n ? 1 : -1) * 0.5;
        const spotOf = (n: number) => ({x: hunter.x - Math.sin(side(n)) * gap * 1.6, z: hunter.z - Math.cos(side(n)) * gap * 1.6});
        const first = spotOf(0);
        const second = spotOf(1);
        // (On the ground beside it; level with it where it is up off the ground, at a raised nest.)
        const levelAt = (at: {x: number; z: number}) => (hunter.base - surface(at.x, at.z) > 0.3 ? hunter.base : surface(at.x, at.z));
        const level = levelAt(first);
        const head = hunter.base + Math.max(hunter.length * 0.6, 0.15);
        const mob = (at: {x: number; z: number}, t: number): ActPose => {
            const face = Math.atan2(hunter.x - at.x, hunter.z - at.z);
            // (Its rig's clip hops and jabs; without it, the head jabbed at it, three to a scold.)
            const jab = clip ? 0 : 0.22 * Math.max(Math.sin(t * Math.PI * 3), 0);
            return mk(at.x, at.z, levelAt(at), face, "drive_mob", 0, {pitch: jab});
        };
        if (d < IN) {
            const e = ease(d / IN);
            const x = home.x + (first.x - home.x) * e;
            const z = home.z + (first.z - home.z) * e;
            const far = Math.hypot(first.x - home.x, first.z - home.z);
            return mk(x, z, home.base + (level - home.base) * e + Math.sin(Math.PI * e) * clamp(far * 0.3, 0.3, 2), Math.atan2(first.x - home.x, first.z - home.z), "fly", far / IN);
        }
        if (d < swoopAt) return mob(first, d - IN);
        if (d < swoopAt + SWOOP) {
            const k = (d - swoopAt) / SWOOP;
            const x = first.x + (second.x - first.x) * k;
            const z = first.z + (second.z - first.z) * k;
            // (Low over its head at the middle of the pass.)
            const y = level + (levelAt(second) - level) * k + (head + 0.2 - level) * Math.sin(Math.PI * k);
            return mk(x, z, y, Math.atan2(second.x - first.x, second.z - first.z), "fly", Math.hypot(second.x - first.x, second.z - first.z) / SWOOP, {pitch: k < 0.5 ? -0.25 : 0.2});
        }
        if (after < 0) return mob(second, d - swoopAt - SWOOP);
        return homeFrom({x: second.x, z: second.z, base: levelAt(second)}, true);
    }
    if (style === "distract") {
        // Off from its young across the hunter's way, low, a wing dragged (`drive_distract`), a few running steps, and
        // dragged again: slow enough to be followed; then up and back.
        const away = toward + Math.PI * 0.62;
        const CYCLE = 2.4;
        const DRAG = 1.6;
        const stride = Math.max(L * 2.4, 0.4);
        const at = (t: number) => {
            const n = Math.floor(t / CYCLE);
            const k = t - n * CYCLE;
            const run = n * stride + (k < DRAG ? 0 : ease((k - DRAG) / (CYCLE - DRAG)) * stride);
            return {x: home.x + Math.sin(away) * run, z: home.z + Math.cos(away) * run, dragging: k < DRAG};
        };
        if (after < 0) {
            const p = at(d);
            return mk(p.x, p.z, surface(p.x, p.z), away + (p.dragging ? Math.sin(d * 3.1) * 0.25 : 0), p.dragging ? "drive_distract" : "run", p.dragging ? 0 : stride / (CYCLE - DRAG), p.dragging && !clip ? {roll: 0.32 + 0.1 * Math.sin(d * 5), pitch: 0.12} : {});
        }
        const p = at(DRIVE_SECONDS);
        return homeFrom({x: p.x, z: p.z, base: surface(p.x, p.z)}, true);
    }
    // Charging: a rush at it, a stand face to face (`drive_charge`: a lunge, a stamp, braced), a step back toward its
    // young; again, the hunter giving ground each time.
    const CYCLE = 3;
    const RUSH = 0.8;
    const STAND = Math.max(clip?.seconds ?? 1.5, 1.2);
    if (after < 0) {
        const n = Math.floor(d / Math.max(CYCLE, RUSH + STAND + 0.5));
        const k = d - n * Math.max(CYCLE, RUSH + STAND + 0.5);
        const rush = {x: home.x + (near.x - home.x) * 0.25, z: home.z + (near.z - home.z) * 0.25};
        // (The clip moves it on over its own `moving` share: the rush stops that far short, and the lunge takes it there.)
        const lunge = clip?.moving ? Math.min(clip.distance, gap) : 0;
        const stop = {x: near.x - Math.sin(toward) * lunge, z: near.z - Math.cos(toward) * lunge};
        if (k < RUSH) {
            const e = ease(k / RUSH);
            const x = rush.x + (stop.x - rush.x) * e;
            const z = rush.z + (stop.z - rush.z) * e;
            return mk(x, z, surface(x, z), toward, afloat(x, z) ? "swim" : "run", Math.hypot(stop.x - rush.x, stop.z - rush.z) / RUSH);
        }
        if (k < RUSH + STAND) {
            const t = k - RUSH;
            let x = stop.x;
            let z = stop.z;
            if (clip?.moving && lunge > 0) {
                const [a, b] = clip.moving;
                const u = clamp((t / clip.seconds - a) / (b - a), 0, 1);
                x = stop.x + Math.sin(toward) * lunge * u;
                z = stop.z + Math.cos(toward) * lunge * u;
            }
            // (Without its clip, or on the water: head low and thrust at it, a threat.)
            const wet = afloat(x, z);
            return mk(x, z, surface(x, z), toward, wet ? "swim" : "drive_charge", 0, clip && !wet ? {} : {pitch: 0.14 * Math.max(Math.sin(t * 7), 0)});
        }
        const span = Math.max(Math.max(CYCLE, RUSH + STAND + 0.5) - RUSH - STAND, 0.5);
        const e = ease((k - RUSH - STAND) / span);
        const x = near.x + (rush.x - near.x) * e;
        const z = near.z + (rush.z - near.z) * e;
        return mk(x, z, surface(x, z), toward, afloat(x, z) ? "swim" : "walk", Math.hypot(near.x - rush.x, near.z - rush.z) / span);
    }
    return homeFrom({x: near.x, z: near.z, base: surface(near.x, near.z)}, false);
}

/**
 * The hunter at a drive-off `s` seconds in: its way to the brood's edge (as a raid's), its stand there as the parent
 * comes at it, giving ground (or following the parent that leads it off: `lure`), then turning and going back to its
 * day. Null once it is back. Pure.
 */
export function driveHunterPose(s: number, style: DriveStyle, from: Spot | null, back: Spot | null, nest: BroodPlace, length: number, size: number, walk: number, flies: boolean, ground: (x: number, z: number) => number, lure: Point | null): ActPose | null {
    const mk = (x: number, z: number, base: number, yaw: number, state: string, speed = 0): ActPose => ({x, z, base, yaw, pitch: 0, roll: 0, scale: 1, dim: 0, hidden: false, state, speed, meal: "hunting"});
    const reach = Math.max(length * 0.45, size * 0.5);
    const dir = from && Math.hypot(nest.x - from.x, nest.z - from.z) > 0.05 ? Math.atan2(nest.x - from.x, nest.z - from.z) : nest.yaw;
    // It is met short of the brood (held off, it never gets to it): a body length and more out, on its way in. At a raised
    // nest it is up beside it, as the nest's own height.
    const raised = !nest.water && nest.y > ground(nest.x, nest.z) + 0.2;
    const stop = raised ? length * 0.3 : Math.max(length * 1.5, size * 2, 1);
    const stand: BroodPlace = {...nest, x: nest.x - Math.sin(dir) * stop, z: nest.z - Math.cos(dir) * stop};
    if (!raised && !nest.water) stand.y = ground(stand.x, stand.z);
    if (s < RAID_WALK) return raidPose(s, 0, from, null, stand, length, size, walk, flies, ground);
    const at = {x: stand.x - Math.sin(dir) * reach, z: stand.z - Math.cos(dir) * reach};
    const surface = (x: number, z: number) => (raised ? nest.y : nest.water ? nest.y + Math.max(length * 0.1, 0.02) : ground(x, z));
    const d = s - RAID_WALK;
    // (How far it gives ground by the end of the stand: back the way it came, a body length and more; up beside a nest, none.)
    const give = raised ? 0 : Math.min(Math.max(length * 1.2, size * 1.5), 6);
    let x = at.x;
    let z = at.z;
    let yaw = dir;
    let state = "scan";
    let speed = 0;
    if (style === "distract" && lure) {
        // It follows the parent it takes for easy prey, a few lengths behind.
        const k = clamp(d / (DRIVE_SECONDS - 1), 0, 1);
        const gap = Math.max(length * 1.5, 0.6);
        const to = Math.atan2(lure.x - at.x, lure.z - at.z);
        const dist = Math.max(Math.hypot(lure.x - at.x, lure.z - at.z) - gap, 0) * k;
        x = at.x + Math.sin(to) * dist;
        z = at.z + Math.cos(to) * dist;
        yaw = to;
        state = d < DRIVE_SECONDS - 1 && dist > 0.05 ? "walk" : "scan";
        speed = state === "walk" ? Math.max(walk * 0.5, 0.3) : 0;
    } else if (d > 3) {
        // It stands its ground a moment, then backs off, still facing it.
        const k = ease(clamp((d - 3) / (DRIVE_SECONDS - 3), 0, 1));
        x = at.x - Math.sin(dir) * give * k;
        z = at.z - Math.cos(dir) * give * k;
        state = d < DRIVE_SECONDS ? "walk" : "scan";
        speed = d < DRIVE_SECONDS ? give / (DRIVE_SECONDS - 3) : 0;
    }
    if (d < DRIVE_SECONDS) return mk(x, z, surface(x, z), yaw, state, speed);
    // Then it turns and goes, quickly, back to its own day.
    const b = d - DRIVE_SECONDS;
    if (!back || b >= RAID_BACK) return null;
    const e = ease(b / RAID_BACK);
    const tx = x + (back.x - x) * e;
    const tz = z + (back.z - z) * e;
    const far = Math.hypot(back.x - x, back.z - z);
    const air = flies && far > Math.max(length * 6, 3);
    const y = air ? surface(x, z) + (back.y - surface(x, z)) * e + Math.sin(Math.PI * e) * clamp(far * 0.2, 1, 8) : Math.abs(back.y - ground(back.x, back.z)) < 0.3 ? surface(tx, tz) : surface(x, z) + (back.y - surface(x, z)) * e;
    return {...mk(tx, tz, y, far > 0.05 ? Math.atan2(back.x - x, back.z - z) : yaw, air ? "fly" : nest.water ? "swim" : "run", (far / RAID_BACK) * 1.6), meal: undefined};
}

/**
 * A hatchling's first seconds at the nest (hidden in the egg, out, a few steps clear, about it); null once the young
 * systems have it. Each comes out in its own time, at its own place and heading (seeded by `key`, the brood's id), not
 * in a ring: some scramble a way off, some make for what is near (`toward`: the water, the guarding parent) and are
 * still going when the young systems take them. Pure.
 */
export function hatchPose(s: number, k: number, n: number, nest: BroodPlace, size: number, key = "", toward: readonly Point[] = []): ActPose | null {
    if (s >= HATCH_STAY) return null;
    const a = unit(`${key}:${k}:a`);
    const b = unit(`${key}:${k}:b`);
    const c = unit(`${key}:${k}:c`);
    // (Its egg's side of the clutch, but scattered: a share of the even spacing either way, a distance of its own.)
    const angle = ((k + (a - 0.5) * 1.6) / Math.max(n, 1)) * Math.PI * 2 + unit(`${key}:turn`) * 6.283;
    const r = size * (0.28 + 0.6 * b);
    const target = toward.length && c < 0.5 ? toward[k % toward.length] : null;
    const clear = {x: nest.x + Math.sin(angle) * r, z: nest.z + Math.cos(angle) * r};
    // (One making for the water or its parent: heads that way from where it came out, as far as it gets in the time.)
    const aim = target ? Math.atan2(target.x - clear.x, target.z - clear.z) : angle + (c - 0.5) * 2.2;
    const mk = (x: number, z: number, yaw: number, state: string, extra: Partial<ActPose> = {}): ActPose => ({x, z, base: nest.y, yaw, pitch: 0, roll: 0, scale: 1, dim: 0, hidden: false, state, speed: 0, ...extra});
    const out = s - HATCH_ROCK - k * 0.3 - a * 0.9;
    if (out < 0) return mk(nest.x, nest.z, angle, "rest", {hidden: true});
    if (out < 1.4) {
        const e = ease(out / 1.4);
        return mk(nest.x + (clear.x - nest.x) * e, nest.z + (clear.z - nest.z) * e, angle + (aim - angle) * e, nest.water ? "swim" : "walk", {scale: 0.5 + 0.5 * ease(out / 0.8), speed: r / 1.4});
    }
    const on = out - 1.4;
    if (target) {
        const left = Math.max(Math.hypot(target.x - clear.x, target.z - clear.z) - size * 0.4, 0);
        const go = Math.min(on * size * 0.35, left);
        return mk(clear.x + Math.sin(aim) * go, clear.z + Math.cos(aim) * go, aim + Math.sin(on * 2.3 + k) * 0.15, go < left ? (nest.water ? "swim" : "walk") : "scan", {speed: go < left ? size * 0.35 : 0});
    }
    return mk(clear.x, clear.z, aim + Math.sin(on * (1.1 + b) + k) * 0.5, nest.water ? "swim" : "scan");
}

export class LiveBroods<E> {
    private broods = new Map<string, Live>();
    /** LAYING-DELAY: the broods whose eggs are not laid yet, by each parent's id (`preLayCue`, `buildSite`). */
    private unlaidBy = new Map<string, Live>();
    private read: ArkBroodsRead | null = null;
    private version = 0;
    private made = new WeakMap<ArkSnapshot, {version: number; roster: ArkSnapshot}>();
    private standIns: ArkAnimal[] = [];
    private parents = new Map<string, readonly string[]>();
    private acting = new Set<E>();
    private recruitIds = new Set<string>();
    /** The frame's own clock (s), for nothing but easing in what this page first sees. */
    private now = 0;
    /** A brood waits to be placed (its kind's model not in yet), and when it was last tried (s). */
    private unplaced = false;
    /** The frame (counted by `step`), for what is worked out once a frame (`attendant`). */
    private frame = 0;
    /** A recording (the golden shots, the director's films): every brood is stepped every frame (`step`). */
    everyFrame = false;
    private placeTried = -Infinity;
    /**
     * PERF 12-18: the nests last asked of `host.place` while it works their places out aside (it answered null), by
     * brood id in the order asked: asked again as they were, so the answer worked out is for that very list; a nest
     * ready since waits for the next try. Null: none waiting.
     */
    private asked: string[] | null = null;
    /** Where the camera looks from and how far its reach is this frame (`step`); null: everywhere is in reach. */
    private view: Point | null = null;
    private reach = Infinity;
    /** A take came within reach (`nearAct`): the stand-ins are dealt again. */
    private redeal = false;
    /** The stand-ins the scene was last given, as one key (`rebuild`). */
    private standInKey = "";
    /** A feeding visit's ends for its parent (`feedVisit`): where its day has it as it sets off and once back, by the visit's start. */
    private visits = new WeakMap<object, {start: number; from: {x: number; z: number; y: number}; to: {x: number; z: number; y: number}}>();
    /** The broods whose feeding visit was acted last frame (`feedSlots`): a visit under way keeps its place. */
    private feeders = new Set<Live>();
    tier: QualityTier = "high";

    constructor(private readonly host: LiveBroodsHost<E>) {}

    /** Within `margin` times the camera's reach of a point (always, with no view). */
    private inReach(p: Point, margin = 1): boolean {
        return !this.view || Math.hypot(p.x - this.view.x, p.z - this.view.z) < this.reach * margin;
    }

    /**
     * Whether a brood's raid or chase is one to act (`LossAct.near`): its place within a quarter more than the camera's
     * reach once its hunter would be pinned (a minute before its walk) and before its members are gone; kept from then on.
     */
    private nearAct(live: Live, act: LossAct, epoch: number): boolean {
        if (!act.near && !act.over && epoch > act.t0 - RAID_WALK - 60 && epoch < act.effectAt && live.place && this.inReach(act.at ?? live.place, 1.25)) {
            act.near = true;
            // (Its brood is dealt its stand-ins ahead of the others: the next frame's.)
            this.redeal = true;
        }
        return Boolean(act.near);
    }

    /** Whether a drive-off is one to act and pin (`DriveAct.near`): as a take's (`nearAct`), from a minute before it. */
    private nearDrive(live: Live, act: DriveAct, epoch: number): boolean {
        if (!act.near && !act.over && epoch > act.t0 - 60 && epoch < act.t0 + RAID_WALK + DRIVE_SECONDS && live.place && this.inReach(act.at ?? live.place, 1.25)) act.near = true;
        return Boolean(act.near);
    }

    /**
     * Whether an entry's place is cheap to ask and worth asking: drawn this frame, or held by this layer's own pose (a
     * stand-in it hides as it fades is not drawn, and is still its own). One that is neither is out of sight: nothing of
     * it is recorded, and nothing posed for it (a pose would have the scene draw it one by one wherever it is).
     */
    private seen(entry: E): boolean {
        return !this.host.drawn || this.acting.has(entry) || this.host.drawn(entry);
    }

    /** Whether there is anything to step or draw. */
    get size(): number {
        return this.broods.size;
    }

    /** The Ark day `day` on the shared clock (s), from the read's own pair of the two. */
    private epochOf(day: number | null): number {
        const read = this.read;
        const asOf = read?.as_of ? Date.parse(read.as_of) : NaN;
        if (day === null || !read || read.ark_day === null || !Number.isFinite(asOf)) return NaN;
        return (asOf + (day - read.ark_day) * ARK_DAY_MS) / 1000;
    }

    /** The read as the server gave it (decoded). A brood it no longer lists is gone at once. */
    set(read: ArkBroodsRead, epoch: number): void {
        this.read = read.on ? read : null;
        const next = new Map<string, Live>();
        if (read.on) {
            const rows: Array<[ArkBrood, boolean]> = [...read.broods.map((b): [ArkBrood, boolean] => [b, false]), ...read.ended.map((b): [ArkBrood, boolean] => [b, true])];
            for (const [brood, ended] of rows) {
                const before = this.broods.get(brood.id);
                const live: Live = before ?? {brood, ended, seenAt: epoch, endedAt: null, hatchAt: null, layAt: -Infinity, place: null, placed: false, size: 0.3, adult: 1, acts: new Map(), models: 0, sitter: null, recruits: [], last: new Map()};
                if (before) {
                    // Seen hatching (or born of a carried brood): the eggs split and the young come out now.
                    if (before.brood.stage !== "young" && brood.stage === "young" && !ended) live.hatchAt = epoch;
                    if (!before.ended && ended) live.endedAt = epoch;
                } else {
                    // (Seen for the first time: a clutch laid in the last minutes comes egg by egg; one already ended has stood empty since it ended.)
                    const laid = this.epochOf(brood.laid_ark_day);
                    // (LAYING-DELAY: one made at the mating, its laying day ahead: nothing laid yet; `step` lays it on the day.)
                    if (brood.stage === "egg" && !ended && Number.isFinite(laid) && laid > epoch) live.awaiting = true;
                    else if (brood.stage === "egg" && !ended && Number.isFinite(laid) && epoch - laid < 300) live.layAt = epoch;
                    if (ended) live.endedAt = Number.isFinite(this.epochOf(brood.ended_ark_day)) ? Math.min(this.epochOf(brood.ended_ark_day), epoch) : epoch;
                }
                live.brood = brood;
                live.ended = ended;
                this.noteLosses(live, epoch, !before);
                next.set(brood.id, live);
            }
        }
        // Whoever this layer was posing for a brood now gone: its own again.
        this.broods.forEach((gone, id) => {
            if (!next.has(id)) this.release(gone);
        });
        this.broods = next;
        this.unlaidBy = new Map();
        next.forEach((live) => {
            if (live.ended || live.brood.stage !== "egg" || !Number.isFinite(this.epochOf(live.brood.laid_ark_day))) return;
            for (const id of live.brood.parents) this.unlaidBy.set(id, live);
        });
        this.placeAll();
        this.rebuild(epoch, true);
    }

    /** The shared-clock moment (s) a brood's eggs are laid: its `laid_ark_day` on the read's own clock; NaN: not known. */
    private layEpoch(brood: ArkBrood): number {
        return this.epochOf(brood.laid_ark_day);
    }

    /** LAYING-DELAY: whether a live brood's eggs are still inside the mother at `epoch` (its laying day ahead). */
    private unlaid(live: Live, epoch: number): boolean {
        if (live.ended || live.brood.stage !== "egg") return false;
        const laid = this.layEpoch(live.brood);
        return Number.isFinite(laid) && epoch < laid;
    }

    /** When its parents started on it: the mating (its stage's day, where that is before the laying); NaN: not known. */
    private matedEpoch(live: Live): number {
        const brood = live.brood;
        return brood.stage_ark_day !== null && brood.laid_ark_day !== null && brood.stage_ark_day < brood.laid_ark_day ? this.epochOf(brood.stage_ark_day) : NaN;
    }

    /** How far its parents are from the mating to the laying (0 … 1) at `epoch`; 0.5 where the mating is not known. */
    private preLayShare(live: Live, epoch: number): number {
        const from = this.matedEpoch(live);
        const to = this.layEpoch(live.brood);
        return Number.isFinite(from) && to > from ? clamp((epoch - from) / (to - from), 0, 1) : 0.5;
    }

    /** The kind's own nesting recipe acted before its laying (`preLayRecipe`), worked out once a brood. */
    private preLayOf(live: Live): string | null {
        if (live.preLay === undefined) live.preLay = preLayRecipe(live.brood.model_slug);
        return live.preLay;
    }

    /**
     * LAYING-DELAY: the recipe a parent of a brood not laid yet plays in a slot starting at `start` (s): its kind's own
     * nest-building (a bird's, an alligator's mound) or nesting walk (a sea turtle's haul-out, a tortoise's pit), from the
     * mating to the laying day. Null for any other animal or slot, and for a kind with no such recipe: nothing extra. Pure
     * in (id, start) and the read: the same for every viewer.
     */
    preLayCue(id: string, start: number): string | null {
        const live = this.unlaidBy.get(id);
        if (!live || !this.unlaid(live, start)) return null;
        const from = this.matedEpoch(live);
        if (Number.isFinite(from) && start < from) return null;
        return this.preLayOf(live);
    }

    /**
     * LAYING-DELAY: the nest a bird of a brood not laid yet builds, for the recipes' `nest_build` (its trips carry the
     * material there): the brood's own nest, where its eggs will be drawn, growing from the mating to the laying day. Null
     * for any other animal, a brood not placed, out of sight (a hole) or in the props' own nest, or a kind that builds none.
     */
    buildSite(id: string, epoch: number): {x: number; y: number; z: number; stage: number; eggs: number; chicks: number} | null {
        const live = this.unlaidBy.get(id);
        const place = live?.place;
        if (!live || !place || place.water || live.hidden || !this.unlaid(live, epoch) || this.preLayOf(live) !== "nest_build") return null;
        return {x: place.x, y: place.y, z: place.z, stage: Math.min(this.preLayShare(live, epoch), 0.95), eggs: 0, chicks: 0};
    }

    /** The read's losses this page has not met: each becomes an act (or, long over, nothing). */
    private noteLosses(live: Live, epoch: number, first: boolean): void {
        const brood = live.brood;
        const plan = this.host.plan(brood.model_slug);
        for (const loss of brood.losses) {
            if (live.acts.has(loss.id)) continue;
            const stage = arkBroodLossStage(brood, loss);
            const at = loss.atMs / 1000;
            if (loss.cause !== "taken") {
                // Gone with no cause: a fade where they are, from when this page reads it (never a replay of an old one).
                const fresh = !first && epoch - at < ACT_LATE * 4;
                live.acts.set(loss.id, {loss, stage, kind: fresh ? "quiet" : "none", t0: epoch, effectAt: fresh ? epoch + QUIET_FADE : -Infinity, span: QUIET_FADE});
                continue;
            }
            const t0 = arkActStart(at, loss.encounter?.t ?? null);
            if (!Number.isFinite(t0) || epoch - t0 > ACT_LATE || !loss.hunter) {
                live.acts.set(loss.id, {loss, stage, kind: "none", t0, effectAt: -Infinity, span: 0});
                continue;
            }
            const chase = stage === "young" && broodFlees(brood, plan);
            const feed = clamp(loss.count * RAID_PER, RAID_FEED_MIN, RAID_FEED_MAX);
            live.acts.set(loss.id, chase ? {loss, stage, kind: "meal", t0, effectAt: t0 + CATCH_GUESS, span: TAKEN_FADE} : {loss, stage, kind: "raid", t0, effectAt: t0 + RAID_WALK + feed, span: feed});
        }
    }

    /** Recruitment (a `birth` with `recruit: true`): these new animals take over from the brood's stand-ins where they stand. */
    recruited(broodId: string, ids: readonly string[]): void {
        const live = this.broods.get(broodId);
        if (!live) {
            // (Its brood was never drawn here: the new animals are simply there, with no entrance of a birth.)
            for (const id of ids) this.recruitIds.add(id);
            return;
        }
        for (const id of ids) {
            this.recruitIds.add(id);
            if (!live.recruits.some((r) => r.id === id)) live.recruits.push({id, from: null, since: null, done: false});
        }
        if (this.recruitIds.size > 500) this.recruitIds.delete(this.recruitIds.values().next().value as string);
    }

    /**
     * Raids a parent held off (an `escaped` with a `brood`, docs/ark/broods.md 7.2): each acted at its brood from the
     * record's time (its encounter's step), as a raid is: the hunter comes, the guard drives it off, it goes back to its
     * day. One too old to act, or at a brood not drawn here, is the log's line alone.
     */
    heldOff(list: readonly ArkBroodHeldOff[], epoch: number): void {
        for (const held of list) {
            const live = this.broods.get(held.brood);
            if (!live || live.drives?.has(held.key)) continue;
            const step = (held.encounter as {t?: unknown} | null | undefined)?.t;
            const t0 = arkActStart(held.atMs / 1000, typeof step === "number" && Number.isFinite(step) ? step : null);
            if (!Number.isFinite(t0) || epoch - t0 > ACT_LATE) continue;
            const drives = (live.drives ??= new Map());
            drives.set(held.key, {key: held.key, hunter: held.hunter.id, guard: held.guard, t0});
            // (A brood held off again and again keeps its last few.)
            if (drives.size > 8) drives.delete(drives.keys().next().value as string);
        }
    }

    /**
     * PC-FEEL (egg raids, owner 12-04): the clutches a steered hunter could raid now: laid eggs at a placed nest (not
     * awaiting their laying day, not ended), with where the nest is and who attends it. The engine re-checks every rule.
     */
    nests(epoch: number): Array<{id: string; kind: string; speciesProfileId: string; slug: string; name: string; island: "wild" | "town" | null; parents: readonly string[]; carer: string | null; x: number; y: number; z: number; water: boolean}> {
        const out: ReturnType<LiveBroods<E>["nests"]> = [];
        this.broods.forEach((live) => {
            const b = live.brood;
            if (live.ended || b.stage !== "egg" || b.count <= 0 || !live.place || live.awaiting || this.unlaid(live, epoch)) return;
            out.push({id: b.id, kind: b.kind, speciesProfileId: b.species_profile_id, slug: b.model_slug, name: b.name, island: b.island, parents: b.parents, carer: b.carer, x: live.place.x, y: live.place.y, z: live.place.z, water: live.place.water});
        });
        return out;
    }

    /** PC-FEEL (egg raids): a steered hunter's raid the parent held off, played now at the nest: the guard drives it off (the hunter is already there). */
    defendNow(broodId: string, hunter: string, epoch: number): void {
        const live = this.broods.get(broodId);
        if (!live) return;
        const drives = (live.drives ??= new Map());
        const key = `steered:${hunter}:${Math.round(epoch)}`;
        drives.set(key, {key, hunter, guard: live.brood.carer, t0: epoch - RAID_WALK});
        if (drives.size > 8) drives.delete(drives.keys().next().value as string);
    }

    /** A stand-in's parents (the brood's), for the young systems; null for any other id. */
    parentsOf(id: string): readonly string[] | null {
        return this.parents.get(id) ?? null;
    }

    /** Where a stand-in whose kind keeps its young at a spot lies: its brood's nest; null for any other id. */
    stayAt(id: string): Point | null {
        const place = this.broods.get(arkBroodOfMember(id) ?? "")?.place;
        return place ? {x: place.x, z: place.z} : null;
    }

    /** How near the camera may come to a point (m): close to a brood's nest, near enough to count its eggs; else `far`. */
    closeUp(x: number, z: number, far: number): number {
        let best = far;
        this.broods.forEach((live) => {
            const p = live.place;
            // (Nothing laid yet: nothing to count.)
            if (live.awaiting) return;
            if (p && Math.abs(p.x - x) < 3 && Math.abs(p.z - z) < 3 && Math.hypot(p.x - x, p.z - z) < Math.max(live.size * 3, 0.6)) best = Math.min(best, Math.max(live.size * 2.2, 0.3));
        });
        return best;
    }

    /** Whether a new animal is a brood's recruit (it takes over from a stand-in: no entrance of its own). */
    isRecruit(id: string): boolean {
        return this.recruitIds.has(id);
    }

    /**
     * The parents whose home a brood's nest may be (the record copies the first parent's home slot onto the brood): the
     * scene gives the nest and its stand-ins that parent's own place when its slot is still the nest's, with no placement
     * of their own. For a stand-in's id or a `nest:<brood id>` key; null for any other.
     */
    homeOf(id: string): {parents: readonly string[]; zone: string; slot: number; rank: number; index: number} | null {
        const nestKey = id.startsWith("nest:") ? id.slice(5) : null;
        const brood = this.broods.get(nestKey ?? arkBroodOfMember(id) ?? "")?.brood;
        if (!brood?.nest) return null;
        return {parents: brood.parents, zone: brood.zone, slot: brood.nest.slot, rank: brood.nest.slot_rank, index: nestKey ? -1 : Number(id.slice(id.lastIndexOf(":") + 1)) || 0};
    }

    /** The parent a tap on a stand-in chooses (the one attending it, else its carer, else its first parent), or null for any other id. */
    parentFor(id: string): string | null {
        const live = this.broods.get(arkBroodOfMember(id) ?? "");
        return live ? this.attendant(live) ?? live.brood.carer ?? live.brood.parents[0] ?? null : null;
    }

    /**
     * The parent drawn attending a brood: of the record's carer set (its parents present in its place, `carer` the first
     * of them), the one of the sex its kind attends with (`broodCareSex`). Where that sex is not among them, nobody is
     * drawn on its eggs or leading its young: never a drake sitting where a duck sits. Null: unattended.
     */
    private attendant(live: Live): string | null {
        // (Once a frame: who is out changes between frames, not within one.)
        if (live.attendFrame === this.frame) return live.attendId ?? null;
        const id = this.attendantNow(live);
        live.attendFrame = this.frame;
        live.attendId = id;
        return id;
    }

    private attendantNow(live: Live): string | null {
        const brood = live.brood;
        if (!brood.carer) return null;
        // (Kept once its model's plan is in: until then by the slug alone.)
        const plan = live.careSex === undefined ? this.host.plan(brood.model_slug) : null;
        const want = live.careSex === undefined ? broodCareSex(brood, plan) : live.careSex;
        if (live.careSex === undefined && plan !== null) live.careSex = want;
        if (!want) return brood.carer;
        // (Its sex as the scene draws it: the engine's own where the read carries it, else the seeded look, as every act's.)
        const sex = (id: string) => sexLook(id, brood.model_slug).sex;
        if (sex(brood.carer) === want) return brood.carer;
        return brood.parents.find((id) => id !== brood.carer && this.host.out(id) && sex(id) === want) ?? null;
    }

    /** Every animal an act of this layer needs drawn now: the hunters of takes about to be acted or under way. */
    pins(epoch: number): string[] {
        const out: string[] = [];
        this.broods.forEach((live) => {
            live.acts.forEach((act) => {
                // (Only a take in the camera's reach: a hunter pinned across the island is drawn one by one there, and
                // each pin that comes or goes lays the scene's animals out again.)
                if ((act.kind === "raid" || act.kind === "meal") && !act.over && act.loss.hunter && epoch > act.t0 - RAID_WALK - 60 && epoch < act.effectAt + RAID_BACK + 5 && this.nearAct(live, act, epoch)) out.push(act.loss.hunter.id);
            });
            live.drives?.forEach((act) => {
                if (act.over || epoch <= act.t0 - 60 || epoch >= act.t0 + RAID_WALK + DRIVE_SECONDS + RAID_BACK + 5 || !this.nearDrive(live, act, epoch)) return;
                out.push(act.hunter);
                const guard = act.guard ?? this.attendant(live);
                if (guard) out.push(guard);
            });
        });
        return out;
    }

    /** WATCH (the camera director): every raid under way now is a hunt. */
    raids(epoch: number): Array<{predator: string; t0: number}> {
        const out: Array<{predator: string; t0: number}> = [];
        this.broods.forEach((live) => {
            live.acts.forEach((act) => {
                if (act.kind === "raid" && act.acted && !act.over && epoch >= act.t0 && epoch < act.effectAt + 2) out.push({predator: act.loss.hunter!.id, t0: act.t0});
            });
            live.drives?.forEach((act) => {
                if (act.acted && !act.over && epoch >= act.t0 && epoch < act.t0 + RAID_WALK + DRIVE_SECONDS) out.push({predator: act.hunter, t0: act.t0});
            });
        });
        return out;
    }

    /** How many of a brood are there to be seen at `epoch`: the record's count, and the members of losses not yet acted. */
    private shown(live: Live, epoch: number, stage: "egg" | "young"): number {
        const brood = live.brood;
        // (A hatched brood's eggs are there only while they split: as many as hatched.)
        if (brood.stage !== stage) return stage === "egg" && brood.stage === "young" && !live.ended && live.hatchAt !== null && epoch < live.hatchAt + HATCH_GONE ? brood.stage_count : 0;
        // (LAYING-DELAY: inside the mother until the laying day.)
        if (stage === "egg" && this.unlaid(live, epoch)) return 0;
        let n = brood.count;
        live.acts.forEach((act) => {
            if (act.stage === stage && act.effectAt > epoch && act.kind !== "none") n += act.loss.count;
        });
        return n;
    }

    /**
     * The members of acts in their last `span` seconds: a raid's go one by one (`raid`: how many are gone already), the
     * others fade together (`fading`: how many, `k`: how far gone, 0..1).
     */
    private leaving(live: Live, epoch: number, stage: "egg" | "young"): {raid: number; fading: number; k: number} {
        const out = {raid: 0, fading: 0, k: 0};
        if (live.brood.stage !== stage) return out;
        live.acts.forEach((act) => {
            if (act.stage !== stage || act.kind === "none" || act.effectAt <= epoch || act.apart) return;
            const k = clamp(1 - (act.effectAt - epoch) / Math.max(act.span, 0.01), 0, 1);
            if (act.kind === "raid") out.raid += Math.floor(k * act.loss.count + 1e-6);
            else if (k > 0) {
                out.fading += act.loss.count;
                out.k = Math.max(out.k, k);
            }
        });
        return out;
    }

    /** The same as one number: how many fewer are drawn now. */
    private going(live: Live, epoch: number, stage: "egg" | "young"): number {
        const l = this.leaving(live, epoch, stage);
        return l.raid + l.fading * l.k;
    }

    /** Places the broods not yet placed whose kind's model is in (or that waited a minute for it); whether any was. */
    private placeAll(): Live[] {
        // (Its kind's model not in yet: placed when it is, `step` asks again. Only the ones ready are asked of the scene:
        // a placement is a search, and the ones still waiting were asked again every two seconds for a minute.)
        let ready: Live[] = [];
        this.broods.forEach((live) => {
            if (live.placed) return;
            if (this.host.plan(live.brood.model_slug) === null && this.now - live.seenAt < 60) this.unplaced = true;
            else ready.push(live);
        });
        // (PERF 12-18: nests being placed aside: the ones asked, as asked; any other nest waits for the next try.)
        const asked = this.asked ? new Set(this.asked) : null;
        if (asked && ready.some((live) => live.brood.nest && !asked.has(live.brood.id))) {
            this.unplaced = true;
            ready = ready.filter((live) => !live.brood.nest || asked.has(live.brood.id));
        }
        const nests = ready.filter((live) => live.brood.nest);
        const asks = nests.map((live) => this.memberAnimal(live.brood, `nest:${live.brood.id}`, 0));
        let places = asks.length ? this.host.place(asks) : new Map<string, BroodPlace>();
        if (places === null) {
            // (Not worked out yet: the nests wait, unplaced, for the answer; the rest are placed now.)
            this.asked = nests.map((live) => live.brood.id);
            this.unplaced = true;
            ready = ready.filter((live) => !live.brood.nest);
            places = new Map<string, BroodPlace>();
        } else this.asked = null;
        for (const live of ready) {
            const plan = this.host.plan(live.brood.model_slug);
            live.placed = true;
            live.adult = this.host.adultLength(live.brood);
            let place = places.get(`nest:${live.brood.id}`) ?? null;
            if (place && plan === "bird" && this.host.raisedSite) {
                // A bird that nests up in a tree or a shrub, in a hole or on a ledge (`props/nest-kinds.ts`): its nest where
                // its kind builds, within reach of the parent's home (`brood-sites.ts`), never on the open ground under its
                // perch. None in reach: nothing is drawn of it.
                const site = this.host.raisedSite(live.brood, {x: place.x, z: place.z}, live.adult);
                if (site === null) place = null;
                else if (site) {
                    place = {...place, x: site.x, z: site.z, y: site.y, top: this.host.waterTop(site.x, site.z), water: false};
                    live.propsNest = site.props;
                    live.hidden = site.hidden;
                }
            }
            if (place?.water && (LAND_LAYER.test(plan ?? "") || plan === "bird")) {
                // A land-layer whose home is in the water (a duck, a turtle, a crocodile): its eggs on the shore beside it;
                // with no shore near, a bird's nest floats (a grebe's).
                const shore = this.host.shore?.(place.x, place.z) ?? null;
                if (shore) place = {...place, x: shore.x, z: shore.z, y: Math.max(this.host.ground(shore.x, shore.z), 0), water: false};
                else place = {...place, y: Math.max(place.y, place.top)};
            }
            const look = place ? broodEggLook(live.brood, plan, place.water) : null;
            if (place && !place.water && (look?.egg === "spawn" || (!look && WATER_PLAN.test(plan ?? "")))) {
                // Spawn is laid in water: the nearest to the parent's home.
                const wet = this.host.wet?.(place.x, place.z) ?? null;
                if (wet) place = {...place, x: wet.x, z: wet.z, y: this.host.ground(wet.x, wet.z), top: this.host.waterTop(wet.x, wet.z), water: true};
            }
            // A clump of frog spawn lies in the shallowest margin, a few centimetres deep, where the sun warms it (and clear of
            // the lily pads, which keep to water a hand deep and more: `decor.ts`, `decor-v2.ts`): from the spot toward the shore.
            const laid = place ? broodEggLook(live.brood, plan, place.water) : null;
            if (place?.water && laid?.egg === "spawn" && laid.layout === "clump") {
                const h = this.host;
                const depth = (x: number, z: number) => h.waterTop(x, z) - h.ground(x, z);
                const shore = depth(place.x, place.z) > SPAWN_SHALLOW ? h.shore?.(place.x, place.z) ?? null : null;
                const d = shore ? Math.hypot(shore.x - place.x, shore.z - place.z) : 0;
                for (let t = 0.1; shore && t <= d; t += 0.1) {
                    const x = place.x + ((shore.x - place.x) * t) / d;
                    const z = place.z + ((shore.z - place.z) * t) / d;
                    const deep = depth(x, z);
                    if (deep > SPAWN_SHALLOW) continue;
                    if (deep >= 0.03) place = {...place, x, z, y: h.ground(x, z), top: h.waterTop(x, z)};
                    break;
                }
            }
            // A ground-nester whose home is up on a perch or a limb (a plover, a duck): its scrape on the ground beneath.
            if (place && !place.water && broodEggLook(live.brood, plan, false)?.nest === "scrape") {
                const ground = this.host.ground(place.x, place.z);
                if (place.y > ground + 0.3) place = {...place, y: Math.max(ground, 0)};
            }
            live.place = place;
            // (A clutch's size across: from the parent's length, with a floor so a small animal's is seen (as `clutchSize`), and
            // a mass of spawn larger the more eggs it holds.)
            const spawn = place && broodEggLook(live.brood, plan, place.water)?.egg === "spawn";
            live.size = clamp(live.adult * 0.5, 0.1, 1) * (spawn ? clamp(1 + Math.log10(Math.max(live.brood.start, 1)) / 3, 1, 3) : 1);
        }
        return ready;
    }

    private memberAnimal(brood: ArkBrood, id: string, rank: number): ArkAnimal {
        return {
            id,
            species_profile_id: brood.species_profile_id,
            kind_species_profile_id: brood.kind,
            name: brood.name,
            scientific_name: null,
            model_slug: brood.model_slug,
            zone: brood.zone as ArkZone,
            arrived_at: this.read?.as_of ?? "",
            brought_by: {label: "", named: false},
            mine: false,
            origin: "born",
            generation: 1,
            slot: brood.nest?.slot ?? null,
            slot_rank: (brood.nest?.slot_rank ?? 0) + rank,
            sociality: null,
            activity: null,
            island: brood.island,
            born_ark_day: brood.stage_ark_day
        } as ArkAnimal;
    }

    /** The roster's stand-ins worked out again (after a read, and when an act's members have gone). */
    private rebuild(epoch: number, force = false): void {
        const cap = BROOD_MODELS[this.tier];
        let left = BROOD_MODELS_MOST[this.tier];
        const list: ArkAnimal[] = [];
        const parents = new Map<string, readonly string[]>();
        let changed = force;
        // (Broods with a take to act first, then the same order for every viewer. Each brood's key worked out once a
        // rebuild, not at each comparison: a rebuild comes each frame while a take's members are going.)
        const keyed = Array.from(this.broods.values(), (live) => ({live, key: (this.pending(live) ? -1 : 0) + (live.order ??= unit(live.brood.id))}));
        keyed.sort((a, b) => a.key - b.key);
        for (const {live} of keyed) {
            const brood = live.brood;
            let n = 0;
            if (brood.stage === "young" && live.place && brood.nest && broodModels(brood, this.host.plan(brood.model_slug))) {
                // (An ended brood: its survivors wait for their recruits a while; any other only while its last members fade.)
                const handing = live.ended && brood.outcome === "independent";
                const waiting = handing && live.endedAt !== null && epoch - live.endedAt < HANDOVER_WAIT;
                // (As many as became animals, where the read says; the others have gone with their own loss, "did not settle".)
                if (handing && live.handing === undefined) live.handing = Math.min(live.models, brood.recruited ?? (brood.count > 0 ? brood.count : live.models));
                const shown = handing ? (waiting ? Math.max(live.handing ?? 0, 0) - live.recruits.filter((r) => r.since !== null).length : 0) : Math.min(this.shown(live, epoch, "young"), brood.stage_count);
                n = Math.max(Math.min(shown, cap, left), 0);
            }
            left -= n;
            if (n !== live.models) changed = true;
            live.models = n;
            const attending = n ? this.attendant(live) : null;
            for (let i = 0; i < n; i++) {
                const id = arkBroodMemberId(brood.id, i);
                list.push(this.memberAnimal(brood, id, 1 + i));
                // (The young keep to the parent drawn attending them; with none, to their parents as the scene picks: its mother.)
                parents.set(id, attending ? [attending] : brood.parents);
            }
        }
        // (The same stand-ins as the scene has, read after read: no new layout. Each layout is a long frame, and a read
        // comes every two minutes.)
        const key = list.map((a) => `${a.id}|${a.slot}|${a.slot_rank}|${a.born_ark_day}|${a.island}|${(parents.get(a.id) ?? []).join(",")}`).join(";");
        if (!changed || key === this.standInKey) return;
        this.standInKey = key;
        this.standIns = list;
        this.parents = parents;
        this.version++;
        this.host.relayout();
    }

    /**
     * A take to act: a raid or a chase not over and in the camera's reach in its time (`nearAct`). One out of reach is
     * never acted, so it takes no stand-ins from the broods ahead of it: each time a take came or went anywhere on the
     * island, the stand-ins were dealt again and the scene laid out again.
     */
    private pending(live: Live): boolean {
        let any = false;
        live.acts.forEach((act) => {
            if (!act.over && (act.kind === "raid" || act.kind === "meal") && act.near) any = true;
        });
        return any;
    }

    /** The roster the scene lays out: the read's animals and this layer's stand-ins (the same object while neither changes). */
    roster(base: ArkSnapshot): ArkSnapshot {
        if (!this.standIns.length) return base;
        const known = this.made.get(base);
        if (known && known.version === this.version) return known.roster;
        const aboard = new Set(base.animals.map((a) => a.id));
        const adults = new Map(base.animals.map((a) => [a.id, a]));
        const extra = this.standIns.filter((a) => !aboard.has(a.id)).map((a) => {
            // (Its day is its parent's kind of day.)
            const parent = (this.parents.get(a.id) ?? []).map((id) => adults.get(id)).find(Boolean);
            return parent ? {...a, sociality: parent.sociality ?? null, activity: parent.activity ?? null, thrive: parent.thrive ?? null} : a;
        });
        const roster = extra.length ? {...base, animals: [...base.animals, ...extra]} : base;
        this.made.set(base, {version: this.version, roster});
        return roster;
    }

    private release(live: Live): void {
        if (live.sitter) {
            const e = this.host.find(live.sitter.id);
            if (e) this.host.setAct(e, null);
            live.sitter = null;
        }
    }

    /** PERF 12-18: the places `host.place` was working out aside are in: the waiting nests are asked again at the next step. */
    placeSoon(): void {
        if (this.asked) this.placeTried = -Infinity;
    }

    clear(): void {
        this.acting.forEach((e) => this.host.setAct(e, null));
        this.acting.clear();
        this.broods.clear();
        this.asked = null;
        this.standInKey = "";
        if (this.standIns.length) {
            this.standIns = [];
            this.parents = new Map();
            this.version++;
            this.host.relayout();
        }
    }

    /**
     * One frame at `epoch` (s, the shared clock): the acts' poses, and what is drawn within `reach` metres of `view`
     * (the eggs and the specks are small: beyond it nothing of them could be seen).
     */
    step(epoch: number, sinkIn: BroodSink, view: Point | null, reach: number, still = false): void {
        const h = this.host;
        this.now = epoch;
        this.frame++;
        this.view = view;
        this.reach = reach;
        // PERF (FABLE-UX-PERF, 2026-12-22): what a brood's step did is counted (a pose asked for, anything drawn, a take
        // sent, the roster changed), so one that did nothing can be told (`Live.quiet`, below).
        let did = 0;
        const sink: BroodSink = {
            nest: (look, x, y, z, size, alpha) => {
                did++;
                sinkIn.nest(look, x, y, z, size, alpha);
            },
            egg: (look, x, y, z, size, roll, slug) => {
                did++;
                sinkIn.egg(look, x, y, z, size, roll, slug);
            },
            speck: (look, slug, x, y, z, yaw, length, scale) => {
                did++;
                sinkIn.speck(look, slug, x, y, z, yaw, length, scale);
            },
            nestling: (x, y, z, yaw, length, beg, scale) => {
                did++;
                sinkIn.nestling(x, y, z, yaw, length, beg, scale);
            }
        };
        if (this.unplaced && epoch - this.placeTried > 2) {
            this.placeTried = epoch;
            this.unplaced = false;
            // (Only when one was: a rebuild lays the scene out again when its stand-ins change, and each layout is a long
            // frame. While the kinds' models come in, a few each two seconds, the broods placed out of the camera's reach
            // wait for the last of them (or the minute's end): their stand-ins come in one layout, not one each. One placed
            // within reach is dealt its own at once.)
            const placed = this.placeAll();
            if (placed.length && (!this.unplaced || placed.some((live) => live.place && live.brood.stage === "young" && this.inReach(live.place, 1.25)))) this.rebuild(epoch);
        }
        const acting = new Set<E>();
        // (`still`: reduced motion. Everything is drawn as the record has it, the parent on its eggs; nothing is acted: no
        // raid's walk, no chase, no hatching or hand-over; what is taken or lost is simply gone at its time.)
        const pose = (entry: E | null, act: ActPose | null, moving = true): boolean => {
            if (entry && act) did++;
            if (!entry || !act || (still && moving) || h.busy(entry)) return false;
            h.setAct(entry, act);
            acting.add(entry);
            return true;
        };
        let dirty = false;
        const speckCap = BROOD_SPECKS[this.tier];
        const feedNow = still ? null : this.feedSlots(epoch, view, reach);
        const fedNow = new Set<Live>();
        const stepOne = (live: Live) => {
            const brood = live.brood;
            const nest = live.place;
            // LAYING-DELAY: its eggs inside the mother until the laying day; on the day they come one by one, as a clutch
            // seen laid does (`layAt`), and its parent walks onto them.
            const unlaid = this.unlaid(live, epoch);
            if (unlaid) live.awaiting = true;
            else if (live.awaiting) {
                live.awaiting = false;
                // (From the laying moment itself, on the shared clock: a page that comes back to it late sees it as far on.)
                if (!live.ended && brood.stage === "egg" && epoch - this.layEpoch(brood) < 300) live.layAt = this.layEpoch(brood);
            }
            if (!nest) return;
            const plan = h.plan(brood.model_slug);
            const near = !view || Math.hypot(nest.x - view.x, nest.z - view.z) < reach;
            // (Up off the ground: whoever is posed at the nest is posed on its surface. Its place does not move: asked once.)
            if (live.raisedAt !== nest) {
                live.raisedAt = nest;
                live.raised = !nest.water && nest.y > h.ground(nest.x, nest.z) + 0.2;
            }
            const raised = live.raised!;
            const seat = (p: ActPose | null): ActPose | null => (p && raised && Math.abs(p.base - nest.y) < Math.max(0.15, live.adult * 0.15) && p.state !== "walk" && p.state !== "fly" ? onSurface(p) : p);
            // The takes: a chase handed to `live-meals`, or a raid acted here.
            let raided: LossAct | null = null;
            live.acts.forEach((act) => {
                if (act.over || act.kind === "none" || act.kind === "quiet") {
                    if (act.kind === "quiet" && !act.over && epoch >= act.effectAt) {
                        act.over = true;
                        dirty = true;
                    }
                    return;
                }
                const hunter = h.find(act.loss.hunter!.id);
                // (A take out of the camera's reach in its time is not acted: its members go at its time all the same.)
                const acts = this.nearAct(live, act, epoch);
                if (act.kind === "meal") {
                    if (!act.sent && !still && acts && epoch >= act.t0 - RAID_WALK - 20) {
                        act.sent = true;
                        // The eaten one: the last of its drawn stand-ins when the take leaves fewer than are drawn; else one of the crowd.
                        const after = this.shown(live, epoch, "young") - act.loss.count;
                        act.prey = after < live.models ? arkBroodMemberId(brood.id, live.models - 1) : `${ARK_BROOD_MEMBER_PREFIX}${brood.id}:x${act.loss.id}`;
                        did++;
                        h.addMeals([this.mealOf(live, act)]);
                    }
                    const at = act.prey ? h.catchAt(act.loss.hunter!.id, act.prey) : null;
                    if (at !== null && Math.abs(at - act.effectAt) > 0.01 && epoch < act.effectAt) act.effectAt = at;
                    if (at === null && act.sent && !still && epoch >= act.t0 + 1 && epoch < act.t0 + 3) {
                        // `live-meals` has no chase for it (a fox cannot follow ducklings onto the water): the take is a raid where the brood is.
                        did++;
                        h.dropMeal(act.loss.hunter!.id, act.prey!);
                        const feed = clamp(act.loss.count * RAID_PER, RAID_FEED_MIN, RAID_FEED_MAX);
                        Object.assign(act, {kind: "raid", t0: epoch, effectAt: epoch + RAID_WALK + feed, span: feed});
                    } else {
                        if (epoch >= act.effectAt) {
                            act.over = true;
                            dirty = true;
                        }
                        return;
                    }
                }
                // A raid.
                const s = epoch - act.t0;
                if (s >= 0 && s < act.effectAt - act.t0 + 2) raided = act;
                if (s < 0) return;
                if (epoch >= act.effectAt && !act.acted) {
                    // (Its hunter never came into the scene: the members are gone all the same, as the record says.)
                    act.over = true;
                    dirty = true;
                    return;
                }
                if (!act.at && acts) {
                    // (Young that go about with a parent are raided where they are with it; eggs and the rest at the nest.)
                    const leader = act.stage === "young" && brood.care !== "nest" && brood.care !== "none" ? this.attendant(live) : null;
                    const with_ = leader ? h.find(leader) : null;
                    const b = with_ ? h.body(with_) : null;
                    const wet = (x: number, z: number) => h.waterTop(x, z) > h.ground(x, z) + 0.05;
                    act.at = b ? {...nest, x: b.x, z: b.z, y: b.base, water: wet(b.x, b.z)} : nest;
                    if (b && act.at.water && hunter && !h.flies(hunter) && !h.swims?.(hunter)) {
                        // (A fox does not walk on a pond: it takes them where the record has the take, on dry ground.)
                        const spot = act.loss.encounter?.prey ?? null;
                        const dry = spot && !wet(spot.x, spot.z) ? spot : !nest.water ? nest : h.shore?.(b.x, b.z) ?? null;
                        if (dry) {
                            act.at = {...nest, x: dry.x, z: dry.z, y: Math.max(h.ground(dry.x, dry.z), 0), top: h.waterTop(dry.x, dry.z), water: false};
                            act.apart = {from: new Map()};
                        }
                    }
                }
                if (hunter && acts) {
                    if (act.from === undefined) act.from = h.scheduleAt(hunter, act.t0);
                    const body = h.body(hunter);
                    const p = raidPose(s, act.effectAt - act.t0 - RAID_WALK, act.from, h.scheduleAt(hunter, epoch), act.at!, body.length, live.size, h.walk(hunter), h.flies(hunter), h.ground);
                    if (p) {
                        if (pose(hunter, act.at === nest ? seat(p) : p)) act.acted = true;
                    } else if (s > RAID_WALK) act.over = true;
                }
                if (epoch >= act.effectAt + RAID_BACK) act.over = true;
                if (epoch >= act.effectAt) dirty = true;
            });
            // A raid held off: the hunter comes, the guard drives it off (its place is the act's while it does).
            const driven = live.drives?.size ? this.actDrive(live, nest, plan, epoch, pose, seat) : null;
            // The eggs and whoever attends them.
            if (live.lookFor?.brood !== brood || live.lookFor.plan !== plan || live.lookFor.place !== nest) {
                live.lookFor = {brood, plan, place: nest};
                live.look = broodEggLook(brood, plan, nest.water);
            }
            const look = live.look ?? null;
            // (A nest is there under its eggs, and under nestlings; an ended one stands empty a while.)
            const wasEgg = brood.stage === "egg" || (brood.stage === "young" && brood.laid_ark_day !== null && brood.stage_ark_day !== null && brood.laid_ark_day < brood.stage_ark_day);
            const nested = !unlaid && (brood.stage === "egg" || (wasEgg && (brood.care === "nest" || (live.hatchAt !== null && epoch < live.hatchAt + HATCH_STAY))));
            // (In a hole or a burrow it sits inside, out of sight: its day goes on as drawn. Not laid yet: nobody sits; its
            // parents go about their day, a nest-builder carrying material here (`preLayCue`, `buildSite`).)
            const carer = !unlaid && !live.ended && brood.stage === "egg" && brood.hold && look && !live.hidden ? this.attendant(live) : null;
            // (Only where it can be seen: an act keeps its animal drawn one by one with its model in, and a parent on a nest
            // across the island is a speck. Beyond the camera's reach it goes about its day; coming into reach it is on its
            // eggs at once, and it walks back onto them only after something nearer had it, or as the clutch is laid.)
            if (carer && !near) {
                if (live.sitter) this.release(live);
            } else if (carer && driven === carer) {
                // (Off its eggs, driving the hunter away: back onto them from where it ends up.)
                live.sitter = null;
                live.heldAt = epoch;
            } else if (carer) {
                const entry = h.find(carer);
                const held = entry ? h.busy(entry) : false;
                if (held) live.heldAt = epoch;
                if (entry && !held) {
                    const body = h.body(entry);
                    const walks = (live.heldAt !== undefined && epoch - live.heldAt < 2) || (live.layAt > -Infinity && epoch - live.layAt < 10);
                    if (!live.sitter || live.sitter.id !== carer) live.sitter = {id: carer, since: walks ? epoch : epoch - SETTLE, from: body};
                    const water = nest.water || WATER_PLAN.test(plan ?? "");
                    let to = carerPose(brood.hold!, water, nest, body.length, brood.id, still ? 0 : epoch);
                    if (!water && !raised && brood.hold === "guard") {
                        // (Guarding a body length off: on what is there, not at the nest's height. On a slope or a bank the
                        // nest's height floats it or sinks it; over the water's edge it swims at the top.)
                        const wet = h.waterTop(to.x, to.z) > h.ground(to.x, to.z) + 0.05;
                        to = {...to, base: wet ? h.waterTop(to.x, to.z) : h.ground(to.x, to.z), state: wet ? "swim" : to.state};
                    }
                    if (raided) {
                        // A raider at its eggs: it gives way, off to the far side, facing the nest.
                        const act = raided as LossAct;
                        const dir = act.from ? Math.atan2(nest.x - act.from.x, nest.z - act.from.z) : nest.yaw;
                        const off = Math.max(body.length * 2.2, live.size * 2);
                        to = {...to, x: nest.x + Math.sin(dir) * off, z: nest.z + Math.cos(dir) * off, yaw: dir + Math.PI, pitch: 0, state: water ? "swim" : "scan", base: water ? to.base : h.ground(nest.x + Math.sin(dir) * off, nest.z + Math.cos(dir) * off)};
                        live.sitter = {id: carer, since: epoch - SETTLE * 0.6, from: {...body, x: to.x, z: to.z, base: to.base}};
                    }
                    const k = (epoch - live.sitter.since) / SETTLE;
                    if (k < 1 && !raided && !still) {
                        // Back onto them from where something else left it.
                        const from = live.sitter.from;
                        const e = ease(k);
                        const d = Math.hypot(to.x - from.x, to.z - from.z);
                        to = {...to, x: from.x + (to.x - from.x) * e, z: from.z + (to.z - from.z) * e, base: from.base + (to.base - from.base) * e, yaw: d > 0.05 ? Math.atan2(to.x - from.x, to.z - from.z) : to.yaw, pitch: 0, state: d > 0.05 ? (water ? "swim" : "walk") : to.state, speed: d / SETTLE};
                    }
                    pose(entry, seat(to), false);
                } else {
                    live.sitter = null;
                    // Resting out of sight by the live budget: a figure of it on its eggs, as the resting are drawn.
                    if (!entry && near && !raided) {
                        const p = carerPose(brood.hold!, nest.water || WATER_PLAN.test(plan ?? ""), nest, live.adult, brood.id, epoch);
                        sink.speck(broodSpeck(plan, nest.water) === "tadpole" ? "grub" : broodSpeck(plan, nest.water), brood.model_slug, p.x, p.base, p.z, p.yaw, live.adult, 1);
                    }
                }
            } else if (live.sitter) this.release(live);
            if (nested && look && near && !live.hidden) this.drawEggs(live, look, epoch, sink);
            // (Not laid yet, a nest-builder's: the cup it is building there, rising from the mating to the laying day.)
            else if (unlaid && look?.nest === "nest" && near && !live.hidden && !live.propsNest && this.preLayOf(live) === "nest_build") sink.nest("nest", nest.x, nest.y, nest.z, live.size, Math.max(this.preLayShare(live, epoch), 0.05));
            // The young: the hatchlings' first seconds, the fades, the hand-over, and the specks.
            if (brood.stage !== "young") return;
            const hatch = live.hatchAt !== null ? epoch - live.hatchAt : Infinity;
            const shown = Math.min(this.shown(live, epoch, "young"), brood.stage_count);
            const leaving = this.leaving(live, epoch, "young");
            const going = leaving.raid + leaving.fading * leaving.k;
            const handing = live.ended && brood.outcome === "independent";
            // (Nestlings and a litter kept at the nest lie in it, unless its kind's own ways already keep its young at a spot: `young-ways.ts`.)
            const inNest = brood.care === "nest" && !waysOf(brood.model_slug)?.stay;
            // A take acted apart (`LossAct.apart`): its members are the last stand-ins drawn (and specks beyond them), at its place.
            let apart: LossAct | null = null;
            live.acts.forEach((act) => {
                if (!apart && act.apart && act.at && act.near && act.stage === "young" && !act.over && epoch >= act.t0 && epoch < act.effectAt) apart = act;
            });
            const away = apart as LossAct | null;
            const awayCount = away ? away.loss.count : 0;
            const awayModels = Math.min(awayCount, live.models);
            const awayTaken = away ? Math.floor(clamp(1 - (away.effectAt - epoch) / Math.max(away.span, 0.01), 0, 1) * awayCount + 1e-6) : 0;
            const groupShown = shown - awayCount;
            for (let i = 0; i < live.models; i++) {
                const id = arkBroodMemberId(brood.id, i);
                const entry = h.find(id);
                if (!entry) continue;
                if (away && i >= live.models - awayModels) {
                    // Taken apart: it comes to the take's place from the brood, waits there, and goes as the hunter feeds.
                    const j = live.models - 1 - i;
                    const at = away.at!;
                    if (!away.apart!.from.has(id)) away.apart!.from.set(id, live.last.get(id) ?? h.body(entry));
                    const from = away.apart!.from.get(id)!;
                    // (Just past the place, as the hunter faces it (`raidPose`: its head is over the place): in front of it, side by side.)
                    const dir = away.from && Math.hypot(at.x - away.from.x, at.z - away.from.z) > 0.05 ? Math.atan2(at.x - away.from.x, at.z - away.from.z) : at.yaw;
                    const ahead = live.size * (0.45 + 0.2 * (j % 2));
                    const side = (j - (awayModels - 1) / 2) * live.size * 0.4;
                    const spot = {x: at.x + Math.sin(dir) * ahead + Math.cos(dir) * side, z: at.z + Math.cos(dir) * ahead - Math.sin(dir) * side};
                    const far = Math.hypot(spot.x - from.x, spot.z - from.z);
                    const u = far > 40 ? 1 : clamp((epoch - away.t0) / (RAID_WALK * 0.8), 0, 1);
                    const e = ease(u);
                    const x = from.x + (spot.x - from.x) * e;
                    const z = from.z + (spot.z - from.z) * e;
                    const swim = h.waterTop(x, z) > h.ground(x, z) + 0.05;
                    const body: BroodBody = {x, z, base: swim ? Math.max(h.waterTop(x, z), from.base) : h.ground(x, z), yaw: u < 1 && far > 0.05 ? Math.atan2(spot.x - from.x, spot.z - from.z) : dir + Math.PI * (0.6 + 0.8 * (j % 2)), length: 0};
                    live.last.set(id, body);
                    const gone = j < awayTaken;
                    const pop = far > 40 ? ease((epoch - away.t0) / 0.8) : 1;
                    pose(entry, {x: body.x, z: body.z, base: body.base, yaw: body.yaw, pitch: 0, roll: 0, scale: gone ? 0.02 : Math.max(pop, 0.02), dim: 0, hidden: gone, state: gone ? "rest" : u < 1 ? (swim ? "swim" : "walk") : "scan", speed: u < 1 ? far / (RAID_WALK * 0.8) : 0});
                    continue;
                }
                // (Out of the camera's reach and not drawn: nothing of it to pose or to keep. A pose would have the scene
                // draw it one by one wherever it is; asking where an undrawn one is works its whole pose out.)
                if (!near && !this.seen(entry)) {
                    live.last.delete(id);
                    continue;
                }
                if (hatch < HATCH_STAY && wasEgg) {
                    pose(entry, seat(hatchPose(hatch, i, live.models, nest, live.size, brood.id, this.hatchToward(live, plan, nest))));
                    continue;
                }
                // (The last ones are the ones that go: a raid's are gone one by one, the others fade together.)
                const k = handing ? 1 : i >= groupShown - leaving.raid ? 0 : i >= groupShown - leaving.raid - leaving.fading ? 1 - leaving.k : 1;
                if (k < 1) {
                    // Going (a loss with no cause, or taken with the one that was chased): it fades where it is.
                    const body = live.last.get(id) ?? h.body(entry);
                    pose(entry, {x: body.x, z: body.z, base: body.base, yaw: body.yaw, pitch: 0, roll: 0, scale: Math.max(k, 0.02), dim: 1 - k, hidden: k <= 0.02, state: "rest", speed: 0});
                    continue;
                }
                if (inNest && !handing && near) {
                    const angle = (i / Math.max(live.models, 1)) * Math.PI * 2 + unit(brood.id) * 6.283;
                    const r = live.models > 1 ? live.size * 0.2 : 0;
                    const at: BroodBody = {x: nest.x + Math.sin(angle) * r, z: nest.z + Math.cos(angle) * r, base: nest.y + (look?.nest === "nest" && wasEgg ? live.size * 0.06 : 0), yaw: angle, length: 0};
                    // (Each lifts its head now and then, in its own time.)
                    pose(entry, seat({x: at.x, z: at.z, base: at.base, yaw: at.yaw + (still ? 0 : Math.sin(epoch * 0.8 + i * 2.1) * 0.25), pitch: still ? 0 : Math.max(Math.sin(epoch * 1.1 + i * 1.7), 0) * 0.18, roll: 0, scale: 1, dim: 0, hidden: false, state: "rest", speed: 0}), false);
                    live.last.set(id, at);
                    continue;
                }
                // (A stand-in drawn now: where it is, is kept every frame; such a brood is never `quiet`.)
                did++;
                live.last.set(id, h.body(entry));
            }
            // Recruits: each takes its stand-in's place, then goes to its own.
            if (handing) {
                for (const r of live.recruits) {
                    if (r.done) continue;
                    const entry = h.find(r.id);
                    if (!entry) continue;
                    if (r.since === null) {
                        const k = live.recruits.filter((x) => x.since !== null).length;
                        // (Nestlings have no stand-ins: a fledgling leaves from the nest itself.)
                        r.from = live.last.get(arkBroodMemberId(brood.id, k)) ?? (broodNestlings(brood, plan) && live.place ? {x: nest.x, z: nest.z, base: nest.y, yaw: nest.yaw, length: live.adult} : null);
                        r.since = epoch;
                        dirty = true;
                    }
                    const u = (epoch - r.since) / HANDOVER;
                    if (u >= 1 || !r.from) {
                        r.done = true;
                        continue;
                    }
                    const own = h.scheduleAt(entry, epoch);
                    const to = own ?? {x: r.from.x, z: r.from.z, y: r.from.base, yaw: r.from.yaw};
                    const e = ease(u);
                    const d = Math.hypot(to.x - r.from.x, to.z - r.from.z);
                    pose(entry, {x: r.from.x + (to.x - r.from.x) * e, z: r.from.z + (to.z - r.from.z) * e, base: r.from.base + (to.y - r.from.base) * e, yaw: d > 0.05 ? Math.atan2(to.x - r.from.x, to.z - r.from.z) : r.from.yaw, pitch: 0, roll: 0, scale: 1, dim: 0, hidden: false, state: d > 0.05 ? (nest.water ? "swim" : h.flies(entry) && Math.abs(to.y - r.from.base) > 0.4 ? "fly" : "walk") : "scan", speed: d / HANDOVER});
                }
                if (live.endedAt !== null && epoch - live.endedAt >= HANDOVER_WAIT && live.models) dirty = true;
            }
            if (live.ended) return;
            if (!near) {
                // (Young that go about with a parent are drawn where it is, however far from the nest.)
                const leader = view && brood.care !== "nest" && brood.care !== "none" ? this.attendant(live) : null;
                const with_ = leader ? h.find(leader) : null;
                // (A parent not drawn: none of its young are either.)
                const b = with_ && this.seen(with_) ? h.body(with_) : null;
                if (!b || Math.hypot(b.x - view!.x, b.z - view!.z) >= reach) return;
            }
            // Nestlings fed: a parent of its carer set comes to the rim by turns, feeds one, stays a little and goes; the
            // nestlings beg, heads up and gapes open, as it comes (docs/ark/broods.md 8: a parent's visits by `carer`; what fed
            // young are for as long as the read has a carer, awake; not an event, nothing counted). Not while a hunter is at it.
            live.feeding = null;
            if (feedNow?.has(live) && broodNestlings(brood, plan) && near && !live.hidden && !raided && !driven && !still && hatch >= HATCH_STAY && brood.carer) {
                const attending = this.attendant(live);
                const cycle0 = feedCycleStart(brood.id);
                const n = Math.floor((epoch - cycle0) / FEED_CYCLE);
                const f = feedPhase(epoch - cycle0);
                const feeder = attending ? feederOf(n, attending, brood.parents.find((id) => id !== attending && h.out(id)) ?? null, brood.model_slug) : null;
                const entry = feeder && f.phase !== "away" ? h.find(feeder) : null;
                if (entry && !h.busy(entry) && (h.awake?.(entry) ?? true)) {
                    const start = cycle0 + n * FEED_CYCLE;
                    const visit = this.feedVisit(entry, nest, live.size, f, start, epoch);
                    if (pose(entry, seat(visit.pose))) {
                        live.feeding = {beg: f.beg, fed: n, from: visit.rim};
                        fedNow.add(live);
                    }
                }
            }
            // The specks: whoever of the count is not drawn with a model (a model stand-in the budget rests is a speck too).
            let models = 0;
            for (let i = 0; i < live.models - awayModels; i++) if (h.out(arkBroodMemberId(brood.id, i))) models++;
            const rest = Math.max(groupShown - going - models, 0);
            const drawn = Math.min(broodDrawn(Math.ceil(rest), Math.max(brood.stage_count - models, 1), speckCap), Math.ceil(rest));
            if (drawn > 0 && !live.hidden) this.drawSpecks(live, plan, drawn, rest, wasEgg && !still ? hatch : Infinity, still ? 0 : epoch, sink);
            // (A take apart of more than the stand-ins drawn: the rest of its members huddled at its place, going as it feeds.)
            const awaySpecks = Math.max(awayCount - awayModels - Math.max(awayTaken - awayModels, 0), 0);
            if (away && awaySpecks > 0) this.drawSpecks(live, plan, Math.min(awaySpecks, speckCap), Math.min(awaySpecks, speckCap), Infinity, still ? 0 : epoch, sink, away.at!);
        };
        // PERF (FABLE-UX-PERF, 2026-12-22): every brood was stepped every frame: 858 on the live Ark on 12-22, a handful of
        // them within the camera's reach (80 to 170 m by tier), 6.7 % of a laptop's main thread while panning. A brood out
        // of reach whose last step did nothing (no pose, nothing drawn, no take sent, no change to the roster), with no
        // sitter and no drive-off, is stepped one frame in `FAR_EVERY`, each on its own frame. Everything it does is by the
        // shared clock, so it does the same things up to three frames later, where nobody sees. Within reach, in an act,
        // with no view given (`view` null: the tests, a still), and with `everyFrame` (a recording): every frame, as before.
        const stagger = !still && !this.everyFrame && view !== null;
        let index = 0;
        this.broods.forEach((live) => {
            index++;
            if (stagger && live.quiet && live.place && (this.frame + index) % FAR_EVERY !== 0 && Math.hypot(live.place.x - view!.x, live.place.z - view!.z) >= reach) return;
            const before = did;
            const wasDirty = dirty;
            stepOne(live);
            live.quiet = did === before && dirty === wasDirty && !live.sitter && !live.drives?.size;
        });
        this.feeders = fedNow;
        // Whoever it posed last frame and not now: its own again.
        this.acting.forEach((e) => {
            if (!acting.has(e)) h.setAct(e, null);
        });
        this.acting = acting;
        if (dirty || this.redeal) {
            this.redeal = false;
            this.rebuild(epoch);
        }
    }

    /**
     * The drive-offs at a brood this frame (`heldOff`): the hunter's way in and its stand, giving ground, going; the
     * guard facing it as it comes, then charging, mobbing or leading it off by its kind's ways (`driveStyle`), then
     * back. Acted only with both drawn (else the log's line alone). The guard's id while it is posed so, else null.
     */
    private actDrive(live: Live, nest: BroodPlace, plan: string | null, epoch: number, pose: (entry: E | null, act: ActPose | null, moving?: boolean) => boolean, seat: (p: ActPose | null) => ActPose | null): string | null {
        const h = this.host;
        let posed: string | null = null;
        live.drives!.forEach((act) => {
            if (act.over || posed) return;
            const s = epoch - act.t0;
            if (s < 0) return;
            // (Out of the camera's reach in its time: not acted; the log's line alone, as with either of them not drawn.)
            if (!this.nearDrive(live, act, epoch)) {
                if (s > RAID_WALK + DRIVE_SECONDS + RAID_BACK) act.over = true;
                return;
            }
            const hunter = h.find(act.hunter);
            const guardId = act.guard && h.out(act.guard) ? act.guard : this.attendant(live);
            const guard = guardId ? h.find(guardId) : null;
            if (!hunter || !guard) {
                if (s > RAID_WALK) act.over = true;
                return;
            }
            if (act.from === undefined) act.from = h.scheduleAt(hunter, act.t0);
            const wet = (x: number, z: number) => h.waterTop(x, z) > h.ground(x, z) + 0.05;
            if (!act.at) {
                // (Young that go about with a parent are defended where they are with it; eggs and nestlings at the nest.
                // A hunter that does not go in the water stands on the shore nearest: a fox at the pond's edge.)
                const with_ = live.brood.stage === "young" && live.brood.care !== "nest" && live.brood.care !== "none" ? h.body(guard) : null;
                act.at = with_ ? {...nest, x: with_.x, z: with_.z, y: with_.base, water: wet(with_.x, with_.z)} : nest;
                if (act.at.water && !h.flies(hunter) && !h.swims?.(hunter)) {
                    const dry = h.shore?.(act.at.x, act.at.z) ?? null;
                    if (dry) act.at = {...act.at, x: dry.x, z: dry.z, y: Math.max(h.ground(dry.x, dry.z), 0), top: h.waterTop(dry.x, dry.z), water: false};
                }
            }
            const style = (act.style ??= driveStyle(plan, live.brood.model_slug, h.flies(guard)));
            const hb = h.body(hunter);
            const hp = driveHunterPose(s, style, act.from, h.scheduleAt(hunter, epoch), act.at, hb.length, live.size, h.walk(hunter), h.flies(hunter), h.ground, act.lure ?? null);
            if (!hp) {
                act.over = true;
                return;
            }
            if (pose(hunter, act.at === nest ? seat(hp) : hp)) act.acted = true;
            const d = s - RAID_WALK;
            // (It goes on as it was until the hunter is close: the last seconds of its way in, it stops and faces it.)
            if (d < -DRIVE_ALERT) return;
            // (Where the guard was when it saw the hunter: it stops there, and its stand is from there. Taken once: its drawn
            // body follows the pose, and read again each frame it would creep.)
            if (!act.home) act.home = h.body(guard);
            const surface = (x: number, z: number) => (wet(x, z) ? h.waterTop(x, z) : h.ground(x, z));
            const name = style === "mob" ? "drive_mob" : style === "distract" ? "drive_distract" : "drive_charge";
            const gp = driveGuardPose(d, style, act.home, {x: hp.x, z: hp.z, base: hp.base, yaw: hp.yaw, length: hb.length}, surface, h.driveClip?.(guard, name) ?? null, wet);
            if (!gp) return;
            act.lure = {x: gp.x, z: gp.z};
            if (pose(guard, seat(gp))) posed = guardId;
        });
        return posed;
    }

    /**
     * The broods whose feeding visit may be acted this frame: within the camera's reach, with nestlings, in a visit's
     * time; at most the tier's few (`BROOD_FEEDS`), a visit under way first, then the nearest nests. A brood out of reach
     * costs one distance.
     */
    private feedSlots(epoch: number, view: Point | null, reach: number): Set<Live> {
        const due: Array<{live: Live; d: number; on: boolean}> = [];
        this.broods.forEach((live) => {
            const nest = live.place;
            if (!nest || live.ended || live.brood.stage !== "young" || !live.brood.carer) return;
            const d = view ? Math.hypot(nest.x - view.x, nest.z - view.z) : 0;
            if (d >= reach || feedPhase(epoch - feedCycleStart(live.brood.id)).phase === "away" || !broodNestlings(live.brood, this.host.plan(live.brood.model_slug))) return;
            due.push({live, d, on: this.feeders.has(live)});
        });
        const most = BROOD_FEEDS[this.tier];
        if (due.length > most) due.sort((a, b) => Number(b.on) - Number(a.on) || a.d - b.d);
        return new Set(due.slice(0, most).map((x) => x.live));
    }

    /**
     * A feeding visit's pose for its parent: flying in from where its day had it (at most 25 m off, from that side) to the
     * nest's rim, feeding there with its head down to the cup, looking about, and flying back to its day. And the rim.
     */
    private feedVisit(entry: E, nest: BroodPlace, size: number, f: ReturnType<typeof feedPhase>, start: number, epoch: number): {pose: ActPose; rim: Point} {
        const h = this.host;
        // (Where its day has it as it sets off and once it is back: asked once a visit, not each frame. Each is its day's
        // pose at that time, worked out in full (`scheduleAt`), and a visit lasts about 24 s.)
        let ends = this.visits.get(entry as object);
        if (!ends || ends.start !== start) {
            const body = h.body(entry);
            const near = (p: {x: number; z: number; y: number} | null): {x: number; z: number; y: number} => {
                const at = p ?? {x: body.x, z: body.z, y: body.base};
                const d = Math.hypot(at.x - nest.x, at.z - nest.z);
                if (d <= 25) return at;
                const k = 25 / d;
                const x = nest.x + (at.x - nest.x) * k;
                const z = nest.z + (at.z - nest.z) * k;
                return {x, z, y: Math.max(h.ground(x, z), 0) + 3};
            };
            ends = {start, from: near(h.scheduleAt(entry, start + FEED_ARRIVE)), to: near(h.scheduleAt(entry, start + FEED_CYCLE))};
            this.visits.set(entry as object, ends);
        }
        const {from, to} = ends;
        const side = Math.hypot(from.x - nest.x, from.z - nest.z) > 0.05 ? Math.atan2(from.x - nest.x, from.z - nest.z) : unit(String(start)) * 6.283;
        const rim = {x: nest.x + Math.sin(side) * size * 0.5, z: nest.z + Math.cos(side) * size * 0.5};
        const inward = side + Math.PI;
        const mk = (x: number, z: number, base: number, yaw: number, state: string, speed = 0, pitch = 0): ActPose => ({x, z, base, yaw, pitch, roll: 0, scale: 1, dim: 0, hidden: false, state, speed});
        const fly = (a: {x: number; z: number; y: number}, b: {x: number; z: number; y: number}, k: number, seconds: number): ActPose => {
            const e = ease(k);
            const d = Math.hypot(b.x - a.x, b.z - a.z);
            const y = a.y + (b.y - a.y) * e + Math.sin(Math.PI * clamp(k, 0, 1)) * clamp(d * 0.15, 0.3, 3);
            return mk(a.x + (b.x - a.x) * e, a.z + (b.z - a.z) * e, y, d > 0.05 ? Math.atan2(b.x - a.x, b.z - a.z) : inward, h.flies(entry) ? "fly" : "walk", d / seconds);
        };
        const at = {x: rim.x, z: rim.z, y: nest.y};
        if (f.phase === "in") return {pose: fly(from, at, f.k, FEED_IN), rim};
        if (f.phase === "out") return {pose: fly(at, to, f.k, FEED_OUT), rim};
        // (At the rim, facing in: a dip of the head into the cup each second, the food going into the gape held up highest.)
        if (f.phase === "feed") return {pose: mk(rim.x, rim.z, nest.y, inward, "eat", 0, 0.22 + 0.16 * Math.max(Math.sin(epoch * 4.4), 0)), rim};
        return {pose: mk(rim.x, rim.z, nest.y, inward + Math.sin(epoch * 0.9) * 0.6, "scan"), rim};
    }

    /** How far a brood is through its stage at `epoch` (0 begun … 1 due), from the read's days; 0.5 when they are not known. */
    private stageShare(brood: ArkBrood, epoch: number): number {
        const read = this.read;
        const asOf = read?.as_of ? Date.parse(read.as_of) : NaN;
        if (!read || read.ark_day === null || !Number.isFinite(asOf) || brood.stage_ark_day === null || brood.next_ark_day === null || brood.next_ark_day <= brood.stage_ark_day) return 0.5;
        const day = read.ark_day + (epoch * 1000 - asOf) / ARK_DAY_MS;
        return clamp((day - brood.stage_ark_day) / (brood.next_ark_day - brood.stage_ark_day), 0, 1);
    }

    /**
     * Nestlings in the cup: each a downy body low in it and a head held up over the rim, its yellow gape showing, now and
     * then stretched up a moment (as nestlings do at any stir), looking about. Its size by its age in the stage: a quarter
     * of its parent's length at hatching, most of it by the time it is on its own (`nestlingLength`).
     */
    private drawNestlings(live: Live, drawn: number, rest: number, hatch: number, epoch: number, sink: BroodSink): void {
        const brood = live.brood;
        const nest = live.place!;
        const pop = hatch < HATCH_GONE + 1 ? ease((hatch - HATCH_ROCK) / 1.2) : 1;
        if (pop <= 0) return;
        // (Its growth by the shared clock, whatever the motion's: `epoch` is 0 with reduced motion.)
        const length = nestlingLength(live.adult, this.stageShare(brood, this.now));
        const floor = nest.y + live.size * 0.06;
        const turn = unit(brood.id) * 6.283;
        // (A parent at the rim (`live.feeding`): they beg, stretched up and gapes wide toward it, the one it feeds highest.)
        const feed = live.feeding ?? null;
        const fed = feed ? ((feed.fed % drawn) + drawn) % drawn : -1;
        for (let k = 0; k < drawn; k++) {
            const fade = k === drawn - 1 ? clamp(rest - (drawn - 1), 0.05, 1) : 1;
            const angle = turn + (k / Math.max(drawn, 1)) * 6.283;
            const r = drawn > 1 ? Math.min(live.size * 0.17, length * 0.42) : 0;
            const x = nest.x + Math.sin(angle) * r;
            const z = nest.z + Math.cos(angle) * r;
            // (A stretch every so often, each its own: up a second and a half, then down again.)
            const every = 9 + unit(`${brood.id}:${k}:s`) * 8;
            const into = (epoch + unit(`${brood.id}:${k}:p`) * every) % every;
            const stretch = into < 1.6 ? Math.sin((Math.PI * into) / 1.6) : 0;
            const beg = feed ? feed.beg * (k === fed ? 1 : 0.7 + 0.25 * Math.sin(epoch * 9 + k * 2.1)) : 0;
            const up = Math.max(0.28 + 0.4 * stretch, 0.28 + 0.72 * clamp(beg, 0, 1));
            const yaw = beg > 0.05 ? Math.atan2(feed!.from.x - x, feed!.from.z - z) + Math.sin(epoch * 11 + k * 1.3) * 0.18 * beg : angle + Math.sin(epoch * 0.6 + k * 2.3) * 0.7;
            sink.nestling(x, floor, z, yaw, length, up, pop * fade);
        }
    }

    /**
     * What a hatchling makes for as it comes out: the parent attending it (a crocodile's mother by the nest, a duck), and
     * the water where its kind's young go to it (a crocodile's, a turtle's: the nearest water to the nest; a duckling's
     * when its mother swims). Within a few tens of metres; none: each its own way.
     */
    private hatchToward(live: Live, plan: string | null, nest: BroodPlace): Point[] {
        const h = this.host;
        const out: Point[] = [];
        const leader = this.attendant(live);
        const entry = leader ? h.find(leader) : null;
        const body = entry ? h.body(entry) : null;
        if (body && Math.hypot(body.x - nest.x, body.z - nest.z) < 30) out.push({x: body.x, z: body.z});
        if (live.water === undefined) {
            const goes = LAND_LAYER.test(plan ?? "") && plan !== "mammal" ? true : plan === "bird" && entry ? Boolean(h.swims?.(entry)) : false;
            const wet = goes && !nest.water ? h.wet?.(nest.x, nest.z) ?? null : null;
            live.water = wet && Math.hypot(wet.x - nest.x, wet.z - nest.z) < 40 ? wet : null;
        }
        if (live.water) out.push(live.water);
        return out;
    }

    private mealOf(live: Live, act: LossAct): MealAct {
        const brood = live.brood;
        const hunter = act.loss.hunter!;
        const blank = {arrived_at: null, generation: null, activity: null, sociality: null, status: null};
        const predator: ArkEventAnimal = {...blank, id: hunter.id, species_profile_id: hunter.species_profile_id, name: hunter.name, model_slug: hunter.model_slug, zone: brood.zone as ArkZone, origin: null, slot: null, slot_rank: null, island: brood.island};
        const prey = {...blank, id: act.prey!, species_profile_id: brood.species_profile_id, name: brood.name, model_slug: brood.model_slug, zone: brood.zone as ArkZone, origin: "born" as const, generation: 1, slot: brood.nest?.slot ?? null, slot_rank: (brood.nest?.slot_rank ?? 0) + 1, island: brood.island, born_ark_day: brood.stage_ark_day} as ArkEventAnimal;
        return {kind: "meal", at: act.loss.at, predator, prey, phrase: null, extinct: false, ...(act.loss.encounter ? {encounter: act.loss.encounter} : {})};
    }

    private drawEggs(live: Live, look: NonNullable<ReturnType<typeof broodEggLook>>, epoch: number, sink: BroodSink): void {
        const brood = live.brood;
        const nest = live.place!;
        const size = live.size;
        const failed = live.ended;
        const since = live.endedAt !== null ? epoch - live.endedAt : 0;
        // An ended clutch: its nest stands empty, then fades; spawn with nothing under it is simply gone.
        if (failed && (since > NEST_EMPTY_SECONDS + NEST_FADE || !look.nest)) return;
        const alpha = failed ? 1 - clamp((since - NEST_EMPTY_SECONDS) / NEST_FADE, 0, 1) : 1;
        // (A clump of spawn floats at the top, its upper beads breaking the surface; a string lies just under it in the weed;
        // a patch lies on the bed.)
        const y = nest.water && look.egg === "spawn" ? (look.layout === "patch" ? nest.y + 0.01 : Math.max(nest.top - size * (look.layout === "clump" ? 0.125 : 0.07), nest.y + 0.01)) : nest.y;
        // (The props' own nest is drawn there already: the eggs go in it.)
        if (look.nest && !live.propsNest) sink.nest(look.nest, nest.x, y, nest.z, size, alpha);
        if (failed) return;
        const hatch = live.hatchAt !== null ? epoch - live.hatchAt : -1;
        const of = Math.max(brood.start, 1);
        const left = Math.max(Math.min(this.shown(live, epoch, "egg"), of) - this.going(live, epoch, "egg"), 0);
        const all = broodDrawn(of, of, look.cap);
        const n = Math.min(broodDrawn(Math.ceil(left), of, look.cap), all);
        if (look.egg === "sac") {
            if (n > 0) sink.egg("sac", nest.x, y + size * 0.18, nest.z, size * 0.36, 0);
            return;
        }
        const seed = unit(brood.id);
        if (!live.spots || live.spots.all !== all || live.spots.layout !== look.layout) {
            const at = new Float32Array(all * 3);
            for (let k = 0; k < all; k++) {
                const p = eggSpot(look.layout, k, all, seed);
                at[k * 3] = p.x;
                at[k * 3 + 1] = p.y;
                at[k * 3 + 2] = p.z;
            }
            live.spots = {all, layout: look.layout, at};
        }
        const spots = live.spots.at;
        const bead = look.egg === "spawn" ? size * (look.layout === "string" ? 0.07 : 0.085) : size * clamp(0.62 / Math.sqrt(Math.max(all, 1)), 0.1, 0.2);
        for (let k = 0; k < n; k++) {
            const px = spots[k * 3];
            const py = spots[k * 3 + 1];
            const pz = spots[k * 3 + 2];
            // Coming one by one as she lays; rocking, then split and gone, as they hatch.
            let s = 1;
            let roll = 0;
            if (live.layAt > -Infinity) {
                const own = (epoch - live.layAt - (k / Math.max(n, 1)) * LAY_SECONDS) / 0.3;
                s = own <= 0 ? 0 : own >= 1 ? 1 : 1 + 0.25 * Math.sin(own * Math.PI);
            }
            if (hatch >= 0) {
                roll = hatch < HATCH_ROCK ? Math.sin(hatch * 22 + k) * 0.35 * (hatch / HATCH_ROCK) : 0;
                if (hatch >= HATCH_ROCK) s *= 1 - clamp((hatch - HATCH_ROCK) / (HATCH_GONE - HATCH_ROCK), 0, 1);
            }
            if (s <= 0.001) continue;
            sink.egg(look.egg, nest.x + px * size, y + bead * 0.45 + py * size + (look.nest === "nest" ? size * 0.06 : 0), nest.z + pz * size, bead * s, roll, brood.model_slug);
        }
    }

    private drawSpecks(live: Live, plan: string | null, drawn: number, rest: number, hatch: number, epoch: number, sink: BroodSink, apartAt?: BroodPlace): void {
        const h = this.host;
        const brood = live.brood;
        if (!apartAt && broodNestlings(brood, plan)) return this.drawNestlings(live, drawn, rest, hatch, epoch, sink);
        // (`apartAt`: a take's place away from the brood: its members huddled there, on dry ground.)
        const nest = apartAt ?? live.place!;
        const water = !apartAt && (nest.water || WATER_PLAN.test(plan ?? ""));
        const look = broodSpeck(plan, nest.water || WATER_PLAN.test(plan ?? ""));
        // (A member's drawn length: a newborn's share of the adult's, as the young's own scale has it, with a floor so it is seen.)
        // (Where its kind's young are drawn with models too, a speck is as long as they are drawn: one brood, one size.)
        const standIn = live.models > 0 ? h.find(arkBroodMemberId(brood.id, 0)) : null;
        const modelled = standIn ? h.body(standIn).length : 0;
        const length = modelled > 0 ? modelled : Math.max(live.adult * (look === "tadpole" || look === "grub" || look === "scaly" ? 0.22 : 0.3), Math.min(0.025, live.adult * 0.45));
        const leader = !apartAt && (brood.care === "follow" || brood.care === "carry" || brood.care === "guard") ? this.attendant(live) : null;
        const carerEntry = leader ? h.find(leader) : null;
        const anchor = carerEntry ? h.body(carerEntry) : null;
        const pop = hatch < HATCH_GONE + 1 ? ease((hatch - HATCH_ROCK) / 1.2) : 1;
        if (pop <= 0) return;
        const seed = unit(brood.id);
        if (!live.rand || live.rand.length < drawn * 2) {
            const made = new Float32Array(Math.max(drawn, 16) * 2);
            for (let k = 0; k < made.length / 2; k++) {
                made[k * 2] = unit(`${brood.id}:${k}`);
                made[k * 2 + 1] = unit(`${brood.id}:${k}:b`);
            }
            live.rand = made;
        }
        const rand = live.rand;
        if (!live.specksGround || live.specksGround.length < drawn * 4) live.specksGround = new Float64Array(Math.max(drawn, 16) * 4).fill(Number.NaN);
        const known = live.specksGround;
        const near2 = (length * 0.1) ** 2;
        // (The ground and the water's top under speck k at (x, z): its last answer while it is still within a tenth of its
        // length of where that was asked; the water's top only for a school.)
        const groundOf = (k: number, x: number, z: number, wet: boolean): number => {
            const at = k * 4;
            if (!((x - known[at]) ** 2 + (z - known[at + 1]) ** 2 <= near2) || (wet && Number.isNaN(known[at + 3]))) {
                known[at] = x;
                known[at + 1] = z;
                known[at + 2] = h.ground(x, z);
                known[at + 3] = wet ? h.waterTop(x, z) : Number.NaN;
            }
            return known[at + 2];
        };
        for (let k = 0; k < drawn; k++) {
            // (The last one fades as a part-count goes.)
            const fade = k === drawn - 1 ? clamp(rest - (drawn - 1), 0.05, 1) : 1;
            const a = rand[k * 2];
            const b = rand[k * 2 + 1];
            let x: number;
            let z: number;
            let y: number;
            let yaw: number;
            if (water) {
                // A school: round a slow-moving middle over the nest, each on its own loop, all heading one way.
                const turn = epoch * 0.18 + seed * 6.283;
                const cx = nest.x + Math.cos(turn) * live.size * 1.4;
                const cz = nest.z + Math.sin(turn) * live.size * 1.4;
                const r = length * (1.2 + 2.6 * Math.sqrt((k + 0.5) / Math.max(drawn, 1)));
                const phase = a * 6.283 + epoch * (0.5 + b * 0.5);
                x = cx + Math.cos(phase) * r;
                z = cz + Math.sin(phase) * r * 0.7;
                const bed = groundOf(k, x, z, true);
                const top = known[k * 4 + 3];
                y = Math.min(Math.max(bed + length * (0.6 + b * 2.5), bed + 0.01), Math.max(top - length * 0.8, bed + 0.01));
                yaw = turn + Math.PI / 2 + Math.sin(phase) * 0.5;
            } else if (anchor) {
                // A trail behind the carer: rows of three, each wobbling in its place.
                const row = 1 + Math.floor(k / 3);
                const col = (k % 3) - 1;
                const back = anchor.length * 0.55 + row * length * 1.5;
                const side = col * length * 1.1 + Math.sin(epoch * 1.3 + a * 6.283) * length * 0.25;
                x = anchor.x - Math.sin(anchor.yaw) * back + Math.cos(anchor.yaw) * side;
                z = anchor.z - Math.cos(anchor.yaw) * back - Math.sin(anchor.yaw) * side;
                y = groundOf(k, x, z, false);
                yaw = anchor.yaw + Math.sin(epoch * 0.9 + b * 6.283) * 0.3;
            } else {
                // A cluster at the nest, each shifting a little.
                const angle = k * 2.39996 + seed * 6.283;
                const r = (live.size * 0.35 + length * 0.9 * Math.sqrt(drawn)) * Math.sqrt((k + 0.5) / Math.max(drawn, 1));
                x = nest.x + Math.cos(angle) * r + Math.sin(epoch * 0.6 + a * 6.283) * length * 0.2;
                z = nest.z + Math.sin(angle) * r + Math.cos(epoch * 0.5 + b * 6.283) * length * 0.2;
                if (live.nestGround?.at !== nest) live.nestGround = {at: nest, y: h.ground(nest.x, nest.z)};
                y = Math.abs(nest.y - live.nestGround.y) > 0.05 ? nest.y : groundOf(k, x, z, false);
                yaw = angle + Math.sin(epoch * 0.4 + a * 9) * 0.8;
            }
            sink.speck(look, brood.model_slug, x, y, z, yaw, length, pop * fade);
        }
    }

    /** Development (the broods harness): each brood as it is drawn now. */
    debug(epoch = this.now): Array<{id: string; stage: string; unlaid: boolean; ended: boolean; count: number; eggs: number; young: number; models: number; place: BroodPlace | null; size: number; sitter: string | null; acts: Array<{id: string; kind: string; stage: string; t0: number; effectAt: number; acted: boolean; over: boolean; prey: string | null}>}> {
        return Array.from(this.broods.values()).map((live) => ({
            id: live.brood.id,
            stage: live.brood.stage,
            unlaid: this.unlaid(live, epoch),
            ended: live.ended,
            count: live.brood.count,
            eggs: Math.max(this.shown(live, epoch, "egg") - this.going(live, epoch, "egg"), 0),
            young: live.brood.stage === "young" ? Math.max(this.shown(live, epoch, "young") - this.going(live, epoch, "young"), 0) : 0,
            models: live.models,
            place: live.place,
            size: live.size,
            sitter: live.sitter?.id ?? null,
            acts: Array.from(live.acts.values()).map((a) => ({id: a.loss.id, kind: a.kind, stage: a.stage, t0: a.t0, effectAt: a.effectAt, acted: Boolean(a.acted || a.sent), over: Boolean(a.over), prey: a.prey ?? null}))
        }));
    }
}
