import nodeAssert from "node:assert/strict";
import test from "node:test";
import { ASK_FOLLOW_UP_SENTINEL as M, normalizeFollowUpSentinel, splitStreamedReply, visibleAnswerSoFar } from "@/lib/ask-animaldex/prompt";
import { extractCompanionLines } from "@/lib/ask-animaldex/companion-focus";
import { ownShape, ownShapeSource } from "@/lib/ask-animaldex/reply-shape";

// The app's own test (supabase/functions/_shared/reply-shape.test.ts), held against the website's copy and its own prompt.ts.
const assert = (value: unknown, message?: string) => nodeAssert.ok(value, message);
const assertEquals = (actual: unknown, expected: unknown, message?: string) => nodeAssert.deepStrictEqual(actual, expected, message);

/// The tortoise's answer as it was stored on 26 December 2026, 14:33.
const TORTOISE = `Resting right in the sun by the town grass. \n\nMy side still feels the crocodile's teeth, so I am taking it slow. You can always watch me on the Ark in the app.\n<script type="application/json">\n{\n  "follow_ups": [\n    "How does your metabolism help you survive droughts?",\n    "What is the difference between you and an American Marten?",\n    "What happens if you move too slowly?"\n  ]\n}\n</script>`;
const SAID = "Resting right in the sun by the town grass. \n\nMy side still feels the crocodile's teeth, so I am taking it slow. You can always watch me on the Ark in the app.";
const ASKS = ["How does your metabolism help you survive droughts?", "What is the difference between you and an American Marten?", "What happens if you move too slowly?"];

const OTHER_SHAPES: Array<[string, string, string[]]> = [
  [TORTOISE, SAID, ASKS],
  [`At home.\n\`\`\`json\n{"follow_ups": ["Who is near you?", "Say \\"hi\\"?"]}\n\`\`\``, "At home.", ["Who is near you?", 'Say "hi"?']],
  [`At home.\n{ "follow_up_prompts": ["Who is near you?"] }`, "At home.", ["Who is near you?"]],
  [`At home.\n<script type="application/json">{ "follow_ups": [ "Who is near you?", "Why?" ] }</script>`, "At home.", ["Who is near you?", "Why?"]],
  [`At home.\n\n**Follow-ups:**\n- Who is near you?\n- What did you eat?`, "At home.", ["Who is near you?", "What did you eat?"]],
  [`At home.\n<follow_ups>\nWho is near you?\nWhat did you eat?\n</follow_ups>\nNEXT: see`, "At home.", ["Who is near you?", "What did you eat?", "NEXT: see"]],
  [`At home.\n${M}\n{"follow_ups": ["Who is near you?"]}`, "At home.", ["Who is near you?"]],
];

test("a tail in the model's own shape: the answer ends before it and its questions become the follow-ups", () => {
  for (const [raw, said, asks] of OTHER_SHAPES) {
    const split = splitStreamedReply(raw);
    assertEquals(split.answer, said);
    assertEquals(split.followUps, asks);
    assertEquals(ownShape(raw, M), `${ownShape(raw, M).split(M)[0]}${M}\n${asks.join("\n")}`);
  }
});

const OURS = [
  `I sleep a lot.\n${M}\nWho is near you?\nWhat did you eat?\nNEXT: see`,
  "Weight < 300 kg, and I follow the sun. Follow me: it is warm.",
  'Ready?\n\n```animaldex-card\n{"kind":"training","title":"Warmup"}\n```\n' + M + "\nQuiz me",
  'Here.\n\n```animaldex-snap\n{"request":"6b52c549-cb7d-4937-88e6-ecdc5893312a"}\n```',
  "Fur, feathers, fins: all fine.\n\nFlowers follow the rain.",
  "",
];
test("an answer in our shape, with its cards and pictures, comes back as it is", () => {
  for (const raw of OURS) assertEquals(ownShape(raw, M), raw);
});

