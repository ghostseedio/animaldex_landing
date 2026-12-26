// Web twin of AnimalDex supabase/functions/_shared/ark-orders/turn.ts (app commit 4fab58b8f). Written by scripts/sync-orders-from-app.sh:
// import specifiers rewritten, nothing else. Re-run the script after the source changes; never edit this copy by hand.
// Orders (lane orders-chat, 2026-12-18; DESIGN.md §2): one chat turn's order, from what was read to what the animal is told.
//
//   RawOrder (the turn read's, or the pre-parser's)  →  Order (names resolved to kinds)  →  judgeOrder (pure, no tokens)
//   →  put (every judged order, any decision)  →  `ark_order` lines for the uncached user turn.
//
// The judge is the will engine (ark-will/judge.ts): rules, never a model. The animal's reply only SPEAKS the decision, as
// data in its prompt (never a canned sentence). Trust shows through behaviour and words only (a band, never a number).
//
// Pure apart from the `admin.rpc` it is handed: the web chat carries the same file.

import type { ArkSelfFacts } from "@/lib/ask-animaldex/ark-chat-self";
import { judgeOrder } from "@/ark-scene/will/judge";
import { trustBand } from "@/ark-scene/will/trust";
import { ZONES } from "@/ark-scene/will/habitat";
import type {
  AgeStage,
  AnimalProfile,
  AnimalState,
  Decision,
  Order,
  Plan,
  ReasonCode,
  TrustBand,
  Zone,
} from "@/ark-scene/will/types";
import { type OrderVocabulary } from "@/lib/ask-animaldex/ark-orders/acts";
import { neverMoves, outsideItsHome } from "@/lib/ask-animaldex/ark-orders/can-be-seen";
import type { OrdersAdmin } from "@/lib/ask-animaldex/ark-orders/gate";
import type { RawOrder } from "@/lib/ask-animaldex/ark-orders/parse";
import { resolveKind } from "@/lib/ask-animaldex/ark-orders/resolve";
import { targetRowOf } from "@/lib/ask-animaldex/ark-orders/mentions";
import { applyJudgeTrust, type OrderMoment, type OrdersState, orderRequestId, putOrder, putOrderMoment, type PutResult, temperBand } from "@/lib/ask-animaldex/ark-orders/store";
import { temperamentOf } from "@/ark-scene/will/hash";

// ---------------------------------------------------------------------------------------------------------------------
// Resolving the order

/// The judge's Order from a RawOrder: names resolved to kinds (a target, a danger's predator), the count and place kept.
export function buildOrder(raw: RawOrder, zone: Zone | null): Order {
  // (lane SERVER-MENTIONS) An order aimed at a mention is judged against that animal's own kind (the server's reading of its card).
  const aimed = raw.target_animal ? targetRowOf(raw.target_animal, zone) : null;
  const target = aimed ?? (raw.target ? resolveKind(raw.target, zone) : null);
  const predator = raw.claim?.predator ? resolveKind(raw.claim.predator, zone) : null;
  // A warning to its group says there is a danger: it is a claim the Ark checks, named or not.
  const claim = raw.claim ?? (raw.act === "warn_group" ? { kind: "danger" as const } : undefined);
  // "Go" with nowhere said is a wander: the scene has no place to send it to.
  const act = raw.act === "go_to" && !raw.place ? "explore" : raw.act;
  return {
    is_order: true,
    act,
    ...(raw.verb ? { raw_verb: raw.verb } : {}),
    ...(raw.count ? { count: raw.count } : {}),
    ...(raw.place && act === raw.act ? { place: raw.place } : {}),
    ...(raw.biome ? { biome: raw.biome } : {}),
    ...(target ? { target_kind: target.slug, target } : raw.target ? { target_kind: raw.target.toLowerCase() } : {}),
    ...(raw.target_animal && target ? { target_animal_id: raw.target_animal.id, target_near: raw.target_animal.near } : {}),
    // (lane ORDER-DISTANCE, `order_reach`: the measured distance replaces the zone rule in the judge)
    ...(raw.target_animal?.reach && target
      ? { target_reach: { ok: raw.target_animal.reach.ok, walk_m: raw.target_animal.reach.walk_m, reach_m: raw.target_animal.reach.reach_m, distance_m: raw.target_animal.reach.distance_m } }
      : {}),
    // (lane will-data) The named kind's own row rides on the claim: with it the judge can tell a warning that is IMPOSSIBLE for this
    // animal (a lion to a goldfish) from one that is merely unverified; an unresolved name stays unverified.
    ...(claim
      ? {
        claim: {
          kind: "danger" as const,
          ...(predator ? { predator: predator.slug, predator_row: predator } : claim.predator ? { predator: claim.predator } : {}),
        },
      }
      : {}),
    tone: raw.tone,
  };
}

