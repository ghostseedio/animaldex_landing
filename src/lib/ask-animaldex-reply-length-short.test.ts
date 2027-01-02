// Shorter replies (owner 2026-12-18: "reduce text in replies as much as possible unless they're visuals or like diagrams, as well
// as promote replays, images etc."). The web's twin of the edge's animal-reply-length-short.test.ts. No model is called: a stub model
// writes the longest reply its prompt allows, so the measure is the ceiling the prompt sets.
//
// The BEFORE caps are the ones the lines said before this lane: few_words about 8, short "a line or two" (the tier of up to 30
// words), medium "at most about 50 words", full "at most about 120 words".

import nodeAssert from "node:assert/strict";
import test from "node:test";
import {
  ASK_CAPTION_WORDS as CAPTION_WORDS,
  ASK_REPLY_TIER_WORDS as REPLY_TIER_WORDS,
  askReplyLengthFor as replyLengthFor,
  askReplyLengthLine as replyLengthLine,
  type AskReplyLength as ReplyLength,
} from "@/lib/ask-animaldex/reply-length";
import {arkSnapPrompt, parseArkSnapOffer} from "@/lib/ask-animaldex/ark-snap";
import {identitySystemBlocks} from "@/lib/ask-animaldex/__fixtures__/ark-bond-identity";

const assert = (value: unknown, message?: string) => nodeAssert.ok(value, message);
const assertEquals = (actual: unknown, expected: unknown, message?: string) => nodeAssert.deepStrictEqual(actual, expected, message);
const assertStringIncludes = (actual: string, expected: string) => nodeAssert.ok(actual.includes(expected), `${JSON.stringify(expected)} not in ${actual}`);

const BEFORE: Record<ReplyLength, number> = { few_words: 8, short: 30, medium: 50, full: 120 };

type Prompt = { message: string; mode?: string; kind?: "idea" | "decision" | "problem" | "chat"; depth?: "light" | "full"; visual?: boolean; history?: Array<{ role: string; content: string }> };

/// 30 fixed prompts, the kinds of thing people say to an animal (hellos, one-word replies, facts, play, problems, decisions,
/// ideas, a long detailed request, asking to see it).
const PROMPTS: Prompt[] = [
  { message: "hi", kind: "chat", depth: "light", visual: true },
  { message: "hola luna", kind: "chat", depth: "light", visual: true },
  { message: "hey, how are you?", kind: "chat", depth: "light", visual: true },
  { message: "ok", kind: "chat", depth: "light" },
  { message: "thanks!", kind: "chat", depth: "light" },
  { message: "lol nice", kind: "chat", depth: "light" },
  { message: "what do you eat", kind: "chat" },
  { message: "where do you sleep", kind: "chat" },
  { message: "can you show me what you see", kind: "chat", visual: true },
  { message: "show me how you hunt", kind: "chat", visual: true },
  { message: "what is your lesson", kind: "chat" },
  { message: "tell me a story about your life on the ark", kind: "chat" },
  { message: "do you have a best friend", kind: "chat" },
  { message: "ask luna to spin", kind: "chat", visual: true },
  { message: "how do you stay calm when something big is chasing you", kind: "chat" },
  { message: "why do you sleep so much", kind: "chat" },
  { message: "i keep putting off my homework and i feel bad about it", kind: "problem", depth: "full" },
  { message: "my friend didn't invite me to her party", kind: "problem", depth: "full" },
  { message: "i can't decide whether to take the job in the other city or stay near my family", kind: "decision", depth: "full" },
  { message: "should i tell my teacher i copied", kind: "decision", depth: "full" },
  { message: "i want to start a youtube channel about bugs", kind: "idea", depth: "full" },
  { message: "i'm thinking of making a small garden on my balcony", kind: "idea", depth: "full" },
  { message: "explain in detail how you find food at night, step by step", kind: "chat", depth: "full" },
  { message: "help me plan my week, i have an exam, a game and a family dinner", kind: "problem", depth: "full", mode: "guidance" },
  { message: "what's the difference between you and a cat", kind: "chat" },
  { message: "i had a bad day", kind: "problem", depth: "full" },
  { message: "good night", kind: "chat", depth: "light" },
  { message: "what did you do today", kind: "chat" },
  { message: "who is your biggest enemy on the ark", kind: "chat", visual: true },
  { message: "teach me something about patience", kind: "chat", depth: "full" },
];

const capFor = (prompt: Prompt, tier: ReplyLength) => (prompt.visual ? CAPTION_WORDS : REPLY_TIER_WORDS[tier]);
const beforeFor = (prompt: Prompt, tier: ReplyLength) => BEFORE[tier];

/// The stub: the longest reply the prompt allows, in words.
function stubReplyWords(prompt: Prompt): number {
  const tier = replyLengthFor({ message: prompt.message, mode: prompt.mode ?? "conversation", history: prompt.history ?? [], turnKind: prompt.kind ?? null, depth: prompt.depth ?? null });
  return capFor(prompt, tier);
}

