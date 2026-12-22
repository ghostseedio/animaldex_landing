// Web twin of AnimalDex supabase/functions/_shared/ark-together-chain.ts (app commit 9717c9a58). Written by scripts/sync-orders-from-app.sh:
// import specifiers rewritten, nothing else. Re-run the script after the source changes; never edit this copy by hand.
/// Friends together (lane FRIENDS-TOGETHER, 2026-12-19; audits/friends-together/CONTRACT.md §2-4). The engine
/// (_shared/ark-ecology/together.ts, switch voyage_config.friends_together) writes, with every help between friends, the
/// CHAIN of what happened as facts: who noticed, with which sense, from what vantage, how far, how it warned, why a guard
/// worked, how it ended. The reads (migration 20270261100000, ark_together_chain_words) pass it on as CLOSED WORDS only
/// (kinds as species names, a distance band; never an id, a number or a person).
///
/// NO TEMPLATES PER SCENARIO (owner 12-19, memory ark-emergent-no-hardcoding): what is told is composed clause by clause,
/// each clause keyed by ONE fact of the chain (the notice by its sense, its vantage, its distance band, the signal, the
/// guard's reason, the outcome, the friendship it made). A chain nobody imagined still reads: a dolphin's echoes from the
/// water warning a seal, a vole's burrow hiding a lizard. These lines are the story WRITER's input (English facts for the
/// model); the chat and the story models tell it in the animal's own voice and language.

import { safeLabel } from "@/lib/ask-animaldex/ark-bond";

export const CHAIN_HOWS = ["lookout", "guard", "cover", "smoke"] as const;
export const CHAIN_SENSES = ["sight", "hearing", "smell", "vibration", "echo", "lateral", "electro"] as const;
export const CHAIN_VANTAGES = ["air", "high", "tall", "ground", "water"] as const;
export const CHAIN_SIGNALS = ["call", "flight", "presence", "burrow"] as const;
export const CHAIN_OUTCOMES = ["escaped", "abandoned"] as const;
export const CHAIN_WHYS = ["hunts_hunter", "bigger"] as const;
export const CHAIN_DIST_BANDS = ["right_by", "near", "far"] as const;

export type TogetherChain = {
  how: typeof CHAIN_HOWS[number];
  sense: typeof CHAIN_SENSES[number] | null;
  vantage: typeof CHAIN_VANTAGES[number] | null;
  signal: typeof CHAIN_SIGNALS[number] | null;
  outcome: typeof CHAIN_OUTCOMES[number] | null;
  why: typeof CHAIN_WHYS[number] | null;
  /// The helper's and the hunter's kinds, as names (the read resolved them).
  helperKind: string | null;
  hunterKind: string | null;
  /// right_by < 10 m, near < 30 m, far.
  distBand: typeof CHAIN_DIST_BANDS[number] | null;
  /// A befriended row's side of the save that made the friendship (the read's `side`): it was helped, or it helped.
  side: "helped" | "helper" | null;
};

const pick = <T extends string>(value: unknown, allowed: readonly T[]): T | null => allowed.find((a) => a === value) ?? null;

/// The read's `chain` object (ark_together_chain_words), cut to the closed words; null when it is not one. Anything else the
/// object might carry (ids, numbers, names of people) is never copied.
export function parseTogetherChain(raw: unknown): TogetherChain | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const c = raw as Record<string, unknown>;
  const how = pick(c.how, CHAIN_HOWS);
  if (!how) return null;
  return {
    how,
    sense: pick(c.sense, CHAIN_SENSES),
    vantage: pick(c.vantage, CHAIN_VANTAGES),
    signal: pick(c.signal, CHAIN_SIGNALS),
    outcome: pick(c.outcome, CHAIN_OUTCOMES),
    why: pick(c.why, CHAIN_WHYS),
    helperKind: safeLabel(c.helper_kind),
    hunterKind: safeLabel(c.hunter_kind),
    distBand: pick(c.dist_band, CHAIN_DIST_BANDS),
    side: c.side === "helped" || c.side === "helper" ? c.side : null,
  };
}

/// The distance band of a chain's metres (the reads' own rule, for tests and any TS caller).
export function chainDistBand(metres: number): TogetherChain["distBand"] {
  if (!Number.isFinite(metres) || metres < 0) return null;
  return metres < 10 ? "right_by" : metres < 30 ? "near" : "far";
}

