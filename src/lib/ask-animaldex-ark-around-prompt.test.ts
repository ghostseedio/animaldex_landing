import nodeAssert from "node:assert/strict";
import test from "node:test";
// AROUND-ME in the chat (ark-around-prompt.ts), ported from the apps' ark-around-prompt.test.ts: offered only where it can be drawn;
// the block names only which picture.
import { ARK_AROUND_FENCE, arkAroundLines, arkAroundOffered } from "@/lib/ask-animaldex/ark-around-prompt";

const assert = (value: unknown, message?: string) => nodeAssert.ok(value, message);
const assertEquals = (actual: unknown, expected: unknown, message?: string) => nodeAssert.deepStrictEqual(actual, expected, message);

const turn = { supportedVisuals: ["snap", "around"], ownerCardChat: true, aboard: true, call: false, quiet: false, streaming: true };

test("offered only to a build that draws it, in the owner's own chat, while aboard, never on a call or a quiet turn", () => {
  assertEquals(arkAroundOffered(turn), true);
  assertEquals(arkAroundOffered({ ...turn, supportedVisuals: ["snap"] }), false);
  assertEquals(arkAroundOffered({ ...turn, ownerCardChat: false }), false);
  assertEquals(arkAroundOffered({ ...turn, aboard: false }), false);
  assertEquals(arkAroundOffered({ ...turn, call: true }), false);
  assertEquals(arkAroundOffered({ ...turn, quiet: true }), false);
  assertEquals(arkAroundOffered({ ...turn, streaming: false }), false);
});

test("the two blocks are exact and carry no facts", () => {
  const text = arkAroundLines().join("\n");
  assert(text.includes("```" + ARK_AROUND_FENCE + '\n{"show":"around"}\n```'));
  assert(text.includes("```" + ARK_AROUND_FENCE + '\n{"show":"day"}\n```'));
});
