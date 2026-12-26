// Web twin of AnimalDex supabase/functions/_shared/lesson-answers.ts (app commit 7f992777c). Written by scripts/sync-orders-from-app.sh:
// import specifiers rewritten, nothing else. Re-run the script after the source changes; never edit this copy by hand.
/// "Your answers" on the card (the owner, 26 December 2026): when the animal's last message asked its lesson's question and this message
/// answers it, the question and the person's own words are kept for them alone (migration 20270298979700_lesson_answers).
///
/// No model call of its own and nothing before the reply: the memory call that runs after the reply anyway is asked one more yes or no.
/// First these rules, then that yes, then the database, which copies the words from the kept chat message. Any doubt: nothing is kept.
///
/// The web chat carries the same file (animaldex_landing, scripts/sync-orders-from-app.sh).

import { mentionsPrivateNote } from "@/lib/ask-animaldex/private-matters";
import { safeError } from "@/lib/ask-animaldex/safe-log";

const QUESTION_MAX = 280;

type Turn = { role: string; content: string };
type Lesson = { principle_name?: string | null; principle_expression?: string | null; core_lesson?: string | null; reflection_questions?: string[] | null };

/** The question, or the questions, the animal's message ends on, in its own words. Null: it ends on something else. */
export function closingQuestion(said: string): string | null {
  const line = said.replace(/```[\s\S]*?(?:```|$)/g, " ").split("\n").map((part) => part.trim()).filter(Boolean).at(-1) ?? "";
  const plain = line.replace(/^(?:[-*•>#]\s*)+/, "").replace(/[*_`]/g, "").trim();
  // (Greek asks with a semicolon.)
  const ends = /\p{Script=Greek}/u.test(plain) ? "?？؟;\\u037e" : "?？؟";
  const found = plain.match(new RegExp(`(?:[^.!。！…${ends}]+[${ends}]+["'”’»)\\]\\s]*)+$`, "u"))?.[0].trim() ?? "";
  return /\p{L}{2}|[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(found) && found.length <= QUESTION_MAX ? found : null;
}

const WIDE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/gu;

/** More than a word, not a question back, nothing about love life, health or money. */
export function mayBeAnswer(message: string): boolean {
  const said = message.trim();
  const words = said.match(/[\p{L}\p{N}'’]+/gu)?.length ?? 0;
  if (words < 2 && (said.match(WIDE)?.length ?? 0) < 4) return false;
  return !/[?？؟]["'”’»)\s]*$/.test(said) && !mentionsPrivateNote(said);
}

/** `answered` is what the memory call said. */
export type LessonAsk = { question: string; lesson: Lesson; answered: boolean };

export type LessonAskInput = {
  /** The person's own card, or null. */
  captureId: string | null;
  historySync: boolean | null | undefined;
  /** A call, a Trial's chat, a report on a step, an order, a tap, a mention, emergency words: none of them is an answer. */
  other: boolean;
  /** What the turn was read as; null (not read, too late) is a doubt. */
  read: { safety?: boolean; sensitive?: boolean; ark?: boolean; app?: boolean } | null;
  /** The problem they are on with this animal is a hard one. */
  sensitive: boolean;
  /** Before this message, oldest first. */
  history: ReadonlyArray<Turn>;
  message: string;
  lesson: Lesson | null | undefined;
};

/** What the memory call is to be asked, or null: nothing to ask, nothing to keep. */
export function lessonAsk(input: LessonAskInput): LessonAsk | null {
  const { read, lesson } = input;
  if (!input.captureId || input.historySync === false || input.other || input.sensitive || !lesson?.principle_name) return null;
  if (!read || read.safety || read.sensitive || read.ark || read.app || !mayBeAnswer(input.message)) return null;
  const last = input.history.at(-1);
  const question = last?.role === "assistant" ? closingQuestion(last.content) : null;
  return question ? { question, lesson, answered: false } : null;
}

const RULE = [
  'Also return "lesson_answer": true or false. Just before person_said the animal had asked lesson_question.asked. true only when both are',
  "certain: that question belongs to the animal's lesson (lesson_question.lesson and what it usually asks) and asks the person about",
  "themselves, their day or their life; and person_said answers it with something of their own. false for an offer or a choice (a Trial, a",
  "quiz, a story, what to talk about), small talk, a question about the animal, the Ark or the app, how a Trial or a plan went; false when",
  "they ask back, tell the animal to do something, change the subject, only agree or refuse, or touch an emergency, love life, health or",
  "money. In any doubt: false.",
].join("\n");

/** The memory call's prompts with the one question more. Nothing to ask: the prompts as they are. */
export function withLessonAsk(prompts: { system: string; user: string }, ask: LessonAsk | null | undefined): { system: string; user: string } {
  if (!ask) return prompts;
  const { lesson, question } = ask;
  const facts = {
    asked: question,
    lesson: [lesson.principle_name, lesson.principle_expression ?? lesson.core_lesson].filter(Boolean).join(": "),
    usually_asks: (lesson.reflection_questions ?? []).slice(0, 4),
  };
  return { system: `${prompts.system}\n${RULE}`, user: `${prompts.user}\n\nlesson_question:\n${JSON.stringify(facts)}` };
}

/** Only a plain true is a yes. */
export function noteLessonAnswer(ask: LessonAsk | null | undefined, answer: unknown): void {
  if (ask) ask.answered = (answer as { lesson_answer?: unknown } | null)?.lesson_answer === true;
}

type Admin = { rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }> };

/** Keeps it, once the chat has kept the message (`messageId`: the id it has there). Never throws, and no word of it in a log. */
export async function keepLessonAnswer(admin: Admin, userId: string, messageId: string, ask: LessonAsk | null): Promise<void> {
  if (!ask?.answered) return;
  try {
    const { error } = await admin.rpc("keep_animal_lesson_answer_v1", { p_user: userId, p_message: messageId, p_question: ask.question });
    if (error) console.warn("lesson answer not kept", safeError(error));
  } catch (error) {
    console.warn("lesson answer not kept", safeError(error));
  }
}
