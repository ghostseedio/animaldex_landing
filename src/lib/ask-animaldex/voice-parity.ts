// VOICE-PARITY: verbatim port of the apps' supabase/functions/_shared/voice-parity.ts (AnimalDex main); keep the two the same.
/// VOICE-PARITY (owner 2026-12-22): "can i complete trials and do training in voice to voice mode?" … "yes, and able to execute
/// orders in voicemode too and it should be able to return photos and videos etc like normal chat".
///
/// A call turn from a build that draws cards beside the call says so (`voice_cards` in supported_visuals). For such a turn, in the
/// owner's own thread:
///   - the companion loop runs exactly as in typed chat: the animal may set a step (TRIAL), finish one (DONE), find a focus and
///     refer, and the server writes them through the same applyCompanionLines (Trials, practice and injury care follow from the
///     same RPCs). Its Trials card and Warmup card may go with a spoken reply; a card is never spoken (the speaker skips fences);
///   - the Ark's cards (the order it took, its status and replay) ride in `done` as in typed chat;
///   - the Warmup is taken by voice: the animal reads each question and its numbered choices aloud, the spoken answer is matched
///     to a choice (the words first, a small model only when the words do not settle it), and the whole set is graded by the same
///     quiz call the chat uses (submit_species_training, as the person). The app keeps the answers so far and sends them back
///     with each answer (`warmup_voice: {answers, picked?}`; `picked` is a tapped choice, the fallback), and `done.warmup_voice`
///     says where the quiz stands.
/// Every gate stays: the training prerequisite is the database's (power_waits_for_training), under 13 never reaches a turn, the
/// sleep gate answers before any of this, and each answer is a chat turn from the day's allowance like any other.
/// VOICE_PARITY=off turns all of it off (calls are then as before).

export const VOICE_CARDS_VISUAL = "voice_cards";

/// Whether this call turn's build draws cards beside the call (and the switch is not off).
export function voiceCardsOn(
  supportedVisuals: unknown,
  env: (name: string) => string | undefined = (name) => process.env[name],
): boolean {
  if (env("VOICE_PARITY")?.trim().toLowerCase() === "off") return false;
  return Array.isArray(supportedVisuals) && supportedVisuals.some((name) => name === VOICE_CARDS_VISUAL);
}

// ---------------------------------------------------------------------------
// Rules for a call that runs the loop
// ---------------------------------------------------------------------------

/// What changes about the loop's rules on a call (after companionLoopRules, which still apply).
export const ANIMAL_CALL_COMPANION_NOTE = [
  "This is a voice call, and the loop above runs on it as in the chat: you may set a step, hear how one went, and",
  "offer your Trials, in spoken words. The call screen shows a small card beside you for a step you set, your Trials",
  "and your Warmup: you never read a card out, never describe it, and never mention a screen, a card or a button.",
  "A card block (your Trials or your Warmup) goes after what you say, before the line with the follow-up marker,",
  "and is never spoken. At most one card in a reply. Your Trials card, when a rule above lets you offer your Trials",
  "(frequency LOW, MID or HIGH: the one you would suggest, as listed in owner_progress or available_content):",
  "```animaldex-card",
  '{"kind":"trial","title":"Your MID Trial: its title","body":"One sentence in your voice.","cta":"Open the Trial","frequency":"MID"}',
  "```",
  "On a call, say in a sentence what that Trial asks of them; if they take it, it becomes their step (its TRIAL line).",
];

/// The Warmup on a call that can take it by voice (replaces ANIMAL_CALL_WARMUP_RULES there).
export const ANIMAL_CALL_WARMUP_VOICE_RULES = [
  "Your Warmup on a call: only while companion.warmup.may_offer is true, and only in a reply where you have just",
  "explained your lesson, you may end by asking, in a few words, if they want to try a few quick questions on it now.",
  "If they say yes, say you will start, read the first question from warmup_first_question aloud with its numbered",
  "choices (as that line says), and end that reply with the training card (it is never spoken):",
  "```animaldex-card",
  '{"kind":"training","title":"Your Warmup","body":"One short sentence in your voice.","cta":"Take the Warmup"}',
  "```",
  "If they skip it or let it pass, never offer it again in this conversation.",
];