// ---------------------------------------------------------------------------------------------------------------------
// Chat: the diary's facts (keys and closed words, never a sentence)

const HOW_FACT: Record<TogetherChain["how"], string> = {
  lookout: "kept_watch_and_warned",
  guard: "stood_guard",
  cover: "shared_its_burrow",
  smoke: "saw_the_fire_smoke_first",
};
const VANTAGE_FACT: Record<NonNullable<TogetherChain["vantage"]>, string | null> = {
  air: "the_air",
  high: "up_high",
  tall: "standing_tall",
  water: "the_water",
  ground: null,
};
const SIGNAL_FACT: Record<NonNullable<TogetherChain["signal"]>, string> = {
  call: "a_call",
  flight: "its_sudden_flight",
  presence: "standing_right_there",
  burrow: "letting_the_other_into_its_burrow",
};
const WHY_FACT: Record<NonNullable<TogetherChain["why"]>, string> = {
  hunts_hunter: "its_kind_hunts_the_hunters_kind",
  bigger: "it_is_much_bigger_than_the_hunter",
};

function an(name: string): string {
  return `${/^[aeiou]/i.test(name) ? "an" : "a"} ${name}`;
}

/// A help's chain as diary facts for the chat (ark-bond.ts socialDiaryFacts): the same facts whichever side reads it; `mine`
/// says whose side the row is (the helped animal reads `helped_by`, the helper reads `i_helped`).
export function togetherChainFacts(chain: TogetherChain, helped: boolean): Record<string, unknown> {
  const vantage = chain.vantage ? VANTAGE_FACT[chain.vantage] : null;
  return {
    how_the_help_went: HOW_FACT[chain.how],
    ...(chain.sense ? { noticed_with: chain.sense } : {}),
    ...(vantage ? { watching_from: vantage } : {}),
    ...(chain.distBand ? { how_close: chain.distBand } : {}),
    ...(chain.signal ? { warned_by: SIGNAL_FACT[chain.signal] } : {}),
    ...(chain.why ? { the_hunter_kept_away_because: WHY_FACT[chain.why] } : {}),
    ...(chain.helperKind ? (helped ? { helped_by: an(chain.helperKind) } : { i_helped_as: an(chain.helperKind) }) : {}),
    ...(chain.hunterKind ? { the_hunter: an(chain.hunterKind) } : chain.how === "smoke" ? { the_danger: "a_wildfire" } : {}),
    ...(chain.outcome ? { ended: chain.outcome === "abandoned" ? "the_hunter_gave_up" : "got_away" } : {}),
    nobody_told_anyone_to: true,
  };
}

/// The chat rule added when a diary entry carries a help's chain (never otherwise: older diaries read exactly as before).
export const TOGETHER_CHAT_RULE =
  "A help between friends (how_the_help_went, noticed_with, watching_from, warned_by, the_hunter_kept_away_because) is told as the chain it was, from your own side and in your own words: who noticed, how (that animal's own eyes, ears, nose or other sense, from where it was), how it let the other know, what the other did, how it ended. It is the animals' own doing, never because anyone was told to; kinds only, never a person or a name; mild, never a chase scene, a wound or a death.";

// ---------------------------------------------------------------------------------------------------------------------
// Stories: the writer's moment lines, composed clause by clause

type Side = "helped" | "helper";

