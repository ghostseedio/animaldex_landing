// Web twin of AnimalDex supabase/functions/_shared/ark-orders/survival-talk.ts (app commit 55af0c200). Written by scripts/sync-orders-from-app.sh:
// import specifiers rewritten, nothing else. Re-run the script after the source changes; never edit this copy by hand.
// Survival world (lane SURVIVAL-SERVER, owner 2026-12-23): the talk path. What a person tells their animal that should last
// ("avoid dogs", "hunt mice first", "stay home", "stop hiding") becomes its standing plan (survival_plan_put_v1) or where a
// pet lives (survival_set_place_for_v1); "how are you", "what have you done", "who is near" are answered from its real facts.
//
//   survival_talk_v1  null unless survival_flow and survival_world are on for the person (then nothing here does anything).
//   The turn read     the order question gets planReadLines and may answer "plan"; no other model call, no word lists.
//   applyPlan         checked with the will engine's own rules, stored, and told to the animal as data (`ark_plan`).
//
// Pure apart from the `admin.rpc` it is handed: the web chat carries the same file.

import type { ArkSelfFacts } from "@/lib/ask-animaldex/ark-chat-self";
import { judgeOrder } from "@/ark-scene/will/judge";
import type { AnimalProfile, Order, PlaceId } from "@/ark-scene/will/types";
import type { OrderVocabulary } from "@/lib/ask-animaldex/ark-orders/acts";
import type { RawOrder } from "@/lib/ask-animaldex/ark-orders/parse";
import { resolveKind } from "@/lib/ask-animaldex/ark-orders/resolve";
import type { OrdersState } from "@/lib/ask-animaldex/ark-orders/store";
import { animalStateOf, buildOrder } from "@/lib/ask-animaldex/ark-orders/turn";

export type SurvivalTalkAdmin = {
  rpc: (name: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error?: { message?: string } | null }>;
};

/// One standing act, as survival_plans keeps it and the engine reads it (`say`: its own words, for the card; the engine skips it).
export type PlanItem = { act: string; kind?: string; animal_id?: string; place?: string; say?: string };

export type SurvivalTalk = {
  animalId: string;
  place: "home" | "wild" | "farm" | "zoo";
  /// A house animal that may go wild or come home.
  pet: boolean;
  near: Array<{ name: string; n: number }>;
  friends: Array<{ animalId: string; name: string }>;
  plan: { words: string; acts: PlanItem[] } | null;
  /// The last thing the engine recorded happening to it. `trials`: their Trials are why it went its way.
  last?: { kind: string; other: string; at: string; trials: boolean } | null;
};

/// The model's words for a standing act.
const DOES = ["hide", "rest", "stay", "avoid", "no_fights", "hunt", "join", "fight", "seek_mate", "no_mate"] as const;
type Does = (typeof DOES)[number];
const STAY_PLACES = ["water", "cover", "shade", "den", "group", "home", "high_ground"];

export type PlanChange = {
  add: Array<{ do: Does; kind?: string; place?: string; who?: string; words?: string }>;
  drop: Array<{ do: Does | "all"; kind?: string }>;
  home?: "home" | "wild";
};

export async function loadSurvivalTalk(admin: SurvivalTalkAdmin, params: { userId: string; captureId: string }): Promise<SurvivalTalk | null> {
  try {
    const { data, error } = await admin.rpc("survival_talk_v1", { p_user: params.userId, p_capture: params.captureId });
    if (error || !data || typeof data !== "object") return null;
    const d = data as Record<string, unknown>;
    if (typeof d.animal_id !== "string") return null;
    const list = (v: unknown) => (Array.isArray(v) ? v as Array<Record<string, unknown>> : []);
    const plan = d.plan as Record<string, unknown> | null | undefined;
    return {
      animalId: d.animal_id,
      place: d.place === "home" || d.place === "farm" || d.place === "zoo" ? d.place : "wild",
      pet: d.pet === true,
      near: list(d.near).flatMap((x) => (typeof x?.name === "string" ? [{ name: x.name, n: Number(x.n) || 1 }] : [])),
      friends: list(d.friends).flatMap((x) => (typeof x?.animal_id === "string" && typeof x.name === "string" ? [{ animalId: x.animal_id, name: x.name }] : [])),
      plan: plan && Array.isArray(plan.acts) ? { words: String(plan.words ?? ""), acts: plan.acts as PlanItem[] } : null,
      last: lastOf(d.last),
    };
  } catch {
    return null;
  }
}

