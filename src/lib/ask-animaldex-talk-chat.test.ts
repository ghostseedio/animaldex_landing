// Ported from the apps' supabase/functions/_shared/talk-chat.test.ts; the prompts are the website's own builder's (`prompt.ts`).
import nodeAssert from "node:assert/strict";
import test from "node:test";
const assert = (value: unknown, message?: string) => nodeAssert.ok(value, message);
const assertEquals = (actual: unknown, expected: unknown, message?: string) => nodeAssert.deepStrictEqual(actual, expected, message);
import { COMPANION_OUTPUT_LINES, companionLoopRules, type CompanionRosterEntry, extractCompanionLines } from "@/lib/ask-animaldex/companion-focus";
import {
  ANIMAL_PUBLIC_STEP_RULES,
  ASK_FOLLOW_UP_SENTINEL as MARK,
  type AskPromptOptions,
  askSharedRuleLines,
  buildAskStreamingSystemBlocks,
  buildAskSystemPrompt,
  CALL_SPOKEN_RULES,
} from "@/lib/ask-animaldex/prompt";
import {
  ADVICE_SHAPE_START,
  applyTalkReferrals,
  isWholeTelling,
  loadTalkChat,
  loadTalkWild,
  parseTalkRefer,
  replaceBullet,
  saysTalkChat,
  showsTrialCard,
  TALK_CALL_ADVICE_SHAPE,
  TALK_CALL_REPLY_LINE,
  TALK_CALL_SIZE_RULE,
  TALK_REFERRAL_START,
  TALK_STORY_RULES,
  TALK_WILD_MOST,
  talkLastCheck,
  talkLessonLines,
  talkOutputLines,
  type TalkPrompt,
  talkTrialCardLines,
  type TalkWildAnimal,
  talkWildLines,
  tellLesson,
  trialNamed,
} from "@/lib/ask-animaldex/talk-chat";

const ANIMAL = { scope: "species" as const, mode: "auto" as const, animalName: "Manta Ray", supportedVisuals: [], stories: true };
/** One of every kind of chat the site has. */
const PLAIN_PROMPT_CASES: Record<string, AskPromptOptions> = {
  owner_loop_debates: { ...ANIMAL, companionLoop: { offersSteps: true, debates: true } },
  owner_no_steps: { ...ANIMAL, companionLoop: { offersSteps: false }, suggestSteps: false },
  owner_no_loop: { ...ANIMAL, companionLoop: null },
  owner_german: { ...ANIMAL, companionLoop: { offersSteps: true, debates: true }, languageName: "German", rich: { columns: 40 } },
  visitor: { ...ANIMAL, speakingTo: "visitor" },
  public_steps: { ...ANIMAL, publicChat: true, publicSteps: true },
  public: { ...ANIMAL, publicChat: true },
  call: { ...ANIMAL, call: true },
  trial: { ...ANIMAL, mode: "training", aboutTrial: true },
  site: { scope: "general" },
};
const buildStreaming = (options: AskPromptOptions) => buildAskStreamingSystemBlocks(options).join("\n");
const buildCasePrompts = (options: AskPromptOptions) => ({ streaming: buildStreaming(options), json: buildAskSystemPrompt(options) });

const talk: TalkPrompt = { trialWord: null, storyUntold: true };
const withTalk = (name: string, given: TalkPrompt = talk): AskPromptOptions => ({ ...PLAIN_PROMPT_CASES[name], talk: given });

// MARK: The gate

test("only an app that says it draws the new Talk is asked about, wherever the word stands in a long list", () => {
  assert(saysTalkChat(["card", "talk_two_kinds"]));
  assert(saysTalkChat([...Array.from({ length: 40 }, (_, i) => `v${i}`), "talk_two_kinds"]));
  for (const none of [undefined, null, "talk_two_kinds", [], ["card", "step"], { talk_two_kinds: true }]) assert(!saysTalkChat(none));
});

