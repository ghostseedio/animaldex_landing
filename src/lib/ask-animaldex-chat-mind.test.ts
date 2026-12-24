// Ported from the apps' supabase/functions/_shared/chat-mind.test.ts (web-match prompt-copy lane, 2026-12-19): the same cases on the web twin,
// `Deno.test` -> node:test, std asserts -> node:assert. The wiring tests (route + memory call) follow the ported ones.
import nodeAssert from "node:assert/strict";
import test from "node:test";
const assert = (value: unknown, message?: string) => nodeAssert.ok(value, message);
const assertEquals = (actual: unknown, expected: unknown, message?: string) => nodeAssert.deepStrictEqual(actual, expected, message);
const assertStringIncludes = (actual: string, expected: string, message?: string) =>
  nodeAssert.ok(actual.includes(expected), message ?? `expected ${JSON.stringify(actual)} to include ${JSON.stringify(expected)}`);
import {
  individualVoiceLines,
  loadChatMind,
  parseChatMind,
  parsePersonStyle,
  PERSON_MIND_NEW_RULES,
  PERSON_STYLE_RULE,
  personMindLines,
  rankedLeans,
  temperamentWords,
  withPersonStyleRequest,
} from "@/lib/ask-animaldex/chat-mind";
import { EXCLUDED_MEMORY_FACT } from "@/lib/ask-animaldex/companion";
import type { AskCompanionVoice as CompanionVoice } from "@/lib/ask-animaldex/companion";
import type { ArkSelfFacts } from "@/lib/ask-animaldex/ark-chat-self";

const FACTS_PERSON = {
  profile: { leans: { facts: 3.2, small_talk: 0.4 }, topics: ["seals", "ocean"], open_problem: null, turns: 6 },
  labels: { learning: 2, curiosity: 1 },
  shape: { n: 12, avg_chars: 42, ask_share: 0.8 },
  offers: { ask: { shown: 4, tapped: 2 }, training: { shown: 3, tapped: 0 } },
};

const PROBLEM_PERSON = {
  profile: { leans: { feelings: 2 }, topics: ["school"], open_problem: "being bullied at school", turns: 3 },
  labels: { problem: 1 },
  shape: { n: 5, avg_chars: 120, ask_share: 0.1 },
  offers: {},
};

test("parseChatMind: NULL (gate shut) and junk are null; a known person parses", () => {
  assertEquals(parseChatMind(null), null);
  assertEquals(parseChatMind("x"), null);
  const mind = parseChatMind(FACTS_PERSON)!;
  assertEquals(mind.profile?.leans.facts, 3.2);
  assertEquals(mind.profile?.topics, ["seals", "ocean"]);
  assertEquals(mind.shape, { n: 12, avgChars: 42, askShare: 0.8 });
  assertEquals(mind.offers.training, { shown: 3, tapped: 0 });
});

test("rankedLeans: the memory notes and the labels together, strongest first", () => {
  const leans = rankedLeans(parseChatMind(FACTS_PERSON)!);
  assertEquals(leans[0].lean, "facts");
  assert(leans.every((item) => item.share >= 0.15));
});

test("personMindLines: off is nothing; nothing known asks the animal to find out", () => {
  assertEquals(personMindLines(null, { audience: "owner" }), []);
  const fresh = parseChatMind({ profile: null, labels: {}, shape: { n: 0 }, offers: {} });
  assertEquals(personMindLines(fresh, { audience: "owner" }), PERSON_MIND_NEW_RULES);
});

test("personMindLines: a fact-lover's data, taste and the rules; no keyword routing", () => {
  const lines = personMindLines(parseChatMind(FACTS_PERSON), { audience: "owner" });
  assertStringIncludes(lines[0], '"facts"');
  assertStringIncludes(lines[0], '"topics":["seals","ocean"]');
  assertStringIncludes(lines[0], '"liked":["ask"]');
  assertStringIncludes(lines[0], '"let_pass":["training"]');
  assertStringIncludes(lines[0], "they ask a lot of questions");
  assertStringIncludes(lines.join("\n"), "next_options");
});

test("personMindLines: a visitor gives only how they talk; a teen keeps no problem", () => {
  const visitor = personMindLines(parseChatMind(PROBLEM_PERSON), { audience: "visitor" })[0];
  assert(!visitor.includes("working_on"));
  assert(!visitor.includes("topics"));
  const teen = personMindLines(parseChatMind(PROBLEM_PERSON), { audience: "owner", teen: true })[0];
  assert(!teen.includes("working_on"));
  const adult = personMindLines(parseChatMind(PROBLEM_PERSON), { audience: "owner" })[0];
  assertStringIncludes(adult, '"working_on":"being bullied at school"');
});

const VOICE: CompanionVoice = {
  temperament: [{ trait: "steady and patient" }],
  pace: "measured",
  stance: "steadies the person",
  advice_style: "test many, commit to few",
  first_question: "Who else is carrying this with you?",
  speech_habits: ["speaks of 'us' and 'the pack' when it means people"],
  origin: "card",
};

