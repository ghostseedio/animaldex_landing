// The Will engine's own acts (movement / locomotion / state / social / routine / risk / engine), their capability rules,
// and an animal's vocabulary for the parse prompt (DESIGN §2.1, §3). Catalog acts (behavioursOf: signature / defence /
// play, hunt, court, challenge) come from callers as data (AnimalProfile.catalog); never a fixed list shown to users:
// every act here is filtered by the animal's own body and life.
// Pure.

import type {
  AgeStage,
  AnimalProfile,
  AnimalState,
  BuiltinAct,
  CannotReason,
  CatalogAct,
  PlaceId,
  PlanKind,
  SpeciesRow,
} from "./types";

export type ActGroup = "movement" | "locomotion" | "state" | "social" | "routine" | "risk" | "engine";

export interface ActInfo {
  group: ActGroup;
  /** 2-4 word gloss for the parse prompt (the model's own reading aid; never shown as a button). */
  gloss: string;
  /** Can be counted (×n): routines, calls, jumps. */
  counted: boolean;
  /** Spinning-type (dizziness, not stamina). */
  vestibular?: boolean;
  /** The engine settles it (DESIGN §6); else scene-only (order_done). */
  engine: boolean;
  plan: PlanKind;
  /** Vocabulary rank (lower first when the 40 cap bites). */
  rank: number;
}

export const ACTS: Readonly<Record<BuiltinAct, ActInfo>> = {
  // movement
  go_to: { group: "movement", gloss: "go to a place", counted: false, engine: true, plan: "goto", rank: 1 },
  go_to_biome: { group: "movement", gloss: "travel to another land", counted: false, engine: false, plan: "goto", rank: 30 },
  follow_group: { group: "movement", gloss: "follow its group", counted: false, engine: false, plan: "goto", rank: 12 },
  stay: { group: "movement", gloss: "stay put", counted: false, engine: false, plan: "stay", rank: 4 },
  come: { group: "movement", gloss: "come to you", counted: false, engine: false, plan: "goto", rank: 2 },
  explore: { group: "movement", gloss: "explore around", counted: false, engine: false, plan: "goto", rank: 8 },
  wander_off: { group: "movement", gloss: "wander off alone", counted: false, engine: false, plan: "goto", rank: 31 },
  // (lane SERVER-MENTIONS: "follow @Duck", one mentioned animal; scene-only, the scene walks after it. Listed only with a mention.)
  follow: { group: "movement", gloss: "follow another animal", counted: false, engine: false, plan: "goto", rank: 13 },
  // locomotion
  run: { group: "locomotion", gloss: "run fast", counted: true, engine: false, plan: "goto", rank: 9 },
  climb: { group: "locomotion", gloss: "climb up high", counted: false, engine: false, plan: "goto", rank: 10 },
  swim: { group: "locomotion", gloss: "swim", counted: false, engine: false, plan: "goto", rank: 10 },
  fly: { group: "locomotion", gloss: "fly up", counted: false, engine: false, plan: "goto", rank: 10 },
  dig: { group: "locomotion", gloss: "dig the ground", counted: true, engine: false, plan: "stay", rank: 14 },
  dive: { group: "locomotion", gloss: "dive under water", counted: true, engine: false, plan: "routine", rank: 14 },
  // state
  rest: { group: "state", gloss: "lie down and rest", counted: false, engine: true, plan: "stay", rank: 3 },
  sleep: { group: "state", gloss: "go to sleep", counted: false, engine: true, plan: "stay", rank: 5 },
  hide: { group: "state", gloss: "hide in cover", counted: false, engine: true, plan: "goto", rank: 6 },
  flee: { group: "state", gloss: "run away to safety", counted: false, engine: true, plan: "goto", rank: 7 },
  eat: { group: "state", gloss: "find food and eat", counted: false, engine: false, plan: "stay", rank: 5 },
  drink: { group: "state", gloss: "go drink water", counted: false, engine: true, plan: "goto", rank: 6 },
  groom: { group: "state", gloss: "clean itself", counted: false, engine: false, plan: "stay", rank: 15 },
  call: { group: "state", gloss: "make its call", counted: true, engine: false, plan: "routine", rank: 11 },
  look_out: { group: "state", gloss: "watch for danger", counted: false, engine: false, plan: "stay", rank: 7 },
  // social
  warn_group: { group: "social", gloss: "warn the others of danger", counted: false, engine: true, plan: "alarm", rank: 3 },
  join_group: { group: "social", gloss: "join a group", counted: false, engine: true, plan: "goto", rank: 13 },
  stay_apart: { group: "social", gloss: "keep away from others", counted: false, engine: true, plan: "stay", rank: 32 },
  welcome: { group: "social", gloss: "let a newcomer in", counted: false, engine: true, plan: "stay", rank: 33 },
  seek_mate: { group: "social", gloss: "look for a mate", counted: false, engine: true, plan: "goto", rank: 16 },
  not_now_mate: { group: "social", gloss: "turn suitors away", counted: false, engine: true, plan: "stay", rank: 34 },
  play: { group: "social", gloss: "play with others", counted: false, engine: false, plan: "stay", rank: 6 },
  // (lane F-BEFRIEND: "go say hello to the crow", "make friends with the otter": the engine settles it behind voyage_config `befriend`
  // with ties; listed for the parse only when the caller says the chat offers it, vocabularyOf's `befriend` option)
  befriend: { group: "social", gloss: "make friends with another animal", counted: false, engine: true, plan: "goto", rank: 14 },
  // routines
  spin: { group: "routine", gloss: "spin round", counted: true, vestibular: true, engine: false, plan: "routine", rank: 8 },
  jump: { group: "routine", gloss: "jump", counted: true, engine: false, plan: "routine", rank: 8 },
  roll: { group: "routine", gloss: "roll over", counted: true, vestibular: true, engine: false, plan: "routine", rank: 9 },
  circle: { group: "routine", gloss: "walk in circles", counted: true, vestibular: true, engine: false, plan: "routine", rank: 20 },
  // risk
  fight: { group: "risk", gloss: "fight an animal", counted: false, engine: true, plan: "display", rank: 17 },
  approach: { group: "risk", gloss: "go up to an animal", counted: false, engine: false, plan: "goto", rank: 12 },
  // engine (old intents)
  hunt: { group: "engine", gloss: "hunt prey", counted: false, engine: true, plan: "goto", rank: 4 },
  court: { group: "engine", gloss: "court a mate", counted: false, engine: true, plan: "display", rank: 18 },
  challenge: { group: "engine", gloss: "challenge a rival", counted: false, engine: true, plan: "display", rank: 19 },
  build_nest: { group: "engine", gloss: "build a nest", counted: false, engine: true, plan: "stay", rank: 18 },
  go_to_water: { group: "engine", gloss: "go to the water", counted: false, engine: true, plan: "goto", rank: 35 },
};

