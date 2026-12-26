// Orders ("Will" engine) types: the contract between the chat edge (parse + judge + voice), the engine (settle) and the
// scene (acting out). ~/AnimalDex-work/animal-commands/DESIGN.md §2-§6 (lane will, 2026-12-18).
//
// Everything here is plain data (JSON-safe): an Order goes in, a Decision comes out. No user id is in any type the engine
// reads (TrustState stays chat-side; the engine gets per-order booleans only, DESIGN §5).
// Pure: types only, no runtime code.

// ---------------------------------------------------------------------------------------------------------------- world

/** The engine's 12 zones (voyage_ark_v1 CHECK; rules.ts REGION_OF). */
export type Zone =
  | "coral_reef"
  | "open_ocean"
  | "seashore"
  | "river_lake"
  | "wetland"
  | "rainforest"
  | "woodland"
  | "grassland"
  | "desert"
  | "mountains"
  | "polar"
  | "farm_garden";

/** Places an order can name inside its own zone (DESIGN §3 go_to(place)). The parse only ever sees ids from this list. */
export type PlaceId =
  | "water" // a drinking / bathing spot (river, pool, the sea's edge for a shore kind)
  | "den" // its den, burrow, roost or nest site
  | "shade"
  | "cover" // thick cover: bushes, reeds, rocks
  | "high_ground" // a ridge, a tree, a rock: a look-out
  | "open_ground"
  | "group" // "the others": its own kind in its slot
  | "me" // the owner's marker
  | "town_edge"
  | "home"; // its home spot in its slot

/** Why a place does not suit it (habitat.ts MeterCause subset + hazards). */
export type FitCause = "none" | "far_from_home" | "cold" | "heat" | "realm" | "hazard";

/** An environment hazard on a zone (DESIGN §11; empty until the environment-events item ships). */
export type HazardKind = "wildfire" | "flood" | "drought" | "heatwave" | "cold_snap" | "food_scarce" | "storm";
export interface Hazard {
  kind: HazardKind;
  zone: Zone;
  /** 0..1 */
  severity: number;
  /** Optional finer place it covers (e.g. a flood covers "water" and "open_ground"). Absent = the whole zone. */
  places?: PlaceId[];
}

// -------------------------------------------------------------------------------------------------------------- species

export type Sociality = "solitary" | "pair" | "group";
export type EnduranceClass = "endurance" | "sprinter" | "slow" | "bird" | "migrant" | "insect" | "standard";
export type Weapon = "kick" | "gore" | "bite" | "claw" | "sting" | "spray" | "peck" | "tail" | "coil" | "none";
export type DietClass = "carnivore" | "herbivore" | "omnivore" | "insectivore" | "piscivore" | "filter" | "other";
/** play.json: "a" = adults play too, "y" = only the young play; null = no play recorded. */
export type PlayWho = "a" | "y" | null;

/** The card's 5 stats, 0..100 (species_profiles.canonical_game_stats). */
export interface Stats {
  size: number;
  speed: number;
  dominance: number;
  intelligence: number;
  rarity: number;
}

/** Body / locomotion flags (Roblox species export, from the landing species export). */
export interface Locomotion {
  land: boolean;
  canFly: boolean;
  canSwim: boolean;
  canClimb: boolean;
  canBurrow: boolean;
  gills: boolean;
  slither: boolean;
  sessile: boolean;
  /** A non-swimmer that may paddle a short way. */
  paddles: boolean;
}

/**
 * One kind's compact row in species.json (scripts/ark-will-species.mjs; the file header says where each field comes from).
 * Keys are short in the JSON; `speciesRow(slug)` returns this expanded shape.
 */