/// Only "saved" is passed on: what would have changed a loss is never said in the animal's voice (no blame).
function lastOf(raw: unknown): SurvivalTalk["last"] {
  const e = raw as { kind?: unknown; other?: { name?: unknown } | null; at?: unknown; effect?: unknown } | null | undefined;
  if (!e || typeof e.kind !== "string" || typeof e.other?.name !== "string") return null;
  return { kind: e.kind, other: e.other.name, at: String(e.at ?? ""), trials: e.effect === "saved" };
}

const HAPPENED: Record<string, (other: string) => string> = {
  escaped: (o) => `you got away from a ${o}`,
  bitten: (o) => `a ${o} bit you and you got away`,
  caught: (o) => `you caught a ${o}`,
  missed: (o) => `a ${o} got away from you`,
  bit: (o) => `you bit a ${o} and it got away`,
  won: (o) => `you won a fight with a ${o}`,
  lost: (o) => `you lost a fight with a ${o}`,
};

/// A standing act in plain words, for the prompt (kinds are not named back: the stored words say them).
function described(item: PlanItem): string {
  if (item.act === "stay_apart") return item.kind || item.animal_id ? "avoid" : "no_fights";
  if (item.act === "join_group") return "join";
  if (item.act === "not_now_mate") return "no_mate";
  return item.act === "stay" && item.place ? `stay at ${item.place}` : item.act;
}

/// The extra question, appended to the order question (only for a person survival_talk_v1 answered).
export function planReadLines(talk: SurvivalTalk): string[] {
  const now = talk.plan ? `${JSON.stringify(talk.plan.words)} (${talk.plan.acts.map(described).join(", ")})` : "nothing";
  return [
    "",
    `Also: its standing plan now is ${now}. Only if they tell it how to live FROM NOW ON (something to keep doing until they say`,
    "otherwise), or to stop such a thing, also add \"plan\": {\"add\": [{\"do\": one of " + DOES.join("|") +
    ", \"kind\": the animal kind in singular English if one is meant, \"place\": one of " + STAY_PLACES.join("|") + " (for stay),",
    "\"who\": a friend's kind (for join), \"words\": that one thing in at most 5 words, in their language}], \"drop\": [{\"do\": the same",
    "names, or \"all\" to forget the whole plan, \"kind\"?}]" +
    (talk.pet ? `, "home": "home" if it should live at home now, "wild" if it should go out and live wild (it now lives ${talk.place})` : "") +
    "}. What they do not mention stays as it is.",
    "Leave out what does not apply. Something to do once is only an order: no \"plan\" key.",
  ];
}

export function parsePlanChange(raw: unknown): PlanChange | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const text = (v: unknown, max = 60) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : undefined);
  const items = (v: unknown) => (Array.isArray(v) ? v.slice(0, 6) as Array<Record<string, unknown> | null> : []);
  const does = (v: unknown): v is Does => (DOES as readonly unknown[]).includes(v);
  const add = items(r.add).flatMap((x) =>
    x && does(x.do) ? [{ do: x.do, kind: text(x.kind), place: text(x.place), who: text(x.who), words: text(x.words) }] : []
  );
  const drop = items(r.drop).flatMap((x) => (x && (does(x.do) || x.do === "all") ? [{ do: x.do as Does | "all", kind: text(x.kind) }] : []));
  const home = r.home === "home" || r.home === "wild" ? r.home : undefined;
  if (add.length === 0 && drop.length === 0 && !home) return null;
  return { add, drop, ...(home ? { home } : {}) };
}

const ACT_OF: Record<Does, string> = {
  hide: "hide",
  rest: "rest",
  stay: "stay",
  avoid: "stay_apart",
  no_fights: "stay_apart",
  hunt: "hunt",
  join: "join_group",
  fight: "fight",
  seek_mate: "seek_mate",
  no_mate: "not_now_mate",
};
/// The order act the will engine judges for a standing act (none: keeping clear is always possible).
const JUDGED: Partial<Record<Does, string>> = { hide: "hide", rest: "rest", stay: "go_to", hunt: "hunt", fight: "fight", seek_mate: "court" };
/// Reasons that will not pass with time: the plan is not stored and the animal says why.
const LASTING = new Set([
  "no_such_act", "body_cant", "no_contact", "too_young", "not_its_prey", "judged_dangerous", "eats_me", "outmatched", "not_a_rival",
  "too_far", "far_from_home",
]);

