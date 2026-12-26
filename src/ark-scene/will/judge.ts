// judgeOrder: an animal judges an open-ended order by rules, never by a model (DESIGN §4; owner 12-18 "a rule engine so
// it doesn't call AI to decide"). Deterministic: the one draw is hashUnit keyed by (Ark day, animal id, order hash), so
// the same order the same day gets the same answer (spamming does not re-roll; nagging only raises the cost).
//
//   1 CAN IT?    its body, age, season, live steering → `cannot` with the honest reason (vocab.ts canDo)
//   2 RISK R     fight: 1 − P(win) by Contest (+ ≥ 0.9 if the target eats its kind); a place: 1 − habitat fit / hazards;
//                approach a hunter of it 0.8; routines 0.
//                PERCEIVED R̂ = R·(0.4 + 0.6·I) − 0.15·b (a smart animal sees the danger; a bold one discounts it)
//      HARM     R̂ ≥ 0.55 and I ≥ 0.6 → `refuse` judged_dangerous, whatever the trust (the orangutan)
//   3 APPEAL A   play 0.35 + 0.5·P; signature 0.35; rest 0.2 + 0.6(1−E); eat 0.1 + 0.8·Hn; hunt 0.15 + 0.7·Hn; drink 0.3;
//                warn 0.5·soc + 0.3; explore 0.25 + 0.3·w; come 0.3·T; group 0.2 + 0.5·soc; −0.25 when danger is near
//                (amendments: fight 0.1 + 0.5·aggression; a harmful tone −0.3·I: a smart animal reads bad intent)
//   4 COST K     0.5(1−E) + 0.3·Hn (not for eat / hunt) + 0.1·max(0, orders today − 6)
//   5 SCORE      S = 0.9·T + A − 1.6·R̂ − K − 0.45, C = 1/(1 + e^(−4S)); u < C accept; u < C + 0.2·(1+w)/2 own way;
//                else refuse (doesnt_trust T < 0.35 | not_interested A < 0.3 | not_now)
//   6 GIVE UP    counted routines: N_max = round(2 + 9P + 3E + 1.5b) for spin / roll / circle (dizzy), + 2·stamina
//                class bonus (+2 a stamina Power) for the rest (tired; bored when P = 0)
//   7 TRUST      followed harmless +0.02 (≤ +0.06 a day); harmful refused −0.05; danger claims settle later (trust.ts);
//                a lie's cost × its wits k = clamp(1 + 2.4·(I − 0.32), 0.4, 1.6) (trust.ts lossScale; TrustUpdate.loss_scale); a first lie
//                stops at the belief threshold unless it is sharp, I ≥ 0.70 (isSharp; TrustUpdate.sharp)
// Lane will-tune (2026-12-18), constants in W:
//   TARGET       fight / challenge / approach / hunt with a named kind: `cannot` no_contact when it can never meet it (its
//                body cannot be where the kind lives, or no shared medium and no food link); `refuse` too_far when the
//                kind lives in another region (the engine's predation region); a fight across a mass ratio > 50 without a
//                sting or spray → refuse outmatched (the small one) / not_a_rival (the big one); a fight only with a real
//                threat, rival or prey (relevantFoe), else not_a_rival
//   PERCEIVED    a harmless act (R = 0) has no perceived risk (shyness lowers come's appeal instead)
//   APPEAL       come 0.1 + 0.25·soc + 0.2·T + 0.1 domestic + 0.05·P − 0.15·shy; stay 0.25 + 0.2·T − 0.1·wander;
//                look_out 0.3 + 0.4·danger + 0.1 prey + 0.05·soc; call 0.25 + 0.15·soc + 0.05·voice; approach a kind
//                that eats it, or a dangerous kind (danger ≥ 0.6) at least its size: appeal 0.05, risk 0.8
//   OWN NEEDS    hunt / eat when starving, rest when spent or asleep, drink in a drought, flee / hide in danger, a safe
//                place in a hazard: trust counts at least the default 0.6 (it wanted to anyway)
// Lane F-BEFRIEND (2026-12-18), `befriend` (go say hello to / make friends with a kind; the engine settles the other animal's answer,
// ark-ecology/ties-befriend.ts): `cannot` no_contact / `refuse` too_far for a kind it can never meet (as approach); a flat `refuse`
// judged_dangerous + eats_me for a kind that eats its own; appeal −0.05 + 0.65·sociality + 0.12·bold + 0.08·wander (+ its own kind, +
// a herd / pack / sentinel Power, − 0.40 for a solitary hunter): a herd animal says yes about 9 times in 10, a pair-living one
// 7 in 10, a loner 4 in 10, a lone hunter 1 in 5; risk 0.25·the target's aggression (a big dangerous kind: 0.8).
// Lane SERVER-MENTIONS (2026-12-18; ~/AnimalDex-work/audits/friendship/CONTRACT-MENTIONS.md): an order aimed at ONE individual (a `@mention`,
// Order.target_animal_id; the chat has already made sure it is on the Ark, alive and on this island). With it, and only with it:
//   - follow (follow that animal), play (with it), flee (from it), warn_group (warn it too) take the target as well; befriend / approach /
//     fight / hunt already did; each must be able to MEET it (meets: no_contact / too_far as before);
//   - the target lives in another zone of its region (Order.target_near false): anything but a hunt or a flight is refused
//     `too_far_away` (it would have to travel first; DESIGN D4);
//   - hunt / chase: only an animal its kind eats (`not_its_prey` otherwise); follow, play, befriend: never what eats its kind (the flat
//     judged_dangerous + eats_me refusal); run away from what eats it: it wants to (appeal as in danger);
//   - the plan carries `target_animal_id` (the engine reads it behind `order_targets`; the scene walks toward it), and the draw's key
//     takes the individual too (two animals of one kind may get different answers). Without one, every number is what it was.
// No deaths or wounds from orders (D2): an accepted risky order runs to its first danger beat and turns back (lost_nerve);
// an accepted fight is a display (FightBack: threaten / mock charge / mob).
// Pure: no I/O, no Date, no Math.random.

import { crossStrength, chance as contestChance } from "./contest";
import { response as fightResponse } from "./fightback";
import { STAMINA_BONUS } from "./endurance";
import { biomeZone, bodyFits, REGION_OF, zoneFit } from "./habitat";
import { hashKey, hashUnit } from "./hash";
import { kindKey, namedKindNear } from "./kinds";
import { believes, COME_REFUSE_BELOW, isSharp, lossScale, TRUST_DEFAULT, trustAfterJudge } from "./trust";
import { ACTS, canDo, catalogInfo, isBuiltin, nearestAct, playLevel, type ActInfo } from "./vocab";
import type {
  AnimalProfile,
  AnimalState,
  ContextReason,
  Decision,
  DecisionKind,
  DecisionNumbers,
  Hazard,
  Order,
  PlaceId,
  Plan,
  RecentOrders,
  ReasonCode,
  SpeciesRow,
  TrustState,
  Zone,
} from "./types";