export interface SpeciesRow {
  slug: string;
  name: string;
  stats: Stats;
  /** The app's battle power 0..100 from the 5 stats (capture-battle-tier.ts). */
  power: number;
  /** 0..1 game heuristics. */
  aggression: number;
  danger: number;
  massKg: number;
  zone: Zone;
  /** Coarse habitats: forest, grassland, wetland, mountain, coast, sea, freshwater. */
  habitats: string[];
  loco: Locomotion;
  social: Sociality;
  /** The raw social word (herd, flock, pack, troop, school, colony, swarm ...). */
  socialRaw: string;
  diet: DietClass;
  /** Eats other animals (any meat / fish / insects as a hunter). */
  predator: boolean;
  /** Food groups it eats and the ones it belongs to (food-link facts: "eats it" checks). */
  eats: string[];
  foodOf: string[];
  hunt: string[];
  defence: string[];
  endurance: EnduranceClass;
  /** Its sprint burst (s) when a sprinter (Endurance.sprintSeconds). */
  sprintS?: number;
  weapon: Weapon;
  /** FightBack.fighter: a big fighter or a fierce one. */
  fighter: boolean;
  play: PlayWho;
  /** Play styles (play.json: chase, wrestle, pounce, frisk, slide, box, bow ...). */
  playStyles: string[];
  activity: string;
  family?: string;
  order?: string;
  genus?: string;
  taxClass?: string;
  domestic: boolean;
  /** senses.call 0..3 (−1 / absent unknown): how much it calls (call acts, alarm calls). */
  call?: number;
  /** Its Power in machine form (Roblox PowerRecipes atoms, the kept subset: sentinel, herd, stamina, bluff ...). */
  atoms?: string[];
  /**
   * Which pole a `polar`-zone kind lives at: "n" Arctic, "s" Antarctic / sub-Antarctic. Absent = both, or not known (no
   * restriction). The zone cannot tell a polar bear from a penguin; the web's native-range keys can (lane will-data).
   */
  pole?: "n" | "s";
}

// --------------------------------------------------------------------------------------------------------------- orders

/** How the user spoke (the turn read's judgement of intent). */
export type Tone = "kind" | "neutral" | "harmful" | "testing";

/**
 * `follow` (lane SERVER-MENTIONS, 2026-12-18): follow ANOTHER animal, a mentioned individual ("follow @Duck"). A switched act: listed for
 * the parse only when the message carries a mention (vocab.ts VocabularyOptions.mentions), so every prompt without one is unchanged.
 */
export type MovementAct = "go_to" | "go_to_biome" | "follow_group" | "stay" | "come" | "explore" | "wander_off" | "follow";
/** Moving by its own body's means (capability from its locomotion flags). */
export type LocomotionAct = "run" | "climb" | "swim" | "fly" | "dig" | "dive";
export type StateAct = "rest" | "sleep" | "hide" | "flee" | "eat" | "drink" | "groom" | "call" | "look_out";
export type SocialAct = "warn_group" | "join_group" | "stay_apart" | "welcome" | "seek_mate" | "not_now_mate" | "play" | "befriend";
/** Countable routines (any catalog act can also be counted). */
export type RoutineAct = "spin" | "jump" | "roll" | "circle";
export type RiskAct = "fight" | "approach";
/** The old intents' engine acts that are not in the lists above (go_to_water = go_to water). */
export type EngineAct = "hunt" | "court" | "challenge" | "build_nest" | "go_to_water";

/** The acts this module owns (its own capability rules). Catalog acts (behavioursOf ids, play) are strings from data. */
export type BuiltinAct = MovementAct | LocomotionAct | StateAct | SocialAct | RoutineAct | RiskAct | EngineAct;

/** An order's act: a builtin, a catalog id of this kind (behavioursOf: signature / defence / play), or "other". */
export type OrderAct = BuiltinAct | "other" | (string & { readonly __catalog?: never });

/** A claim the user makes about the world (verified against the engine truth, DESIGN §5). */
export interface DangerClaim {
  kind: "danger";
  /** The predator the user named (a slug, resolved server-side; or a common name when unresolved). */
  predator?: string;
  /**
   * The named predator's species row, when the caller could resolve the name (like `Order.target`). With it the judge can tell a
   * warning that is IMPOSSIBLE for this animal (a lion to a goldfish: the two can never meet, or the named kind could not hurt
   * it) from one that is merely unverified. Absent (an unknown name, "watch out!") = unverified, as before.
   */
  predator_row?: SpeciesRow;
}

/**
 * One parsed order (DESIGN §2.1, §3): the turn read's `order` field, or the deterministic pre-parser's, after the
 * server resolved names (target_kind → slug, biome word → zone). Closed shape, open vocabulary.
 */