test("streamed in pieces of every size nothing of such a tail is ever shown, and it ends the same", async () => {
  for (const raw of [...OTHER_SHAPES.map(([r]) => r), ...OURS]) {
    for (let size = 1; size <= 11; size++) {
      let out = "";
      await ownShapeSource(async (emit) => {
        for (let i = 0; i < raw.length; i += size) emit(raw.slice(i, i + size));
      }, M)((delta) => {
        out += delta;
        if (!OURS.includes(raw)) assert(!/<|\{|"|json/i.test(out.split(M)[0]), `${size}: ${out}`);
      });
      assertEquals(out, ownShape(raw, M), `${size}: ${raw}`);
    }
    let last = "";
    for (let i = 1; i <= raw.length; i++) {
      const shown = visibleAnswerSoFar(raw.slice(0, i));
      if (!OURS.includes(raw)) assert(!/<|\{|"|json/i.test(shown), shown);
      last = shown;
    }
    assertEquals(last.trim(), splitStreamedReply(raw).answer.trim());
  }
});

const FENCE = "```";
const STRANGE: Array<[string, string]> = [
  // The dog's answer as it was stored on 26 December 2026, 14:39.
  [`I am trotting over from the kitchen door right now.\n\n${FENCE}\nark\naction: come\n${FENCE}`, "I am trotting over from the kitchen door right now."],
  [`On my way.\n${FENCE}yaml\naction: come\nplace: door\n${FENCE}\nSee you there.\n${M}\nWho is near you?`, `On my way.\n\nSee you there.\n${M}\nWho is near you?`],
  [`On my way.\n${FENCE}ark action: come${FENCE}`, "On my way."],
  [`On my way.\n${FENCE}ark\naction: come\n${M}\nWho is near you?`, `On my way.\n${M}\nWho is near you?`],
  [`On my way.\n${FENCE}json\n{"action": "come"}\n${FENCE}`, "On my way."],
  // Words in a frame lose the frame.
  [`${FENCE}markdown\nThe tide is out, and I dig for worms.\n\nThen I rest.\n${FENCE}`, "The tide is out, and I dig for worms.\n\nThen I rest."],
];
const DRAWINGS = [
  `Like this:\n\n${FENCE}text\nnest -> field -> nest\n${FENCE}\n\nAnd again.`,
  `Like this:\n\n${FENCE}\n[nest] --> [field]\n   ^        |\n   +--------+\n${FENCE}`,
  `Look.\n\n${FENCE}animaldex-card\n{"kind":"training"}\n${FENCE}\n\nAnd rest.\n${M}\nQuiz me`,
];

test("a block of the model's own making is never shown; drawings and our own cards stay", async () => {
  for (const [raw, said] of STRANGE) assertEquals(ownShape(raw, M), said);
  for (const raw of DRAWINGS) assertEquals(ownShape(raw, M), raw);
  for (const raw of [...STRANGE.map(([r]) => r), ...DRAWINGS]) {
    const strange = !DRAWINGS.includes(raw);
    for (let size = 1; size <= 11; size++) {
      let out = "";
      await ownShapeSource(async (emit) => {
        for (let i = 0; i < raw.length; i += size) emit(raw.slice(i, i + size));
      }, M)((delta) => {
        out += delta;
        if (strange) assert(!/```|action|yaml|json|markdown/.test(out), `${size}: ${out}`);
      });
      assertEquals(out, ownShape(raw, M), `${size}: ${raw}`);
    }
  }
});

const HIDDEN: Array<[raw: string, said: string, hidden: string[], asks: string[]]> = [
  // The meerkat's answer of 26 December 2026, 17:58: both lines before our line, and the new Trial was never set.
  [
    `Switch the watch around, and name who covers it.\n\nTRIAL: Write down the one thing your study posture blinds you to, and ask someone to cover it. | 2\nFOCUS: Getting homework done before midnight\n${M}\nWhat does digging make you blind to?`,
    "Switch the watch around, and name who covers it.",
    ["TRIAL: Write down the one thing your study posture blinds you to, and ask someone to cover it. | 2", "FOCUS: Getting homework done before midnight"],
    ["What does digging make you blind to?"],
  ],
  // No line of ours at all, and a question after it (12 November).
  ["Go first.\n\nTRIAL: Say it in the first minute | 3\n\nHow do you start?", "Go first.\n\nHow do you start?", ["TRIAL: Say it in the first minute | 3"], []],
  ["Go first.\nTRIAL: Say it in the first minute | 1", "Go first.", ["TRIAL: Say it in the first minute | 1"], []],
  // Marked up, first of all, and with our line written almost right.
  [`**TRIAL:** Walk home | 2\nGo now.\n${M}\nWhy?`, "Go now.", ["TRIAL: Walk home | 2"], ["Why?"]],
  ["Go now.\n- DONE: Walked home | worked\n§§ FOLLOW-UPS §§\nWhy?", "Go now.", ["DONE: Walked home | worked"], ["Why?"]],
  // Some before our line, some after it.
  [`Go now.\nFOCUS: Sleeping more\n${M}\nWhy?\nLESSON_TOLD: yes`, "Go now.", ["FOCUS: Sleeping more", "LESSON_TOLD: yes"], ["Why?"]],
];

test("our hidden lines before our follow-up line go behind it: nobody reads them, and they are read", () => {
  for (const [raw, said, hidden, asks] of HIDDEN) {
    const whole = normalizeFollowUpSentinel(raw);
    assertEquals(whole.split(M).length, 2, whole);
    assertEquals(whole.split(M)[0].trim(), said);
    const after = whole.split(M)[1].split("\n").filter(Boolean);
    assertEquals([...after].sort(), [...hidden, ...asks].sort());
  }
  const read = extractCompanionLines(normalizeFollowUpSentinel(HIDDEN[0][0]), true);
  assertEquals(read.lines.trial, { step: "Write down the one thing your study posture blinds you to, and ask someone to cover it.", checkInAfterDays: 2 });
  assertEquals(read.lines.focus, "Getting homework done before midnight");
  assertEquals(splitStreamedReply(read.raw), { answer: HIDDEN[0][1], followUps: HIDDEN[0][3] });
});

test("such a line is not shown for a moment while it arrives, in pieces of every size, and what was shown only grows", async () => {
  for (const [raw, said] of HIDDEN) {
    let last = "";
    for (let i = 1; i <= raw.length; i++) {
      const shown = visibleAnswerSoFar(raw.slice(0, i));
      assert(shown.startsWith(last), `${JSON.stringify(last)} -> ${JSON.stringify(shown)}`);
      assert(!/TRIAL|FOCUS|DONE|\|/.test(shown), shown);
      last = shown;
    }
    assertEquals(last, said);
    for (let size = 1; size <= 11; size++) {
      let out = "";
      await ownShapeSource(async (emit) => {
        for (let i = 0; i < raw.length; i += size) emit(raw.slice(i, i + size));
      }, M)((delta) => {
        out += delta;
      });
      assertEquals(out, ownShape(raw, M), `${size}: ${raw}`);
    }
  }
});

test("words that only look like one stay: a sentence, small letters, a card of ours; and the first letters come at once", () => {
  for (
    const raw of [
      "I did it. Trial: walk home tonight.",
      "Trial: walk home tonight.\nThen rest.",
      "TRIALS are how I learn.\nDONEC is no word.",
      `Ready?\n\n\`\`\`animaldex-card\n{"kind":"training","title":"NEXT: Warmup"}\n\`\`\`\n${M}\nQuiz me`,
      `At home.\n${M}\nWhy?\nTRIAL: Walk home | 2`,
    ]
  ) assertEquals(ownShape(raw, M), raw);
  assertEquals(visibleAnswerSoFar("The"), "The");
  assertEquals(visibleAnswerSoFar("I sl"), "I sl");
  assertEquals(visibleAnswerSoFar("I sleep.\nT"), "I sleep.");
  assertEquals(visibleAnswerSoFar("I sleep.\nTh"), "I sleep.\nTh");
  assertEquals(ownShape("I sleep.\nT", M), "I sleep.\nT");
});
