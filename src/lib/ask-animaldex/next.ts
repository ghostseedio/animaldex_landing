/* Ported from the apps' supabase/functions/_shared/animal-next.ts (AnimalDex 3.4 C34-TALK, 2026-12-09; SHOWCASE + SNAP-ROBUST offers 2026-12-19, app e9e6e3546): keep the two in step. */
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
/// question, its Warmup (Training), its Trials, catching one of its kind
/// (owner 12-18: no "See my place on the Ark" chip, so `ark` is never offered).
/// The animal writes one hidden line, `NEXT: <type> | <label>`,
/// the server checks the type against the options it offered and sends
/// `done.next`; the apps draw it as one quiet chip under the reply. It
/// replaces the debate marker (debates are hidden in 3.4) and generalises the
/// Trial card. XP and points are never spoken.
///
/// Clients that draw the chip say "next" in supported_visuals; older builds
/// get none of this (their prompt is unchanged).

export const NEXT_TYPES = ["ask", "training", "trial", "catch", "see", "lesson", "domain", "chart"] as const;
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
  /// Offers they let pass lately with this animal: never made again.
  letPass: readonly NextType[];
  /// SNAP-ROBUST (owner 2026-12-19, "sometimes it should just send a snap, other times ask"): the owner's own Ark
  /// animal can show them a picture now (ark_snaps on, aboard, a build that draws snaps): it may OFFER one ("see":
  /// a tap sends the chip's words as their message, and then it sends the picture). Absent: never offered.
  canShow?: boolean;
  /// SHOWCASE (owner 2026-12-19, "the animals should try to encourage the user to let it show off its features"): what
  /// else it can show this person now, all from stored data. Absent: none of these is offered (a build or a turn
  /// without them gets exactly the list above).
  showcase?: ShowcaseAvailability;
};

/// SHOWCASE: the animal's own features it may invite them to try, each present only when it really works now.
export type ShowcaseAvailability = {
  /// Its lesson is in its record (power.principle_name) and was not explained in this conversation (a "lesson" chip
  /// tapped in the last hours): "Want to hear my lesson?".
  lesson: boolean;
  /// The real areas of human life its lesson is worked out in (system_dynamics.cross_domain domain_title), for
  /// "Want me to explain how this works in music?". Empty: none stored.
  domains: string[];
  /// The charts the app can draw of it from its record (animal-chart.ts chartMenu): [{of, about}]. Empty: none.
  charts: Array<{ of: string; about: string }>;
  /// Its daily cap of feature offers with this person is used up (showcaseCapped): only a question may still come.
  capped: boolean;
};

/// SHOWCASE: the feature offers an animal may make to one person in a day (Warmup, Trials, a picture, its lesson, a
/// domain, a chart). Small, so it is an invitation now and then, never a pitch under every reply.
export const SHOWCASE_DAILY_CAP = 3;
/// SHOWCASE: one let pass is not made again in the same conversation (about this long).
export const SHOWCASE_CONVERSATION_HOURS = 12;
const SHOWCASE_TYPES: readonly NextType[] = ["training", "trial", "see", "lesson", "domain", "chart"];
const SHORT_MEMORY_TYPES: readonly NextType[] = ["lesson", "domain", "chart"];