const ENERGY = { fresh: 1, tired: 0.5, spent: 0.15 } as const;
const HUNGER = { hungry: 0.8, fed: 0.1, kept_fed: 0, not_tracked: 0.3 } as const;

function zoneOf(value: string | null | undefined, fallback: Zone): Zone {
  return value && (ZONES as readonly string[]).includes(value) ? value as Zone : fallback;
}

/// The animal's state for the judge, from the facts the chat already loaded (voyage_chat_self_facts): never a new read.
export function animalStateOf(facts: ArkSelfFacts, home: Zone, awake: ((ms: number) => boolean) | null, now: Date): AnimalState {
  const state = facts.state;
  const energyWord = facts.bond?.needs2?.energy ?? null;
  const hungry = state?.hunger === "hungry";
  const energy = facts.status === "recovering" || state?.health === "in_care" || state?.health === "recovering"
    ? ENERGY.spent
    : energyWord
    ? ENERGY[energyWord]
    : hungry
    ? ENERGY.tired
    : ENERGY.fresh;
  const stage: AgeStage = facts.age.stage === "young" ? "young" : facts.age.stage === "old" ? "old" : "adult";
  return {
    energy,
    hunger: HUNGER[state?.hunger ?? "not_tracked"] ?? HUNGER.not_tracked,
    stage,
    // A person steering it live is the put's to say (it refuses with `steered`).
    steered: false,
    dormant: state?.season === "dormant",
    ...(awake ? { asleep: !awake(now.getTime()) } : {}),
    zone: zoneOf(facts.place.zone, home),
    hunters_here: (state?.huntersHere.length ?? 0) > 0,
    predators_near: facts.orders?.predatorsNear ?? [],
    group_n: facts.orders?.groupN ?? 0,
    young_near: facts.family.livingYoung > 0,
    wounded: state?.health === "in_care" || state?.health === "recovering",
    // (Environment events: empty until that item ships; the judge already reads hazards.)
    hazards: [],
  };
}

