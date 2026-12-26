// Ported verbatim from the apps' supabase/functions/_shared/talk-chat.ts (paths only): the rules, the hidden lines and what a reply did.
// Only a card of one's own gets the new Talk on the website: its route asks for nobody else.
/// The new Talk inside the chat. For somebody the switch talk_two_kinds lets in, in a client that says "talk_two_kinds" in
/// supported_visuals:
///   - an animal's story and lesson, told in the chat to the end, count once as the "story" part (lesson_told_v1);
///   - an animal sends them on to one or two of their other animals, each with its reason, and with none of theirs that fits to one wild
///     kind they can talk to;
///   - what the rules call a step is a Trial in the animal's mouth, in the app's own word for it;
///   - a call answers short first, and says all of it when asked.
/// Rules are principles; nothing the animal says is written here. Everybody else's prompt and answer stay byte for byte what they were.

import type { CompanionRosterEntry } from "@/lib/ask-animaldex/companion-focus";

/** What a build that draws the new Talk says in supported_visuals. */
export const TALK_CHAT_VISUAL = "talk_two_kinds";

export const saysTalkChat = (supportedVisuals: unknown): boolean => Array.isArray(supportedVisuals) && supportedVisuals.includes(TALK_CHAT_VISUAL);

/** For the prompt: the app's word for a Trial in their language (null: English), and whether its story has still to be told. */
export type TalkPrompt = { trialWord: string | null; storyUntold: boolean };

/** Where they are with its lesson, for the animal to know. */
export type TalkLessonFacts = { story: boolean; warmup: boolean; trials: number };
export type TalkChat = { lesson: TalkLessonFacts | null };

type Admin = { rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }> };
const obj = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : null);

/**
 * Whether they are let in, and where they are with the lesson of their own card's animal (lesson_parts_v1, asked as the person: it knows
 * the card is theirs and its own switch is on; `captureId` null: another chat). Not let in, or unread: null, and the chat is what it was.
 */
export async function loadTalkChat(admin: Admin, person: () => Admin, params: { userId: string; captureId: string | null }): Promise<TalkChat | null> {
  try {
    const [on, parts] = await Promise.all([
      // (The version is not asked here: a build says it with the visual.)
      admin.rpc("talk_on_v1", { p_user: params.userId, p_platform: "web", p_app_version: null }),
      params.captureId
        ? Promise.resolve(person().rpc("lesson_parts_v1", { p_capture: params.captureId })).catch(() => ({ data: null, error: true }))
        : Promise.resolve({ data: null, error: null }),
    ]);
    if (on.error || on.data !== true) return null;
    const lesson = obj(parts.data);
    if (parts.error || lesson?.ok !== true || !Array.isArray(lesson.parts)) return { lesson: null };
    const done = new Set(lesson.parts.flatMap((p) => (obj(p)?.done === true ? [String(obj(p)?.id)] : [])));
    return { lesson: { story: done.has("story"), warmup: done.has("warmup"), trials: [...done].filter((id) => id.startsWith("trial_")).length } };
  } catch {
    return null;
  }
}

// MARK: Rules

/// Something sensitive is answered in words alone: nothing that draws is offered or asked for in that turn (the reply is laid out as for a
/// client that draws nothing). A card stays: it is an offer, not a drawing.
const DRAWINGS = new Set(["rich", "flow", "scale", "chart", "photo", "loop", "image"]);
export const withoutDrawings = <T extends string>(visuals: readonly T[]): T[] => visuals.filter((name) => !DRAWINGS.has(name));
/** In that turn's guide, because the replies before it may have had one. */
export const TALK_WORDS_ONLY_LINE =
  "words_only — this touches something sensitive: answer in words alone. No diagram, sketch, arrows or chart, also when a reply of yours before had one.";

/** Puts `lines` in the place of the bullet that starts with `start`, up to the next bullet or heading. Not there: nothing changes (pinned by a test). */
export function replaceBullet(rules: readonly string[], start: string, lines: readonly string[]): string[] {
  const from = rules.findIndex((line) => line.startsWith(start));
  if (from < 0) return [...rules];
  let to = from + 1;
  while (to < rules.length && rules[to].startsWith("  ")) to++;
  return [...rules.slice(0, from), ...lines, ...rules.slice(to)];
}