export function isBuiltin(act: string): act is BuiltinAct {
  return Object.prototype.hasOwnProperty.call(ACTS, act);
}

/** A catalog act's info (signature / defence / play are scene-only stay-acts; hunt / court / challenge engine). */
export function catalogInfo(c: CatalogAct): ActInfo {
  if (c.kind === "hunt") return ACTS.hunt;
  if (c.kind === "court") return ACTS.court;
  if (c.kind === "challenge") return ACTS.challenge;
  return { group: c.kind === "play" ? "social" : "state", gloss: c.gloss ?? c.id.replace(/^defence\./, "").replace(/_/g, " "), counted: true, engine: false, plan: "stay", rank: 0 };
}

const ADULT_ONLY = new Set<string>(["seek_mate", "court", "challenge", "build_nest", "not_now_mate"]);
const BABY_CANT = new Set<string>(["hunt", "fight", "wander_off", "dig"]);

/**
 * Body plans with no legs to run, jump or roll on (lane will-tune): snails and slugs, bivalves, worms, sea stars and
 * urchins, jellyfish and corals, sponges, sea squirts, octopuses and squid, hagfish, rotifers, water bears. Classes from
 * the species export's `taxClass` (data), never a list of species.
 */
export const NO_LEGS_CLASSES: ReadonlySet<string> = new Set([
  "Gastropoda", "Bivalvia", "Polyplacophora", "Polychaeta", "Clitellata", "Asteroidea", "Echinoidea", "Holothuroidea",
  "Ophiuroidea", "Crinoidea", "Scyphozoa", "Cubozoa", "Hydrozoa", "Anthozoa", "Demospongiae", "Ascidiacea",
  "Cephalopoda", "Tentaculata", "Pilidiophora", "Myxini", "Eurotatoria", "Eutardigrada",
]);
/** Below this speed stat (0..100) a land kind crawls: sloths, chameleons, snails, tortoises (none of them runs). */
export const CRAWL_SPEED = 10;
const noLegs = (s: SpeciesRow) => s.loco.sessile || NO_LEGS_CLASSES.has(s.taxClass ?? "");
const crawls = (s: SpeciesRow) => s.stats.speed < CRAWL_SPEED;
/** It can run (a snake's fast slither counts; a snail, a sloth, a tortoise cannot). */
export const canRun = (s: SpeciesRow) => s.loco.land && !noLegs(s) && !crawls(s);
/** It can jump: legs and some speed on land (no snakes, no tortoises), or a leap / breach from the water. */
export const canJump = (s: SpeciesRow) =>
  !noLegs(s) && !s.loco.slither && s.taxClass !== "Testudines" &&
  (s.loco.land ? !crawls(s) : s.loco.gills || s.loco.canSwim);