/// (lane ORDER-EXPERIENCE) The judge's read of the animal when it was asked, as its order card keeps it: its temperament band (pure from
/// its id), how fresh and fed it is, the hunters and danger kinds near it, and how many of its kind are close. Pure.
export function orderMomentOf(animalId: string, state: AnimalState): OrderMoment {
  return {
    temper: temperBand(temperamentOf(animalId).bold),
    energy: state.energy >= 0.75 ? "fresh" : state.energy >= 0.3 ? "tired" : "spent",
    hungry: state.hunger >= 0.6,
    hunters_here: state.hunters_here === true,
    danger: (state.predators_near ?? []).slice(0, 2),
    group_n: Math.max(0, Math.min(11, Math.floor(state.group_n ?? 0))),
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// What the animal is told

/// What a refused write turns the decision into for the voice: the animal must not claim what the Ark did not take.
export type VoiceDecision = {
  decision: Decision["decision"];
  why: ReasonCode[];
  plan: Plan;
  /// The Ark would not take it now (a person steering it, too many orders): the animal says so, honestly.
  notTaken?: "steered" | "too_soon";
};

/// The put's refusal as what the animal tells them: someone steering it, or too many orders too fast. Anything else is a
/// quiet failure: the order was not written, so it does not claim to be acting.
export function voiceDecisionOf(decision: Decision, put: PutResult): VoiceDecision {
  const base: VoiceDecision = { decision: decision.decision, why: decision.reasons, plan: decision.plan };
  if (put.ok) return base;
  const none: Plan = { kind: "none", act: decision.plan.act, asked: decision.plan.asked, count: 0, give_up_at: null, engine: false };
  if (put.reason === "steered") return { decision: "cannot", why: ["steered"], plan: none, notTaken: "steered" };
  if (put.code === "cooling_down") return { decision: "refuse", why: ["not_now", "nagged"], plan: none, notTaken: "too_soon" };
  // Refusals and cannots need no write to be told truthfully; an accepted order that was not written is not acted.
  if (decision.decision === "refuse" || decision.decision === "cannot") return base;
  return { decision: "refuse", why: ["not_now"], plan: none, notTaken: "too_soon" };
}

/// The acts that are about a partner of its own kind ("mate with @Duck" was answered "not for pairing up with you": 26 December 2026).
const PAIRING: ReadonlySet<string> = new Set(["court", "seek_mate"]);

/// The user-turn lines for a judged order (replaces `ark_no_acting` for this turn): the decision as data and the rules for
/// speaking it. No sentence is fixed: the model words everything, in the chat's language.
export function arkOrderPromptLines(params: {
  raw: RawOrder;
  order: Order;
  voice: VoiceDecision;
  band: TrustBand;
  trust: { falseAlarms: number; trueAlarms: number };
  believed?: boolean;
  sensed?: boolean;
  groupNear?: number;
  /** (lane ORDER-EXPERIENCE, only while the story switch is on for this person) its temperament band and how many orders today. */
  temper?: "bold" | "steady" | "shy";
  ordersToday?: number;
}): string[] {
  const { raw, order, voice, band } = params;
  const plan = voice.plan;
  const asked = {
    act: order.act,
    their_words: raw.verb,
    times: raw.count,
    to: raw.place,
    habitat: raw.biome,
    at: order.target?.name ?? order.target_kind,
    // (lane SERVER-MENTIONS) the one animal they mentioned: its public name and kind (never a person, a username or an id)
    ...(raw.target_animal
      ? {
        that_animal: {
          name: raw.target_animal.name ?? undefined,
          kind: raw.target_animal.kindName ?? order.target?.name,
          in_your_part_of_the_land: raw.target_animal.near,
          // (lane ORDER-DISTANCE: how far it really is, in an animal's words, where it lives, and whether you can get there now)
          ...(raw.target_animal.reach ? reachWords(raw.target_animal.reach) : {}),
        },
      }
      : {}),
    warning: order.claim ? { danger: true, named: order.claim.predator ? (resolveKind(order.claim.predator, null)?.name ?? order.claim.predator) : undefined } : undefined,
  };
  const will = voice.decision === "accept" || voice.decision === "partial" || voice.decision === "own_way"
    ? {
      act: plan.act,
      times: plan.count > 1 || plan.asked > 1 ? plan.count : undefined,
      stop_after: plan.give_up_at ?? undefined,
      go_to: plan.place,
      toward: raw.target_animal && plan.target_animal_id ? (raw.target_animal.name ?? plan.target) : plan.target,
      how: plan.kind === "turn_back" ? "go to the first sign of danger and turn back" : plan.kind === "display" ? plan.display : undefined,
      ends_with: plan.beat,
      // (lane F-BEFRIEND: it goes and says hello; whether the other animal wants to be friends is the other animal's to say, later.)
      ...(plan.act === "befriend" ? { the_other_animal_decides_if_you_become_friends: true } : {}),
    }
    : undefined;
  const data = {
    they_asked: asked,
    decision: voice.decision,
    why: voice.why,
    you_will: will,
    instead_of_what_they_asked: voice.decision === "own_way" ? order.act : undefined,
    their_word_with_you: band,
    warnings_before: order.claim && (params.trust.falseAlarms > 0 || params.trust.trueAlarms > 0)
      ? { true: params.trust.trueAlarms, false: params.trust.falseAlarms }
      : undefined,
    you_believe_their_warning: order.claim ? params.believed : undefined,
    you_sense_the_danger_yourself: order.claim ? params.sensed : undefined,
    your_group_near: order.claim && params.believed ? params.groupNear : undefined,
    the_ark_did_not_take_it: voice.notTaken,
    your_temperament: params.temper,
    their_orders_to_you_today: params.temper && (params.ordersToday ?? 0) >= 2 ? params.ordersToday : undefined,
  };
  return [
    `ark_order — they asked you to do something on the Ark, and your own judgement has already settled it: the Ark acts it out now, with no button for them to press, so never offer it or ask them to confirm it. The settled decision, as data: ${
      JSON.stringify(data)
    }. Say it the way you would, in your own voice and your own words, in one or two sentences (more only if they also asked or said something else): what you will do, or will not, and why in your own terms, from how your kind lives and how you are right now, never from these codes. It has not happened yet: the Ark acts it out after this message, and the card under your words shows them what really happened. So say it as what you are about to do (for example, I'll go and look for something to eat), never as if it were already done and never how it turned out: no "I caught", "I found", "I ate", "I snatched", "I got there", and never invent what you find, catch or see on the way. Never claim more than "you_will": if it is less than they asked (stop_after), say you will stop there and why (dizzy, tired, bored) the way you would feel it; if the decision is refuse or cannot, you do not do it and you do not promise it later; if it is own_way, say what you do instead; if the_ark_did_not_take_it is set, say honestly that it cannot happen right now. Never a stage direction: no asterisks or italics, no "Spinning." as if it had happened, no sound effects; you are telling them, not performing it in the chat. Never mention numbers, scores, trust, rules, the engine or the reason codes. If "why" holds doesnt_trust or not_again, you no longer take their word or their warnings lightly: let it show plainly, without scolding or insulting them. If "why" holds no_such_danger, what they warned you of could not reach or hurt you where you live (the next code says why: it never comes near your kind, it lives somewhere else, or it could do you no harm): say from your own life and body that you are not afraid of that here, gently and never as a lesson, and do not warn anyone. If it holds judged_dangerous, say the danger from your own knowledge of your kind (what a bear, the cold or the heat would do to you). A warning you believe is one you act on: you tell your group.${
      raw.target_animal
        ? " They asked it about one animal they mentioned (that_animal): call it by its name as given there (never the @tag), from what your kind feels toward its kind; whether it is a friend or a stranger, and what it does back, is for it and the Ark to decide, so never claim how it will answer. Never mention a person, a username or an id." +
          (raw.target_animal.reach
            ? " that_animal also says how far away it really is (how_far) and where it lives (lives_by: its part of the land and the ground there). If you_go_over_there_first is set and you will do it, say plainly that you will head over to it where it lives and then do it (for example, I'll head over to the duck by the river), in your own words, never a distance in numbers. If too_far_for_you_to_get_to is set, it is farther than you can get to now: say so honestly in your own terms from how far it is and how your kind gets about, and do not promise to go later."
            : "")
        : ""
    }${
      PAIRING.has(order.act)
        ? ` They want you to pair up with another animal of your own kind on the Ark${
          raw.target_animal ? " (that_animal: another one, also when its name is the same as yours)" : ""
        }. The person is never the partner and never asks for themselves: speak about that animal, and never say that you will or won't pair up with the person.`
        : ""
    }${
      voice.why.includes("too_young") ? ' "too_young" means that you are not grown up yet: that is the reason, so say it.' : ""
    }${
      params.temper
        ? " Let your_temperament show in HOW you say it, never in what you decide: bold is sure of itself and a little cheeky, steady is plain and calm, shy is a little hesitant but willing. If their_orders_to_you_today is there, you may notice it lightly (not a complaint). Never promise how it will turn out: you do not know yet."
        : ""
    }`,
  ];
}

/// (lane ORDER-DISTANCE) The measured distance as the prompt's data: words only, never metres (the reply is the model's own words).
function reachWords(r: import("./reach").MentionReach): Record<string, unknown> {
  return {
    how_far: r.words.replace(/_/g, " "),
    lives_by: [r.place, r.zone].filter((x): x is string => !!x).map((x) => x.replace(/_/g, " ")).join(", ") || undefined,
    ...(r.ok && r.walk_m > 0 ? { you_go_over_there_first: true } : {}),
    ...(!r.ok ? { too_far_for_you_to_get_to: true } : {}),
  };
}

/// A turn with Orders on in which nothing was ordered (a question, a story, "what can I ask you?"): `ark_no_acting`'s
/// "nobody moves you by typing" is no longer true for this person, so this takes its place. Nothing happens because of this
/// message, so nothing is acted out in the chat; and what can be asked is for the animal to say, from its own life.
export function arkOrdersOpenPromptLines(): string[] {
  return [
    "ark_orders_open — people can ask you to do things on the Ark from this chat (go somewhere, rest, spin, warn your group, many things), and you always decide for yourself from your nature and how you are today: you may do it, do it your own way, or not at all, and they cannot know which in advance. Nothing is happening on the Ark because of this message, so never act anything out and never say it is happening: no stage directions in asterisks or italics, no \"Running.\" or \"Done.\" or \"On my way\", no sound effects. If they ask what they could ask you to do, tell them in your own words a few things your own kind really does in its life (never a list of buttons, never a promise), and that it is up to you.",
  ];
}

// ---------------------------------------------------------------------------------------------------------------------
// The turn

export type OrderTurn = {
  order: Order;
  decision: Decision;
  voice: VoiceDecision;
  put: PutResult;
  lines: string[];
  /// What the turn's timing log keeps.
  note: { act: string; decision: string; reasons: string[]; from: string; engine: boolean; put: string };
  /// After the response: the judge's own trust change, once (never when the put was a replay or did not happen).
  commit: () => Promise<void>;
  /// (lane ARK-AWARE) Judges another order for the same animal in the same state, nothing written (counter-offers: would it do THAT?).
  judgeAlso: (raw: RawOrder) => Decision;
};

/// Judges one order and writes it. Null when the animal cannot be judged at all (no row for its kind): then nothing is
/// said or written and the turn goes as it did before Orders.
export async function runOrderTurn(params: {
  admin: OrdersAdmin;
  userId: string;
  captureId: string;
  /// The chat turn's own request id (a retried turn is the same order).
  turnRequestId: string;
  raw: RawOrder;
  vocabulary: OrderVocabulary;
  facts: ArkSelfFacts;
  state: OrdersState;
  awake: ((ms: number) => boolean) | null;
  now: Date;
  /// The most the write may be waited for.
  putTimeoutMs?: number;
  /// (lane ARK-AWARE) The person talked it round after a refusal (ark-aware/negotiate.ts coaxNudge): judged with that nudge.
  coax?: Order["coax"];
}): Promise<OrderTurn | null> {
  const { raw, vocabulary, facts, state } = params;
  if (!facts.animalId || facts.status !== "alive") return null;
  const profile: AnimalProfile = { ...vocabulary.profile, animalId: facts.animalId };
  const animal = animalStateOf(facts, profile.species.zone, params.awake, params.now);
  const orderOf = (asked: RawOrder): Order => {
    const built = buildOrder(asked, animal.zone);
    if (neverMoves(profile.species.slug)) return { ...built, never_moves: true };
    const outside = outsideItsHome({ slug: profile.species.slug, home: facts.place.area }, built.place ? `${built.act}:${built.place}` : built.act);
    return outside ? { ...built, outside_home: true } : built;
  };
  const order: Order = params.coax ? { ...orderOf(raw), coax: params.coax } : orderOf(raw);
  const decision = judgeOrder(order, profile, animal, state.trust, state.recent, state.arkDay);
  const requestId = await orderRequestId(params.turnRequestId);
  const put = await Promise.race<PutResult>([
    putOrder(params.admin, { userId: params.userId, captureId: params.captureId, requestId, order, decision, rawVerb: raw.verb }),
    new Promise<PutResult>((resolve) => setTimeout(() => resolve({ ok: false, code: "error", reason: "timeout" }), params.putTimeoutMs ?? 1500)),
  ]);
  // (lane ORDER-EXPERIENCE) The moment it was asked, kept beside a new order for its card (the database keeps it only while the story
  // switch is on for this person). Best effort and short: the turn's cards are read at `done`, long after this.
  const moment = orderMomentOf(facts.animalId, animal);
  const storyOn = put.ok && !put.replay
    ? await putOrderMoment(params.admin, { userId: params.userId, captureId: params.captureId, requestId, moment })
    : false;
  const voice = voiceDecisionOf(decision, put);
  const lines = arkOrderPromptLines({
    raw,
    order,
    voice,
    band: trustBand(state.trust.trust),
    trust: { falseAlarms: state.trust.false_alarms, trueAlarms: state.trust.true_alarms },
    believed: decision.believed,
    sensed: decision.trust.pending_claim?.sensed,
    groupNear: animal.group_n,
    ...(storyOn ? { temper: moment.temper, ordersToday: state.recent.orders_today } : {}),
  });
  return {
    order,
    decision,
    voice,
    put,
    lines,
    note: {
      act: order.act,
      decision: voice.decision,
      reasons: voice.why.slice(0, 4),
      from: raw.from,
      engine: voice.plan.engine === true,
      put: put.ok ? (put.replay ? "replay" : "ok") : `${put.code}/${put.reason}`,
    },
    judgeAlso: (other: RawOrder) => judgeOrder(orderOf(other), profile, animal, state.trust, state.recent, state.arkDay),
    commit: async () => {
      if (put.ok && !put.replay) {
        await applyJudgeTrust(params.admin, {
          userId: params.userId,
          captureId: params.captureId,
          decision,
          arkDay: put.arkDay ?? state.arkDay,
        });
      }
    },
  };
}
