/* Ported from the apps' supabase/functions/_shared/animal-next.ts (AnimalDex 3.4 C34-TALK, 2026-12-09): keep the two in step. */
/// The one "what's next" an animal may offer under its reply (3.4 C34-TALK).
///
/// Owner 12-09: "keep things dynamic as possible without hardcoding fixed
/// routes to cater for ALL user types". The audit behind it (60 days, 172
/// labelled chats): hello-only 29%, play 19%, curiosity 15%, facts 14% (the
/// worst return), company 6%, problem or decision 10%; 14 steps set, 3 done;
/// 40 ready-made Trials started, 1 done. Pushing a step or a Trial at everyone
/// served the 10%.
///
/// So the animal answers what they asked, fully and truly, and then offers at
/// most ONE next thing that fits this person now, or none. What it may offer
/// is data the server builds (`next_options`), never prose: a related
/// question, its own Ark life, its Warmup (Training), its Trials, catching
/// one of its kind. The animal writes one hidden line, `NEXT: <type> | <label>`,
/// the server checks the type against the options it offered and sends
/// `done.next`; the apps draw it as one quiet chip under the reply. It
/// replaces the debate marker (debates are hidden in 3.4) and generalises the
/// Trial card. XP and points are never spoken.
///
/// Clients that draw the chip say "next" in supported_visuals; older builds
/// get none of this (their prompt is unchanged).

export const NEXT_TYPES = ["ask", "ark", "training", "trial", "catch"] as const;
export type NextType = typeof NEXT_TYPES[number];

export type NextOption = { type: NextType; about: string };

/// What `done.next` carries: the type, the label the chip shows (the animal's
/// words, in their language) and, for `ask`, the message a tap sends.
export type NextOffer = { type: NextType; label: string };

export type NextOptionsInput = {
  /// owner: their own animal; public: a species they hold no card of; visitor: someone else's.
  audience: "owner" | "visitor" | "public";
  holdsSpecies: boolean;
  greeting: boolean;
  call: boolean;
  /// A Trial is on screen (trial_context): the Trial is the next thing already.
  aboutTrial: boolean;
  /// The read says someone is hurting them or they are in danger, or a crisis.
  safety: boolean;
  /// The read: they would welcome something to do or try now.
  openToAction: boolean;
  /// The read: the message touches health, grief, mental health, sexuality,
  /// abuse, money, faith or politics.
  sensitive: boolean;
  /// 13 to 17 (or under-13, which never reaches here): stories and facts; no
  /// Trial on a sensitive topic.
  teen: boolean;
  /// settings.suggest_steps: off, no Trials or Training are offered.
  offersSteps: boolean;
  /// animal_chat_owner_progress.warmup.
  warmup: { available: boolean; passed: boolean } | null;
  /// Ready-made Trials this species has (the grounding's species_trials).
  readyTrials: number;
  /// The chat's own animal is alive on the Ark (ark_self status).
  arkAlive: boolean;
  /// Offers they let pass lately with this animal: never made again.
  letPass: readonly NextType[];
};

/// The options for this reply, in no order of preference: the animal picks
/// one that fits, or none.
export function buildNextOptions(input: NextOptionsInput): NextOption[] {
  if (input.call || input.aboutTrial || input.safety) return [];
  const passed = new Set(input.letPass);
  const options: NextOption[] = [];
  const add = (type: NextType, about: string) => {
    if (!passed.has(type)) options.push({ type, about });
  };
  add("ask", "a question they would love to ask you next, about what you just talked about (a tap sends it)");
  if (input.audience === "owner" && input.arkAlive) {
    add("ark", "your own life on the Ark today (a tap opens your place there)");
  }
  if (input.audience === "owner" && input.offersSteps && input.warmup?.available && !input.warmup.passed) {
    add("training", "your Warmup: a few quick questions on your lesson, for someone curious about how you live");
  }
  if (
    input.audience === "owner" && input.offersSteps && input.readyTrials > 0 && input.openToAction &&
    !(input.teen && input.sensitive)
  ) {
    add("trial", "your Trials: a real thing to try in their own life, your way, for someone working on something real");
  }
  if (input.audience === "public" && !input.holdsSpecies) {
    add("catch", "catching one of your kind in the wild (they hold no card of you yet; a tap opens the camera)");
  }
  return options;
}

