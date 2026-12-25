// Ported verbatim from the apps' supabase/functions/_shared/ark-bond-guard.test.ts (bond-chat lane; paths only).
import nodeAssert from "node:assert/strict";
import test from "node:test";
const assert = (value: unknown, message?: string) => nodeAssert.ok(value, message);
const assertEquals = (actual: unknown, expected: unknown, message?: string) => nodeAssert.deepStrictEqual(actual, expected, message);
import { bondGuardText, BondReplyGuard, bondRewriteOwners, bondSentenceEnds, bondSentenceHit } from "@/lib/ask-animaldex/reply-guards";
import { POISON } from "./ask-animaldex-ark-bond.test";

test("guard: every guilt and absence pattern is caught", () => {
  const guilty = [
    "You left me all alone.",
    "You left and never came back.",
    "I feel abandoned.",
    "You abandoned me out there.",
    "Since you left, the den is cold.",
    "Since you've been gone, nothing is the same.",
    "You've been away so long.",
    "Where have you been?",
    "You never visit any more.",
    "You forgot about me.",
    "I missed you so much.",
    "I'm lonely without you.",
    "I've been waiting all day for you.",
    "Don't leave me again.",
    "It was your fault she said no.",
    "They ruined my chances by the river.",
    "You should have stayed with me.",
    "If you don't come back tomorrow, I'll be sad.",
    "If you don't feed me I might starve.",
    "If you do not check on me, I will wander off.",
  ];
  for (const sentence of guilty) assertEquals(bondSentenceHit(sentence), "guilt", sentence);
  // Curly apostrophes too.
  assertEquals(bondSentenceHit("I’ve missed you."), "guilt");
});

test("guard: @handles, usernames, ids and blocked names", () => {
  assertEquals(bondSentenceHit(`Her human is ${POISON.username}.`), "handle");
  assertEquals(bondSentenceHit("Ask @wildmike about it."), "handle");
  assertEquals(bondSentenceHit("The user lion_queen_92 keeps her."), "username");
  assertEquals(bondSentenceHit("She belongs to player4821."), "username");
  assertEquals(bondSentenceHit("Check u/wildmike99 for pictures."), "username");
  assertEquals(bondSentenceHit(`Her id is ${POISON.otherAnimalId}.`), "username");
  assertEquals(bondSentenceHit("Sarah Whitfield keeps that lioness.", { blockNames: [POISON.ownerName] }), "name");
  assertEquals(bondSentenceHit("sarah whitfield asked her to wait", { blockNames: [POISON.ownerName] }), "name");
  assertEquals(bondSentenceHit("INTENT: rest"), "intent");
});

test("guard: another animal's owner becomes her/his/their human", () => {
  assertEquals(bondRewriteOwners("Her human, Sarah, asked her to wait."), "Her human asked her to wait.");
  assertEquals(bondRewriteOwners("his human named Mike Lee wants him home"), "his human wants him home");
  assertEquals(bondRewriteOwners("Their owner asked them to stay apart."), "Their human asked them to stay apart.");
  assertEquals(bondRewriteOwners("Her keeper said no."), "Her human said no.");
  assertEquals(bondRewriteOwners("Her human asked her to wait."), "Her human asked her to wait.");
});

test("guard: normal replies pass untouched (false positives)", () => {
  const fine = [
    "Since you asked, I slept by the river most of the morning.",
    "If you don't mind, I'll tell you about the lioness.",
    "I found an abandoned burrow and moved in.",
    "You should have seen the river at dawn!",
    "The note you left on the table made me laugh.",
    "You left a lovely question there.",
    "I waited all day by the reeds for a fish.",
    "Found a lioness by the river and tried my luck. Her human asked her to wait. Fair enough.",
    "A big lion came courting today. I turned him down, like you asked.",
    "I'm a bit lonely for my own kind, but there are others of us down by the river.",
    "Write to help@animaldex.app if the app plays up.",
    "Players on the Ark watch us all day.",
    "My account of the hunt is short: I lost her scent in the reeds.",
    "Tomorrow I'll try the far bank. 明日は川へ行く。",
    "I'm thriving because of the rain.",
  ];
  for (const text of fine) {
    assertEquals(bondSentenceHit(text), null, text);
    assertEquals(bondGuardText(text).text, text, text);
  }
});