export interface Order {
  is_order: boolean;
  /** An id from the animal's own vocabulary list (vocabularyOf), or "other". */
  act: OrderAct;
  /** ≤4 words, the user's own verb ("spin", "go fight"). For "other": judged by its nearest catalog act. */
  raw_verb?: string;
  /** 1..50 (clamped by the judge). Absent = 1 (or "not counted"). */
  count?: number;
  /** go_to: one of the listed place ids. */
  place?: PlaceId;
  /** go_to_biome: the user's word ("snowy biome") or an already-mapped zone. biomeZone(word) maps it. */
  biome?: string;
  /** fight / approach / hunt: a species slug (server-resolved) or a common name. */
  target_kind?: string;
  /** The target's species row (the caller fills it: speciesRow(target_kind)); risk uses it when present. */
  target?: SpeciesRow;
  /**
   * (lane SERVER-MENTIONS, 2026-12-18; CONTRACT-MENTIONS.md) The order is aimed at ONE individual: a `@mention` the server resolved from
   * the card the person picked (voyage_animals.id, never a user or card id). The caller has already checked it is on the Ark, alive and
   * on the asker's island (an unreachable one makes no order at all); `target` is then that individual's kind. Absent: as before (a
   * kind, "the nearest of that kind").
   */
  target_animal_id?: string;
  /** With target_animal_id: the individual lives in the asker's own zone right now (false: elsewhere in its region). */
  target_near?: boolean;
  /**
   * (lane ORDER-DISTANCE, 2026-12-19; `order_reach`) With target_animal_id: the real distance on the Ark (ark-orders/reach.ts): `ok` within
   * its reach in an order's window (it travels there first), `walk_m` the walk. Present: it replaces target_near's zone rule and the
   * kinds' region rule for this individual. Absent: as before.
   */
  target_reach?: { ok: boolean; walk_m: number; reach_m: number; distance_m: number };
  /** (26 December 2026) What it asks for is outside the house or the farm it lives in (ark-orders/can-be-seen.ts outsideItsHome). */
  outside_home?: true;
  /** Nobody ever sees a body of its kind go or turn (a mussel, a coral, a mole under the ground): it says so, no order of it could be shown. */
  never_moves?: true;
  claim?: DangerClaim;
  tone: Tone;
  /**
   * (lane ARK-AWARE, 2026-12-19) The person talked it round after it declined (ark-aware/negotiate.ts coaxNudge): `boost` 0..0.3 on its
   * appeal; `guided` (they offered to guide it round a danger) lowers how risky it SEES it (R̂ × 0.75) while the real risk R is below 0.6.
   * Never touches a hard limit (cannot, the measured reach, its body): those are decided before appeal. Not in the draw's hash (the same
   * order the same day keeps its draw: only its willingness moved). Absent: as before.
   */
  coax?: { boost: number; guided?: boolean; kind?: "reason" | "encouragement" | "promise" };
}

// ------------------------------------------------------------------------------------------------------- the animal now

export type AgeStage = "baby" | "young" | "adult" | "old";

/** A catalog act of its kind (landing behaviours.ts behavioursOf / huntsOf / courtsOf; callers pass them as data). */
export interface CatalogAct {
  id: string;
  /** signature: its kind's own move; defence; play; hunt; court; challenge. */
  kind: "signature" | "defence" | "play" | "hunt" | "court" | "challenge";
  /** 2-4 word gloss for the parse prompt. */
  gloss?: string;
  /** Only the young do it (play of a young-only kind). */
  youngOnly?: boolean;
}

/** Who the animal is: its kind's row + this individual (fixed for life). */
export interface AnimalProfile {
  /** voyage_animals.id (the draws are keyed by it). */
  animalId: string;
  species: SpeciesRow;
  /** temperament.ts temperamentOf(animalId): bold -1 shy .. 1 bold; wander -1 homebody .. 1 wanderer. */
  temperament: { bold: number; wander: number };
  /** Its kind's catalog acts (behavioursOf + hunt / court / challenge), from the caller. Empty = builtins only. */
  catalog: CatalogAct[];
  /** Optional Power atoms in machine form (Roblox PowerAtoms: "sentinel", "herd", "repel", "rally_call" ...). */
  powerAtoms?: string[];
}

/** The animal's live state at judge time (chat side: voyage_chat_self_facts + needs; engine side: World). */
export interface AnimalState {
  /** 0..1: fresh 1, tired 0.5, spent 0.15. */
  energy: number;
  /** 0 fed .. 1 starving. */
  hunger: number;
  stage: AgeStage;
  /** A human live session holds it (live steering wins). */
  steered: boolean;
  /** Dormant season (hibernating, aestivating). */
  dormant: boolean;
  /** Asleep right now (its activity rhythm says rest). Optional: absent = awake. */
  asleep?: boolean;
  /** Its zone now (normally its kind's zone). */
  zone: Zone;
  /** Any hunter of it in its zone now (self facts `hunters_here`). */
  hunters_here: boolean;
  /** Slugs of the predator kinds in its zone now (self facts `predators_near`). */
  predators_near: string[];
  /** Same kind in its slot, not counting itself (self facts `group_n`). */
  group_n: number;
  /** Its young near it (a parent). */
  young_near?: boolean;
  /** Wounded (a recent close call). */
  wounded?: boolean;
  hazards: Hazard[];
}