type Call = [string, Record<string, unknown>];
const adminOf = (answers: Record<string, unknown>, calls: Call[] = []) => ({
  rpc: (fn: string, args: Record<string, unknown>) => {
    calls.push([fn, args]);
    const a = answers[fn];
    return Promise.resolve(a instanceof Error ? { data: null, error: a } : { data: a ?? null, error: null });
  },
});
const parts = (...done: string[]) => ["story", "warmup", "trial_1", "trial_2", "trial_3"].map((id) => ({ id, done: done.includes(id) }));

test("let in or not: the switch decides, a card's lesson is read as the person, and nothing unread stops the chat", async () => {
  const calls: Call[] = [];
  const admin = adminOf({ talk_on_v1: true }, calls);
  const person = adminOf({ lesson_parts_v1: { ok: true, parts: parts("warmup", "trial_1") } }, calls);
  assertEquals(await loadTalkChat(admin, () => person, { userId: "u", captureId: "c" }), { lesson: { story: false, warmup: true, trials: 1 } });
  assertEquals(calls, [["talk_on_v1", { p_user: "u", p_platform: "web", p_app_version: null }], ["lesson_parts_v1", { p_capture: "c" }]]);

  const all = { userId: "u", captureId: "c" };
  assertEquals(await loadTalkChat(adminOf({ talk_on_v1: false }), () => person, all), null, "not let in");
  assertEquals(await loadTalkChat(adminOf({ talk_on_v1: new Error("no function") }), () => person, all), null, "before the migration");
  assertEquals(await loadTalkChat(admin, () => adminOf({ lesson_parts_v1: { ok: false, reason: "off" } }), all), { lesson: null }, "the parts are off");
  assertEquals(await loadTalkChat(admin, () => adminOf({ lesson_parts_v1: new Error("x") }), all), { lesson: null }, "unread: never told as untold");
  calls.length = 0;
  assertEquals(await loadTalkChat(admin, () => person, { userId: "u", captureId: null }), { lesson: null }, "a chat without a card of theirs");
  assertEquals(calls.map(([fn]) => fn), ["talk_on_v1"]);
});

// MARK: The rules

test("without the new Talk no prompt has a word of it (what the site has now is what it had)", () => {
  for (const [name, options] of Object.entries(PLAIN_PROMPT_CASES)) {
    const prompts = buildCasePrompts(options);
    const same = buildCasePrompts({ ...options, talk: null });
    assertEquals(prompts, same, name);
    for (const text of [prompts.streaming, prompts.json]) {
      for (const word of ["LESSON_TOLD", "wild_animals", "lesson_progress", "Its name is Trial", "Short first"]) assert(!text.includes(word), `${name}: ${word}`);
    }
  }
});

test("every line the new Talk changes is really there to change", () => {
  const rules = companionLoopRules({ offersSteps: true, debates: true });
  const changed = trialNamed(rules, talk);
  assert(rules.some((line) => line.includes("You may call it their Trial")));
  assert(!changed.some((line) => line.includes("You may call it their Trial")));
  assert(ANIMAL_PUBLIC_STEP_RULES.some((line) => line.includes("it a Trial, a challenge")));
  assert(!trialNamed(ANIMAL_PUBLIC_STEP_RULES, talk).some((line) => line.includes("it a Trial, a challenge")));
  const bullets = rules.filter((line) => line.startsWith("- ")).length;
  assertEquals(rules.filter((line) => line.startsWith(TALK_REFERRAL_START)).length, 1);
  assertEquals(replaceBullet(rules, TALK_REFERRAL_START, ["- new"]).filter((line) => line.startsWith("- ")).length, bullets, "one bullet for one bullet");
  assertEquals(replaceBullet(rules, "- not there", ["- new"]), rules);
});