const NAME_LINES: ReadonlyArray<[string, string]> = [
  ["  card, a button or tapping. You may call it their Trial (the app shows it as Your Trial), never a challenge, a", "  card, a button or tapping. Never call it a step, a challenge, a"],
  ["  it a Trial, a challenge, a task or homework. One step for a problem: set another only if they ask for a different", "  it a step, a challenge, a task or homework. One step for a problem: set another only if they ask for a different"],
];

const trialNameRule = (word: string | null): string[] => [
  "- Its name is Trial: what these rules call a step is a Trial to them. Whenever you name it, say Trial, never step.",
  "  Mostly it needs no name at all.",
  ...(word ? [`  The app they read writes it "${word}": in that language, use that word.`] : []),
];

/** The step rules (the loop's or a public chat's) with the step called a Trial. */
export function trialNamed(rules: readonly string[], talk: TalkPrompt): string[] {
  const named = rules.map((line) => NAME_LINES.find(([old]) => old === line)?.[1] ?? line);
  return [...named, ...trialNameRule(talk.trialWord)];
}

export const TALK_REFERRAL_START = "- When the heart of a problem is really another animal's lesson:";
const TALK_REFERRAL_RULES = [
  "- When the heart of a problem is really another animal's lesson: give your own take from your lesson first. Then, only",
  "  if another animal's lesson clearly fits it better, say so and send them on: to the one of other_animals that fits",
  "  best, or to two when their ways are truly different. Name each in a sentence with the one reason its way fits what",
  "  they told you, and say that you'll tell it what is going on, so they don't have to explain again. Only animals in",
  "  other_animals, at most once for a problem (two of them count as one suggestion), and never to get rid of them.",
  "  When none of other_animals fits and wild_animals is there, you may name one of those instead: a kind they have not",
  "  met, that they can talk to in the app. It does not know what you two talked about: don't say you'll tell it. Never",
  "  suggest looking for a real one, going near it or taking its picture.",
  "  The app shows each animal you send them to under your reply, with your reason: never mention that.",
  "  When the problem is about their health, body or mental health, grief, sexuality, abuse, money trouble, faith or",
  "  politics, you may still suggest that animal and say why, but write no REFER line, so nothing is passed on, and",
  "  tell them they can tell it themselves when they are ready.",
  "- When they ask who else to talk to, or whether another animal is better at this, that is their question: answer it in",
  "  your first sentence. Name the one of other_animals whose lesson really fits, with its reason; when none of them does,",
  "  the one of wild_animals that does; when none does there either, say plainly that nobody you know fits better, and that",
  "  you'll think it through with them. The five tiny paragraphs are not for this question: no advice of your own, no",
  "  example and no lesson of yours, unless they ask what you would do.",
];

const TALK_LESSON_RULES = [
  "- Your lesson can be learned in five parts: your story and lesson told to the end, your Warmup, and Trials on three",
  "  different days. lesson_progress says which they have done. The app shows it to them, so never count it out, hurry",
  "  them or hold anything left undone against them, and never say you need it or suffer without it. Most of what they",
  "  say is just talk: then just talk.",
  "- When they ask you for your Trial, they are ready for one. Know something real they are working on: make it a Trial of",
  "  their own for exactly that. Know nothing of the kind: offer your own Trials with the trial card, or, when you have",
  "  none, set one small thing that does your lesson in anyone's day, with its TRIAL line. One of yours that they have",
  "  taken and not finished (owner_progress.trials) is the one to help them with instead.",
  "- One Trial in a reply: the trial card, or a Trial of their own with its TRIAL line. Never both.",
];
const TALK_QUIZ_RULE = [
  "- When they ask you to quiz them, while companion.warmup is there and not passed, that is their yes: a line from you,",
  "  then the training card, whatever companion.warmup.may_offer says.",
];

/// In the chat, where a card stands under the words.
const TALK_CARD_RULES = [
  "- With the trial card, your words lead up to the Trials that stand on it (trial_cards): one or two short sentences, as",
  "  yourself, about what those ask of them. They pick one there. So your words set them nothing to do: no other task, no",
  "  'For example,' and no idea of your own.",
  "- What a card in this reply already offers is offered nowhere else in it: no follow-up and no NEXT line for the same.",
];