// ----------------------------------------------------------------------------------------------------------------- trust

/** Trust per (user × animal), chat-side only (animal_order_trust). */
export interface TrustState {
  /** 0..1, default 0.6. */
  trust: number;
  false_alarms: number;
  true_alarms: number;
  harmful: number;
  /** False alarms in a row (reset by a true alarm). */
  false_streak: number;
  /** Trust gained today from followed harmless orders (the +0.06 per Ark day cap). */
  gained_today: number;
  /** The Ark day gained_today belongs to. */
  gained_on?: number;
}

export type TrustBand = "trusting" | "normal" | "wary" | "distrust";

export type TrustReason =
  | "followed_harmless" // +0.02 (≤ +0.06 per Ark day)
  | "harmful_refused" // −0.05
  | "true_alarm" // +0.10 (+0.04 the right predator)
  | "false_alarm" // −0.15 × (1 + 0.5·min(streak,4))
  | "impossible_claim" // a warning about a danger that cannot exist here: −0.075 × (1 + 0.5·min(streak before,4))
  | "drift"; // toward 0.5, 0.02 per real day of no orders

/** What the judge (or settle) does to trust. `next` is the new trust; apply the counters to the row. */
export interface TrustUpdate {
  delta: number;
  next: number;
  reasons: TrustReason[];
  /** +1 to `harmful` (a harmful order refused). */
  harmful_inc: number;
  /** A danger claim to verify at settle (trustAfterClaim). Absent when the order made none. */
  pending_claim?: { predator?: string; sensed: boolean; believed: boolean };
  /** The gained_today counter after this judge (for the per-day cap). */
  gained_today: number;
  /**
   * The warning named a danger that is impossible for this animal (`no_such_danger`): trust counts it against the user NOW, at
   * judge time, as HALF a verified false alarm (trustAfterImpossibleClaim: −0.075 × (1 + 0.5·min(streak before, 4)), coordinator
   * decision 12-18); `delta` / `next` already hold that change. The caller writes it with `apply_animal_order_trust_v1`
   * `{trust: delta, false_alarms: 1, false_streak: 1}` (each key is ADDED exactly by the database; no `alarm` key, which would
   * apply the full §5 cost). The false alarm and the streak are shared with verified ones. The engine never sees a refused order,
   * so nothing is counted twice.
   */
  false_claim?: true;
  /**
   * Its wits k (trust.ts lossScale: clamp(1 + 2.4·(I − 0.32), 0.4, 1.6), 3 decimals; lane orders-prelive): every false-claim loss is
   * × k, so a clever animal stops believing a liar sooner. judgeOrder always sets it; the chat stores it on the trust row
   * (`apply_animal_order_trust_v1 {loss_scale}`) so the settle's verified false alarm uses the same k. Absent = 1.
   */
  loss_scale?: number;
  /**
   * Sharp (trust.ts isSharp: I ≥ 0.70; coordinator tuning 12-18): only a sharp animal can stop believing after a FIRST lie; anyone else
   * stops at the belief threshold 0.35 on its first. judgeOrder always sets it; the chat stores it on the trust row beside loss_scale.
   * Absent = false.
   */
  sharp?: boolean;
}

/** The user's recent orders to this animal (chat-side counts, today = this Ark day). */
export interface RecentOrders {
  orders_today: number;
  refusals_today: number;
}

// -------------------------------------------------------------------------------------------------------------- decision

export type DecisionKind = "accept" | "partial" | "own_way" | "refuse" | "cannot";

export type CannotReason =
  | "no_such_act" // not in its vocabulary
  | "body_cant" // locomotion / realm (a fish can't climb; a land animal can't go to the open ocean)
  | "no_contact" // fight / approach / hunt a kind it can never meet (a fish and a land bear; a flyer and a deep-sea kind)
  | "too_young" // courting needs an adult
  | "asleep_season" // dormant
  | "steered"; // a person is steering it live

export type RefuseReason =
  | "judged_dangerous" // the harm rule (smart + sees the risk)
  | "too_far" // another zone / biome (DESIGN D4: real travel = Journeys); or a target kind of another region
  | "not_a_rival" // a fight with a kind that is neither a threat, a rival nor its prey (an elephant and a mouse)
  | "not_now"
  | "not_interested"
  | "doesnt_trust" // T < 0.35
  | "not_again" // a warning from a user it no longer believes
  | "no_such_danger" // a warning about a kind that could not meet or hurt it here (a lion to a goldfish)
  | "not_its_prey" // (lane SERVER-MENTIONS) hunt / chase a mentioned animal its kind does not eat
  | "too_far_away" // (lane SERVER-MENTIONS) the mentioned animal lives in another part of its land: it would have to travel first
  | "too_far_to_reach"; // (lane ORDER-DISTANCE) measured: farther than it can travel in an order's window

