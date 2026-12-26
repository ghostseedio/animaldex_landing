// Web twin of AnimalDex supabase/functions/_shared/chat-mind.ts (app commits 97dd61195 + 03567d395, 2026-12-19). Hand-copied for the web chat
// (src/app/api/ask/stream/route.ts): only the four import specifiers are rewritten, nothing else. When the app file changes, copy it again.
/**
 * CHAT-MIND (owner 2026-12-19: "make sure animals get their own personalities more … don't make them all sound the same.
 * Is there a way to make them smarter: understand what the user likes to talk about and reciprocate"; audit:
 * ~/AnimalDex-work/audits/chat-mind/AUDIT.md).
 *
 * Two things, both behind app_feature_flags chat_mind (+ chat_mind_testers_only), read in ONE round trip
 * (animal_chat_mind_v1) beside the turn's other reads, and no extra model call:
 *
 *   1. you_this_one — this animal's own voice in every reply, small talk included: its card's signature habit and its kind
 *      of question, and, for the owner's card whose animal lives on the Ark, that individual's temperament (the engine's own
 *      bold/wander from its id, ark-will/hash.ts temperamentOf), its age, young and best friend. Pure code.
 *   2. about_them — how THIS person likes to talk: the leans the memory call notes (person_style, added to the call that
 *      already runs after every reply), their conversations' labels (the hourly label job), the shape of their messages,
 *      and which offers they took or let pass, every animal. Fed as data plus principles; the model judges (no keyword rules,
 *      no-hardcoded-replies). It also steers SHOWCASE's one offer (next_options): it names no type of its own.
 *
 * Privacy: the profile is the person's own (RLS owner-only), used only in their own turns; a visitor's turn gets only how
 * they like to talk, never their topics or problem; teen mode keeps no problem; under 13 never reaches the chat.
 */
import { temperamentOf } from "@/ark-scene/will/hash";
import { teenMemoryAllowed } from "@/lib/ask-animaldex/age-band";
import { mentionsPrivateNote } from "@/lib/ask-animaldex/private-matters";
import type { AskCompanionVoice as CompanionVoice } from "@/lib/ask-animaldex/companion";
import type { ArkSelfFacts } from "@/lib/ask-animaldex/ark-chat-self";

export const PERSON_LEANS = ["facts", "feelings", "ideas", "play", "company", "small_talk"] as const;
export type PersonLean = typeof PERSON_LEANS[number];

export type ChatMind = {
  profile: { leans: Partial<Record<PersonLean, number>>; topics: string[]; openProblem: string | null; turns: number } | null;
  /// Their last labelled conversations (animal_chat_use_labels), label → count.
  labels: Record<string, number>;
  /// Their last 30 messages: how many, how long on average, the share that ask something.
  shape: { n: number; avgChars: number; askShare: number };
  /// Next chips, every animal, last 60 days: type → shown / tapped.
  offers: Record<string, { shown: number; tapped: number }>;
};

type MindAdmin = {
  rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string } | null }>;
};