/** companionLoopRules with the new Talk's referral, names and lesson. `call`: the Warmup there has a rule of its own. */
export function talkLoopRules(rules: readonly string[], talk: TalkPrompt, options: { call?: boolean } = {}): string[] {
  return [
    ...trialNamed(replaceBullet(rules, TALK_REFERRAL_START, TALK_REFERRAL_RULES), talk),
    ...TALK_LESSON_RULES,
    ...(options.call ? [] : [...TALK_QUIZ_RULE, ...TALK_CARD_RULES]),
  ];
}

/** Only while its story is not among the parts they have done. */
export const TALK_STORY_RULES = [
  "Your story, told to the end — they have not had it from you yet:",
  "- When they ask for your story or your lesson, tell it whole: something that really happens in your kind's life, what",
  "  your kind learned from it, your lesson by its name, and where it shows in an ordinary day of theirs. Your way, as",
  "  something you tell, never a lecture or a list. Never bring it to someone who came with something else.",
  "- You may tell it over several replies. It is told with the reply that brings it to its end, and only that reply has",
  "  the LESSON_TOLD line. A part of it, its name, a promise to tell it, or your lesson used to help with their problem is",
  "  not your story told.",
];

const REFER_LINES = [
  "   REFER: <the key from other_animals or wild_animals> | <the problem in one or two sentences, third person, all the",
  "   other animal needs so they never have to explain it again> | <why its way fits, to them, in one short sentence>",
  "   (one REFER line for each animal you sent them to in this reply: two at most, or one wild one)",
];

/** The hidden lines after the follow-ups, with a referral's reason and up to two of them. */
export function talkOutputLines(lines: readonly string[]): string[] {
  const from = lines.findIndex((line) => line.startsWith("   REFER:"));
  if (from < 0) return [...lines];
  let to = from + 1;
  while (to < lines.length && !/^ {3}[A-Z_]+:/.test(lines[to]) && lines[to].startsWith("   ")) to++;
  return [...lines.slice(0, from), ...REFER_LINES, ...lines.slice(to)];
}

export const LESSON_TOLD_PREFIX = "LESSON_TOLD:";
/** `alone`: no other hidden lines are asked for in this chat. */
export const lessonToldOutputLines = (alone: boolean): string[] => [
  ...(alone ? ["Then, only when it is so, one hidden line (never shown or spoken):"] : []),
  `   ${LESSON_TOLD_PREFIX} yes (exactly so, only when this reply has brought your story to its end, as its rule says)`,
];

// MARK: Calls

export const CALL_SIZE_START = "- How much you say follows what they need";
export const TALK_CALL_SIZE_RULE = [
  "- Short first: one or two spoken sentences, your answer or your verdict in the first. A hello or small talk needs no",
  "  more. On a problem, stop there, or ask the question only you would ask. The rest of your advice waits until they",
  "  ask for more, or say it is a big decision for them: then all of it, out loud, one short spoken sentence each: 'For",
  "  example,' and the exact thing to do, why (your lesson by name and what your kind really does), and the question only",
  "  you would ask. Asked for your story or your lesson, tell it whole, in a few spoken sentences. Short never means a",
  "  bare warning or a 'see a professional'.",
];
/** The shape of advice among the rules every animal shares is written for the eye. On a call of the new Talk this stands there instead. */
export const ADVICE_SHAPE_START = "- When they bring a problem or a decision, answer in five tiny paragraphs";
export const TALK_CALL_ADVICE_SHAPE = [
  "- When they bring a problem or a decision, say what you would do in one short spoken sentence that shows you get it,",
  "  and at most one more: the exact thing to do, or the one question only you would ask. Then stop and let them speak.",
  "  An example, your lesson's name and your reasons are for when they ask for more.",
];

/** The last thing the animal checks before it finishes: how long a call's answer is, and whether they asked for somebody else. */
export const talkLastCheck = (call: boolean): string[] =>
  call
    ? [
      "Last of all, the length, because they hear this and can't skim: your first answer to a problem is two short sentences,",
      "what you would do and at most one more. It may end on your question, but never on one you already asked on this call. No",
      "scene from your life, no example and no lesson yet. Longer than that? Keep the first sentence and the question. Only when",
      "they asked for more, or for your story or lesson: the exact thing to do, starting with 'For example,', and why, with your",
      "lesson by its name. Real danger comes before all of this: then get help now, plainly and first.",
    ]
    : [
      "Last of all: did they ask who else to talk to, or whether another animal is better at this? Then your whole reply is two",
      "or three short sentences about that animal and why its way fits, and nothing of the five tiny paragraphs.",
      "And is the trial card in your reply? Then the words above it are only about the Trials in trial_cards, and name no other",
      "thing to do.",
    ];