function cap(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/// The notice clause by SENSE (what it noticed with), as the verb phrase on `obj` (the hunter, or the smoke).
function noticeVerb(sense: TogetherChain["sense"], obj: string, pos: string): string {
  switch (sense) {
    case "sight":
      return `saw ${obj}`;
    case "hearing":
      return `heard ${obj}`;
    case "smell":
      return `smelled ${obj}`;
    case "vibration":
      return `felt ${obj} coming through the ground`;
    case "echo":
      return `picked ${obj} up with ${pos} echoes`;
    case "lateral":
      return `felt ${obj} moving through the water`;
    case "electro":
      return `sensed ${obj} with ${pos} electric sense`;
    default:
      return `noticed ${obj}`;
  }
}

/// The notice clause's place by VANTAGE (none for the ground), then by distance band (only "far" adds anything).
function vantageWords(vantage: TogetherChain["vantage"], pos: string): string | null {
  switch (vantage) {
    case "air":
      return "from the air";
    case "high":
      return "from up high";
    case "tall":
      return `from ${pos} great height`;
    case "water":
      return "from the water";
    default:
      return null;
  }
}

/// The signal clause by SIGNAL: how the helped animal learnt of it (a lookout's call or its own flight; a guard's presence and a
/// burrow are told by the guard/cover line).
function signalWords(signal: TogetherChain["signal"], side: Side): string | null {
  const other = side === "helped" ? "you" : "your friend";
  const pos = side === "helped" ? "its" : "your";
  switch (signal) {
    case "call":
      return `called out to warn ${other}`;
    case "flight":
      return `took off, and ${pos} sudden flight told ${other} to run`;
    default:
      return null;
  }
}

/// The guard's reason clause by WHY.
function whyLine(why: TogetherChain["why"], side: Side, hunter: string): string | null {
  const subj = side === "helped" ? "it" : "you";
  switch (why) {
    case "hunts_hunter":
      return `${cap(side === "helped" ? "its" : "your")} kind hunts the ${hunter}'s kind, so the ${hunter} would not face ${subj}.`;
    case "bigger":
      return `${cap(side === "helped" ? "it is" : "you are")} much bigger than the ${hunter}, so the ${hunter} would not face ${subj}.`;
    default:
      return null;
  }
}

/// The outcome clause by OUTCOME.
function outcomeLine(outcome: TogetherChain["outcome"], side: Side, hunter: string | null, smoke: boolean): string | null {
  if (outcome === "abandoned") return hunter ? `The ${hunter} gave up and went away.` : "The hunter gave up and went away.";
  if (outcome === "escaped") {
    const who = side === "helped" ? "You" : "Your friend";
    return smoke ? `${who} got away from the fire in time.` : `${who} got away.`;
  }
  return null;
}

/// What happened, from the reader's side (`side`): the helped animal ("you got away") or the helper ("you warned your friend").
/// `friend` is the OTHER animal's kind from the reader's side (the helper's for the helped, the helped one's for the helper).
/// Mild by construction: no chase scene, no injury; kinds only.
export function togetherMomentLines(chain: TogetherChain, side: Side, friend: string | null): string[] {
  const smoke = chain.how === "smoke";
  const hunter = chain.hunterKind;
  const lines: string[] = [];
  // Opening: the danger, from the reader's side.
  if (smoke) lines.push(side === "helped" ? "Smoke from a wildfire was drifting your way." : `Smoke from a wildfire was drifting towards your friend${friend ? `, ${an(friend)}` : ""}.`);
  else if (hunter) lines.push(side === "helped" ? `${cap(an(hunter))} came close.` : `${cap(an(hunter))} came close to your friend${friend ? `, ${an(friend)}` : ""}.`);
  else lines.push(side === "helped" ? "Danger came close." : `Danger came close to your friend${friend ? `, ${an(friend)}` : ""}.`);
  // The helper, and what it noticed (lookout, smoke) or where it was (guard, cover).
  const subj = side === "helped" ? (friend ? `your friend, ${an(friend)},` : "a friend of yours") : "you";
  const pos = side === "helped" ? "its" : "your";
  const obj = smoke ? "the smoke" : "it";
  const signal = signalWords(chain.signal, side);
  if (chain.how === "lookout" || smoke) {
    const where = [vantageWords(chain.vantage, pos), chain.distBand === "far" ? "a long way off" : null].filter(Boolean).join(", ");
    const notice = `${subj} ${noticeVerb(chain.sense, obj, pos)}${where ? ` ${where}` : ""}`;
    lines.push(`${cap(notice)}${smoke && side === "helped" ? " before you did" : ""}${signal ? `, and ${signal}` : ""}.`);
  } else {
    // (Guard, cover: no notice; the friend was right there, and a burrow it let the other into.)
    lines.push(side === "helped" ? `${cap(subj)} was right there beside you.` : "You were right there beside your friend.");
    if (chain.signal === "burrow") lines.push(side === "helped" ? "It let you hide in its burrow." : "You let your friend hide in your burrow.");
  }
  const why = hunter ? whyLine(chain.why, side, hunter) : null;
  if (why) lines.push(why);
  const end = outcomeLine(chain.outcome, side, hunter, smoke);
  if (end) lines.push(end);
  lines.push("Nobody told anyone to do it: it was the animals' own doing.");
  return lines;
}