test("with it, the owner's chat has the Trial by its name, two animals or a wild one, and the story's rule only while it is untold", () => {
  const text = buildStreaming(withTalk("owner_loop_debates"));
  assert(text.includes("- Its name is Trial: what these rules call a step is a Trial to them."));
  assert(!text.includes("You may call it their Trial") && !text.includes("The app they read writes it"));
  assert(text.includes("or to two when their ways are truly different") && text.includes("When none of other_animals fits and wild_animals is there"));
  assert(text.includes("suggest looking for a real one, going near it or taking its picture"));
  // What was never passed on is still never passed on.
  assert(text.includes("When the problem is about their health, body or mental health, grief, sexuality, abuse, money trouble, faith or"));
  assert(text.includes("politics, you may still suggest that animal and say why, but write no REFER line"));
  for (const line of TALK_STORY_RULES) assert(text.includes(line), line);
  assertEquals(text.split("   LESSON_TOLD: yes").length, 2);
  assertEquals(text.split("\n   REFER:").length, 2);
  assert(text.includes("| <why its way fits, to them, in one short sentence>"));
  // The other hidden lines are as they were.
  for (const line of COMPANION_OUTPUT_LINES.filter((l) => /^ {3}(FOCUS|TRIAL|DONE):/.test(l))) assert(text.includes(line), line);

  const told = buildStreaming(withTalk("owner_loop_debates", { trialWord: "Prüfung", storyUntold: false }));
  assert(!told.includes("LESSON_TOLD") && !told.includes(TALK_STORY_RULES[0]));
  assert(told.includes('The app they read writes it "Prüfung"'));

  // No hidden lines in the shape without a stream: nothing can be counted there, so nothing is asked.
  assert(!buildAskSystemPrompt(withTalk("owner_loop_debates")).includes("LESSON_TOLD"));
});

test("nothing presses: the rules for its lesson say so themselves", () => {
  const text = buildStreaming(withTalk("owner_loop_debates"));
  assert(text.includes("never count it out, hurry") && text.includes("never say you need it or suffer without it"));
  assert(text.includes("Never bring it to someone who came with something else."));
});

test("somebody who lets no animal remember them still gets the story, with its one hidden line", () => {
  const text = buildStreaming(withTalk("owner_no_loop"));
  assert(text.includes("one hidden line (never shown or spoken):\n   LESSON_TOLD: yes"));
  assert(!text.includes("REFER:"));
});

test("a call answers short first, all of it when asked, and still never claims an act on the Ark", () => {
  const [shared, animal] = buildAskStreamingSystemBlocks(withTalk("call"));
  const [sharedBefore, before] = buildAskStreamingSystemBlocks(PLAIN_PROMPT_CASES.call);
  // The shared block differs in one bullet only: the five parts, written for the eye, are the spoken shape here.
  assertEquals(shared, replaceBullet(askSharedRuleLines(), ADVICE_SHAPE_START, TALK_CALL_ADVICE_SHAPE).join("\n"));
  assertEquals(sharedBefore, askSharedRuleLines().join("\n"));
  assert(!shared.includes("five tiny paragraphs") && !shared.includes("  4. Why: the reason") && !animal.includes("five parts of your advice"));
  assert(sharedBefore.includes("five tiny paragraphs"));
  assert(shared.includes("- Find the verdict in your own life"), "the rule after it stays");
  assertEquals(buildAskStreamingSystemBlocks(withTalk("owner_loop_debates"))[0], sharedBefore, "in the chat every animal's block stays one and the same");
  for (const line of TALK_CALL_SIZE_RULE) assert(animal.includes(line), line);
  assert(!animal.includes("How much you say follows what they need") && before.includes("How much you say follows what they need"));
  const size = CALL_SPOKEN_RULES.findIndex((line) => line.startsWith("- How much you say"));
  const next = CALL_SPOKEN_RULES.findIndex((line, i) => i > size && line.startsWith("- "));
  for (const line of [...CALL_SPOKEN_RULES.slice(0, size), ...CALL_SPOKEN_RULES.slice(next)]) assert(animal.includes(line), line);
  assert(animal.includes("nothing happened on the Ark because they said it"));
  // The length once more at the very end, and danger before it.
  assert(animal.indexOf(talkLastCheck(true)[0]) > animal.indexOf("Last check before you finish") && animal.includes("then get help now, plainly and first"));
  assert(!before.includes("Last of all, the length"));
  assert(TALK_CALL_REPLY_LINE.startsWith("this_reply — a live voice call") && TALK_CALL_REPLY_LINE.includes("Short first"));
});