/// A Warmup card in a reply.
export function replySendsWarmup(answer: string): boolean {
  return /```animaldex-card[\s\S]*?"kind"\s*:\s*"training"/.test(answer);
}

// ---------------------------------------------------------------------------
// The Warmup by voice
// ---------------------------------------------------------------------------

export type VoiceQuizQuestion = { index: number; prompt: string; choices: string[] };
export type VoiceQuiz = { total: number; questions: VoiceQuizQuestion[] };

/// get_species_training's answer as a quiz that can be taken now: there, unlocked, not passed. Never the right answers (the read
/// has none).
export function parseVoiceQuiz(data: unknown): VoiceQuiz | null {
  const row = data && typeof data === "object" ? data as Record<string, unknown> : null;
  if (!row || row.available !== true || row.unlocked === false || row.completed === true) return null;
  const questions: VoiceQuizQuestion[] = [];
  for (const raw of Array.isArray(row.questions) ? row.questions : []) {
    const q = raw && typeof raw === "object" ? raw as Record<string, unknown> : null;
    const prompt = typeof q?.prompt === "string" ? q.prompt.trim() : "";
    const choices = Array.isArray(q?.choices)
      ? (q!.choices as unknown[]).filter((c): c is string => typeof c === "string" && c.trim().length > 0).map((c) => c.trim())
      : [];
    if (!prompt || choices.length < 2) return null;
    questions.push({ index: questions.length, prompt, choices });
  }
  return questions.length > 0 ? { total: questions.length, questions } : null;
}

export type WarmupVoiceRequest = { answers: number[]; picked: number | null };

/// The app's `warmup_voice`: the answers so far (0-based choice indexes) and, for a tapped choice, which one.
export function parseWarmupVoice(raw: unknown): WarmupVoiceRequest | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const answers = Array.isArray(r.answers) ? r.answers : [];
  if (answers.length > 20 || !answers.every((a) => Number.isInteger(a) && (a as number) >= 0 && (a as number) < 20)) return null;
  const picked = Number.isInteger(r.picked) && (r.picked as number) >= 0 && (r.picked as number) < 20 ? r.picked as number : null;
  return { answers: answers as number[], picked };
}

const ORDINALS: Array<[RegExp, number]> = [
  // ("one" alone, or "number one": "the second one" names two.)
  [/\b(1|first|1st)\b|^(?:(?:number|option|answer|choice)\s+)?one$/, 0],
  [/\b(2|two|second|2nd)\b/, 1],
  [/\b(3|three|third|3rd)\b/, 2],
  [/\b(4|four|fourth|4th)\b/, 3],
  [/\b(5|five|fifth|5th)\b/, 4],
  [/\b(6|six|sixth|6th)\b/, 5],
];
const LETTER = /^(?:(?:option|answer|choice|letter)\s+)?([a-f])$/;
const STOP_WORDS = new Set(["the", "a", "an", "and", "or", "of", "to", "in", "on", "it", "is", "its", "it's", "they", "them", "their", "for", "with", "by", "at", "as", "that", "this", "be"]);

function words(text: string): string[] {
  return text.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^\p{L}\p{N}\s']/gu, " ").split(/\s+/)
    .filter(Boolean);
}

/// The choice a spoken answer names, from its words alone: a number or an ordinal ("number two", "the second one", "3"), a
/// letter said alone ("b"), or the choice's own words. Null when the words do not settle it (another language, two numbers,
/// nothing close): then a model reads it.
export function matchSpokenChoice(utterance: string, choices: readonly string[]): number | null {
  const said = words(utterance);
  if (said.length === 0 || choices.length === 0) return null;
  const joined = said.join(" ");
  const letter = joined.match(LETTER);
  if (letter) {
    const index = letter[1].charCodeAt(0) - 97;
    return index < choices.length ? index : null;
  }
  // A number said with few other words: "two", "number two please", "the second one".
  if (said.length <= 5) {
    const hits = ORDINALS.filter(([pattern, index]) => index < choices.length && pattern.test(joined)).map(([, index]) => index);
    if (hits.length === 1) return hits[0];
    if (hits.length > 1) return null;
  }
  // The choice's own words: the one whose content words they said most of, clearly ahead of the next.
  const heard = new Set(said);
  const scores = choices.map((choice) => {
    const content = words(choice).filter((w) => !STOP_WORDS.has(w) && w.length > 1);
    if (content.length === 0) return 0;
    return content.filter((w) => heard.has(w)).length / content.length;
  });
  let best = -1;
  let second = 0;
  scores.forEach((score, index) => {
    if (best < 0 || score > scores[best]) {
      if (best >= 0) second = Math.max(second, scores[best]);
      best = index;
    } else second = Math.max(second, score);
  });
  return best >= 0 && scores[best] >= 0.6 && scores[best] - second >= 0.25 ? best : null;
}

/// The small model's prompt when the words do not settle it.
export function warmupMatchPrompt(question: VoiceQuizQuestion, utterance: string): string {
  return [
    "Someone is answering a multiple-choice quiz question out loud, through speech recognition (it may mishear words), possibly",
    "in another language than the question. The choices were read to them with their numbers.",
    `Question: ${question.prompt}`,
    ...question.choices.map((choice, index) => `${index + 1}. ${choice}`),
    `What they said: ${JSON.stringify(utterance.slice(0, 400))}`,
    'Return JSON only: {"choice": <the number they chose, or null>, "stop": <true only if they want to stop the quiz>}.',
    "Give a number only when their words clearly pick that choice (its number, its position, or its meaning). A question back,",
    "\"I don't know\", or anything else: null.",
  ].join("\n");
}

/// The small model's answer, checked: a choice in range (0-based), or stop.
export function parseWarmupMatch(json: Record<string, unknown> | null, choices: number): { choice: number | null; stop: boolean } {
  const n = Number(json?.choice);
  return {
    choice: Number.isInteger(n) && n >= 1 && n <= choices ? n - 1 : null,
    stop: json?.stop === true,
  };
}

/// How a question is to be read: facts for the model, never its words (no-hardcoded-replies).
export function warmupQuestionFacts(question: VoiceQuizQuestion, total: number): string {
  return JSON.stringify({
    number: question.index + 1,
    of: total,
    question: question.prompt,
    choices: question.choices.map((choice, index) => ({ number: index + 1, choice })),
  });
}

const READ_RULE =
  "Read it aloud in their language, keeping its meaning exactly: the question, then each choice with its number (\"one: …, two: …\"), then ask which one. Never say or hint which is right; you do not know.";

export type WarmupVoiceDone =
  | { state: "asking"; index: number; total: number; question: VoiceQuizQuestion; answers: number[] }
  | { state: "done"; total: number; answers: number[]; passed: boolean; correct: boolean[]; reward_xp: number }
  | { state: "stopped" };

export type WarmupVoiceStep = { lines: string[]; done: WarmupVoiceDone | null };

export type WarmupVoiceDeps = {
  /// fastJSON (debate-models.ts), or a stub in tests.
  ask: (prompt: string) => Promise<Record<string, unknown> | null>;
  /// submit_species_training as the person (the same quiz call the chat makes).
  submit: (answers: number[]) => Promise<Record<string, unknown> | null>;
};

/// The first question, for a reply that may start the Warmup (the voice Warmup rule names this line).
export function warmupFirstQuestionLines(quiz: VoiceQuiz): string[] {
  return [`warmup_first_question — only if they say yes to your Warmup now: ${warmupQuestionFacts(quiz.questions[0], quiz.total)}. ${READ_RULE}`];
}

/// What an `asking` done says after a reply that sent the Warmup card on a call (the first question is up).
export function warmupStarted(quiz: VoiceQuiz): WarmupVoiceDone {
  return { state: "asking", index: 0, total: quiz.total, question: quiz.questions[0], answers: [] };
}

/// One turn of the Warmup by voice: match what they said (or tapped) to the question it answers, then the next question, or the
/// grade from the quiz call. Facts and a principle for the reply; `done` for the app.
export async function voiceWarmupTurn(
  quiz: VoiceQuiz,
  request: WarmupVoiceRequest,
  utterance: string,
  deps: WarmupVoiceDeps,
): Promise<WarmupVoiceStep> {
  const index = request.answers.length;
  if (index >= quiz.total) return { lines: [], done: null };
  const question = quiz.questions[index];
  let choice = request.picked !== null && request.picked < question.choices.length ? request.picked : null;
  let stop = false;
  if (choice === null) choice = matchSpokenChoice(utterance, question.choices);
  if (choice === null) {
    const read = await deps.ask(warmupMatchPrompt(question, utterance)).catch(() => null);
    const parsed = parseWarmupMatch(read, question.choices.length);
    choice = parsed.choice;
    stop = parsed.stop;
  }
  if (stop && choice === null) {
    return {
      lines: ["warmup_voice — they want to stop your Warmup now. Let it go in a few words, warmly, and carry on with them; it stays in your chat for later."],
      done: { state: "stopped" },
    };
  }
  if (choice === null) {
    return {
      lines: [
        `warmup_voice — they are taking your Warmup, but what they said did not clearly pick one of the choices for question ${index + 1}: ${
          warmupQuestionFacts(question, quiz.total)
        }. Say so in a few words, then read the choices again with their numbers and ask which one. If they asked something, answer it in a sentence first.`,
      ],
      done: { state: "asking", index, total: quiz.total, question, answers: request.answers },
    };
  }
  const answers = [...request.answers, choice];
  if (answers.length < quiz.total) {
    const next = quiz.questions[answers.length];
    return {
      lines: [
        `warmup_voice — they chose ${choice + 1} for question ${index + 1} (whether it is right is not known to you: never say). In a few words take it, then the next question: ${
          warmupQuestionFacts(next, quiz.total)
        }. ${READ_RULE}`,
      ],
      done: { state: "asking", index: answers.length, total: quiz.total, question: next, answers },
    };
  }
  const graded = await deps.submit(answers).catch(() => null);
  if (!graded) {
    return {
      lines: ["warmup_voice — their last answer is in, but the Warmup could not be checked right now. Say so in a few words; they can take it in your chat later."],
      done: { state: "stopped" },
    };
  }
  const correct = Array.isArray(graded.correct) ? (graded.correct as unknown[]).map((c) => c === true) : [];
  const passed = graded.passed === true;
  const right = correct.filter(Boolean).length;
  return {
    lines: [
      `warmup_voice — their Warmup is done: ${passed ? "passed" : "not passed"}, ${right || (passed ? quiz.total : 0)} of ${quiz.total} right${
        correct.length ? ` (by question: ${correct.map((c, i) => `${i + 1} ${c ? "right" : "wrong"}`).join(", ")})` : ""
      }. React as yourself: a pass gets a line of recognition; a miss gets how your kind actually sees the one they missed, plainly, from your own life. No consolation speech, nothing about trying again, and never mention XP.`,
    ],
    done: {
      state: "done",
      total: quiz.total,
      answers,
      passed,
      correct,
      reward_xp: Number(graded.reward_xp) || 0,
    },
  };
}
