// Ported from the apps' supabase/functions/_shared/warmup-missed.test.ts; the result's words are the website's own.
import nodeAssert from "node:assert/strict";
import test from "node:test";
const assert = (value: unknown, message?: string) => nodeAssert.ok(value, message);
const assertEquals = (actual: unknown, expected: unknown, message?: string) => nodeAssert.deepStrictEqual(actual, expected, message);
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { type CompanionWords, COMPANION_WORDS_EN } from "@/lib/companion-bond";
import { warmupResultMessage } from "@/lib/your-step-words";
import { loadWarmupMisses, warmupMissedLines, warmupMisses, warmupResult } from "@/lib/ask-animaldex/warmup-missed";

const QUIZ = {
  content_version: 3,
  questions: [
    { prompt: "What does it do before a pounce?", choices: ["Runs", "Waits still", "Calls"], answer: 1, explain: "It holds until the moment is right." },
    { prompt: "When does it hunt most?", choices: ["At dusk", "At noon", "Never"], answer: 0, explain: "Its eyes work best in low light." },
  ],
};
const ATTEMPT = { content_version: 3, answers: [1, 1], correct: [true, false], passed: false };
const MISS = { question: "When does it hunt most?", they_answered: "At noon", right_answer: "At dusk", why: "Its eyes work best in low light." };

test("the result is read as the page writes it, in any language and any digits, and only one with something missed", () => {
  const folder = join(process.cwd(), "src/data/locales");
  let seen = 0;
  for (const file of readdirSync(folder).filter((name) => name.endsWith(".json"))) {
    const words = JSON.parse(readFileSync(join(folder, file), "utf8")).companions as Partial<CompanionWords> | undefined;
    if (!words?.journey?.warmup?.resultMessage) continue;
    const said = warmupResultMessage({ passed: false, correct: [true, false, false] }, words as CompanionWords);
    assertEquals(warmupResult(said), { right: 1, total: 3 }, `${file}: ${said}`);
    seen++;
  }
  assert(seen >= 2);
  assertEquals(warmupResult(warmupResultMessage({ passed: false, correct: [false, false] }, COMPANION_WORDS_EN)), { right: 0, total: 2 });
  assertEquals(warmupResult(warmupResultMessage({ passed: true, correct: [true, true] }, COMPANION_WORDS_EN)), null);
  // An app's result in another script, sent on from there.
  for (const said of ["\u0661 \u0645\u0646 \u0663", "\u06f1 \u0627\u0632 \u06f3", "\u0969 \u092e\u0947\u0902 \u0938\u0947 \u0967"]) assertEquals(warmupResult(said), { right: 1, total: 3 }, said);
  for (const other of ["I got all 2 on your warmup.", "Hello", "Is 7 a lot?", "1, 2 or 3?", "I slept 6 of 24 hours", `1 of 2 ${"x".repeat(200)}`]) {
    assertEquals(warmupResult(other), null, other);
  }
});

test("the question they missed, what they answered and what is right", () => {
  assertEquals(warmupMisses(ATTEMPT, QUIZ, { right: 1, total: 2 }), [MISS]);
  // Not the attempt they tell of, a passed one, other questions since, or something unread: nothing, never a guess.
  assertEquals(warmupMisses(ATTEMPT, QUIZ, { right: 0, total: 2 }), []);
  assertEquals(warmupMisses(ATTEMPT, QUIZ, { right: 1, total: 3 }), []);
  assertEquals(warmupMisses({ ...ATTEMPT, passed: true }, QUIZ, { right: 1, total: 2 }), []);
  assertEquals(warmupMisses({ ...ATTEMPT, content_version: 2 }, QUIZ, { right: 1, total: 2 }), []);
  assertEquals(warmupMisses(null, QUIZ, { right: 1, total: 2 }), []);
  assertEquals(warmupMisses(ATTEMPT, null, { right: 1, total: 2 }), []);
  assertEquals(warmupMissedLines([]), []);
});

type Call = { table: string; filters: string[] };
function database(rows: Record<string, unknown>, calls: Call[]) {
  return {
    from: (table: string) => {
      const call: Call = { table, filters: [] };
      calls.push(call);
      // deno-lint-ignore no-explicit-any
      const query: any = { maybeSingle: () => rows[table] instanceof Error ? Promise.reject(rows[table]) : Promise.resolve({ data: rows[table] ?? null }) };
      for (const name of ["select", "eq", "gte", "order", "limit"]) {
        query[name] = (...given: unknown[]) => {
          if (name === "eq" || name === "gte") call.filters.push(given.join("="));
          return query;
        };
      }
      return query;
    },
  };
}

test("only their own newest attempt with this kind is read, only for a message that tells a result", async () => {
  const rows = { species_profiles: { id: "kind", canonical_species_profile_id: "main" }, user_species_training_attempts: ATTEMPT, species_training_quizzes: QUIZ };
  const ask = { userId: "me", speciesProfileId: "kind", now: new Date("2026-12-26T02:00:00Z") };
  const calls: Call[] = [];
  assertEquals(await loadWarmupMisses(database(rows, calls), { ...ask, message: "I got 1 of 2 on your warmup." }), [MISS]);
  assertEquals(calls.find((c) => c.table === "user_species_training_attempts")?.filters, [
    "user_id=me", "species_profile_id=main", "created_at=2026-12-26T01:45:00.000Z",
  ]);
  const none: Call[] = [];
  assertEquals(await loadWarmupMisses(database(rows, none), { ...ask, message: "How do you hunt?" }), []);
  assertEquals(none, [], "nothing is read for any other message");
  assertEquals(await loadWarmupMisses(database({ ...rows, species_training_quizzes: new Error("down") }, []), { ...ask, message: "I got 1 of 2 on your warmup." }), []);
});

test("the animal is given the facts and says it in its own words", () => {
  const [line] = warmupMissedLines([MISS]);
  for (const fact of [MISS.question, MISS.they_answered, MISS.right_answer, MISS.why, "one or two short, simple sentences", "no blame"]) assert(line.includes(fact), fact);
});