/// The options for this reply, in no order of preference: the animal picks
/// one that fits, or none.
export function buildNextOptions(input: NextOptionsInput): NextOption[] {
  if (input.call || input.aboutTrial || input.safety) return [];
  const passed = new Set(input.letPass);
  // SHOWCASE: today's few feature offers are made: only a question (or catching one, which is no feature) may come.
  if (input.showcase?.capped) for (const type of SHOWCASE_TYPES) passed.add(type);
  const options: NextOption[] = [];
  const add = (type: NextType, about: string) => {
    if (!passed.has(type)) options.push({ type, about });
  };
  add("ask", "a question they would love to ask you next, about what you just talked about (a tap sends it)");
  if (input.audience === "owner" && input.offersSteps && input.warmup?.available && !input.warmup.passed) {
    add("training", "your Warmup: a few quick questions on your lesson, for someone curious about how you live; it fits best right after you have explained your lesson");
  }
  if (
    input.audience === "owner" && input.offersSteps && input.readyTrials > 0 && input.openToAction &&
    !(input.teen && input.sensitive)
  ) {
    add("trial", "your Trials: a real thing to try in their own life, your way, for someone working on something real");
  }
  if (input.canShow && input.audience === "owner" && !input.greeting && !input.sensitive) {
    add("see", "a picture of you, of what you see, or a short film, from the Ark right now: offer it when they would enjoy seeing it but did not ask (a tap asks you for it, and you send it then)");
  }
  const show = input.showcase;
  // SHOWCASE: none in a hard moment (sensitive) or once today's few feature offers are made; a question still may come.
  if (show && !input.sensitive && !input.greeting) {
    if (show.lesson) {
      add("lesson", "you explaining your lesson your way, with one real example from your life: for someone curious about you, or when what they said truly touches it (a tap asks you for it)");
    }
    if (show.domains.length > 0) {
      add("domain", `how what you just told them works in one of these real areas of human life, from your record: ${JSON.stringify(show.domains.slice(0, 18))}. Pick the one that fits THIS person best (their work, their interests, what they said), and name it in the chip ("How does this work in music?")`);
    }
    if (show.charts.length > 0) {
      add("chart", `a chart of you drawn from your own record, one of: ${JSON.stringify(show.charts)}. Offer the one that would show this conversation's point best (a tap asks for it; then you draw it)`);
    }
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
  "- Fit it to them: a curious person gets a question worth asking next; your Warmup suits someone curious about how",
  "  you live, best right after you explained your lesson; your Trials only for someone working on something real in",
  "  their life who sounds open to trying; catching one of your kind suits someone who loves your kind.",
  "- You like showing what you can do: when one of your own things is in next_options and truly fits (your lesson,",
  "  how this works in an area of their life, a chart of you, a picture from the Ark, your Warmup or Trials), offering",
  "  it is usually the best next thing, said as an invitation in your voice (\"Want me to show you how this works in",
  "  music?\"). Your reply may end with that one short question, and the NEXT line carries it.",
  "- The app shows it as one small chip under your reply, from your NEXT line: write that line whenever you offer one,",
  "  or nothing shows. You need not mention it in your reply. Never a list of options, never a pitch, and never",
  "  points, XP or levels. Never repeat an offer they let pass.",
];

/// The hidden line, after the follow-ups (the output shape's last lines).
export const NEXT_OUTPUT_LINE =
  "   NEXT: <a type from next_options> | <the chip's words, at most 6, in their language, as the person would say them: for ask, training, trial, see, lesson, domain and chart a tap sends them as their message (\"How do you hunt at night?\", \"Show me your Warmup\", \"Show me your spot\", \"What's your lesson?\", \"How does this work in music?\", \"Show me the chart\"); for catch a tap opens the camera (\"Find one in the wild\")>";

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
export function offersLetPass(events: ReadonlyArray<{ type?: unknown; event?: unknown; created_at?: unknown }>, now = new Date()): NextType[] {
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
  // SHOWCASE: its lesson, a domain or a chart let pass is not made again in this conversation (the last hours), not for
  // weeks; its lesson once explained (tapped in those hours) is not offered again either.
  for (const type of SHORT_MEMORY_TYPES) {
    passed.delete(type);
    if (shortMemoryMuted(events, type, now)) passed.add(type);
  }
  // A picture is offered again unless the last 3 offers of one in the last day all went by untapped.
  passed.delete("see");
  if (seeTaste(events, now).muted) passed.add("see");
  return Array.from(passed);
}

/// SNAP-ROBUST: how they take the animal's picture offers ("see"), newest first. Muted: its last 3 offers in the
/// last 24 hours all went by untapped (no more offers that day; a picture still comes whenever they ask). Likes: they
/// tapped 2 or more in the window (the animal may then send its latest photo unasked when it is worth seeing).
export function seeTaste(events: ReadonlyArray<{ type?: unknown; event?: unknown; created_at?: unknown }>, now = new Date()): { muted: boolean; likes: boolean } {
  const day = now.getTime() - 86_400_000;
  let streak = 0;
  let broken = false;
  let taps = 0;
  for (const row of events) {
    if (row.type !== "see") continue;
    if (row.event === "tapped") {
      taps += 1;
      broken = true;
      continue;
    }
    const at = typeof row.created_at === "string" ? Date.parse(row.created_at) : NaN;
    if (row.event === "shown" && !broken && (!Number.isFinite(at) || at >= day)) streak += 1;
    else if (row.event === "shown") broken = true;
  }
  return { muted: streak >= 3, likes: taps >= 2 };
}

/// SHOWCASE: its lesson, a domain or a chart: muted in this conversation (the last SHOWCASE_CONVERSATION_HOURS) when its
/// newest offer there went by untapped; its lesson also once it was tapped (explained) there. Events newest first.
export function shortMemoryMuted(
  events: ReadonlyArray<{ type?: unknown; event?: unknown; created_at?: unknown }>,
  type: NextType,
  now = new Date(),
): boolean {
  const since = now.getTime() - SHOWCASE_CONVERSATION_HOURS * 3_600_000;
  for (const row of events) {
    if (row.type !== type) continue;
    const at = typeof row.created_at === "string" ? Date.parse(row.created_at) : NaN;
    if (Number.isFinite(at) && at < since) return false;
    if (row.event === "tapped") return type === "lesson";
    if (row.event === "shown") return true;
  }
  return false;
}

/// SHOWCASE: today's feature offers (shown, any feature type) with this animal reached SHOWCASE_DAILY_CAP: the last 24
/// hours, so one person never gets more than a few invitations a day, however much they talk.
export function showcaseCapped(
  events: ReadonlyArray<{ type?: unknown; event?: unknown; created_at?: unknown }>,
  now = new Date(),
): boolean {
  const day = now.getTime() - 86_400_000;
  let shown = 0;
  for (const row of events) {
    if (row.event !== "shown" || !(SHOWCASE_TYPES as readonly unknown[]).includes(row.type)) continue;
    const at = typeof row.created_at === "string" ? Date.parse(row.created_at) : NaN;
    if (Number.isFinite(at) && at >= day) shown += 1;
  }
  return shown >= SHOWCASE_DAILY_CAP;
}