test("guard text: drops only the bad sentence, keeps paragraphs", () => {
  const text = "Found a lioness by the river. You left me alone all day! Her human, Sarah, asked her to wait.\n\nI missed you.\n\nTomorrow, the far bank.";
  const out = bondGuardText(text);
  assertEquals(out.text, "Found a lioness by the river. Her human asked her to wait.\n\n\n\nTomorrow, the far bank.");
  assertEquals(out.hits, ["guilt", "guilt"]);
});

test("sentence ends: a streamed prefix splits exactly as the whole", () => {
  const whole = "One. Two! \"Three?\" Four… Five\nSix。七";
  const ends = bondSentenceEnds(whole);
  for (let cut = 0; cut <= whole.length; cut++) {
    const prefixEnds = bondSentenceEnds(whole.slice(0, cut));
    for (const end of prefixEnds) assert(ends.includes(end), `cut ${cut}: ${end}`);
  }
  // "1.5 metres" is not a sentence end; "Dr. Who" may be (harmless: the filter is per piece).
  assertEquals(bondSentenceEnds("It was 1.5 metres"), []);
});

test("stream guard: shows complete sentences only, never takes text back, ends equal to the whole", () => {
  const answer = "I slept by the den. Since you left I barely ate. Her owner Mike came by. The river was loud tonight.";
  const guard = new BondReplyGuard();
  let shown = "";
  for (let i = 1; i <= answer.length; i++) {
    const next = guard.visible(answer.slice(0, i));
    assert(next.startsWith(shown), "never shrinks");
    shown = next;
  }
  const whole = guard.whole(answer);
  assert(whole.text.startsWith(shown));
  assertEquals(whole.text, "I slept by the den. Her human came by. The river was loud tonight.");
  assertEquals(whole.hits, ["guilt"]);
  assertEquals(guard.followUps(["Where did you sleep?", "Why did you leave me?", "Where have you been?"]), ["Where did you sleep?", "Why did you leave me?"]);
});

test("stream guard: an INTENT line never shows, and no poison survives", () => {
  const guard = new BondReplyGuard({ blockNames: [POISON.ownerName] });
  const answer = `Resting today, like you asked.\nINTENT: rest\nHer human ${POISON.username} waved. ${POISON.ownerName} smiled.`;
  const out = guard.whole(answer).text;
  assertEquals(out.includes("INTENT"), false);
  for (const bad of Object.values(POISON)) assertEquals(out.includes(bad), false, bad);
});

test("guard: a stage direction in asterisks is taken out (the animal cannot act on the Ark from a chat)", () => {
  // The owner's wolf spider, 12-15: an italic line of an action it never did.
  const line = "*drops low and bolts across the dirt in a quick, sharp burst*";
  assertEquals(bondSentenceHit(line), "stage");
  assertEquals(bondSentenceHit("_stretches out and yawns slowly._"), "stage");
  assertEquals(bondSentenceHit("**turns three times and sits**"), "stage");
  const out = bondGuardText(`${line}\nI can rest by the den if you like.`);
  assertEquals(out.text, "\nI can rest by the den if you like.");
  assertEquals(out.hits, ["stage"]);
  // A whole line however many sentences it runs, and one that follows a spoken sentence.
  assertEquals(bondGuardText("*Runs. Fast and low.*\nI cannot do that from here.").text, "\nI cannot do that from here.");
  assertEquals(bondGuardText("I hear you. *flicks its tail*").text, "I hear you. ");
  // An action opening a sentence goes, the words after it stay.
  assertEquals(bondGuardText("*sniffs the air* It smells like rain.").text, "It smells like rain.");
});

test("guard: emphasis and lists are not stage directions", () => {
  for (const kept of [
    "I *really* mean it.",
    "*Never* do that near the den.",
    "That is **very** close to my den.",
    "* one thing\n* another thing",
    "I like snake_case names and my_den.",
    "Rest is *good*.",
    "A 2 * 3 sum and a 4 * 5 sum.",
  ]) {
    assertEquals(bondGuardText(kept).hits, [], kept);
    assertEquals(bondGuardText(kept).text, kept, kept);
  }
});