test("one Trial in a reply: a ready-made one on a card, whatever the hidden line says", () => {
  const card = (kind: string) => `Keep watch today.\n\n\`\`\`animaldex-card\n{"kind":"${kind}","title":"T","body":"B","cta":"Open"}\n\`\`\``;
  assert(showsTrialCard(card("trial")));
  assert(!showsTrialCard(card("training")) && !showsTrialCard('Say "kind":"trial" out loud.') && !showsTrialCard(""));
});

test("with its Trials on a card, the words lead up to those and set nothing of their own", () => {
  const text = buildStreaming(withTalk("owner_loop_debates"));
  assert(text.includes("- With the trial card, your words lead up to the Trials that stand on it (trial_cards)"));
  assert(text.includes("no follow-up and no NEXT line for the same"));
  assert(text.indexOf("And is the trial card in your reply?") > text.indexOf("Last check before you finish"));
  // A call shows a card beside spoken words and has its own rule; the chat without the new Talk is as it was.
  for (const other of [withTalk("call"), PLAIN_PROMPT_CASES.owner_loop_debates]) assert(!buildStreaming(other).includes("trial_cards"));
  const trial = (title: string, objective: string) => ({ title, objective, instructions: "Do it at dusk.", frequency: "LOW", animal_rule: "Wait." });
  assertEquals(talkTrialCardLines([trial("Stop at a Clean Point", "End one task where it is easy to pick up."), trial("Pick Your Moment", "")]), [
    'trial_cards — the Trials of yours they see, each with its own button, when you send the trial card: ' +
    '[{"title":"Stop at a Clean Point","asks":"End one task where it is easy to pick up."},{"title":"Pick Your Moment","asks":"Do it at dusk."}]',
  ]);
  assertEquals(talkTrialCardLines([]), []);
});

test("asked who else to talk to, that question is answered first", () => {
  const text = buildStreaming(withTalk("owner_loop_debates"));
  assert(text.includes("- When they ask who else to talk to, or whether another animal is better at this, that is their question"));
  assert(text.includes("- One Trial in a reply:"));
  assert(text.indexOf(talkLastCheck(false)[0]) > text.indexOf("Last check before you finish"));
  assert(!buildStreaming(PLAIN_PROMPT_CASES.owner_loop_debates).includes("Last of all: did they ask"));
  assert(!buildStreaming(PLAIN_PROMPT_CASES.owner_loop_debates).includes("who else to talk to"));
});

test("where they are is told as facts, and an unread lesson not at all", () => {
  assertEquals(talkLessonLines(null), []);
  const [line] = talkLessonLines({ story: true, warmup: false, trials: 2 });
  assert(line.endsWith('{"story_told":true,"warmup_passed":false,"trial_days":2}'));
});

// MARK: What the reply did

const reply = (...lines: string[]) => `Words.\n${MARK}\nTell me more\n${lines.join("\n")}`;

