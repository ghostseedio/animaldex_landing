// Ported from the apps' supabase/functions/_shared/sketch-lines.test.ts.
import nodeAssert from "node:assert/strict";
import test from "node:test";
const assert = (value: unknown, message?: string) => nodeAssert.ok(value, message);
const assertEquals = (actual: unknown, expected: unknown, message?: string) => nodeAssert.deepStrictEqual(actual, expected, message);
import { ASK_FOLLOW_UP_SENTINEL } from "@/lib/ask-animaldex/prompt";
import { fitSketches, sketchFittedSource } from "@/lib/ask-animaldex/sketch-lines";

const block = (body: string, language = "text") => `Do it like this.\n\n\`\`\`${language}\n${body}\n\`\`\`\n\nReady?`;
const SEEN = "Rest quietly → Pick the minute → Wash them all fast";
const BROKEN = "Rest quietly\n→ Pick the minute\n→ Wash them all fast";

test("a line too wide for a small phone is broken at its arrows, each step on its own line", () => {
  assertEquals(fitSketches(block(SEEN)), block(BROKEN));
  assertEquals(fitSketches(block(SEEN, "")), block(BROKEN, ""));
  // Its place on the left stays, and so does every other line of the block.
  assertEquals(fitSketches(block(`Tonight:\n  ${SEEN}\nDone`)), block(`Tonight:\n  Rest quietly\n  → Pick the minute\n  → Wash them all fast\nDone`));
  // An arrow with a shaft, and one that is typed.
  assertEquals(fitSketches(block("Rest quietly ──→ Pick the minute ──→ Wash them")), block("Rest quietly\n──→ Pick the minute\n──→ Wash them"));
  assertEquals(fitSketches(block("Rest quietly ──> Pick the minute ──> Wash them")), block("Rest quietly\n──> Pick the minute\n──> Wash them"));
  assertEquals(fitSketches(block("Rest quietly -> Pick the minute => Wash them all")), block("Rest quietly\n-> Pick the minute\n=> Wash them all"));
  assertEquals(fitSketches(block("Rest quietly for once→Pick the minute→Wash them")), block("Rest quietly for once\n→Pick the minute\n→Wash them"));
  // A line that already begins with an arrow is not broken there.
  assertEquals(fitSketches(block(`→ ${SEEN}`)), block(`→ ${BROKEN}`));
});

test("the width is what the eye sees: wide scripts count double, marks on a letter not at all", () => {
  const chinese = "安静地休息一下 → 选好那一分钟 → 一口气全部洗完";
  assert(chinese.length < 36);
  assertEquals(fitSketches(block(chinese)), block("安静地休息一下\n→ 选好那一分钟\n→ 一口气全部洗完"));
  const hindi = "शांति से आराम करें → मिनट चुनें → धोएं"; // 38 code units, fewer than 36 places
  assert(hindi.length > 36);
  assertEquals(fitSketches(block(hindi)), block(hindi));
});

test("everything else stays as it was written", () => {
  for (
    const same of [
      block("Rest → Pick → Wash"),
      block("This line is far too wide for a small phone but it has no arrow in it"),
      block("too-long-a-word-with-a-dash->and-no-room-around-it-at-all"),
      `Outside a sketch: ${SEEN}`,
      block("const wash = (dishes) => dishes.map((dish) => dish.clean());", "js"),
      block('{"steps":["Rest quietly → Pick the minute → Wash them all fast"]}', "animaldex-flow"),
      // Boxes are joined by their arrows: broken, they would fall apart.
      block("┌──────────────┐     ┌────────────────┐\n│ Rest quietly │ ──→ │ Pick a minute  │\n└──────────────┘     └────────────────┘\n   a line below the boxes → and one more"),
      block("Digs blind ──> Sentry calls\n     ↑              │\n     └── Swaps over ┘"),
      block("| Rest quietly → | Pick the minute → | Wash them |"),
      "",
    ]
  ) assertEquals(fitSketches(same), same);
});

test("a build that says its lines are narrower gets narrower ones; a wider one is held to a small phone", () => {
  const line = "Rest a bit → Pick it → Wash all"; // 31
  assertEquals(fitSketches(block(line), 28), block("Rest a bit\n→ Pick it\n→ Wash all"));
  assertEquals(fitSketches(block(line), 36), block(line));
  assertEquals(fitSketches(block(SEEN), 80), block(BROKEN));
});

async function streamed(raw: string, size: number): Promise<string[]> {
  const out: string[] = [];
  await sketchFittedSource((emit) => {
    for (let at = 0; at < raw.length; at += size) emit(raw.slice(at, at + size));
    return Promise.resolve();
  })((delta) => out.push(delta));
  return out;
}

test("arriving in pieces of any size it is the same answer, and nothing shown moves", async () => {
  const raw = [
    block(SEEN),
    block("Rest -> Pick\nRest quietly ──→ Pick the minute ──→ Wash them"),
    block("Rest quietly ──> Pick the minute ──> Wash them"),
    block("│ Rest quietly │ ──→ │ Pick a minute │ ──→ │ Wash │"),
    block(SEEN, "js"),
  ].join("\n\n");
  const whole = fitSketches(raw);
  assert(whole.includes(BROKEN));
  for (const size of [1, 2, 3, 7, 40, raw.length]) assertEquals((await streamed(raw, size)).join(""), whole, `pieces of ${size}`);
  // Letter by letter, "Rest quietly" stands before its line is finished; what follows its arrow waits for the line's end, and lands below.
  const pieces = await streamed(block(SEEN), 1);
  assert(pieces.includes("\n→ Pick the minute\n→ Wash them all fast\n"));
  assertEquals(pieces.slice(0, pieces.findIndex((piece) => piece.includes("→"))).join(""), "Do it like this.\n\n```text\nRest quietly");
  // Outside a sketch nothing waits.
  assertEquals((await streamed(`Rest → wash - now -> go`, 1)).length, `Rest → wash - now -> go`.length);
});

test("a sketch that is never closed ends at the follow-ups, whose lines stay whole", async () => {
  const hidden = `${ASK_FOLLOW_UP_SENTINEL}\nHow do you hunt when the night is over → and it rains?\nTRIAL: Wash the dishes tonight → all of them at once | 1`;
  const raw = `Look:\n\`\`\`text\n${SEEN}\n${hidden}`;
  assertEquals(fitSketches(raw), `Look:\n\`\`\`text\n${BROKEN}\n${hidden}`);
  assertEquals((await streamed(raw, 3)).join(""), fitSketches(raw));
});