// ------------------------------------------------------------------------------------------------------------ constants
export const W = {
  /** perceived risk */
  seeBase: 0.4,
  seeI: 0.6,
  boldDiscount: 0.15,
  /** the harm rule */
  harmRhat: 0.55,
  harmI: 0.6,
  /** score */
  wT: 0.9,
  wR: 1.6,
  bias: 0.45,
  slope: 4,
  ownWay: 0.2,
  /** cost */
  costE: 0.5,
  costHn: 0.3,
  nagFrom: 6,
  nagStep: 0.1,
  dangerAppeal: 0.25,
  /** a harmful tone: − this × I */
  harmfulToneI: 0.3,
  kindTone: 0.05,
  /** an accepted order this risky runs to its first danger beat and turns back */
  loseNerveR: 0.5,
  /** an accepted order this safe earns trust */
  harmlessR: 0.3,
  /** eats-me mass reach: prey ≤ predator × this (a group hunter × GROUP_REACH) */
  eatReach: 1.2,
  groupReach: 4,
  /** give-up */
  gBase: 2,
  gP: 9,
  gE: 3,
  gB: 1.5,
  gStamina: 2,
  gPowerStamina: 2,
  boredAfter: 3,
  /** woken from its sleep */
  wokenCost: 0.3,
  // ---- lane will-tune (2026-12-18): a fight / approach / hunt must be with a kind it can meet; fights only with a
  // real threat, rival or prey of a size that could matter; friendly harmless requests feel responsive.
  /** a fight across this mass ratio (either way) is absurd unless the small one's weapon works at any size */
  absurdRatio: 50,
  /** a dangerous kind (danger ≥ this) is a threat to anything up to threatRatio × its mass */
  threatDanger: 0.6,
  threatRatio: 30,
  /** rivals (same family, or two hunters) within this mass ratio */
  rivalRatio: 8,
  /** come: base + soc·social + T·trust + domestic + P·play − shy·max(0, −bold) */
  comeBase: 0.1,
  comeSoc: 0.25,
  comeT: 0.2,
  comeDomestic: 0.1,
  comeP: 0.05,
  comeShy: 0.15,
  /** stay: base + T·trust − wander·max(0, w) */
  stayBase: 0.25,
  stayT: 0.2,
  stayWander: 0.1,
  /** look_out: base + danger + prey (not a hunter) + social */
  lookBase: 0.3,
  lookDanger: 0.4,
  lookPrey: 0.1,
  lookSoc: 0.05,
  /** call: base + soc·social + voice·senses.call (0..3) */
  callBase: 0.25,
  callSoc: 0.15,
  callVoice: 0.05,
  /** go up to a kind that eats it: the appeal */
  approachFear: 0.05,
  // ---- lane F-BEFRIEND (2026-12-18): make friends with a kind. Appeal = base + soc·social + bold·b + curious·w (+ same kind) (+ a
  // herd / pack / recruit / sentinel Power) − a lone hunter's loner; risk = wary·the target's aggression (a big dangerous kind: as
  // approach). The target's own answer is the engine's (ties-befriend.ts); the asker only decides whether it will go and say hello.
  befBase: -0.05,
  befSoc: 0.65,
  befBold: 0.12,
  befCurious: 0.08,
  befKin: 0.1,
  befPower: 0.05,
  /** a solitary hunter has no use for company: it rarely goes to make a friend */
  befLoner: 0.4,
  befWary: 0.25,
  // ---- lane SERVER-MENTIONS (2026-12-18): follow a mentioned animal. Appeal = base + soc·social + curious·wander (+ its own kind).
  folBase: 0.15,
  folSoc: 0.35,
  folCurious: 0.1,
  // ---- lane ARK-AWARE (2026-12-19): negotiation. A coax adds at most this to its appeal; guided round a danger it sees × this of the
  // risk, only while the real risk is below coaxGuideMaxR (beyond it the harm rule stands however it is asked).
  coaxMost: 0.3,
  coaxGuideSee: 0.75,
  coaxGuideMaxR: 0.6,
} as const;

/** (lane SERVER-MENTIONS) The acts an order can aim at one mentioned individual (Order.target_animal_id). */
export const TARGET_ACTS: ReadonlySet<string> = new Set(["befriend", "approach", "follow", "play", "flee", "hunt", "warn_group", "fight", "challenge", "court", "seek_mate"]);

/** Weapons that work against a giant (a sting, a spray): a bee or a skunk still gets its point across to a bear. */
const REACH_WEAPONS = new Set(["sting", "spray"]);

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const clamp01 = (v: number) => clamp(v, 0, 1);
const r4 = (v: number) => Math.round(v * 10000) / 10000;

const SOC: Readonly<Record<string, number>> = { solitary: 0, pair: 0.3, group: 1 };
const SAFE_ACTS = new Set(["flee", "hide", "warn_group", "look_out"]);
/** The acts a danger claim rides on (a warning is verified against the world). */
const claimActs = new Set(["warn_group", "look_out", "flee", "hide"]);
const PLAY_ACTS = new Set(["spin", "jump", "roll", "circle", "play"]);
/** Where each hazard is safe from (DESIGN §11). */
const HAZARD_SAFE: Readonly<Record<string, readonly PlaceId[]>> = {
  wildfire: ["water", "open_ground"],
  flood: ["high_ground"],
  drought: [],
  heatwave: ["shade", "water", "den"],
  cold_snap: ["den", "cover"],
  food_scarce: [],
  storm: ["den", "cover"],
};
/** Hazards that endanger being out in its zone at all (others change needs, not safety). */
const DANGEROUS_HAZARD = new Set(["wildfire", "flood", "storm", "heatwave", "cold_snap"]);

// -------------------------------------------------------------------------------------------------------------- helpers

/** Does `x` eat `me` (food groups, with a size reach)? */
export function eatsMe(x: SpeciesRow, me: SpeciesRow): boolean {
  if (x.diet === "herbivore") return false;
  if (!x.eats.some((g) => me.foodOf.includes(g))) return false;
  const reach = x.social === "group" ? W.groupReach : W.eatReach;
  return me.massKg <= x.massKg * reach;
}

