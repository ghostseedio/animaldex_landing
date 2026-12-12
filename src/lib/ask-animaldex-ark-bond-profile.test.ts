// Ported verbatim from the apps' supabase/functions/_shared/ark-bond-profile.test.ts (bond-chat lane; paths only).
import nodeAssert from "node:assert/strict";
import test from "node:test";
const assert = (value: unknown, message?: string) => nodeAssert.ok(value, message);
const assertEquals = (actual: unknown, expected: unknown, message?: string) => nodeAssert.deepStrictEqual(actual, expected, message);
import {
  applyBondToneDelta,
  BOND_TONE_RULE,
  bondTonePromptLines,
  loadBondTone,
  parseBondTone,
  parseBondToneDelta,
  withBondToneRequest,
} from "@/lib/ask-animaldex/ark-bond-profile";
import { POISON } from "./ask-animaldex-ark-bond.test";

test("tone delta: clamped to ±0.05 a dial, unknown keys and zeros dropped, null when nothing moves", () => {
  assertEquals(parseBondToneDelta({ playful: 0.2, calm: -0.9, curious: 0.01, bold: 0, gentle: "0.03", sneaky: 0.05 }), {
    playful: 0.05,
    calm: -0.05,
    curious: 0.01,
    gentle: 0.03,
  });
  assertEquals(parseBondToneDelta({ playful: 0, calm: 0 }), null);
  assertEquals(parseBondToneDelta(null), null);
  assertEquals(parseBondToneDelta([0.05]), null);
  // Not a number at all (NaN, Infinity): dropped, never read as the cap.
  assertEquals(parseBondToneDelta({ playful: Number.NaN, bold: Infinity }), null);
});

test("stored tone: clamped to ±0.3", () => {
  assertEquals(parseBondTone({ playful: 0.5, calm: -0.31, curious: 0.12 }), { playful: 0.3, calm: -0.3, curious: 0.12 });
  assertEquals(parseBondTone("junk"), {});
});

test("tone line: words, not numbers; nothing under 0.05; never what happened", () => {
  assertEquals(bondTonePromptLines(null), []);
  assertEquals(bondTonePromptLines({ playful: 0.04 }), []);
  const [line] = bondTonePromptLines({ playful: 0.12, calm: -0.2, gentle: 0.3 });
  assert(line.startsWith("bond_tone — "));
  assert(line.includes("a little more playful, noticeably livelier, much gentler"));
  assert(line.includes("never what you say happened"));
  assertEquals(/\d/.test(line), false);
});

test("memory prompt: the tone rule is appended only when asked; it never ties drift to absence", () => {
  const prompts = { system: "SYSTEM", user: "USER" };
  const asked = withBondToneRequest(prompts);
  assertEquals(asked.user, "USER");
  assertEquals(asked.system, `SYSTEM\n${BOND_TONE_RULE}`);
  assert(BOND_TONE_RULE.includes("Never because of how often or how rarely they come to talk."));
  assertEquals(prompts.system, "SYSTEM", "the original is not changed");
});

test("reads: apply sends the CONTRACT args; load reads by (user, capture); failures are quiet", async () => {
  let seen: Record<string, unknown> = {};
  const admin = {
    rpc: (fn: string, args: Record<string, unknown>) => { seen = { fn, ...args }; return Promise.resolve({ data: null, error: null }); },
    from: (table: string) => ({
      select: (_c: string) => ({
        eq: (_a: string, user: string) => ({
          eq: (_b: string, capture: string) => ({
            maybeSingle: () => Promise.resolve({ data: table === "animal_bond_profiles" && user === "u" && capture === "c" ? { tone: { calm: 0.1 } } : null, error: null }),
          }),
        }),
      }),
    }),
  };
  assert(await applyBondToneDelta(admin, { userId: "u", captureId: "c", delta: { calm: 0.05 } }));
  assertEquals(seen, { fn: "apply_animal_bond_tone_delta", p_user: "u", p_capture: "c", p_delta: { calm: 0.05 } });
  assertEquals(await loadBondTone(admin, { userId: "u", captureId: "c" }), { calm: 0.1 });
  assertEquals(await loadBondTone(admin, { userId: "x", captureId: "c" }), null);
  assertEquals(await loadBondTone({ rpc: admin.rpc }, { userId: "u", captureId: "c" }), null);
  const failing = { rpc: () => Promise.resolve({ data: null, error: { message: "missing" } }) };
  assertEquals(await applyBondToneDelta(failing, { userId: "u", captureId: "c", delta: { calm: 0.05 } }), false);
  // Nothing identifying is ever in the tone line.
  const [line] = bondTonePromptLines({ bold: 0.2 });
  for (const bad of Object.values(POISON)) assertEquals(line.includes(bad), false);
});