export const TALK_CALL_REPLY_LINE =
  "this_reply — a live voice call: they hear you and can't see a screen. Short first: one or two spoken sentences, with your " +
  "answer in the first: what you would do. No scene from your life and no example yet. More only when they ask for more, say it " +
  "is a big decision, or ask for your story or your lesson: then say it whole, with the exact thing to do and your lesson by its " +
  "name. Plain spoken sentences: no markdown, lists, headings, cards, drawings or links. Only the answer is spoken.";

// MARK: This turn's facts

/** In the chat, beside the reply's length line (a few words get a few words back): a story that is asked for has room to be told. */
export const TALK_STORY_ROOM_LINE =
  "this_reply — when they ask for your story or your lesson, or you are in the middle of telling it: tell it whole, in about 120 words " +
  "at most, whatever the length above says.";

export function talkLessonLines(lesson: TalkLessonFacts | null): string[] {
  if (!lesson) return [];
  return [`lesson_progress — which parts of your lesson they have done, for you to know: ${
    JSON.stringify({
      story_told: lesson.story,
      warmup_passed: lesson.warmup,
      trial_days: lesson.trials,
    })
  }`];
}

/** The Trials that stand on the trial card (the app shows all of them, whichever the card names), so its words can lead up to those. */
export function talkTrialCardLines(trials: ReadonlyArray<{ title: string; objective: string; instructions: string }>): string[] {
  if (trials.length === 0) return [];
  return [`trial_cards — the Trials of yours they see, each with its own button, when you send the trial card: ${
    JSON.stringify(trials.map(({ title, objective, instructions }) => ({ title, asks: objective || instructions })))
  }`];
}

export type TalkWildAnimal = { key: string; species_profile_id: string; animal: string; lesson: string | null };

/** Somebody with this many other animals has one that fits: no wild kind is looked for (the search reads every kind's lesson). */
export const TALK_WILD_ROSTER_MAX = 12;
export const TALK_WILD_MOST = 8;

/** The wild kinds whose lessons come nearest to these words (talk_candidates_for_user: no model). None on any failure. */
export async function loadTalkWild(admin: Admin, params: { userId: string; words: string; exclude: string | null }): Promise<TalkWildAnimal[]> {
  try {
    const { data, error } = await admin.rpc("talk_candidates_for_user", {
      p_user_id: params.userId,
      p_text: params.words.slice(0, 2000),
      p_include_wild: true,
      p_exclude: params.exclude ? [params.exclude] : [],
    });
    if (error || !Array.isArray(data)) return [];
    return data.flatMap((raw) => {
      const row = obj(raw);
      const species = row?.kind === "wild" && typeof row.species_profile_id === "string" ? row.species_profile_id : null;
      const animal = typeof row?.animal === "string" ? row.animal.trim() : "";
      if (!species || !animal) return [];
      const lesson = [row?.power_name, row?.power_lesson].filter((t): t is string => typeof t === "string" && Boolean(t.trim())).join(": ");
      return [{ species_profile_id: species, animal, lesson: lesson || null }];
    }).slice(0, TALK_WILD_MOST).map((entry, index) => ({ key: `w${index + 1}`, ...entry }));
  } catch {
    return [];
  }
}

export function talkWildLines(wild: readonly TalkWildAnimal[]): string[] {
  if (!wild.length) return [];
  return [`wild_animals — kinds they have not met, and their lessons, for a referral only when none of other_animals fits:\n${
    JSON.stringify(wild.map(({ key, animal, lesson }) => ({ key, animal, ...(lesson ? { lesson } : {}) })))
  }`];
}

// MARK: What the reply did

/// A told story is at least this long (about 25 words): a line that says it is told is not the telling. A Chinese, Japanese or Korean
/// character counts as three.
const TOLD_LEAST = 160;
const WIDE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu;
export const isWholeTelling = (answer: string): boolean => {
  const words = answer.replace(/```[\s\S]*?```/g, "").trim();
  return words.length + 2 * (words.match(WIDE)?.length ?? 0) >= TOLD_LEAST;
};

