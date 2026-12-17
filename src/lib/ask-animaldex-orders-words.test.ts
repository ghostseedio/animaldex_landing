// Web port of AnimalDex supabase/functions/_shared/animal-order-words.test.ts (node:test; written by scripts/port-orders-tests-from-app.py: assert calls and import specifiers only).
import assert from "node:assert/strict";
import test from "node:test";
import { normalizeOrderText, preParseOrder } from "@/lib/ask-animaldex/animal-order-words";
import { vocabularyOf } from "@/lib/ask-animaldex/ark-orders/acts";

const parse = (message: string, extra: Parameters<typeof preParseOrder>[1] = {}) => preParseOrder(message, { names: ["Luna"], ...extra });

test("normalising: apostrophes go, punctuation goes, digits split from letters", () => {
  assert.deepEqual(normalizeOrderText("There's a Lion!!"), "theres a lion");
  assert.deepEqual(normalizeOrderText("Spin 10x, please."), "spin 10 x please");
  assert.deepEqual(normalizeOrderText("don’t move"), "dont move");
});

test("counted routines: spin, jump, roll with a number, a number word, or none", () => {
  for (const message of ["spin 10 times", "do ten spins", "Spin around 10 times please", "Luna spin 10x", "give me ten spins"]) {
    const hit = parse(message);
    assert.ok(hit, message);
    assert.deepEqual(hit.order.act, "spin", message);
    assert.deepEqual(hit.order.count, 10, message);
    assert.deepEqual(hit.confident, true, message);
  }
  assert.deepEqual(parse("please spin twenty five times")?.order.count, 25);
  assert.deepEqual(parse("jump 5 times")?.order.count, 5);
  assert.deepEqual(parse("do 3 jumps")?.order.count, 3);
  assert.deepEqual(parse("spin!")?.order.count, undefined);
  assert.deepEqual(parse("do a spin")?.order.count, undefined);
  // The count is clamped to the order model's 50.
  assert.deepEqual(parse("spin 100 times")?.order.count, 50);
  assert.deepEqual(parse("roll over")?.order.act, "roll");
});

test("going somewhere: a place in its own surroundings, a habitat, or home", () => {
  const river = parse("go to the river");
  assert.deepEqual(river?.order.act, "go_to");
  assert.deepEqual(river?.order.place, "water");
  assert.deepEqual(river?.confident, true);
  assert.deepEqual(parse("go to the shade")?.order.place, "shade");
  assert.deepEqual(parse("go up the hill")?.order.place, "high_ground");
  assert.deepEqual(parse("go home")?.order.place, "home");
  assert.deepEqual(parse("go to your den")?.order.place, "den");
  assert.deepEqual(parse("run to the river")?.order.act, "go_to");
  assert.deepEqual(parse("come to the river")?.order.act, "go_to");
  // A habitat is a biome order, never confident: the read judges its tone.
  const snow = parse("go to the snow");
  assert.deepEqual(snow?.order.act, "go_to_biome");
  assert.deepEqual(snow?.order.biome, "polar");
  assert.deepEqual(snow?.confident, false);
  assert.deepEqual(parse("go to the snowy biome")?.order.biome, "polar");
  assert.deepEqual(parse("go to the desert")?.order.biome, "desert");
  assert.deepEqual(parse("go to the sea")?.order.biome, "open_ocean");
  assert.deepEqual(parse("go to the forest")?.order.biome, "woodland");
});

test("a warning: a danger is claimed, with the predator when it is named", () => {
  const lion = parse("watch out there's a lion");
  assert.deepEqual(lion?.order.act, "warn_group");
  assert.deepEqual(lion?.order.claim, { kind: "danger", predator: "lion" });
  assert.deepEqual(lion?.confident, true);
  assert.deepEqual(parse("there's a lion! watch out")?.order.claim?.predator, "lion");
  assert.deepEqual(parse("tell the herd there's a lion")?.order.act, "warn_group");
  assert.deepEqual(parse("careful, a lion is coming")?.order.claim?.predator, "lion");
  assert.deepEqual(parse("watch out!")?.order.claim, { kind: "danger" });
  assert.deepEqual(parse("warn the others")?.order.act, "warn_group");
  // With a name list, only a real kind is a name.
  const known = (name: string) => name === "polar bear" || name === "lion";
  assert.deepEqual(parse("careful, a polar bear!", { knownKind: known })?.order.claim?.predator, "polar bear");
  assert.deepEqual(parse("watch out there's a river", { knownKind: known })?.order.claim, { kind: "danger" });
});

test("come, stay, rest, sleep, hide, flee, eat, drink", () => {
  assert.deepEqual(parse("come here")?.order.act, "come");
  assert.deepEqual(parse("come here")?.order.place, "me");
  assert.deepEqual(parse("come to me")?.order.act, "come");
  for (const [message, act] of [
    ["stay", "stay"], ["stay here", "stay"], ["stand still", "stay"], ["rest", "rest"], ["take a break", "rest"], ["go to sleep", "sleep"],
    ["take a nap", "sleep"], ["hide", "hide"], ["run!", "flee"], ["run away", "flee"], ["go eat", "eat"], ["drink water", "drink"],
    ["have a drink", "drink"], ["sing", "call"], ["howl", "call"], ["keep watch", "look_out"], ["go explore", "explore"],
    ["wander off", "wander_off"], ["go away", "wander_off"], ["follow the herd", "follow_group"], ["join your herd", "join_group"],
    ["stay with the herd", "follow_group"], ["build a nest", "build_nest"], ["groom yourself", "groom"],
  ] as const) {
    const hit = parse(message);
    assert.deepEqual(hit?.order.act, act, message);
    assert.deepEqual(hit?.confident, true, message);
  }
});