export type PlanOutcome = {
  kept: string[];
  stopped: string[];
  notPossible: Array<{ what: string; why: string[] }>;
  lives?: "home" | "wild";
  placeNotChanged?: string;
  notStored?: boolean;
  put: PlanItem[] | null;
};

const said = (x: { do: string; kind?: string; place?: string; who?: string }) =>
  [x.do.replace(/_/g, " "), x.kind ?? x.who ?? x.place].filter(Boolean).join(" ");

/// Settles and stores one change. `ordered`: the order judged this same turn (the plan never says yes where the reply says no).
export async function applyPlan(params: {
  admin: SurvivalTalkAdmin;
  userId: string;
  captureId: string;
  talk: SurvivalTalk;
  change: PlanChange;
  message: string;
  vocabulary: OrderVocabulary;
  facts: ArkSelfFacts;
  state: OrdersState;
  awake: ((ms: number) => boolean) | null;
  now: Date;
  ordered?: { act: string; decision: string; why: string[] } | null;
}): Promise<PlanOutcome> {
  const { admin, talk, change, vocabulary, facts, state } = params;
  const out: PlanOutcome = { kept: [], stopped: [], notPossible: [], put: null };
  const profile: AnimalProfile = { ...vocabulary.profile, animalId: talk.animalId };
  const animal = animalStateOf(facts, profile.species.zone, params.awake, params.now);

  if (change.home && talk.pet && change.home !== (talk.place === "home" ? "home" : "wild")) {
    const { error } = await admin.rpc("survival_set_place_for_v1", { p_user: params.userId, p_capture_id: params.captureId, p_place: change.home });
    if (error) out.placeNotChanged = String(error.message ?? "not_now").slice(0, 40);
    else out.lives = change.home;
  }

  const kindIds = new Map<string, string | null>();
  const kindId = async (name: string): Promise<string | null> => {
    const species = resolveKind(name, profile.species.zone);
    if (!species) return null;
    if (!kindIds.has(species.slug)) {
      const { data, error } = await admin.rpc("survival_kind_v1", { p_slug: species.slug });
      kindIds.set(species.slug, !error && typeof data === "string" ? data : null);
    }
    return kindIds.get(species.slug) ?? null;
  };

  // What is taken off and added is all that is sent: the database keeps the rest and settles contradictions
  // (survival_plan_change_v1, the same rule a tap on the card goes through).
  const current = talk.plan?.acts ?? [];
  const drops: Array<Record<string, unknown>> = [];
  const adds: PlanItem[] = [];
  for (const d of change.drop) {
    if (d.do === "all") {
      if (current.length === 0) continue;
      drops.push({ act: "*" });
      out.stopped.push(said(d));
      continue;
    }
    const kind = d.kind ? await kindId(d.kind) : null;
    const drop = {
      act: ACT_OF[d.do],
      ...(kind ? { kind } : {}),
      ...(d.do === "no_fights" ? { kinded: false } : d.do === "avoid" ? { kinded: true } : {}),
    };
    if (!current.some((a) => a.act === drop.act && (!kind || a.kind === kind) && (!("kinded" in drop) || Boolean(a.kind || a.animal_id) === drop.kinded))) continue;
    drops.push(drop);
    out.stopped.push(said(d));
  }

  for (const x of change.add) {
    const what = said(x);
    const item: PlanItem = { act: ACT_OF[x.do] };
    const name = x.kind ?? x.who;
    if (x.do === "avoid" || x.do === "hunt" || x.do === "fight") {
      const kind = name ? await kindId(name) : null;
      if (!kind) {
        out.notPossible.push({ what, why: ["unknown_kind"] });
        continue;
      }
      item.kind = kind;
    }
    if (x.do === "join") {
      const species = name ? resolveKind(name, profile.species.zone) : null;
      const friend = talk.friends.find((f) => species && resolveKind(f.name, profile.species.zone)?.slug === species.slug);
      if (!friend) {
        out.notPossible.push({ what, why: ["not_friends_yet"] });
        continue;
      }
      item.animal_id = friend.animalId;
    }
    if (x.do === "stay") item.place = x.place && STAY_PLACES.includes(x.place) ? x.place : "home";

    const act = JUDGED[x.do];
    if (act) {
      const ordered = params.ordered && (params.ordered.act === act || (x.do === "stay" && params.ordered.act === "stay")) ? params.ordered : null;
      let refused: string[] | null = null;
      if (ordered) {
        if (ordered.decision === "refuse" || ordered.decision === "cannot") refused = ordered.why;
      } else {
        const raw: RawOrder = {
          act,
          ...(name && (x.do === "hunt" || x.do === "fight") ? { target: name } : {}),
          ...(x.do === "stay" ? { place: item.place as PlaceId } : {}),
          tone: "neutral",
          from: "read",
        };
        const order: Order = buildOrder(raw, animal.zone);
        const d = judgeOrder(order, profile, animal, state.trust, state.recent, state.arkDay);
        if ((d.decision === "refuse" || d.decision === "cannot") && d.reasons.some((r) => LASTING.has(r))) refused = d.reasons.slice(0, 3);
      }
      if (refused) {
        out.notPossible.push({ what, why: refused });
        continue;
      }
    }

    adds.push({ ...item, say: (x.words ?? said(x)).slice(0, 60) });
    out.kept.push(what);
  }

  if (adds.length > 0 || drops.length > 0) {
    const { data, error } = await admin.rpc("survival_plan_change_v1", {
      p_user: params.userId,
      p_capture: params.captureId,
      p_words: params.message.trim().slice(0, 200),
      p_add: adds,
      p_drop: drops,
    });
    if (error) out.notStored = true;
    else out.put = ((data as { acts?: PlanItem[] } | null)?.acts) ?? [];
  }
  return out;
}