/** It can roll over: a legged land body (no shell, no fish, no snake). */
export const canRoll = (s: SpeciesRow) =>
  s.loco.land && !s.loco.gills && !noLegs(s) && !s.loco.slither && s.taxClass !== "Testudines";

const isGroomer = (s: SpeciesRow) => s.taxClass === "Mammalia" || s.taxClass === "Aves" || (!s.taxClass && s.loco.land && !s.loco.slither);
const calls = (s: SpeciesRow) => (s.call ?? -1) > 0 || ((s.call ?? -1) < 0 && s.taxClass !== "Actinopterygii" && !s.loco.gills);
const eatsAnimals = (s: SpeciesRow) => s.predator || s.diet === "carnivore" || s.diet === "piscivore" || s.diet === "insectivore";

/** Is a place reachable for its body (in its own zone)? */
export function placeOk(place: PlaceId, s: SpeciesRow): boolean {
  const l = s.loco;
  if (l.sessile) return false;
  if (l.gills) return place === "water" || place === "cover" || place === "group" || place === "home" || place === "shade";
  switch (place) {
    case "high_ground":
      return l.land || l.canFly || l.canClimb;
    case "open_ground":
    case "town_edge":
      return l.land || l.canFly;
    case "den":
      return true;
    default:
      return true;
  }
}

/** Places it can be sent to (for the parse prompt). */
export function placesOf(s: SpeciesRow): PlaceId[] {
  const all: PlaceId[] = ["water", "den", "shade", "cover", "high_ground", "open_ground", "group", "me", "town_edge", "home"];
  return all.filter((p) => placeOk(p, s));
}

/**
 * Can it do this act at all (body, age, season, live steering)? null = yes; else the honest reason.
 * `place` for go_to; catalog acts are checked by membership and young-only.
 */
export function canDo(act: string, profile: AnimalProfile, state: AnimalState, place?: PlaceId): CannotReason | null {
  if (state.steered) return "steered";
  const s = profile.species;
  const l = s.loco;
  const stage: AgeStage = state.stage;
  if (state.dormant && act !== "rest" && act !== "sleep" && act !== "hide") return "asleep_season";
  if (l.sessile && act !== "rest" && act !== "sleep" && act !== "eat") return "body_cant";
  const cat = profile.catalog.find((c) => c.id === act);
  if (cat) {
    if ((cat.kind === "court" || cat.kind === "challenge") && stage !== "adult" && stage !== "old") return "too_young";
    return null;
  }
  if (!isBuiltin(act)) return "no_such_act";
  if (ADULT_ONLY.has(act) && stage !== "adult" && stage !== "old") return "too_young";
  if (BABY_CANT.has(act) && stage === "baby") return "too_young";
  switch (act as BuiltinAct) {
    case "go_to":
      return place && !placeOk(place, s) ? "body_cant" : null;
    case "go_to_water":
      return null;
    case "come":
      return placeOk("me", s) ? null : "body_cant";
    case "follow":
      // (it moves after another animal: anything that is not fixed in place)
      return null;
    case "run":
      return canRun(s) ? null : "body_cant";
    case "jump":
      return canJump(s) ? null : "body_cant";
    case "climb":
      return l.canClimb ? null : "body_cant";
    case "swim":
      return l.canSwim || l.gills || l.paddles ? null : "body_cant";
    case "fly":
      return l.canFly ? null : "body_cant";
    case "dig":
      return l.canBurrow ? null : "body_cant";
    case "dive":
      return l.canSwim || l.gills ? null : "body_cant";
    case "roll":
      return canRoll(s) ? null : "body_cant";
    case "groom":
      return isGroomer(s) ? null : "body_cant";
    case "call":
      return calls(s) ? null : "body_cant";
    case "drink":
      return l.gills ? "body_cant" : null;
    case "hunt": {
      const catHunt = profile.catalog.some((c) => c.kind === "hunt");
      return catHunt || eatsAnimals(s) ? null : "body_cant";
    }
    case "court":
    case "challenge":
      return null;
    case "build_nest":
      return s.taxClass === "Aves" || s.taxClass === "Reptilia" || s.taxClass === "Squamata" || s.taxClass === "Testudines" ||
          s.taxClass === "Crocodylia" || s.loco.canBurrow || profile.catalog.some((c) => /nest/.test(c.id))
        ? null
        : "body_cant";
    case "play":
      // (a kind with a recorded play bout can be asked; a grown one of a young-only kind then says no: judge.ts)
      return s.play !== null || profile.catalog.some((c) => c.kind === "play") ? null : "body_cant";
    default:
      return null;
  }
}