function arkSelf(animalId: string, extra: Partial<ArkSelfFacts> = {}): ArkSelfFacts {
  return {
    enabled: true, aboard: true, animalId, species: "Gray Wolf", kindSpeciesProfileId: null, status: "alive",
    aboardSince: null, fromPhoto: null, hearts: 3, revives: 0, returnsAt: null,
    age: { arkDays: 40, stage: "old" }, activity: null,
    place: { island: null, zone: null, region: null, area: null, kept: false }, state: null,
    family: { young: 3, livingYoung: 2 }, kind: { aboard: 4, nearMe: 1 },
    history: { entries: [], more: 0, notRecorded: [] }, died: null, lastTalkAt: null,
    bestFriend: { name: "Raven", sinceDays: 5, sharedEscapes: 1 },
    ...extra,
  };
}

test("individualVoiceLines: the card's signature and question in every reply; no Ark animal, no individual", () => {
  const lines = individualVoiceLines({ voice: VOICE });
  const text = lines.join("\n");
  assertStringIncludes(text, "Your signature: speaks of 'us'");
  assertStringIncludes(text, '"Who else is carrying this with you?"');
  assertStringIncludes(text, "right_now may show at most");
  assert(!text.includes("You, this one"));
});

test("individualVoiceLines: two wolves on the Ark differ by their own temperament; facts are real ones", () => {
  // Find two ids the engine reads as different temperaments (pure, deterministic).
  const ids = Array.from({ length: 60 }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`);
  const words = ids.map((id) => temperamentWords(id)[0].split(":")[0]);
  const bold = ids[words.indexOf("bold")];
  const shy = ids[words.indexOf("shy")];
  assert(bold && shy, "the id hash spreads over the bands");
  const a = individualVoiceLines({ voice: VOICE, arkSelf: arkSelf(bold) }).join("\n");
  const b = individualVoiceLines({ voice: VOICE, arkSelf: arkSelf(shy) }).join("\n");
  assert(a !== b);
  assertStringIncludes(a, "You, this one: bold");
  assertStringIncludes(b, "You, this one: shy");
  assertStringIncludes(a, "you have raised 3 young on the Ark");
  assertStringIncludes(a, "your best friend on the Ark is a Raven");
  assertStringIncludes(a, "you are old for your kind");
  // Same id, same words, every time.
  assertEquals(temperamentWords(bold), temperamentWords(bold));
  // Gone: no individual line.
  const gone = individualVoiceLines({ voice: VOICE, arkSelf: arkSelf(bold, { status: "gone" }) }).join("\n");
  assert(!gone.includes("You, this one"));
});

test("person_style: the memory call's extra rule, parsed to what may be kept", () => {
  const prompts = withPersonStyleRequest({ system: "SYS", user: "USER" });
  assertEquals(prompts.system, `SYS\n${PERSON_STYLE_RULE}`);
  assertEquals(prompts.user, "USER");
  assertStringIncludes(withPersonStyleRequest({ system: "S", user: "U" }, { teen: true }).system, "teenager");
  assertEquals(parsePersonStyle(null), null);
  assertEquals(parsePersonStyle({ lean: "none", topics: [] }), null);
  assertEquals(parsePersonStyle({ lean: "facts", topics: ["seals", "ocean life", "third one"] }), {
    lean: "facts", topics: ["seals", "ocean life"], open_problem: "", problem_resolved: false,
  });
  // Never-keep words are dropped; a teen's problem is never kept.
  const kept = parsePersonStyle({ lean: "feelings", topics: ["religion"], open_problem: "my therapy is hard" }, { excluded: EXCLUDED_MEMORY_FACT });
  assertEquals(kept, { lean: "feelings", topics: [], open_problem: "", problem_resolved: false });
  const teen = parsePersonStyle({ lean: "feelings", open_problem: "exam nerves" }, { teen: true });
  assertEquals(teen?.open_problem, "");
  assertEquals(parsePersonStyle({ lean: "WAT", problem_resolved: true })?.problem_resolved, true);
});

type Rpc = (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>;
const admin = (rpc: Rpc) => ({ rpc });
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

test("loadChatMind: the gate's NULL, an error and a slow read are all 'off'", async () => {
  assertEquals(await loadChatMind(admin(() => Promise.resolve({ data: null, error: null })), "u"), null);
  assertEquals(await loadChatMind(admin(() => Promise.resolve({ data: null, error: { message: "missing" } })), "u"), null);
  assertEquals(await loadChatMind(admin(async () => (await wait(60), { data: FACTS_PERSON, error: null })), "u", 20), null);
  const seen: unknown[] = [];
  const mind = await loadChatMind(admin((fn, args) => (seen.push([fn, args]), Promise.resolve({ data: FACTS_PERSON, error: null }))), "u1");
  assertEquals(seen, [["animal_chat_mind_v1", { p_user: "u1" }]]);
  assertEquals(mind?.profile?.topics.length, 2);
});

test("latency (stubs): the mind read beside the turn's reads adds nothing to the slowest; building lines is sub-ms", async () => {
  // The turn's reads in parallel, as in index.ts: memory 120 ms, grounding 150 ms; the mind RPC 90 ms (its measured
  // cost on production is in the lane report).
  const reads = () => [wait(120), wait(150)];
  const t0 = performance.now();
  await Promise.all(reads());
  const without = performance.now() - t0;
  const t1 = performance.now();
  const [mind] = await Promise.all([
    loadChatMind(admin(async () => (await wait(90), { data: FACTS_PERSON, error: null })), "u"),
    ...reads(),
  ]);
  const withMind = performance.now() - t1;
  assert(withMind - without < 30, `mind read added ${withMind - without} ms`);
  const t2 = performance.now();
  for (let i = 0; i < 1000; i++) {
    personMindLines(mind, { audience: "owner" });
    individualVoiceLines({ voice: VOICE, arkSelf: arkSelf(`id-${i}`) });
  }
  const perTurn = (performance.now() - t2) / 1000;
  assert(perTurn < 1, `lines took ${perTurn} ms a turn`);
  console.log(`chat_mind latency: +${(withMind - without).toFixed(1)} ms beside the reads; lines ${(perTurn * 1000).toFixed(0)} µs a turn`);
});

// The web wiring (the stream route and the memory call), checked on their source the way the other route tests are: the gate is the
// database's (animal_chat_mind_v1 answers NULL while chat_mind / chat_mind_testers_only keep this account out), so the route only has to
// ask where the apps do and fail quiet.
import { readFileSync } from "node:fs";

test("the stream route asks for the mind where the app does: signed in with personalisation on, an animal, never a call or a Trial", () => {
  const route = readFileSync("src/app/api/ask/stream/route.ts", "utf8");
  assertStringIncludes(route, 'import {type ChatMind, individualVoiceLines, loadChatMind, personMindLines} from "@/lib/ask-animaldex/chat-mind";');
  assertStringIncludes(route, "const mindPending: Promise<ChatMind | null> = personalise && speaksAsAnimal && !isCall && !aboutTrial && viewer.userId && service");
  // One rpc, beside the other reads, behind the canonical species.
  assertStringIncludes(route, "speciesIdPending.then((id) => (id ? loadChatMind(");
  // The lines lead the turn guide (a hello's too), the visitor gets only how they talk, a teen keeps no problem (personMindLines).
  assertStringIncludes(route, "const extra = [...mindLines, ...arkStoryLines");
  assertStringIncludes(route, 'audience: isVisit ? "visitor" : publicChat ? "public" : "owner", teen');
  // The Ark individual's own lines only on the owner's own card whose animal is aboard (the Ark read's own mode).
  assertStringIncludes(route, 'arkSelf: arkChat?.noted.self === "self" ? arkSelfFacts : null');
  // The memory call carries person_style only while the mind is on for them.
  assertStringIncludes(route, "...(mind ? {personStyle: {teen}} : {})");
});

test("the memory call adds person_style and merges it through the database's own gate; a failure is quiet", () => {
  const memory = readFileSync("src/lib/ask-animaldex/memory.ts", "utf8");
  assertStringIncludes(memory, "const prompts = params.personStyle ? withPersonStyleRequest(toned, {teen: params.personStyle.teen}) : toned;");
  assertStringIncludes(memory, "parsePersonStyle((raw as Record<string, unknown>).person_style, {teen: params.personStyle.teen, excluded: EXCLUDED_MEMORY_FACT, said: params.userMessage})");
  assertStringIncludes(memory, "applyPersonStyle(service as unknown as Parameters<typeof applyPersonStyle>[0], userId, style)");
});

test("applyPersonStyle: nothing to store is no call; the rpc's error or a throw is quiet", async () => {
  const { applyPersonStyle } = await import("@/lib/ask-animaldex/chat-mind");
  const calls: Array<[string, Record<string, unknown>]> = [];
  const ok = { rpc: (fn: string, args: Record<string, unknown>) => (calls.push([fn, args]), Promise.resolve({ data: true, error: null })) };
  await applyPersonStyle(ok, "u1", null);
  assertEquals(calls, []);
  const style = { lean: "facts" as const, topics: ["seals"], open_problem: "", problem_resolved: false };
  await applyPersonStyle(ok, "u1", style);
  assertEquals(calls, [["apply_animal_chat_person_style_v1", { p_user: "u1", p_style: style }]]);
  await applyPersonStyle({ rpc: () => Promise.resolve({ data: null, error: { message: "missing" } }) }, "u1", style);
  await applyPersonStyle({ rpc: () => { throw new Error("down"); } }, "u1", style);
});