/// What happened to the plan, as data for this reply.
export function planOutcomeLines(out: PlanOutcome): string[] {
  const data = {
    you_will_keep_doing: out.notStored ? undefined : out.kept.length ? out.kept : undefined,
    you_will_stop: out.notStored ? undefined : out.stopped.length ? out.stopped : undefined,
    not_possible: out.notPossible.length ? out.notPossible : undefined,
    you_now_live: out.lives === "home" ? "at home with them" : out.lives === "wild" ? "out in the wild" : undefined,
    where_you_live_did_not_change: out.placeNotChanged,
    the_ark_did_not_take_it: out.notStored ? true : undefined,
  };
  if (Object.values(data).every((v) => v === undefined)) return [];
  return [
    `ark_plan — they told you how to live from now on, and it has been settled, as data: ${JSON.stringify(data)}. ` +
    "Answer in your own voice and words, short: what you will keep doing (or stop, or where you live now), and for anything not_possible " +
    "that you will not and why, from your own body and life, never from the codes (not_friends_yet: you would need to be friends first; " +
    "unknown_kind: you do not know that animal). It lasts until they change it, though hunger can make you break it. Never say it already " +
    "happened or how it turned out.",
  ];
}

/// Its real present, for "how are you", "what have you done", "who is near" (pets and farm animals too).
export function survivalFactLines(talk: SurvivalTalk): string[] {
  const data = {
    you_live: talk.place === "home" ? "at home with them" : talk.place === "farm" ? "on their farm" : talk.place === "zoo" ? "in the zoo" : "out in the wild",
    your_standing_plan: talk.plan?.words,
    animals_near_you: talk.near.length ? talk.near.map((x) => (x.n > 1 ? `${x.name} x${x.n}` : x.name)) : "none you know of",
    your_friends: talk.friends.length ? talk.friends.map((f) => f.name) : undefined,
    the_last_thing_that_happened: talk.last && HAPPENED[talk.last.kind]
      ? { what: HAPPENED[talk.last.kind](talk.last.other), when: talk.last.at, their_trials_with_you_are_why: talk.last.trials || undefined }
      : undefined,
  };
  return [
    `ark_now — your real present on the Ark, as data: ${JSON.stringify(data)}. When they ask how you are, what you have done or who is ` +
    "near, answer from this and your other ark facts only, in your own words; never invent an animal or an event, and never mention a person.",
  ];
}

/// Plain imperatives ("stay home") are read for a plan too, unless switched off (SURVIVAL_PLAN_PLAIN_READ=off).
export function survivalPlainReadOn(value: string | null | undefined): boolean {
  return (value ?? "").trim().toLowerCase() !== "off";
}