const obj = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
const num = (value: unknown): number => typeof value === "number" && Number.isFinite(value) ? value : Number(value) || 0;
const clean = (value: unknown, max: number): string | null => {
  if (typeof value !== "string") return null;
  const text = value.replace(/[\r\n\t`<>{}\[\]]/g, " ").replace(/\s+/g, " ").trim();
  return text ? text.slice(0, max).trim() : null;
};

/// The RPC's answer, or null when the gate is shut (NULL) or the answer is not an object.
export function parseChatMind(raw: unknown): ChatMind | null {
  const row = obj(raw);
  if (!row) return null;
  const p = obj(row.profile);
  const leans: Partial<Record<PersonLean, number>> = {};
  for (const lean of PERSON_LEANS) {
    const value = num(obj(p?.leans)?.[lean]);
    if (value > 0) leans[lean] = Math.round(value * 100) / 100;
  }
  const topics = (Array.isArray(p?.topics) ? p!.topics as unknown[] : [])
    .map((topic) => clean(topic, 60)).filter((topic): topic is string => Boolean(topic) && !mentionsPrivateNote(topic)).slice(0, 6);
  const labels: Record<string, number> = {};
  for (const [key, value] of Object.entries(obj(row.labels) ?? {})) {
    if (/^[a-z_]{2,30}$/.test(key) && num(value) > 0) labels[key] = num(value);
  }
  const shape = obj(row.shape);
  const offers: Record<string, { shown: number; tapped: number }> = {};
  for (const [key, value] of Object.entries(obj(row.offers) ?? {})) {
    if (/^[a-z_]{2,20}$/.test(key)) offers[key] = { shown: num(obj(value)?.shown), tapped: num(obj(value)?.tapped) };
  }
  return {
    profile: p ? { leans, topics, openProblem: mentionsPrivateNote(clean(p.open_problem, 160)) ? null : clean(p.open_problem, 160), turns: num(p.turns) } : null,
    labels,
    shape: { n: num(shape?.n), avgChars: num(shape?.avg_chars), askShare: num(shape?.ask_share) },
    offers,
  };
}

/// One read for the turn: null when chat_mind is off for this account, the function is missing (not migrated) or slow.
export async function loadChatMind(admin: MindAdmin, userId: string, timeoutMs = 700): Promise<ChatMind | null> {
  try {
    const read = Promise.resolve(admin.rpc("animal_chat_mind_v1", { p_user: userId })).then(({ data, error }) =>
      error ? null : parseChatMind(data)
    );
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), timeoutMs);
    });
    const mind = await Promise.race([read, late]);
    if (timer !== undefined) clearTimeout(timer);
    return mind;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// about_them: how this person likes to talk
// ---------------------------------------------------------------------------

/// The label job's words (label-animal-chat-uses) as the leans they show. app_question and other show none.
const LABEL_LEAN: Record<string, PersonLean> = {
  hello_only: "small_talk",
  play: "play",
  curiosity: "facts",
  learning: "facts",
  company: "company",
  problem: "feelings",
  decision_or_idea: "ideas",
};

/// Their leans, strongest first, as shares of what is known (the memory call's notes, and each labelled conversation at
/// half a note). Empty when nothing is known.
export function rankedLeans(mind: ChatMind): Array<{ lean: PersonLean; share: number }> {
  const score: Partial<Record<PersonLean, number>> = { ...(mind.profile?.leans ?? {}) };
  for (const [label, count] of Object.entries(mind.labels)) {
    const lean = LABEL_LEAN[label];
    if (lean) score[lean] = (score[lean] ?? 0) + count * 0.5;
  }
  const total = Object.values(score).reduce((sum, value) => sum + (value ?? 0), 0);
  if (total <= 0) return [];
  return (Object.entries(score) as Array<[PersonLean, number]>)
    .map(([lean, value]) => ({ lean, share: Math.round((value / total) * 100) / 100 }))
    .filter((item) => item.share >= 0.15)
    .sort((a, b) => b.share - a.share)
    .slice(0, 3);
}

function messageShape(shape: ChatMind["shape"]): string | null {
  if (shape.n < 3) return null;
  const size = shape.avgChars < 25 ? "very short (a few words)" : shape.avgChars < 80 ? "short" : shape.avgChars < 200 ? "a few sentences" : "long";
  const asks = shape.askShare >= 0.5 ? "they ask a lot of questions" : shape.askShare <= 0.15 ? "they rarely ask questions" : null;
  return [size, asks].filter(Boolean).join("; ");
}

/// Offers they took (tapped at least once) and ones that are not their thing (shown twice or more, never tapped).
function offerTaste(offers: ChatMind["offers"]): { liked: string[]; letPass: string[] } {
  const liked: string[] = [];
  const letPass: string[] = [];
  for (const [type, counts] of Object.entries(offers)) {
    if (counts.tapped > 0) liked.push(type);
    else if (counts.shown >= 2) letPass.push(type);
  }
  return { liked, letPass };
}

export const PERSON_MIND_RULES = [
  "how_to_meet_them — use about_them to choose HOW you answer and which ONE thing (if any) you offer. Never mention it,",
  "never label them, never say you noticed anything about them. What they say right now always beats it. You stay",
  "yourself: this changes what you reach for, never your voice or your verdict.",
  "- Loves facts (asks how, why, what; wants to learn): the real answer first, with one exact detail from your record (a",
  "  number, a name, a thing you do), then one surprising thing they did not ask. Your one offer, when next_options has",
  "  it: a chart of you, or how this works in an area of life.",
  "- Brings feelings or a real problem: meet it through your lesson. Your one offer, when next_options has it and they",
  "  sound open: one of your Trials or your Warmup, so they can try your way for real. Never in a raw moment.",
  "- Brings ideas, or keeps coming back to one subject (topics): add one NEW idea about their subject that only your way",
  "  of living would give, something they have not heard yet. Sometimes: how it works in an area of life from your record.",
  "- Mostly says hi, or writes a few words: do not stop at a greeting back, and do not hand it back to them ('What's up?',",
  "  'What's on your mind?'). Ask one small, specific question only you would ask, to find out what they love; or show",
  "  them something (a picture, a move on the Ark) when next_options has it.",
  "- Plays (games, fights, 'who would win', telling you what to do): play along as yourself, give the real answer from",
  "  your body and your life, and let the Ark be your playground when next_options or your Ark facts allow.",
  "- Wants company: be company. Warm, short, curious about them; no lesson and no offer unless they ask.",
  "- liked: offers they took before, any animal: they suit them. let_pass: offers they keep leaving: not their thing,",
  "  pick another or none.",
];

/// When nothing is known about them yet: the animal finds out, in its own way, without a quiz.
export const PERSON_MIND_NEW_RULES = [
  "about_them: nothing yet — you don't know how they like to talk. Find out the way a curious friend would, one small",
  "question at a time, never a quiz: what they love, what they came for. Answer what they said first.",
];

/// The about_them data and how to meet them, for the user turn. Visitors (on someone else's card) give only how they talk.
export function personMindLines(
  mind: ChatMind | null,
  options: { audience: "owner" | "visitor" | "public"; teen?: boolean } = { audience: "owner" },
): string[] {
  if (!mind) return [];
  const leans = rankedLeans(mind);
  const shape = messageShape(mind.shape);
  const taste = offerTaste(mind.offers);
  const own = options.audience !== "visitor";
  const topics = own ? (mind.profile?.topics ?? []).filter((topic) => !options.teen || teenMemoryAllowed(topic)) : [];
  const problem = own && !options.teen ? mind.profile?.openProblem ?? null : null;
  const data: Record<string, unknown> = {
    ...(leans.length > 0 ? { leans: Object.fromEntries(leans.map((item) => [item.lean, item.share])) } : {}),
    ...(shape ? { their_messages: shape } : {}),
    ...(topics.length > 0 ? { topics } : {}),
    ...(problem ? { working_on: problem } : {}),
    ...(own && taste.liked.length > 0 ? { liked: taste.liked } : {}),
    ...(own && taste.letPass.length > 0 ? { let_pass: taste.letPass } : {}),
  };
  if (Object.keys(data).length === 0) return PERSON_MIND_NEW_RULES;
  return [`about_them — how this person likes to talk, from their earlier chats with you and the other animals: ${JSON.stringify(data)}`, ...PERSON_MIND_RULES];
}

// ---------------------------------------------------------------------------
// you_this_one: this animal's own voice
// ---------------------------------------------------------------------------

/// The engine's temperament as words: the same bands as the order story (ark-orders store.ts temperBand), plus wander.
export function temperamentWords(animalId: string): string[] {
  const t = temperamentOf(animalId);
  const words: string[] = [];
  if (t.bold > 0.33) words.push("bold: sure of yourself and a little cheeky; you say what you think first");
  else if (t.bold < -0.33) words.push("shy: careful and gentle; you warm up slowly and say a little less");
  else words.push("steady: calm and even; you don't rush and you don't hide");
  if (t.wander > 0.33) words.push("restless: new things catch your eye, and you bring them up");
  else if (t.wander < -0.33) words.push("a homebody: you love your own spot and your own routines");
  return words;
}

/// What this one animal has lived on the Ark that a person would notice in how it talks. Real facts only.
export function arkLifeWords(facts: ArkSelfFacts | null): string[] {
  if (!facts || (facts.status !== "alive" && facts.status !== "recovering")) return [];
  const words: string[] = [];
  if (facts.age?.stage === "young") words.push("you are young: a lot is still new to you");
  else if (facts.age?.stage === "old") words.push("you are old for your kind: you have seen a lot, and it shows in how calmly you talk");
  const young = facts.family?.young ?? 0;
  if (young > 0) words.push(`you have raised ${young} young on the Ark`);
  if (facts.bestFriend?.name) words.push(`your best friend on the Ark is a ${facts.bestFriend.name}`);
  return words;
}

/// This animal's own voice for the user turn: its card's signature and kind of question for every reply (small talk too),
/// two lines that stop every animal opening alike, and, for an Ark individual, who THIS one is. The species card is
/// already in the cached system block; these few lines keep it alive in a light turn on the small model.
export function individualVoiceLines(params: {
  voice: CompanionVoice | null;
  arkSelf?: ArkSelfFacts | null;
  /// Asked about itself on the Ark, it asks them nothing (ark-chat-self.ts arkOnlyTurn): its kind of question is left out.
  noQuestion?: boolean;
}): string[] {
  const lines = ["you_this_one — what makes you sound like you in EVERY reply, a hello or small talk too:"];
  // The first habit is often a rhythm ("plain, grounded sentences"); the second is usually the one only it has.
  const habits = (params.voice?.speech_habits ?? []).slice(0, 2);
  if (habits.length > 0) lines.push(`- Your signature: ${habits.join("; ")}.`);
  const question = clean(params.voice?.first_question, 200);
  if (question && !params.noQuestion) lines.push(`- Your kind of question: "${question}" In small talk, ask a small everyday version of it, never the big one.`);
  lines.push(
    "- Never open two replies the same way, and never with how awake, sleepy or slow you are: right_now may show at most",
    "  once in a conversation, and only if they ask or it really matters.",
  );
  const facts = params.arkSelf ?? null;
  const self = facts && facts.animalId && (facts.status === "alive" || facts.status === "recovering");
  if (self) {
    const words = [...temperamentWords(facts!.animalId!), ...arkLifeWords(facts)];
    lines.push(
      `- You are one animal, not your whole kind. You, this one: ${words.join("; ")}.`,
      "  Let it colour how you talk; bring up one of these facts only when it fits, never as a list.",
    );
  }
  return lines;
}

// ---------------------------------------------------------------------------
// person_style: the memory call's extra field
// ---------------------------------------------------------------------------

export type PersonStyle = { lean: PersonLean | null; topics: string[]; open_problem: string; problem_resolved: boolean };

export const PERSON_STYLE_RULE = [
  'Also return "person_style": {"lean":"facts|feelings|ideas|play|company|small_talk|none","topics":[string],',
  '"open_problem":string,"problem_resolved":boolean}, read from person_said only:',
  "- lean: what THIS message mostly is: facts (they want to learn or know something), feelings (something in their own",
  "  life they feel or struggle with), ideas (a plan, an idea, something they want to make or decide), play (a game, a",
  "  fight, 'who would win', telling the animal to do things), company (being together, affection), small_talk (a hello,",
  "  a few words). none when unclear.",
  "- topics: 0 to 2 subjects they brought themselves (a hobby, a field, a thing they love), in English, 1 to 3 words each",
  "  ('dog breeds', 'football', 'drawing'). Not the animal itself, nothing private, none of the never-keep topics above.",
  "- open_problem: the problem in their own life they are working through, if this message shows one, in under 12",
  "  words and in English; else an empty string. problem_resolved: true only when they say it is sorted or over.",
].join("\n");

export const TEEN_PERSON_STYLE_RULE = "- This person is a teenager: open_problem is always an empty string.";

/// The memory prompts with the person_style rule, for a chat_mind turn. Off: the caller never calls this.
export function withPersonStyleRequest(
  prompts: { system: string; user: string },
  options: { teen?: boolean } = {},
): { system: string; user: string } {
  const rule = options.teen ? `${PERSON_STYLE_RULE}\n${TEEN_PERSON_STYLE_RULE}` : PERSON_STYLE_RULE;
  return { system: `${prompts.system}\n${rule}`, user: prompts.user };
}

/// The model's person_style, kept to what may be stored: known leans, short clean topics, no excluded or (teen) sensitive
/// words. Null when it says nothing.
export function parsePersonStyle(
  raw: unknown,
  /// said: their message. When it touches love life, health or money, no topic or problem is kept from it.
  options: { teen?: boolean; excluded?: RegExp; said?: string } = {},
): PersonStyle | null {
  const row = obj(raw);
  if (!row) return null;
  const nothingKept = mentionsPrivateNote(options.said);
  const allowed = (text: string) => !nothingKept && !mentionsPrivateNote(text) && !(options.excluded?.test(text)) && (!options.teen || teenMemoryAllowed(text));
  const leanRaw = typeof row.lean === "string" ? row.lean.trim().toLowerCase() : "";
  const lean = (PERSON_LEANS as readonly string[]).includes(leanRaw) ? leanRaw as PersonLean : null;
  const topics = (Array.isArray(row.topics) ? row.topics : [])
    .map((topic) => clean(topic, 40))
    .filter((topic): topic is string => Boolean(topic) && topic!.length >= 2 && allowed(topic!))
    .slice(0, 2);
  const problemRaw = options.teen ? null : clean(row.open_problem, 160);
  const open_problem = problemRaw && allowed(problemRaw) ? problemRaw : "";
  const problem_resolved = row.problem_resolved === true;
  if (!lean && topics.length === 0 && !open_problem && !problem_resolved) return null;
  return { lean, topics, open_problem, problem_resolved };
}

/// Stores one turn's style (apply_animal_chat_person_style_v1; the database checks the gate again). Never throws.
export async function applyPersonStyle(admin: MindAdmin, userId: string, style: PersonStyle | null): Promise<void> {
  if (!style) return;
  try {
    const { error } = await admin.rpc("apply_animal_chat_person_style_v1", { p_user: userId, p_style: style });
    if (error) console.warn("chat_mind person_style failed", error.message);
  } catch (error) {
    console.warn("chat_mind person_style failed", error instanceof Error ? error.message : String(error));
  }
}