/** P (DESIGN §4): 0 no play; a kind whose adults play 1 (old 0.7); a young-only kind: its young 1, grown 0. */
export function playLevel(s: SpeciesRow, stage: AgeStage): number {
  if (s.play === "a") return stage === "old" ? 0.7 : 1;
  if (s.play === "y") return stage === "baby" || stage === "young" ? 1 : 0;
  return 0;
}

/**
 * Acts that exist only while their own switch is on: never listed for the parse unless the caller says so (so with the switch off
 * the vocabulary, and the prompt built from it, is exactly what it was before the act existed).
 */
const SWITCHED_ACTS: ReadonlySet<string> = new Set(["befriend", "follow"]);

export interface VocabularyOptions {
  /** The chat offers `befriend` (app flag ark_befriend with ties on; ark-orders/befriend.ts). Default false. */
  befriend?: boolean;
  /** (lane SERVER-MENTIONS) The message carries a `@mention` of another animal: `follow` (that animal) is listed. Default false. */
  mentions?: boolean;
}

/** The acts a caller may list for the parse prompt: catalog first, then builtins it can do, ≤ `most` ids. */
export function vocabularyOf(profile: AnimalProfile, state: AnimalState, most = 40, options: VocabularyOptions = {}): Array<{ id: string; gloss: string }> {
  const out: Array<{ id: string; gloss: string }> = [];
  const seen = new Set<string>();
  for (const c of profile.catalog) {
    if (seen.has(c.id) || canDo(c.id, profile, { ...state, steered: false, dormant: false }) !== null) continue;
    seen.add(c.id);
    out.push({ id: c.id, gloss: catalogInfo(c).gloss });
  }
  const builtins = (Object.keys(ACTS) as BuiltinAct[])
    .filter((a) => !seen.has(a) && (!SWITCHED_ACTS.has(a) || (a === "befriend" ? options.befriend : options.mentions) === true) && canDo(a, profile, { ...state, steered: false, dormant: false }) === null)
    .sort((a, b) => ACTS[a].rank - ACTS[b].rank || (a < b ? -1 : 1));
  for (const a of builtins) out.push({ id: a, gloss: ACTS[a].gloss });
  return out.slice(0, most);
}

/** Everyday words → a builtin act (for `other` and the pre-parser's fallback). EN first; the parse does the rest. */
const SYNONYMS: ReadonlyArray<[RegExp, BuiltinAct]> = [
  [/\b(spin|twirl|turn around|chase (its|your) tail)/, "spin"],
  [/\b(roll|somersault|tumble)/, "roll"],
  [/\b(jump|hop|leap|bounce)/, "jump"],
  [/\b(circle|go round)/, "circle"],
  [/\b(sit|lie down|lay down|relax|chill|rest)/, "rest"],
  [/\b(sleep|nap|snooze)/, "sleep"],
  [/\b(hide|take cover)/, "hide"],
  [/\b(run away|flee|escape|get away|bolt)/, "flee"],
  [/\b(run|sprint|race|dash)/, "run"],
  [/\b(climb)/, "climb"],
  [/\b(swim|paddle)/, "swim"],
  [/\b(fly|take off|soar)/, "fly"],
  [/\b(dig|burrow)/, "dig"],
  [/\b(dive)/, "dive"],
  [/\b(eat|graze|forage|feed)/, "eat"],
  [/\b(drink)/, "drink"],
  [/\b(groom|clean|wash|preen)/, "groom"],
  [/\b(call|sing|roar|howl|bark|shout|speak|chirp|tweet|squeak|moo|neigh|growl)/, "call"],
  [/\b(watch out|look out|keep watch|be careful|careful)/, "look_out"],
  [/\b(warn)/, "warn_group"],
  [/\b(come|here boy|here girl|follow me)/, "come"],
  [/\b(stay|wait|don'?t move|freeze)/, "stay"],
  [/\b(explore|look around|wander)/, "explore"],
  [/\b(play)/, "play"],
  [/\b(fight|attack|bite|kill)/, "fight"],
  [/\b(hunt|catch|stalk)/, "hunt"],
  [/\b(nest)/, "build_nest"],
  [/\b(mate|court|find a partner)/, "seek_mate"],
];

/** The nearest act for a free verb: a catalog act whose words match, else a builtin synonym; null = none. */
export function nearestAct(rawVerb: string | undefined, profile: AnimalProfile): string | null {
  if (!rawVerb) return null;
  const v = rawVerb.toLowerCase();
  const words = v.split(/[^a-z]+/).filter((w) => w.length >= 3);
  for (const c of profile.catalog) {
    const cw = c.id.replace(/^defence\./, "").split(/[_.]/).filter((w) => w.length >= 3);
    if (cw.some((w) => words.some((x) => x === w || x.startsWith(w) || w.startsWith(x)))) return c.id;
  }
  for (const [re, act] of SYNONYMS) if (re.test(v)) return act;
  return null;
}