test("the hidden lines: read only for the new Talk, never shown, a told story only on a plain yes", () => {
  const raw = reply("LESSON_TOLD: yes", "REFER: a1 | They want to ask for a raise. | It asks once and then waits.", "REFER: w2 | It never waits.");
  const now = extractCompanionLines(raw, true);
  assertEquals(now.raw, `Words.\n${MARK}\nTell me more`);
  assertEquals(now.lines.lessonTold, true);
  assertEquals(now.lines.refer, null);
  assertEquals(now.lines.refers, [
    { key: "a1", problem: "They want to ask for a raise.", reason: "It asks once and then waits." },
    { key: "w2", problem: null, reason: "It never waits." },
  ]);
  for (const said of ["no", "not yet", "", "maybe", "<yes>"]) {
    const read = extractCompanionLines(reply(`LESSON_TOLD: ${said}`), true);
    assertEquals(read.lines.lessonTold, undefined, said);
    assert(!read.raw.includes("LESSON_TOLD"));
  }
  // As it always was, without it: one animal, the rest of the line its problem.
  const before = extractCompanionLines(reply("REFER: a1 | They want to ask for a raise."));
  assertEquals(before.lines.refer, { key: "a1", problem: "They want to ask for a raise." });
  assert(!("refers" in before.lines) && !("lessonTold" in before.lines));
  assert(!("refers" in extractCompanionLines(reply("FOCUS: Speaking up"), true).lines), "nothing there: nothing added");
});

test("a referral line: key, problem, reason; the last two may be missing in their own way", () => {
  assertEquals(parseTalkRefer("A2 | They never rest at work. | It sleeps first."), { key: "a2", problem: "They never rest at work.", reason: "It sleeps first." });
  assertEquals(parseTalkRefer("a2 | They never rest at work."), { key: "a2", problem: "They never rest at work.", reason: null });
  assertEquals(parseTalkRefer("w1 | They never rest. | **It sleeps first.**"), { key: "w1", problem: "They never rest.", reason: "It sleeps first." });
  assertEquals(parseTalkRefer("a2 | They never rest at work. | see https://x.y"), { key: "a2", problem: "They never rest at work.", reason: null });
  for (const none of ["", "a2", "a2 | short", "w1", "| They never rest at work. | It sleeps."]) assertEquals(parseTalkRefer(none), null, none);
  const long = parseTalkRefer(`a1 | They never rest at work. | ${"very ".repeat(60)}long`)!.reason!;
  assert(long.length <= 140 && long.endsWith("…"));
});

test("the output lines keep their order with the new referral", () => {
  const lines = talkOutputLines(COMPANION_OUTPUT_LINES);
  assertEquals(lines.filter((line) => line.includes("REFER:") && line.startsWith("   REFER")).length, 1);
  assert(!lines.some((line) => line.includes("needs so they never have to explain it again>") && !line.includes("other animal needs")));
  assertEquals(talkOutputLines(["nothing"]), ["nothing"]);
});

const roster: CompanionRosterEntry[] = ["Barn Owl", "House Cat", "Snail"].map((animal, i) => ({
  key: `a${i + 1}`, species_profile_id: `s${i + 1}`, capture_id: `c${i + 1}`, animal, nickname: i === 1 ? "Momo" : null, power: "P", lesson: null,
}));
const wild: TalkWildAnimal[] = [{ key: "w1", species_profile_id: "s9", animal: "Gray Wolf", lesson: "Pack: share the hunt" }];