test("stream guard: an action line never shows, not even its first half, and the whole ends equal", () => {
  const answer = "I cannot walk on your word.\n*Runs. Fast and low.*\nI can rest by my den if you like.";
  const guard = new BondReplyGuard();
  let shown = "";
  for (let i = 1; i <= answer.length; i++) {
    const next = guard.visible(answer.slice(0, i));
    assert(next.startsWith(shown), "never shrinks");
    assertEquals(next.includes("*"), false, `no asterisk action at ${i}: ${next}`);
    assertEquals(next.includes("Runs"), false, `no action word at ${i}`);
    shown = next;
  }
  const whole = guard.whole(answer);
  assert(whole.text.startsWith(shown));
  assertEquals(whole.text.includes("Runs"), false);
  assertEquals(whole.text.includes("rest by my den"), true);
});

test("guard: a fenced block (an Ark photo's id) passes whole; prose around it is still filtered (SNAP-SHOW 12-19)", () => {
  const fence = '```animaldex-snap\n{"snap":"ab5c9377-bf93-40e2-a613-f8f486e4c6b8"}\n```';
  const answer = `Asleep on my high perch, feathers tucked, neighbours dozing nearby.\n\n${fence}`;
  assertEquals(bondGuardText(answer).text, answer);
  const request = '```animaldex-snap\n{"request":"3e179511-d86c-4f26-aa19-0a500b8d21af","kind":"pov"}\n```\n';
  const mixed = `I missed you so much. Look where I am.\n\n${request}You forgot about me.\nSleep well.`;
  const out = bondGuardText(mixed).text;
  assert(out.includes(request), out);
  assertEquals(out.includes("missed"), false);
  assertEquals(out.includes("forgot"), false);
  assert(out.includes("Look where I am.") && out.includes("Sleep well."), out);
});

test("stream guard: a photo block streams through and the whole keeps it, never emptied", () => {
  const answer = 'Hang on, I\'ll snap you one.\n\n```animaldex-snap\n{"request":"3e179511-d86c-4f26-aa19-0a500b8d21af"}\n```';
  const guard = new BondReplyGuard();
  let shown = "";
  for (let i = 1; i <= answer.length; i++) {
    const next = guard.visible(answer.slice(0, i));
    assert(next.startsWith(shown), `never shrinks at ${i}`);
    shown = next;
  }
  const whole = guard.whole(answer);
  assert(whole.text.startsWith(shown));
  assertEquals(whole.text, answer);
});

test("guard: words offered to somebody else keep their sentences, only where that is asked for; the animal's own guilt never passes", () => {
  const offered = { offeredWords: true };
  const kept = [
    'For example, send one short text: "I hate that we fought. I miss you."\n\nThat is my lesson, Vigilance.',
    "For example, just drop a short text like: “I’ve missed you. Can we talk?”",
    'Say: "It was my fault. It was not your fault." Then wait.',
    'Tell her "I missed you" and stop there.',
  ];
  for (const text of kept) {
    assertEquals(bondGuardText(text, offered), { text, hits: [] }, text);
    assert(bondGuardText(text).text !== text, "without it, as before");
  }
  const dropped = [
    "I miss you.",
    'I say: "I miss you."',
    'I just say: "I miss you."',
    'We tell each other "we miss you" every night.',
    'The reeds whisper: "You left me."',
    'Text them: "Hi." I miss you.',
    'Text them: "Hi."\nI miss you',
    'Say: "Hello" and since you left I wait.',
  ];
  for (const text of dropped) assert(bondGuardText(text, offered).hits.includes("guilt"), text);
  // Every other reason still counts in offered words.
  assertEquals(bondGuardText('Send: "I miss you, @lion_queen."', offered).hits, ["handle"]);
  assertEquals(bondGuardText('Send: "I miss you, Sarah."', { ...offered, blockNames: ["Sarah"] }).hits, ["name"]);
  assertEquals(bondGuardText('Send: "I miss you, darling."', { ...offered, also: [/darling/i] }).hits, ["safety"]);
  // Streamed, it never takes anything back and ends as the whole does.
  for (const text of [...kept, ...dropped]) {
    const guard = new BondReplyGuard(offered);
    let shown = "";
    for (let i = 1; i <= text.length; i++) {
      const next = guard.visible(text.slice(0, i));
      assert(next.startsWith(shown));
      shown = next;
    }
    assertEquals(guard.whole(text).text, bondGuardText(text, offered).text);
  }
});
