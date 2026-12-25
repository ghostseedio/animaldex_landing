// Ported verbatim from the apps' supabase/functions/_shared/warmup-missed.ts (paths only).
/// What somebody missed in an animal's Warmup.
///
/// After a wrong answer the app says the animal will tell them how its kind sees it, and sends their result as an ordinary message ("I got 1 of
/// 2 on your warmup.", in their language). The app is never told which answer was right, so the animal gets it here: the question they missed,
/// what they answered and what is right, from the database's own record of the attempt. Read only, and never sent to the app.

type Row = Record<string, unknown>;
// deno-lint-ignore no-explicit-any
type Admin = { from: (table: string) => any };

export type WarmupResult = { right: number; total: number };
export type WarmupMiss = { question: string; they_answered: string | null; right_answer: string; why: string | null };

/** The result comes right after the attempt; an older one is not what they are talking about. */
const FRESH_MS = 15 * 60_000;
/** The facts are there within this time, or the animal answers without them. */
const WAIT_MS = 1_200;
/** The app's message is a line; a longer one is a conversation with numbers in it. */
const RESULT_MAX = 160;
const MOST_MISSED = 3;

const DIGIT = /\p{Nd}/u;
/** The value of a digit in any script (each script has its ten in a row, zero first). */
function digit(letter: string): number {
  const code = letter.codePointAt(0)!;
  let value = 0;
  while (value < 9 && DIGIT.test(String.fromCodePoint(code - value - 1))) value++;
  return value;
}

/** A message that reads like the app's result with something missed: a line with two numbers, the smaller right out of the larger. */
export function warmupResult(message: string): WarmupResult | null {
  if (message.length > RESULT_MAX) return null;
  const numbers = (message.match(/\p{Nd}+/gu) ?? []).map((run) => [...run].reduce((sum, letter) => sum * 10 + digit(letter), 0));
  if (numbers.length !== 2) return null;
  const [right, total] = [...numbers].sort((a, b) => a - b);
  return right < total && total <= 10 ? { right, total } : null;
}

/** What they missed, when their newest attempt is the one they tell of. */
export function warmupMisses(attempt: Row | null | undefined, quiz: Row | null | undefined, result: WarmupResult): WarmupMiss[] {
  if (!attempt || !quiz || attempt.passed !== false || attempt.content_version !== quiz.content_version) return [];
  const correct = Array.isArray(attempt.correct) ? attempt.correct : [];
  const answers = Array.isArray(attempt.answers) ? attempt.answers : [];
  const questions = Array.isArray(quiz.questions) ? quiz.questions as Row[] : [];
  if (correct.length !== result.total || questions.length !== result.total || correct.filter((c) => c === true).length !== result.right) return [];
  const words = (value: unknown): string | null => typeof value === "string" && value.trim() ? value.trim() : null;
  return questions.flatMap((question, index) => {
    if (correct[index] !== false) return [];
    const choices = Array.isArray(question?.choices) ? question.choices : [];
    const asked = words(question?.prompt);
    const right = words(choices[question?.answer as number]);
    return asked && right
      ? [{ question: asked, they_answered: words(choices[answers[index] as number]), right_answer: right, why: words(question?.explain) }]
      : [];
  }).slice(0, MOST_MISSED);
}

/** Reads it for a message that tells their result. Nothing for any other message, and nothing on a failure. */
export async function loadWarmupMisses(
  admin: Admin,
  params: { userId: string; speciesProfileId: string; message: string; now?: Date },
): Promise<WarmupMiss[]> {
  const result = warmupResult(params.message);
  if (!result) return [];
  const read = async (): Promise<WarmupMiss[]> => {
    // (An attempt is kept under the kind's main record.)
    const kind = await admin.from("species_profiles").select("id, canonical_species_profile_id").eq("id", params.speciesProfileId).maybeSingle();
    const species = kind.data?.canonical_species_profile_id ?? params.speciesProfileId;
    const since = new Date((params.now ?? new Date()).getTime() - FRESH_MS).toISOString();
    const [attempt, quiz] = await Promise.all([
      admin.from("user_species_training_attempts").select("content_version, answers, correct, passed")
        .eq("user_id", params.userId).eq("species_profile_id", species).gte("created_at", since)
        .order("created_at", { ascending: false }).limit(1).maybeSingle(),
      admin.from("species_training_quizzes").select("content_version, questions").eq("species_profile_id", species).maybeSingle(),
    ]);
    return warmupMisses(attempt.data, quiz.data, result);
  };
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<WarmupMiss[]>((resolve) => {
    timer = setTimeout(() => resolve([]), WAIT_MS);
  });
  try {
    return await Promise.race([read(), late]);
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

/** For the animal: the facts, and what the reply is for. */
export function warmupMissedLines(missed: readonly WarmupMiss[]): string[] {
  if (missed.length === 0) return [];
  return [
    `warmup_missed — what they got wrong in your Warmup just now, from the app's record: ${JSON.stringify(missed)}. The app told them only that ` +
    "you would say how your kind sees it, so your reply is where they learn it: in one or two short, simple sentences, how your kind really does " +
    "this, with the right answer in your own words, as something from your own life. Not a correction: no score, no comfort, no blame and " +
    "nothing about trying again.",
  ];
}