test("up to two of their own, each told the problem; a wild one only when the reply named none of theirs", async () => {
  const calls: Call[] = [];
  let n = 0;
  const admin = { rpc: (fn: string, args: Record<string, unknown>) => (calls.push([fn, args]), Promise.resolve({ data: `r${++n}`, error: null })) };
  const base = { userId: "u", fromSpecies: "s0", roster, wild };
  const r = (key: string, reason: string | null = "Because.") => ({ key, problem: "They never rest at work.", reason });
  const two = await applyTalkReferrals(admin, { ...base, refers: [r("a1"), r("a1"), r("w1"), r("momo", null), r("a3")] });
  assertEquals(two, [
    { id: "r1", species_profile_id: "s1", capture_id: "c1", animal: "Barn Owl", nickname: null, reason: "Because.", wild: false },
    { id: "r2", species_profile_id: "s2", capture_id: "c2", animal: "House Cat", nickname: "Momo", reason: null, wild: false },
  ]);
  assertEquals(calls.map(([fn, a]) => [fn, a.p_to_species_profile_id, a.p_problem]), [
    ["create_animal_referral", "s1", "They never rest at work."],
    ["create_animal_referral", "s2", "They never rest at work."],
  ]);
  calls.length = 0;
  assertEquals(await applyTalkReferrals(admin, { ...base, refers: [r("w7"), r("w1"), r("gray wolf")] }), [
    { id: null, species_profile_id: "s9", capture_id: null, animal: "Gray Wolf", nickname: null, reason: "Because.", wild: true },
  ]);
  assertEquals(calls, [], "nothing of theirs is passed on to a wild one");
  assertEquals(await applyTalkReferrals(admin, { ...base, wild: [], refers: [r("w1"), r("zebra")] }), [], "never an animal nobody named to it");
  assertEquals(await applyTalkReferrals(adminOf({ create_animal_referral: new Error("x") }), { ...base, refers: [r("a1")] }), []);
});

test("wild kinds: the nearest few by their lesson, never one of theirs, none on a failure", async () => {
  const calls: Call[] = [];
  const row = (kind: string, i: number) => ({ kind, species_profile_id: `s${i}`, animal: ` Kind ${i} `, power_name: "Name", power_lesson: i % 2 ? "Lesson." : null });
  const rows = [row("own", 1), { kind: "wild" }, ...Array.from({ length: 12 }, (_, i) => row("wild", i + 2))];
  const found = await loadTalkWild(adminOf({ talk_candidates_for_user: rows }, calls), { userId: "u", words: "x".repeat(3000), exclude: "s0" });
  assertEquals(found.length, TALK_WILD_MOST);
  assertEquals(found.slice(0, 2), [
    { key: "w1", species_profile_id: "s2", animal: "Kind 2", lesson: "Name" },
    { key: "w2", species_profile_id: "s3", animal: "Kind 3", lesson: "Name: Lesson." },
  ]);
  assertEquals((calls[0][1].p_text as string).length, 2000);
  assertEquals([calls[0][1].p_include_wild, calls[0][1].p_exclude], [true, ["s0"]]);
  assertEquals(await loadTalkWild(adminOf({ talk_candidates_for_user: new Error("x") }), { userId: "u", words: "x", exclude: null }), []);
  assertEquals(talkWildLines([]), []);
  assert(!talkWildLines(found)[0].includes("species_profile_id"), "no ids in the prompt");
});

test("a story counts once, and only when it was really told", async () => {
  const story = "Out on the ice my kind stands close, back to the wind, and nobody stays outside for long. ".repeat(2);
  assert(isWholeTelling(story) && isWholeTelling("氷の上で私たちは寄り添って立つ。".repeat(4)));
  assert(!isWholeTelling("Sure, I'll tell you my story now!") && !isWholeTelling("```animaldex-card\n" + "x".repeat(400) + "\n```"));
  const calls: Call[] = [];
  const lesson = { done: 1, of: 5 };
  const admin = adminOf({ lesson_told_v1: { ok: true, awarded: 5, already: false, lesson } }, calls);
  assertEquals(await tellLesson(admin, { userId: "u", captureId: "c", answer: story }), { lesson_done: { part: "story", xp: 5, lesson } });
  assertEquals(calls, [["lesson_told_v1", { p_user: "u", p_capture: "c" }]]);
  assertEquals(await tellLesson(admin, { userId: "u", captureId: "c", answer: "Soon." }), {});
  assertEquals(calls.length, 1, "a promise is not the telling");
  for (const no of [{ ok: true, awarded: 0, already: true, lesson }, { ok: false, reason: "off" }, new Error("x")]) {
    assertEquals(await tellLesson(adminOf({ lesson_told_v1: no }), { userId: "u", captureId: "c", answer: story }), {});
  }
});