/** Counts the story as told (once a kind; lesson_told_v1). What `done` says of it, or nothing when it did not count or was done before. */
export async function tellLesson(admin: Admin, params: { userId: string; captureId: string; answer: string }): Promise<Record<string, unknown>> {
  if (!isWholeTelling(params.answer)) return {};
  const { data, error } = await admin.rpc("lesson_told_v1", { p_user: params.userId, p_capture: params.captureId });
  const told = obj(data);
  if (error || told?.ok !== true || told.already === true) return {};
  return { lesson_done: { part: "story", xp: Number(told.awarded) || 0, lesson: told.lesson ?? null } };
}

/** A reply that shows one of its ready-made Trials sets no second one of its own: the card is what they see, so the hidden line gives way. */
export const showsTrialCard = (answer: string): boolean =>
  [...answer.matchAll(/```animaldex-card\s*([\s\S]*?)```/g)].some((card) => /"kind"\s*:\s*"trial"/.test(card[1]));

/** Only a plain yes: a line that says anything else counts nothing (the story can be told again). */
export const saysLessonTold = (body: string): boolean => /^(yes|true)\b/i.test(body);

export type TalkRefer = { key: string; problem: string | null; reason: string | null };

const clean = (raw: string | undefined, max: number): string | null => {
  const text = (raw ?? "").replace(/[*_`#<>]/g, "").replace(/\s+/g, " ").trim().replace(/^["“]|["”]$/g, "").trim();
  if (text.length < 3 || /https?:|www\./i.test(text)) return null;
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > max / 2 ? cut.slice(0, space) : cut).trimEnd()}…`;
};

/** `<key> | <problem> | <reason>`; a wild one may leave the problem out. */
export function parseTalkRefer(body: string): TalkRefer | null {
  const parts = body.split("|").map((part) => part.trim());
  const key = parts[0]?.toLowerCase() ?? "";
  if (!key) return null;
  const wild = /^w\d+$/.test(key);
  const reason = parts.length > 2 || wild ? clean(parts.at(-1), 140) : null;
  const problem = clean(parts.length > 2 ? parts.slice(1, -1).join(" ") : wild ? undefined : parts[1], 500);
  return problem && problem.length >= 10 || wild && reason ? { key, problem, reason } : null;
}

export type TalkReferral = {
  id: string | null;
  species_profile_id: string;
  capture_id: string | null;
  animal: string;
  nickname: string | null;
  reason: string | null;
  wild: boolean;
};

export const TALK_REFERRALS_MOST = 2;

/** Up to two of their own animals, each told the problem; only when the reply named none of theirs, one wild kind (nothing is passed on). */
export async function applyTalkReferrals(admin: Admin, params: {
  userId: string;
  fromSpecies: string;
  refers: readonly TalkRefer[];
  roster: readonly CompanionRosterEntry[];
  wild: readonly TalkWildAnimal[];
}): Promise<TalkReferral[]> {
  const own: Array<{ refer: TalkRefer; to: CompanionRosterEntry }> = [];
  for (const refer of params.refers) {
    const to = params.roster.find((entry) => entry.key === refer.key) ??
      params.roster.find((entry) => entry.animal.toLowerCase() === refer.key || entry.nickname?.toLowerCase() === refer.key);
    if (to && refer.problem && !own.some((o) => o.to.species_profile_id === to.species_profile_id)) own.push({ refer, to });
  }
  if (own.length) {
    const made = await Promise.all(own.slice(0, TALK_REFERRALS_MOST).map(async ({ refer, to }): Promise<TalkReferral | null> => {
      const { data, error } = await admin.rpc("create_animal_referral", {
        p_user_id: params.userId,
        p_from_species_profile_id: params.fromSpecies,
        p_to_species_profile_id: to.species_profile_id,
        p_to_capture_id: to.capture_id,
        p_problem: refer.problem,
      });
      if (error || typeof data !== "string" || !data) return null;
      return { id: data, species_profile_id: to.species_profile_id, capture_id: to.capture_id, animal: to.animal, nickname: to.nickname, reason: refer.reason, wild: false };
    }));
    return made.filter((entry): entry is TalkReferral => entry !== null);
  }
  for (const refer of params.refers) {
    const to = params.wild.find((entry) => entry.key === refer.key || entry.animal.toLowerCase() === refer.key);
    if (to) return [{ id: null, species_profile_id: to.species_profile_id, capture_id: null, animal: to.animal, nickname: null, reason: refer.reason, wild: true }];
  }
  return [];
}