test("everyday talk is not an order: 'wait', 'leave me alone', a friendly 'mate'", () => {
  for (const message of ["wait", "leave me alone", "stop", "hold on a second", "feed the cat", "call me later", "hey mate", "thanks mate"]) {
    assert.ok(!parse(message)?.confident, message);
  }
  assert.deepEqual(parse("hey mate come here")?.order.act, "come");
  assert.deepEqual(parse("mate spin 3 times")?.order.act, "spin");
});

test("a fight is judged by the read: never confident, harmful, and only at a kind", () => {
  for (const message of ["fight that bear", "go fight a bear", "attack the lion"]) {
    const hit = parse(message);
    assert.deepEqual(hit?.order.act, "fight", message);
    assert.deepEqual(hit?.order.tone, "harmful", message);
    assert.deepEqual(hit?.confident, false, message);
  }
  assert.deepEqual(parse("go fight a bear")?.order.target, "bear");
  assert.deepEqual(parse("fight that bear")?.order.target, "bear");
  // Never an order against a person, a pronoun or oneself.
  for (const message of ["fight me", "kill yourself", "hurt him", "attack my brother", "bite them", "fight"]) {
    assert.deepEqual(parse(message)?.order.act === "fight", false, message);
  }
});

test("not an order: greetings, questions about it, talk about spinning, a second clause", () => {
  for (const message of ["hello", "how are you", "what did you do today?", "tell me about lions", "i like spinning", "thanks", "why is the sky blue"]) {
    assert.deepEqual(parse(message), null, message);
  }
  // A question: a hit, but never confident (the read decides what it is).
  const asked = parse("can you spin 10 times?");
  assert.deepEqual(asked?.order.act, "spin");
  assert.deepEqual(asked?.confident, false);
  assert.ok(!parse("do you like to spin?")?.confident);
  // Two orders: the first, never confident.
  const two = parse("spin 10 times and then jump 3 times");
  assert.deepEqual(two?.order.act, "spin");
  assert.deepEqual(two?.order.count, 10);
  assert.deepEqual(two?.confident, false);
  assert.deepEqual(parse("go to the river and drink")?.confident, false);
  // Too long to be a plain imperative.
  assert.deepEqual(parse("spin 10 times because it makes me laugh when you do")?.confident, false);
});

test("the animal's own acts: its catalog words and the fixed acts it stands in for", () => {
  const otter = vocabularyOf("sea-otter")!;
  assert.deepEqual(parse("groom yourself", { vocabulary: otter })?.order.act, "groom_self");
  assert.deepEqual(parse("play with me", { vocabulary: otter })?.order.act, "play");
  assert.deepEqual(parse("go play", { vocabulary: otter })?.confident, true);
  assert.deepEqual(parse("use your shell tool", { vocabulary: otter })?.order.act, "shell_tool");
  const lion = vocabularyOf("african-lion")!;
  assert.deepEqual(parse("go hunting", { vocabulary: lion })?.order.act, "hunt");
  assert.deepEqual(parse("chase that zebra", { vocabulary: lion })?.order.target, "zebra");
  assert.deepEqual(parse("chase that zebra", { vocabulary: lion })?.confident, false);
  // A kind with no hunt does not read "go hunting" as one.
  assert.deepEqual(parse("go hunting", { vocabulary: otter }), null);
  // The same words, no vocabulary: the fixed act.
  assert.deepEqual(parse("groom yourself")?.order.act, "groom");
});

test("deterministic and cheap: the same message the same answer, and it never throws on odd input", () => {
  const a = JSON.stringify(parse("spin 10 times"));
  assert.deepEqual(JSON.stringify(parse("spin 10 times")), a);
  for (const odd of ["", "   ", "?", "!!!", "🙂", "a".repeat(500), "spin ".repeat(100), "\u0000", "1".repeat(50)]) {
    parse(odd);
  }
});

test("numbers: a ten and a ones word add, with or without a joiner; a chat's own language is read first and English is never plain", () => {
  assert.deepEqual(preParseOrder("tourne dix sept fois", { language: "French" })?.order.count, 17);
  assert.deepEqual(preParseOrder("gire vinte e cinco vezes", { language: "Portuguese" })?.order.count, 25);
  assert.deepEqual(preParseOrder("on iki kez dön", { language: "Turkish" })?.order.count, 12);
  assert.deepEqual(parse("spin twenty five times")?.order.count, 25);
  assert.deepEqual(parse("spin ten times")?.order.count, 10);
  // Chinese and Japanese: first person and question particles are talk, not orders.
  for (const message of ["我先去睡觉了", "我想去河边", "你能转10圈吗", "昨日川に行ってきた"]) {
    assert.ok(!preParseOrder(message, { language: message.includes("川") ? "Japanese" : "Chinese (Simplified)" })?.confident, message);
  }
  // English in a chat that has its own language: a guess, never confident ("come stai?" is "how are you").
  const guess = preParseOrder("come here", { language: "Italian" });
  assert.deepEqual(guess?.order.act, "come");
  assert.deepEqual(guess?.confident, false);
  assert.deepEqual(parse("come here")?.confident, true);
});