/// The system prompt's rule (stable, cached): only for a build that draws the chip.
export const NEXT_RULES = [
  "What comes next — after you have answered what they asked, fully and truly, as yourself:",
  "- Offer at most ONE next thing that fits this person right now, picked from next_options (this turn's list); never",
  "  anything else, and never what is not there. Offer one whenever something truly fits: a curious person, a player,",
  "  someone who just said hello usually has one. None for someone who wants company or is telling you something hard.",
  "- Fit it to them: a curious person gets a question worth asking next; someone who opened with a hello may like your",
  "  Ark life; your Warmup suits someone curious about how you live; your Trials only for someone working on something",
  "  real in their life who sounds open to trying; catching one of your kind suits someone who loves your kind.",
  "- The app shows it as one small chip under your reply, from your NEXT line: write that line whenever you offer one,",
  "  or nothing shows. You need not mention it in your reply. Never a list of options, never a pitch, and never",
  "  points, XP or levels. Never repeat an offer they let pass.",
];

/// The hidden line, after the follow-ups (the output shape's last lines).
export const NEXT_OUTPUT_LINE =
  "   NEXT: <a type from next_options> | <the chip's words, at most 6, in their language, as the person would say them: for ask, training and trial a tap sends them as their message (\"How do you hunt at night?\", \"Show me your Warmup\"); for ark and catch a tap opens the place (\"See my place on the Ark\")>";

/// This turn's list for the prompt (the turn guide): data, not prose.
export function nextOptionsLines(options: readonly NextOption[]): string[] {
  if (options.length === 0) return ["next_options — none this time: write no NEXT line."];
  return [
    `next_options — at most one, or none: ${JSON.stringify(options.map((option) => ({ type: option.type, about: option.about })))}.`,
  ];
}

const NEXT_LINE = /^[-*\s]*NEXT:\s*([A-Za-z_]+)\s*(?:\|\s*(.*))?$/;
const LABEL_MAX = 60;

function cleanLabel(raw: string | undefined): string | null {
  const text = (raw ?? "")
    .replace(/[*_`#>]/g, "")
    .replace(/^["'“‘\s]+|["'”’\s]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!text) return null;
  if (/\b(xp|points?)\b/i.test(text)) return null;
  if (text.length <= LABEL_MAX) return text;
  const cut = text.slice(0, LABEL_MAX);
  const space = cut.lastIndexOf(" ");
  return `${(space > 20 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

/// Takes the NEXT line out of a finished reply (wherever it landed) and checks
/// it against the options this turn offered: a type not offered, an empty
/// label or one that speaks of points is dropped.
export function extractNextLine(raw: string, options: readonly NextOption[]): { raw: string; next: NextOffer | null } {
  let next: NextOffer | null = null;
  let found = false;
  const kept = raw.split("\n").filter((line) => {
    const match = NEXT_LINE.exec(line.trim());
    if (!match) return true;
    found = true;
    if (!next) {
      const type = match[1].toLowerCase() as NextType;
      const label = cleanLabel(match[2]);
      if (label && options.some((option) => option.type === type)) next = { type, label };
    }
    return false;
  });
  return { raw: found ? kept.join("\n") : raw, next };
}

/// The offers made with this animal lately that were never taken: from the
/// shown/tapped events (animal_chat_next_events), newest first.
export function offersLetPass(events: ReadonlyArray<{ type?: unknown; event?: unknown }>): NextType[] {
  const tapped = new Set<string>();
  const passed = new Set<NextType>();
  for (const row of events) {
    const type = typeof row.type === "string" ? row.type : "";
    if (!(NEXT_TYPES as readonly string[]).includes(type)) continue;
    if (row.event === "tapped") tapped.add(type);
    else if (row.event === "shown" && !tapped.has(type)) passed.add(type as NextType);
  }
  // A question is new each time: letting one pass never stops the next.
  passed.delete("ask");
  return Array.from(passed);
}