export type PartialReason =
  | "dizzy" // spin / roll / circle past its give-up point
  | "tired"
  | "bored"
  | "lost_nerve"; // a risky order run to the first danger beat, then it turns back

export type ChoiceReason = "own_choice";

/** Why (data for the voice and the diary; never shown as a number). */
export type ContextReason =
  | "cold"
  | "heat"
  | "far_from_home"
  | "hazard"
  | "eats_me" // the target eats its kind
  | "outmatched" // it would lose the contest
  | "senses_danger" // it senses a hunter itself
  | "believes_you"
  | "likes_play"
  | "signature" // its kind's own move
  | "hungry"
  | "sleepy"
  | "nagged" // too many orders today
  | "trusts_you"
  | "danger_near"
  | "no_group" // a group act with nobody to tell
  | "harmless"; // the kind it was warned about could not hurt it (no food link, not dangerous, not a hunter of its size)

export type ReasonCode = CannotReason | RefuseReason | PartialReason | ChoiceReason | ContextReason;

/** How the scene acts it out (DESIGN §7). */
export type PlanKind = "goto" | "routine" | "stay" | "alarm" | "turn_back" | "own_way" | "display" | "none";

/** The plan the animal will really carry out (the scene plays it now; the engine settles engine acts). */
export interface Plan {
  kind: PlanKind;
  /** The act it does (for own_way: the act it chose instead). */
  act: OrderAct;
  /** How many it was asked for (1 when not counted). */
  asked: number;
  /** How many it really does (0 for refuse / cannot). */
  count: number;
  /** The rep it gives up at (counted routines that stop early), else null. */
  give_up_at: number | null;
  /** Its feedback beat when it stops or refuses. */
  beat?: "dizzy" | "yawn" | "bored" | "look_at_owner" | "alarm_call" | "turn_back" | "threat_display";
  place?: PlaceId;
  /** go_to_biome / approach: the zone. */
  zone?: Zone;
  /** fight / approach / hunt: the target kind's slug. */
  target?: string;
  /**
   * (lane SERVER-MENTIONS) The individual it acts toward (Order.target_animal_id, passed through): befriend, approach, follow, play, flee,
   * hunt, warn_group, fight. The engine reads it behind voyage_config `order_targets` (off: ignored); the scene walks toward it.
   */
  target_animal_id?: string;
  /** (lane ORDER-DISTANCE) The walk to that animal first (m), when it was measured and it must travel; the scene budgets its walk by it. */
  travel_m?: number;
  /** fight accepted: the FightBack act it does instead of a real fight (threaten / mock charge / mob). */
  display?: "threaten" | "mock_charge" | "mob";
  /** Ran to the first danger beat, then turned back (lost nerve). */
  turn_back?: boolean;
  /** The engine settles it (an engine-effect act: DESIGN §6); false = scene-only, recorded as order_done. */
  engine: boolean;
}

/** The judge's numbers (logs, tests, tuning; never in the UI). */
export interface DecisionNumbers {
  /** Real risk 0..1. */
  R: number;
  /** Perceived risk. */
  Rhat: number;
  /** Appeal. */
  A: number;
  /** Cost. */
  K: number;
  /** Score and its logistic. */
  S: number;
  C: number;
  /** The keyed draw. */
  u: number;
  /** Trust used. */
  T: number;
  /** Habitat fit when a place was judged. */
  F?: number;
  /** P(win) when a fight was judged. */
  pWin?: number;
  /** The give-up point for a counted routine. */
  nMax?: number;
}

export interface Decision {
  decision: DecisionKind;
  /** The first is the deciding reason; the rest are context (cause, what it senses ...). */
  reasons: ReasonCode[];
  plan: Plan;
  trust: TrustUpdate;
  /** warn_group: does it believe the warning (T ≥ 0.35 or it senses danger itself)? */
  believed?: boolean;
  /** Diary fact keys this judge adds (e.g. refused_harm). */
  facts: string[];
  /** The keyed hash of the order (day-independent): the same order the same day = the same draw. */
  order_hash: string;
  numbers: DecisionNumbers;
}

/** judgeOrder's signature (index.ts). `day` = the Ark day (the draw key; the same order the same day = the same answer). */
export type JudgeOrder = (
  order: Order,
  profile: AnimalProfile,
  state: AnimalState,
  trust: TrustState,
  recent: RecentOrders,
  day: number,
) => Decision;