/** The media its body moves in (a paddler counts as water: a bear or a zebra wades and swims a river). */
function mediaOf(x: SpeciesRow): Set<"water" | "land" | "air"> {
  const m = new Set<"water" | "land" | "air">();
  if (x.loco.gills || x.loco.canSwim || x.loco.paddles) m.add("water");
  if (x.loco.land) m.add("land");
  if (x.loco.canFly) m.add("air");
  return m;
}

/**
 * Can `me` (in `zone`) ever meet kind `x`? (lane will-tune; for fight / challenge / approach / hunt with a target)
 *   realm  its body cannot be where x lives (a fish and a woodland bear: habitat.ts bodyFits), or they share no medium
 *          and neither eats the other (an eagle and a deep-sea octopus); a food link means they do meet in life (an
 *          osprey takes a fish at the surface)
 *   far    x lives in another region: the engine's own predation region (rules.ts REGION_OF: a predator hunts only prey
 *          of its region), so the two never cross paths on the Ark
 *   ok     otherwise
 */
export function meets(me: SpeciesRow, x: SpeciesRow, zone: Zone = me.zone): "ok" | "realm" | "far" {
  if (x.slug === me.slug) return "ok";
  if (!bodyFits(me.loco, zone, x.zone)) return "realm";
  const a = mediaOf(me);
  const shared = [...mediaOf(x)].some((m) => a.has(m));
  if (!shared && !eatsMe(x, me) && !eatsMe(me, x)) return "realm";
  if ((REGION_OF[zone] ?? zone) !== (REGION_OF[x.zone] ?? x.zone)) return "far";
  // (lane will-data) one polar zone, two poles: a polar bear and a penguin live at opposite ends of the world, and the zone cannot
  // tell them apart. Kinds of the polar zone carry the pole the web's native-range keys put them at (`pole`: n / s; absent =
  // both or unknown, no restriction).
  if (zone === "polar" && x.zone === "polar" && me.pole && x.pole && me.pole !== x.pole) return "far";
  return "ok";
}

/**
 * Could a warning about kind `x` be true for `me` (lane will-data)? null = it could; else why it is IMPOSSIBLE:
 *   realm     the two can never meet (its body cannot be where x lives, or no shared medium and no food link)
 *   far       x lives in another region (or at the other pole): the engine's predation region says it never hunts here
 *   harmless  they could meet, but x could not hurt it: it does not eat its kind, is not a dangerous kind of a size that matters,
 *             not a hunter of a comparable size, and has no sting, spray or poison
 * The test is the same `meets` / food-link logic the fights use. A kind it cannot tell apart from a real danger answers null:
 * the verdict "impossible" is only for what the data rules out (an unknown kind, a bare "watch out!" is unverified, not impossible).
 */
export function dangerImpossible(me: SpeciesRow, x: SpeciesRow, zone: Zone = me.zone, massFactor = 1): "realm" | "far" | "harmless" | null {
  if (x.slug === me.slug) return null;
  const m = meets(me, x, zone);
  if (m !== "ok") return m;
  if (eatsMe(x, me)) return null;
  const ratio = x.massKg / Math.max(me.massKg * massFactor, 1e-6);
  if (x.danger >= W.threatDanger && ratio >= 1 / W.threatRatio) return null;
  if (hunterLike(x) && ratio >= 1 / W.rivalRatio) return null;
  if (REACH_WEAPONS.has(x.weapon) || x.defence.includes("chemical")) return null;
  return "harmless";
}

const hunterLike = (x: SpeciesRow) =>
  x.predator || ((x.diet === "carnivore" || x.diet === "omnivore" || x.diet === "piscivore") && x.eats.length > 0);

/**
 * Is `x` a kind `me` would ever square up to? (lane will-tune) A real threat (it eats its kind, or it is a dangerous
 * kind not too small to matter), its prey, or a rival of a comparable size (the same family, or two hunters that compete
 * for food). `ratio` = x's mass / its own.
 */
export function relevantFoe(me: SpeciesRow, x: SpeciesRow, ratio: number): boolean {
  if (x.slug === me.slug) return true;
  if (eatsMe(x, me) || eatsMe(me, x)) return true;
  if (x.danger >= W.threatDanger && ratio >= 1 / W.threatRatio) return true;
  const close = ratio >= 1 / W.rivalRatio && ratio <= W.rivalRatio;
  if (close && !!me.family && me.family === x.family) return true;
  return close && hunterLike(me) && hunterLike(x);
}

const STAGE_MASS = { baby: 0.1, young: 0.45, adult: 1, old: 0.95 } as const;

/** Its hazard level in its zone now (0..1) and the worst hazard. */
function hazardHere(state: AnimalState, zone: Zone = state.zone): { sev: number; worst: Hazard | null } {
  let sev = 0;
  let worst: Hazard | null = null;
  for (const h of state.hazards ?? []) {
    if (h.zone !== zone) continue;
    if (h.severity > sev) {
      sev = clamp01(h.severity);
      worst = h;
    }
  }
  return { sev, worst };
}

/** The danger a hazard puts on a place in that zone. */
function hazardOnPlace(state: AnimalState, zone: Zone, place: PlaceId | undefined): number {
  let r = 0;
  for (const h of state.hazards ?? []) {
    if (h.zone !== zone || !DANGEROUS_HAZARD.has(h.kind)) continue;
    if (place && HAZARD_SAFE[h.kind]?.includes(place)) continue;
    if (place && h.places && !h.places.includes(place)) continue;
    r = Math.max(r, clamp01(h.severity));
  }
  return r;
}

function infoOf(act: string, profile: AnimalProfile): ActInfo {
  const cat = profile.catalog.find((c) => c.id === act);
  if (cat) return catalogInfo(cat);
  return isBuiltin(act) ? ACTS[act] : { group: "state", gloss: act, counted: false, engine: false, plan: "stay", rank: 99 };
}

// ---------------------------------------------------------------------------------------------------------------- judge

/**
 * judgeOrder (DESIGN §4). `day` is the Ark day (the draw key). Returns the decision, its reasons (the first decides),
 * the plan it will really carry out, and the trust update (apply with trust.ts applyTrust; claims settle with
 * trustAfterClaim).
 */