test("30 stub-model prompts: the ceiling a reply may reach drops by more than half", () => {
  const rows = PROMPTS.map((prompt) => {
    const tier = replyLengthFor({ message: prompt.message, mode: prompt.mode ?? "conversation", history: prompt.history ?? [], turnKind: prompt.kind ?? null, depth: prompt.depth ?? null });
    return { message: prompt.message, tier, visual: prompt.visual === true, before: beforeFor(prompt, tier), after: stubReplyWords(prompt) };
  });
  const avg = (key: "before" | "after") => rows.reduce((sum, row) => sum + row[key], 0) / rows.length;
  if (process.env.SHOW_LENGTHS) {
    console.log(["message", "tier", "visual", "before", "after"].join("\t"));
    for (const row of rows) console.log([row.message, row.tier, row.visual, row.before, row.after].join("\t"));
    console.log(`average ceiling: before ${avg("before").toFixed(1)} words, after ${avg("after").toFixed(1)} words`);
  }
  assertEquals(rows.length, 30);
  assert(avg("after") <= avg("before") * 0.5, `after ${avg("after")} vs before ${avg("before")}`);
  // Nothing got longer, whatever the tier.
  for (const row of rows) assert(row.after <= row.before, `${row.message}: ${row.after} > ${row.before}`);
  // A long, detailed request is still never cut short (owner 2026-10-28): the line still says to go as long as it takes.
  assertStringIncludes(replyLengthLine("full"), "if they ask for a full, detailed or long answer, or to go deeper, give them a thorough one however long it takes");
});

test("a reply that carries a visual is a caption: at most 12 words, said in the prompt and capped by it", () => {
  const visuals = PROMPTS.filter((prompt) => prompt.visual);
  assert(visuals.length >= 6);
  for (const prompt of visuals) assertEquals(stubReplyWords(prompt), CAPTION_WORDS);
  assert(CAPTION_WORDS <= 12);
  // Every visual the animal can send says so, in the turn's own lines (a photo, a view, a film, a replay) ...
  const offer = parseArkSnapOffer({ on: true, snap: { id: "b22daf4c-5f34-481f-b224-ec963150514b", taken_at: "2026-12-18T09:00:00Z", minutes: 12, state: { activity: "resting", hour: 9 } } });
  const lines = arkSnapPrompt(offer, { greeting: false, sent: false, requestId: "75b11df8-412b-4403-823d-21a8d57d1592", povId: "9c1d6f0e-1b2a-4c3d-8e9f-0a1b2c3d4e5f", clipId: "3f2e1d0c-9b8a-4c7d-8e6f-5a4b3c2d1e0f", selfie: true }).lines.join("\n").replace(/\s+/g, " ");
  assertStringIncludes(lines, "are its caption: one short line, at most about 12 words");
  assertStringIncludes(lines, "Your words are the photo's caption: one short line, at most about 12 words");
  assertStringIncludes(lines, "Showing beats telling");
  // ... and the length line of every reply says it for a drawing too.
  for (const tier of ["few_words", "short", "medium", "full"] as ReplyLength[]) {
    assertStringIncludes(replyLengthLine(tier), "your words are only its caption, one short line");
  }
});

test("the caps the line states are the caps the test holds", () => {
  const numberIn = (line: string) => Number(/about (\d+) words/.exec(line)?.[1] ?? 0);
  assertEquals(numberIn(replyLengthLine("medium")), REPLY_TIER_WORDS.medium);
  assertEquals(numberIn(replyLengthLine("full")), REPLY_TIER_WORDS.full);
  assertStringIncludes(replyLengthLine("short"), "one short sentence, two at most");
  assertStringIncludes(replyLengthLine("few_words"), "a few words, or one short line");
});

test("advice keeps its five parts, each one short line, and 'For example' stays", () => {
  const stance = identitySystemBlocks().join("\n");
  assertStringIncludes(stance, "five tiny paragraphs, each ONE short line");
  for (const part of ["1. Show you get it", "2. Your answer", "3. The example", "4. Why", "5. One closing question"]) assertStringIncludes(stance, part);
  assertStringIncludes(stance, "start it with 'For example,' (in their language) and give the exact thing to do or say, in a few words");
  assertStringIncludes(stance, "That is my lesson, <principle_name>");
  assertStringIncludes(stance, "one or two short sentences, never past about 25 words");
});

test("a row of the same letters does not hold the server up", () => {
  for (const message of ["kk", "KKK", "ok kk thanks!"]) assertEquals(replyLengthFor({ message, mode: null }), "few_words", message);
  const begun = performance.now();
  for (const piece of ["k", "ha", "hah", "oh", "ok"]) assertEquals(replyLengthFor({ message: `${piece.repeat(40).slice(0, 39)}x`, mode: null }), "short", piece);
  const took = performance.now() - begun;
  assert(took < 500, `${Math.round(took)} ms`);
});