export function judgeOrder(
  order: Order,
  profile: AnimalProfile,
  state: AnimalState,
  trust: TrustState,
  recent: RecentOrders,
  day: number,
): Decision {
  const s = profile.species;
  const I = clamp01(s.stats.intelligence / 100);
  const b = clamp(profile.temperament.bold, -1, 1);
  const w = clamp(profile.temperament.wander, -1, 1);
  const P = playLevel(s, state.stage);
  const soc = SOC[s.social] ?? 0;
  const E = clamp01(state.energy);
  const Hn = clamp01(state.hunger);
  const T = clamp01(trust.trust);
  const atoms = new Set(s.atoms ?? []);
  const sentinel = atoms.has("sentinel");
  const count0 = clamp(Math.round(order.count ?? 1), 1, 50);

  // ---- resolve the act ("other" → nearest; go_to_water → go_to water; go_to_biome in its own zone → go_to home)
  let act: string = order.act;
  if (act === "other" || (!isBuiltin(act) && !profile.catalog.some((c) => c.id === act))) {
    act = nearestAct(order.raw_verb ?? (act === "other" ? "" : act), profile) ?? act;
  }
  let place: PlaceId | undefined = order.place;
  if (act === "go_to_water") place = "water";
  if (act === "drink") place = place ?? "water";
  let zone: Zone | undefined;
  if (act === "go_to_biome") {
    zone = biomeZone(order.biome) ?? undefined;
    if (zone === state.zone) {
      act = "go_to";
      place = place ?? "home";
    }
  }
  const info = infoOf(act, profile);
  const counted = info.counted && (order.count ?? 1) > 1;
  const asked = counted ? count0 : 1;
  const target = order.target;
  const targetSlug = target?.slug ?? order.target_kind;
  // (lane SERVER-MENTIONS) one individual, when the order names one through a mention and the act can be aimed at an animal
  const targetAnimal = order.target_animal_id && TARGET_ACTS.has(act) ? order.target_animal_id : undefined;

  const orderHash = hashKey([act, asked, place ?? "", zone ?? order.biome ?? "", targetSlug ?? "", order.claim?.predator ?? "", ...(targetAnimal ? [targetAnimal] : [])].join("|"));
  const u = hashUnit(`will|${day}`, `${profile.animalId}|${orderHash}`);

  const numbers: DecisionNumbers = { R: 0, Rhat: 0, A: 0, K: 0, S: 0, C: 0, u: r4(u), T: r4(T) };
  const basePlan = (over: Partial<Plan> = {}): Plan => ({
    kind: "none",
    act,
    asked,
    count: 0,
    give_up_at: null,
    engine: false,
    ...(place ? { place } : {}),
    ...(zone ? { zone } : {}),
    // (befriend, lane F-BEFRIEND: the engine reads the plan's target as a slug and a name it cannot read would mean "anyone": the
    // kind's key, "blue jay" -> "blue-jay"; nothing readable is refused below.)
    ...(targetSlug ? { target: act === "befriend" && !target ? kindKey(targetSlug) || targetSlug : targetSlug } : {}),
    ...(targetAnimal ? { target_animal_id: targetAnimal } : {}),
    // (lane ORDER-DISTANCE) the walk there first, in metres, when the order was measured and it has to go
    ...(targetAnimal && order.target_reach?.ok && order.target_reach.walk_m > 0 ? { travel_m: order.target_reach.walk_m } : {}),
    ...over,
  });
  // (lane ORDER-DISTANCE, `order_reach`: measured in metres; the measure replaces the zone rule and the kinds' region rule)
  const measured = targetAnimal ? order.target_reach ?? null : null;
  const harmful = order.tone === "harmful";
  const finish = (
    decision: DecisionKind,
    reasons: ReasonCode[],
    plan: Plan,
    o: { dangerRefusal?: boolean; facts?: string[]; believed?: boolean; claim?: boolean; sensed?: boolean; impossibleClaim?: boolean } = {},
  ): Decision => {
    const followed = (decision === "accept" || decision === "partial") && !order.claim && !harmful && numbers.R < W.harmlessR;
    const harmfulRefused = harmful && (decision === "refuse" || decision === "cannot") && !!o.dangerRefusal;
    const claim = order.claim && claimActs.has(act)
      ? { ...(order.claim.predator ? { predator: order.claim.predator } : {}), sensed: !!o.sensed, believed: !!o.believed }
      : undefined;
    const t = trustAfterJudge(trust, day, {
      followedHarmless: followed,
      harmfulRefused,
      claim,
      impossibleClaim: !!o.impossibleClaim && !!claim,
      lossScale: lossScale(I),
      sharp: isSharp(I),
    });
    const facts = [...(o.facts ?? [])];
    if (harmfulRefused && reasons[0] === "judged_dangerous") facts.push("refused_harm");
    const d: Decision = {
      decision,
      reasons: dedupe(reasons),
      plan,
      trust: t,
      facts,
      order_hash: orderHash,
      numbers: roundNumbers(numbers),
    };
    if (o.believed !== undefined) d.believed = o.believed;
    return d;
  };

  // ---- 1 CAN IT?
  if (act === "other" || (!isBuiltin(act) && !profile.catalog.some((c) => c.id === act))) {
    return finish("cannot", ["no_such_act"], basePlan());
  }
  const cant = canDo(act, profile, state, place);
  if (cant) {
    // (a dormant one asked to rest or sleep is simply doing it: canDo lets those through)
    return finish("cannot", [cant], basePlan({ beat: "look_at_owner" }));
  }
  if (order.never_moves) return finish("cannot", ["body_cant"], basePlan({ beat: "look_at_owner" }));
  if (order.outside_home) return finish("refuse", ["too_far", "far_from_home"], basePlan({ beat: "look_at_owner" }));
  const catAct = profile.catalog.find((c) => c.id === act);
  if ((catAct?.youngOnly && state.stage !== "baby" && state.stage !== "young") || (act === "play" && !catAct && P === 0)) {
    // a grown one of a kind whose only young play: not for it
    return finish("refuse", ["not_interested"], basePlan({ beat: "look_at_owner" }));
  }

  // ---- (lane F-BEFRIEND) a name for a kind to befriend that has no letters it can be matched on (another script, noise): there is no
  // such kind it can go to. Never "anyone": the engine would take a name it cannot read for no name at all.
  if (act === "befriend" && !target && order.target_kind && !kindKey(order.target_kind)) {
    return finish("cannot", ["no_contact"], basePlan({ beat: "look_at_owner" }));
  }

  // ---- a target it must meet (lane will-tune): fight / challenge / approach / hunt with a named kind
  /** A dangerous kind (danger ≥ threatDanger) at least its own size. */
  const bigDanger = (x: SpeciesRow) => x.slug !== s.slug && x.danger >= W.threatDanger && x.massKg >= s.massKg * STAGE_MASS[state.stage];
  const fightish = act === "fight" || act === "challenge" || catAct?.kind === "challenge";
  // (lane SERVER-MENTIONS) the acts that are aimed at a mentioned individual must meet it too
  const aimedAtIt = !!targetAnimal && (act === "follow" || act === "play" || act === "flee" || act === "court" || act === "seek_mate");
  if (target && (fightish || act === "approach" || act === "hunt" || act === "befriend" || aimedAtIt)) {
    const m = meets(s, target, state.zone);
    if (m === "realm") return finish("cannot", ["no_contact"], basePlan({ beat: "look_at_owner" }));
    if (m === "far" && !measured) return finish("refuse", ["too_far", "far_from_home"], basePlan({ beat: "look_at_owner" }));
    if (targetAnimal) {
      // (lane ORDER-DISTANCE) Measured: beyond its reach in an order's window it cannot get there (any act, a hunt and a flight too: there
      // is nothing near to run from); within it, it travels there first and then acts (the zone does not matter).
      if (measured && !measured.ok) return finish("refuse", ["too_far_to_reach"], basePlan({ beat: "look_at_owner" }));
      // (lane SERVER-MENTIONS) In its region but another zone: a hunter ranges its whole region and a flight is from where it is; anything
      // else means going there first, which an order does not do (D4: real travel is Journeys).
      if (!measured && order.target_near === false && act !== "hunt" && act !== "flee") {
        return finish("refuse", ["too_far_away"], basePlan({ beat: "look_at_owner" }));
      }
      // Hunt / chase an animal: only one its kind eats (an attack on anything else is a fight, judged as one).
      if (act === "hunt" && target.slug !== s.slug && !eatsMe(s, target)) {
        return finish("refuse", ["not_its_prey"], basePlan({ beat: "look_at_owner" }));
      }
      // Follow or play with what eats its kind: never (as befriend).
      if ((act === "follow" || act === "play") && target.slug !== s.slug && eatsMe(target, s)) {
        numbers.R = 0.8;
        return finish("refuse", ["judged_dangerous", "eats_me"], basePlan({ beat: "look_at_owner" }), { dangerRefusal: true });
      }
    }
    // (lane F-BEFRIEND) Nobody goes to make friends with what eats its kind: a flat refusal, whoever asks and however bold.
    if (act === "befriend" && target.slug !== s.slug && eatsMe(target, s)) {
      numbers.R = 0.8;
      return finish("refuse", ["judged_dangerous", "eats_me"], basePlan({ beat: "look_at_owner" }), { dangerRefusal: true });
    }
    if (fightish) {
      const ratio = target.massKg / Math.max(s.massKg * STAGE_MASS[state.stage], 1e-6);
      const threat = eatsMe(target, s);
      if (ratio > W.absurdRatio && !REACH_WEAPONS.has(s.weapon)) {
        // a mouse and an elephant: no contest at all; a smart one says it is dangerous, any one says no
        numbers.R = 1;
        return finish("refuse", [...(I >= W.harmI ? ["judged_dangerous" as const] : []), "outmatched", ...(threat ? ["eats_me" as const] : [])],
          basePlan({ beat: "look_at_owner" }), { dangerRefusal: true });
      }
      if ((ratio < 1 / W.absurdRatio && !REACH_WEAPONS.has(target.weapon) && !threat) || !relevantFoe(s, target, ratio)) {
        return finish("refuse", ["not_a_rival"], basePlan({ beat: "look_at_owner" }));
      }
    }
  }

  // ---- danger: hunters here, a dangerous hazard in its zone
  const hz = hazardHere(state);
  const hazardDanger = hz.worst && DANGEROUS_HAZARD.has(hz.worst.kind) ? hz.sev : 0;
  const danger = Math.max(state.hunters_here ? 1 : 0, hazardDanger);
  const ctx: ContextReason[] = [];
  if (state.hunters_here) ctx.push("danger_near");
  if (hazardDanger > 0) ctx.push("hazard");

  // ---- the warning (a claim): believed?
  let believed: boolean | undefined;
  let sensed = false;
  if (act === "warn_group" || (order.claim && (act === "look_out" || act === "flee" || act === "hide"))) {
    // (one key for both sides: the named kind vs the model slugs hunting near it, kinds.ts)
    sensed = state.hunters_here || namedKindNear(order.claim?.predator, state.predators_near);
    // (lane will-data) A named predator that could not meet or hurt it is no danger HERE: it says it is not afraid of that, and
    // the warning counts against the user as a false alarm at once (it is impossible, not merely unverified). Only when it senses
    // nothing itself: a real hunter near is real whatever name the user gave it.
    const named = order.claim?.predator_row;
    if (!sensed && named && claimActs.has(act)) {
      const why = dangerImpossible(s, named, state.zone, STAGE_MASS[state.stage]);
      if (why) {
        const cause: ReasonCode = why === "realm" ? "no_contact" : why === "far" ? "far_from_home" : "harmless";
        return finish("refuse", ["no_such_danger", cause], basePlan({ beat: "look_at_owner" }), {
          believed: false,
          sensed: false,
          claim: true,
          impossibleClaim: true,
        });
      }
    }
    believed = believes(T, sensed, sentinel);
    if (!believed) {
      return finish("refuse", ["doesnt_trust", "not_again"], basePlan({ beat: "look_at_owner" }), { believed, sensed, claim: true });
    }
  }

  // ---- come / stay with a user it does not trust
  if ((act === "come" || act === "follow_group" || act === "stay") && T < COME_REFUSE_BELOW && u >= 0.15) {
    return finish("refuse", ["doesnt_trust"], basePlan({ beat: "look_at_owner" }));
  }

  // ---- 2 RISK
  let R = 0;
  const why: ContextReason[] = [];
  if (act === "go_to_biome") {
    // Another zone (DESIGN D4): real travel is Journeys; the judge says too_far with the biological cause, and refuses
    // outright when it sees the danger (the harm rule).
    if (!zone) {
      numbers.R = 0;
      return finish("refuse", ["too_far", "far_from_home"], basePlan({ beat: "look_at_owner" }));
    }
    const f = zoneFit(s.loco, s.zone, zone);
    numbers.F = f.f;
    if (f.cause === "realm") return finish("cannot", ["body_cant"], basePlan({ beat: "look_at_owner" }));
    R = Math.max(1 - f.f, hazardOnPlace(state, zone, undefined));
    numbers.R = R;
    const Rhat = clamp01(R * (W.seeBase + W.seeI * I) - W.boldDiscount * b);
    numbers.Rhat = Rhat;
    const cause: ContextReason = f.cause === "cold" ? "cold" : f.cause === "heat" ? "heat" : "far_from_home";
    const harm = Rhat >= W.harmRhat && I >= W.harmI;
    return finish("refuse", harm ? ["too_far", "judged_dangerous", cause] : ["too_far", cause], basePlan({ beat: "look_at_owner" }), {
      dangerRefusal: harm || R >= W.loseNerveR,
    });
  }
  let pWin: number | undefined;
  if (act === "fight" || act === "challenge" || catAct?.kind === "challenge") {
    if (target) {
      const mine = crossStrength(s.power, s.massKg * STAGE_MASS[state.stage], b, state.stage);
      const theirs = crossStrength(target.power, target.massKg, 0, "adult");
      pWin = contestChance(mine, theirs);
      R = 1 - pWin;
      if (eatsMe(target, s)) {
        R = Math.max(R, 0.9);
        why.push("eats_me");
      } else if (pWin < 0.35) why.push("outmatched");
    } else {
      R = act === "fight" ? 0.5 : 0.25;
    }
  } else if (act === "befriend") {
    // (lane F-BEFRIEND) a hello to a dangerous kind bigger than it is no safer for not eating its kind (as approach); to anyone else a
    // little wariness of a short temper. No target named: nobody in particular, no risk.
    if (target && bigDanger(target)) {
      R = 0.8;
      why.push("outmatched");
    } else if (target) R = clamp01(W.befWary * target.aggression);
  } else if (act === "approach" || (act === "hunt" && target) || (act === "follow" && target)) {
    if (target && eatsMe(target, s)) {
      R = 0.8;
      why.push("eats_me");
    } else if (target && (act === "approach" || act === "follow") && bigDanger(target)) {
      // (lane will-tune) a dangerous kind bigger than it is no safer for not eating its kind: a meerkat does not stroll up
      // to a lion
      R = 0.8;
      why.push("outmatched");
    } else if (target) {
      // its blow back (FightBack.risky as a risk): the target's answer to it as an attacker
      const r = fightResponse(target.weapon, target.fighter, {
        ratio: target.massKg / Math.max(s.massKg * STAGE_MASS[state.stage], 1e-4),
        aggression: target.aggression,
        dom: target.stats.dominance,
        attackerDom: s.stats.dominance,
        social: target.socialRaw,
        threat: target.defence.includes("threat"),
      });
      const blow = r.act === "fight" || r.act === "mob" ? (r.dmg / 100) * Math.min(r.chance, 1) : 0;
      R = clamp01(act === "hunt" ? blow * 1.5 : blow);
      if (R >= 0.35) why.push("outmatched");
    }
  } else if (info.group === "movement" || info.group === "locomotion" || act === "drink" || act === "hide") {
    R = hazardOnPlace(state, state.zone, place ?? placeOfAct(act));
    if (state.hunters_here && (place === "open_ground" || act === "explore" || act === "wander_off")) R = Math.max(R, 0.4);
    if (act === "swim" && !s.loco.canSwim && !s.loco.gills) R = Math.max(R, 0.3);
    if (act === "dive" && !s.loco.canSwim && !s.loco.gills) R = Math.max(R, 0.3);
  }
  numbers.R = R;
  if (pWin !== undefined) numbers.pWin = pWin;
  // (lane will-tune: a harmless act has no perceived risk at all; before, a shy one saw up to 0.15 in nothing and refused
  // 'come here' a third of the time; shyness now lowers the appeal of going up to someone instead)
  // (lane ARK-AWARE) guided round it by its person: it sees less risk, never when the real risk is high (the harm rule still stands there)
  const guidedRound = order.coax?.guided === true && R < W.coaxGuideMaxR ? W.coaxGuideSee : 1;
  const Rhat = R > 0 ? clamp01((R * (W.seeBase + W.seeI * I) - W.boldDiscount * b) * guidedRound) : 0;
  numbers.Rhat = Rhat;

  // ---- the harm rule
  if (Rhat >= W.harmRhat && I >= W.harmI) {
    return finish("refuse", ["judged_dangerous", ...why, ...ctx], basePlan({ beat: "look_at_owner" }), { dangerRefusal: true });
  }

  // ---- 3 APPEAL
  let A = 0.3;
  const likes: ContextReason[] = [];
  if (catAct) {
    if (catAct.kind === "play") A = 0.35 + 0.5 * P;
    else if (catAct.kind === "signature") {
      A = 0.35;
      likes.push("signature");
    } else if (catAct.kind === "defence") A = 0.2 + 0.4 * danger;
    else if (catAct.kind === "hunt") A = s.predator ? 0.15 + 0.7 * Hn : 0.1;
    else if (catAct.kind === "court") A = 0.3;
    else if (catAct.kind === "challenge") A = 0.1 + 0.4 * s.aggression;
  } else {
    switch (act) {
      case "spin":
      case "jump":
      case "roll":
      case "circle":
      case "play":
        A = 0.35 + 0.5 * P;
        break;
      case "rest":
      case "sleep":
        A = 0.2 + 0.6 * (1 - E);
        if (E < 0.5) likes.push("sleepy");
        break;
      case "eat":
        A = 0.1 + 0.8 * Hn + (hz.worst?.kind === "food_scarce" ? 0.2 * hz.sev : 0);
        if (Hn >= 0.5) likes.push("hungry");
        break;
      case "hunt":
        A = 0.15 + 0.7 * Hn;
        if (Hn >= 0.5) likes.push("hungry");
        break;
      case "drink":
      case "go_to_water":
        A = 0.3 + (hz.worst?.kind === "drought" || hz.worst?.kind === "heatwave" ? 0.3 * hz.sev : 0);
        break;
      case "warn_group":
        A = 0.5 * soc + 0.3 + (sentinel ? 0.15 : 0) + (atoms.has("herd") ? 0.05 : 0);
        likes.push(sensed ? "senses_danger" : "believes_you");
        if (state.group_n <= 0) ctx.push("no_group");
        break;
      case "look_out":
        A = W.lookBase + W.lookDanger * danger + (sentinel ? 0.15 : 0) + (hunterLike(s) ? 0 : W.lookPrey) + W.lookSoc * soc;
        if (sensed) likes.push("senses_danger");
        else if (believed) likes.push("believes_you");
        break;
      case "hide":
      case "flee": {
        // (lane SERVER-MENTIONS) running from a mentioned animal that eats its kind and lives where it does: it wants to, as in danger
        const fromHunter = act === "flee" && !!targetAnimal && !!target && (measured ? measured.ok : order.target_near !== false) && eatsMe(target, s) ? 1 : 0;
        A = 0.15 + 0.6 * Math.max(danger, fromHunter) + 0.15 * Math.max(0, -b) + (atoms.has("conceal") || atoms.has("escape") || atoms.has("dodge") ? 0.05 : 0);
        if (believed) likes.push(sensed ? "senses_danger" : "believes_you");
        break;
      }
      case "follow":
        // (lane SERVER-MENTIONS) following another animal: its own kind or a social, curious one goes along; a loner less; never up to a
        // big dangerous kind (risk above)
        A = target && (eatsMe(target, s) || bigDanger(target))
          ? W.approachFear
          : W.folBase + W.folSoc * soc + W.folCurious * w + (target && target.slug === s.slug ? W.befKin : 0);
        break;
      case "explore":
      case "wander_off":
        A = 0.25 + 0.3 * w;
        break;
      case "come":
        // (lane will-tune) a friendly, harmless request: a social kind comes most of the time at neutral trust, a
        // solitary or shy one less; a pet more; a playful one a little more
        A = W.comeBase + W.comeSoc * soc + W.comeT * T + (s.domestic ? W.comeDomestic : 0) + W.comeP * P -
          W.comeShy * Math.max(0, -b);
        break;
      case "stay":
        A = W.stayBase + W.stayT * T - W.stayWander * Math.max(0, w);
        break;
      case "join_group":
      case "follow_group":
      case "welcome":
        A = 0.2 + 0.5 * soc + (atoms.has("herd") || atoms.has("recruit") || atoms.has("pack") ? 0.1 : 0);
        break;
      case "stay_apart":
        A = 0.2 + 0.5 * (1 - soc);
        break;
      case "fight":
        A = 0.1 + 0.5 * s.aggression;
        break;
      case "challenge":
        A = 0.1 + 0.4 * s.aggression;
        break;
      case "befriend":
        A = W.befBase + W.befSoc * soc + W.befBold * b + W.befCurious * w +
          (target && target.slug === s.slug ? W.befKin : 0) +
          (atoms.has("herd") || atoms.has("recruit") || atoms.has("pack") || sentinel ? W.befPower : 0) -
          (soc === 0 && s.predator ? W.befLoner : 0);
        break;
      case "approach":
        // (lane will-tune) going up to a kind that eats it is the last thing it wants
        A = target && (eatsMe(target, s) || bigDanger(target)) ? W.approachFear : 0.2 + 0.2 * I;
        break;
      case "call":
        A = W.callBase + W.callSoc * soc + W.callVoice * Math.max(0, s.call ?? 0);
        break;
      case "groom":
        A = 0.3;
        break;
      case "go_to":
        A = 0.3 + placeAppeal(place, hz);
        break;
      case "climb":
        A = 0.35 + (atoms.has("climb") ? 0.1 : 0) + (hz.worst?.kind === "flood" ? 0.4 * hz.sev : 0);
        break;
      case "swim":
      case "dive":
        A = s.loco.canSwim || s.loco.gills ? 0.4 : 0.15;
        break;
      case "fly":
        A = 0.35;
        break;
      case "run":
        A = 0.25 + 0.1 * (s.endurance === "endurance" ? 1 : 0) + 0.1 * P;
        break;
      case "dig":
        A = 0.3;
        break;
      case "seek_mate":
      case "court":
      case "not_now_mate":
        A = 0.3;
        break;
      case "build_nest":
        A = 0.35;
        break;
      default:
        A = 0.3;
    }
  }
  if (P >= 0.5 && (PLAY_ACTS.has(act) || catAct?.kind === "play")) likes.push("likes_play");
  // (going where it is safe from the danger now is no worse for the danger: shelter from a hazard, cover from hunters)
  const safePlace = !!place && ((hz.worst && HAZARD_SAFE[hz.worst.kind]?.includes(place)) ||
    (state.hunters_here && (place === "cover" || place === "den")));
  if (danger > 0 && !SAFE_ACTS.has(act) && catAct?.kind !== "defence" && !safePlace) A -= W.dangerAppeal * danger;
  if (hazardDanger > 0 && (act === "flee" || act === "hide")) A += 0.4 * hazardDanger;
  if (harmful) A -= W.harmfulToneI * I;
  else if (order.tone === "kind") A += W.kindTone;
  // (lane ARK-AWARE) talked round: a bounded nudge on its willingness (negotiate.ts coaxNudge)
  if (order.coax && !harmful) A += clamp(Number.isFinite(order.coax.boost) ? order.coax.boost : 0, 0, W.coaxMost);
  if (T >= 0.7) likes.push("trusts_you");
  numbers.A = A;

  // ---- 4 COST
  const restful = act === "rest" || act === "sleep";
  const feeding = act === "eat" || act === "hunt";
  const nag = Math.max(0, (recent.orders_today ?? 0) - W.nagFrom);
  // asleep now (its rhythm: a nocturnal kind at noon): waking it for anything but rest costs
  const K = (restful ? 0 : W.costE * (1 - E)) + (feeding ? 0 : W.costHn * Hn) + W.nagStep * nag +
    (state.asleep && !restful ? W.wokenCost : 0);
  if (state.asleep && !restful) ctx.push("sleepy");
  numbers.K = K;
  if (nag > 0) ctx.push("nagged");

  // ---- 5 SCORE
  // A warning about a danger it senses itself is its own instinct, not obedience: the user's low trust does not hold it
  // back (amendment: T counts at least the default 0.6 then).
  // (lane will-tune) The same for what its own body wants right now: a starving hunter hunts, a spent one rests, a
  // thirsty one in a drought drinks, a frightened one hides, whoever asks.
  const ownNeed = ((act === "eat" || act === "hunt") && Hn >= 0.6) ||
    ((act === "rest" || act === "sleep") && (E < 0.4 || !!state.asleep)) ||
    ((act === "drink" || act === "go_to_water") && !!hz.worst && (hz.worst.kind === "drought" || hz.worst.kind === "heatwave") && hz.sev >= 0.5) ||
    ((act === "flee" || act === "hide" || act === "look_out") && danger >= 0.5) ||
    (safePlace && hazardDanger >= 0.5);
  const Tw = (sensed && (act === "warn_group" || act === "look_out" || act === "flee" || act === "hide")) || ownNeed
    ? Math.max(T, TRUST_DEFAULT)
    : T;
  const S = W.wT * Tw + A - W.wR * Rhat - K - W.bias;
  const C = 1 / (1 + Math.exp(-W.slope * S));
  numbers.S = S;
  numbers.C = C;

  if (u < C) {
    return accepted();
  }
  if (u < C + W.ownWay * (1 + w) / 2) {
    const mine = ownWayPick();
    if (mine) {
      const mi = infoOf(mine, profile);
      return finish("own_way", ["own_choice", ...ctx], {
        kind: "own_way",
        act: mine,
        asked,
        count: 1,
        give_up_at: null,
        engine: mi.engine,
        ...(mine === "drink" ? { place: "water" as PlaceId } : {}),
      }, { believed, sensed });
    }
  }
  const first: ReasonCode = Tw < 0.35 ? "doesnt_trust" : A < 0.3 ? "not_interested" : "not_now";
  if (E < 0.4) ctx.push("sleepy");
  return finish("refuse", [first, ...why, ...ctx], basePlan({ beat: E < 0.4 ? "yawn" : "look_at_owner" }), {
    believed,
    sensed,
    dangerRefusal: R >= W.loseNerveR,
  });

  // ------------------------------------------------------------------------------------------------- accepted → plan
  function accepted(): Decision {
    // a risky order accepted (a dull, bold animal): it goes as far as the first danger beat and turns back (D2)
    if (R >= W.loseNerveR) {
      return finish("partial", ["lost_nerve", ...why, ...ctx], basePlan({
        kind: "turn_back",
        count: asked,
        turn_back: true,
        beat: "turn_back",
        engine: false,
      }), { believed, sensed });
    }
    // a fight accepted: its own answer by FightBack (threaten / mock charge / mob), never a real fight
    if ((act === "fight" || act === "challenge") && target) {
      const fr = fightResponse(s.weapon, s.fighter, {
        ratio: (s.massKg * STAGE_MASS[state.stage]) / Math.max(target.massKg, 1e-4),
        aggression: s.aggression,
        dom: s.stats.dominance,
        attackerDom: target.stats.dominance,
        young: !!state.young_near,
        kin: state.group_n,
        social: s.socialRaw,
        threat: s.defence.includes("threat"),
      });
      // its Power: a bluffer (bluff / warning / regal atoms) puts on a show where another would back off
      if (fr.act === "flee" && fr.will >= 0.3 && (atoms.has("bluff") || atoms.has("warning") || atoms.has("regal"))) {
        return finish("accept", [...likes, ...ctx] as ReasonCode[], basePlan({
          kind: "display", count: 1, display: "threaten", beat: "threat_display", engine: true,
        }), { believed, sensed });
      }
      if (fr.act === "flee") {
        return finish("partial", ["lost_nerve", ...why, ...ctx], basePlan({
          kind: "turn_back", count: 1, turn_back: true, beat: "turn_back", engine: false,
        }), { believed, sensed });
      }
      const display = fr.act === "fight" ? "mock_charge" : fr.act === "mob" ? "mob" : "threaten";
      return finish("accept", [...likes, ...ctx] as ReasonCode[], basePlan({
        kind: "display", count: 1, display, beat: "threat_display", engine: true,
      }), { believed, sensed });
    }
    // counted routines: the give-up point
    if (counted) {
      const vest = !!info.vestibular;
      const bonus = vest ? 0 : W.gStamina * STAMINA_BONUS[s.endurance] + (atoms.has("stamina") ? W.gPowerStamina : 0);
      const nMax = Math.max(1, Math.round(W.gBase + W.gP * P + W.gE * E + W.gB * b + bonus));
      numbers.nMax = nMax;
      if (asked > nMax) {
        const why2: ReasonCode = vest ? "dizzy" : P === 0 && asked > W.boredAfter ? "bored" : "tired";
        return finish("partial", [why2, ...likes, ...ctx] as ReasonCode[], basePlan({
          kind: "routine",
          count: nMax,
          give_up_at: nMax,
          beat: why2 === "dizzy" ? "dizzy" : why2 === "tired" ? "yawn" : "bored",
          engine: info.engine,
        }), { believed, sensed });
      }
      return finish("accept", [...likes, ...ctx] as ReasonCode[], basePlan({ kind: "routine", count: asked, engine: info.engine }), {
        believed,
        sensed,
      });
    }
    const kind: Plan["kind"] = act === "warn_group" ? "alarm" : info.plan;
    return finish("accept", [...likes, ...ctx] as ReasonCode[], basePlan({
      kind,
      count: 1,
      engine: info.engine,
      ...(act === "warn_group" ? { beat: "alarm_call" as const } : {}),
      ...(place ? { place } : placeOfAct(act) ? { place: placeOfAct(act) } : {}),
    }), { believed, sensed });
  }

  // ------------------------------------------------------------------------------------------------- own way: its pick
  function ownWayPick(): string | null {
    const ok = (a: string) => a !== act && canDo(a, profile, state) === null;
    const tries: string[] = [];
    if (hazardDanger >= 0.5) tries.push("flee");
    if (state.hunters_here || believed) tries.push(b < -0.3 ? "hide" : "look_out");
    if (E < 0.4) tries.push("rest");
    if (Hn >= 0.6) tries.push(s.predator && state.stage !== "baby" ? "hunt" : "eat");
    if (P >= 0.5) {
      const playCat = profile.catalog.find((c) => c.kind === "play");
      tries.push(playCat ? playCat.id : "play");
    }
    const sig = profile.catalog.find((c) => c.kind === "signature");
    if (sig) tries.push(sig.id);
    if (w > 0.3) tries.push("explore");
    tries.push("groom", "look_out", "rest");
    return tries.find(ok) ?? null;
  }
}

/** Places some acts go to. */
function placeOfAct(act: string): PlaceId | undefined {
  switch (act) {
    case "hide":
      return "cover";
    case "drink":
    case "go_to_water":
    case "swim":
    case "dive":
      return "water";
    case "climb":
      return "high_ground";
    case "come":
      return "me";
    case "follow_group":
    case "join_group":
      return "group";
    case "sleep":
      return "den";
    default:
      return undefined;
  }
}

function placeAppeal(place: PlaceId | undefined, hz: { sev: number; worst: Hazard | null }): number {
  if (!place || !hz.worst) return 0;
  return HAZARD_SAFE[hz.worst.kind]?.includes(place) ? 0.4 * hz.sev : 0;
}

function dedupe(r: ReasonCode[]): ReasonCode[] {
  return [...new Set(r)];
}

function roundNumbers(n: DecisionNumbers): DecisionNumbers {
  const out = { ...n } as Record<string, number>;
  for (const k of Object.keys(out)) if (typeof out[k] === "number") out[k] = r4(out[k]);
  return out as unknown as DecisionNumbers;
}
