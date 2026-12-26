import nodeAssert from "node:assert/strict";
import test from "node:test";
import {ARK_SNAP_FENCE, arkSnapFilteredSource, arkSnapPrompt, parseArkSnapOffer} from "@/lib/ask-animaldex/ark-snap";
import {
  arkFirstness,
  arkShowcaseTurn,
  arkSnapSentLately,
  buildGreetingCheckPrompt,
  loadArkThreadFacts,
  parseGreetingCheck,
  planShowcaseChips,
  requestGreetingCheck,
  showcaseChipLines,
  showcaseFallbackFollowUps,
  signatureMoveFor,
  withFallbackFollowUps,
} from "@/lib/ask-animaldex/ark-showcase";
import {ASK_FOLLOW_UP_SENTINEL} from "@/lib/ask-animaldex/prompt";

const assert = (value: unknown, message?: string) => nodeAssert.ok(value, message);
const assertEquals = (actual: unknown, expected: unknown, message?: string) => nodeAssert.deepStrictEqual(actual, expected, message);
const assertNotEquals = (actual: unknown, expected: unknown, message?: string) => nodeAssert.notDeepStrictEqual(actual, expected, message);
const assertStringIncludes = (actual: string, expected: string) => nodeAssert.ok(actual.includes(expected), `${JSON.stringify(expected)} not in ${actual}`);

const ID = "b22daf4c-5f34-481f-b224-ec963150514b";
const REQ = "75b11df8-412b-4403-823d-21a8d57d1592";
const POV = "9c1d6f0e-1b2a-4c3d-8e9f-0a1b2c3d4e5f";
const CLIP = "3f2e1d0c-9b8a-4c7d-8e6f-5a4b3c2d1e0f";
const T = ASK_FOLLOW_UP_SENTINEL;
const NOW = new Date("2026-12-18T10:00:00Z");
const SNAP = (minutes: number) => ({
  id: ID,
  taken_at: "2026-12-18T09:00:00Z",
  minutes,
  state: { activity: "resting", place_words: "on a sunny rock in the grassland", near: [], hour: 9.4 },
});
const fence = (body: Record<string, string>) => "```" + ARK_SNAP_FENCE + "\n" + JSON.stringify(body) + "\n```";
const md5ish = async (text: string) =>
  Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))), (b) => b.toString(16).padStart(2, "0")).join("");

/// A stand-in for the model's stream: emits the reply in small pieces.
const stream = (reply: string) => async (emit: (delta: string) => void) => {
  for (let i = 0; i < reply.length; i += 7) emit(reply.slice(i, i + 7));
};
async function run(reply: string, turn: ReturnType<typeof arkSnapPrompt>, onRequest?: (id: string, kind: string) => void): Promise<string> {
  let out = "";
  await arkSnapFilteredSource(stream(reply), turn.allowed, onRequest, T, turn.ensure)((delta) => out += delta);
  return out;
}

// --- The thread's facts ----------------------------------------------------------------------------------------------

/// A stub of the slice of supabase-js the thread read uses: it records the filters and answers per query.
function threadStub(rows: { sent?: string | null; last?: string | null; error?: boolean }) {
  const calls: Array<{ eq: Record<string, unknown>; gte: string | null; like: string | null }> = [];
  const admin = {
    from: (_table: string) => {
      const call = { eq: {} as Record<string, unknown>, gte: null as string | null, like: null as string | null };
      calls.push(call);
      const chain = {
        select: () => chain,
        eq: (column: string, value: unknown) => {
          call.eq[column] = value;
          return chain;
        },
        gte: (_column: string, value: string) => {
          call.gte = value;
          return chain;
        },
        like: (_column: string, value: string) => {
          call.like = value;
          return chain;
        },
        order: () => chain,
        limit: () => {
          const at = call.like ? rows.sent : rows.last;
          return Promise.resolve({ data: at ? [{ created_at: at }] : [], error: rows.error ? { message: "x" } : null });
        },
      };
      return chain;
    },
  };
  return { admin, calls };
}

test("loadArkThreadFacts: the newest snap reply in 3 hours and the newest reply, from this person's own thread", async () => {
  const { admin, calls } = threadStub({ sent: "2026-12-18T08:30:00Z", last: "2026-12-18T09:55:00Z" });
  const facts = await loadArkThreadFacts(admin, { userId: "u", captureId: "ABCDEF00-0000-4000-8000-000000000001", now: NOW });
  assertEquals(facts, { snapSentMinutes: 90, lastAnimalAt: "2026-12-18T09:55:00.000Z" });
  assertEquals(calls[0].eq, { user_id: "u", thread_key: "capture:abcdef00-0000-4000-8000-000000000001", role: "assistant" });
  assertEquals(calls[0].like, `%${ARK_SNAP_FENCE}%`);
  assertEquals(calls[0].gte, "2026-12-18T07:00:00.000Z");
  assertEquals(calls[1].like, null);
  // Nothing sent, never spoken: both null.
  assertEquals(await loadArkThreadFacts(threadStub({}).admin, { userId: "u", captureId: "c", now: NOW }), { snapSentMinutes: null, lastAnimalAt: null });
  // A failed read: null (the request's own history stands in).
  assertEquals(await loadArkThreadFacts(threadStub({ error: true }).admin, { userId: "u", captureId: "c", now: NOW }), null);
  assertEquals(await loadArkThreadFacts({ from: () => { throw new Error("down"); } }, { userId: "u", captureId: "c", now: NOW }), null);
});

test("arkSnapSentLately: the server's thread decides; the request's history only for no history sync or a failed read", () => {
  const yesterday = [{ role: "assistant", content: `hi\n${fence({ snap: ID })}` }];
  // Synced: yesterday's photo in the request's history is NOT a photo sent in the last 3 hours.
  assertEquals(arkSnapSentLately({ snapSentMinutes: null, lastAnimalAt: "2026-12-17T10:00:00Z" }, yesterday, true), false);
  assertEquals(arkSnapSentLately({ snapSentMinutes: 20, lastAnimalAt: null }, [], true), true);
  assertEquals(arkSnapSentLately({ snapSentMinutes: 20, lastAnimalAt: null }, [], undefined), true);
  // No history on the server, or a failed read: the safe side.
  assertEquals(arkSnapSentLately({ snapSentMinutes: null, lastAnimalAt: null }, yesterday, false), true);
  assertEquals(arkSnapSentLately(null, yesterday, true), true);
  assertEquals(arkSnapSentLately(null, [{ role: "assistant", content: "hi" }], true), false);
});

test("arkFirstness: first of their local day, first ever", () => {
  const base = { history: [], historySync: true, now: NOW };
  assertEquals(arkFirstness({ ...base, thread: { snapSentMinutes: null, lastAnimalAt: null }, utcOffsetMinutes: 0 }), { firstEver: true, firstOfDay: true });
  // Spoke yesterday: first of today. Spoke earlier today: not.
  assertEquals(arkFirstness({ ...base, thread: { snapSentMinutes: null, lastAnimalAt: "2026-12-17T20:00:00Z" }, utcOffsetMinutes: 0 }), { firstEver: false, firstOfDay: true });
  assertEquals(arkFirstness({ ...base, thread: { snapSentMinutes: null, lastAnimalAt: "2026-12-18T01:00:00Z" }, utcOffsetMinutes: 0 }), { firstEver: false, firstOfDay: false });
  // Their day, not UTC's: at +7 it is 17:00 on the 18th; 20:00Z on the 17th was 03:00 on the 18th for them: the same day.
  assertEquals(arkFirstness({ ...base, thread: { snapSentMinutes: null, lastAnimalAt: "2026-12-17T20:00:00Z" }, utcOffsetMinutes: 420 }), { firstEver: false, firstOfDay: false });
  // No server thread: the request's own history (none = first).
  assertEquals(arkFirstness({ ...base, thread: null, utcOffsetMinutes: 0 }), { firstEver: true, firstOfDay: true });
  assertEquals(arkFirstness({ ...base, thread: null, history: [{ role: "assistant" }], utcOffsetMinutes: 0 }), { firstEver: false, firstOfDay: false });
  assertEquals(arkFirstness({ ...base, historySync: false, thread: { snapSentMinutes: null, lastAnimalAt: "2026-12-10T00:00:00Z" }, history: [], utcOffsetMinutes: 0 }), { firstEver: true, firstOfDay: true });
});

// --- Is it a hello? A model reads it; nothing here is a phrase list ----------------------------------------------------

test("requestGreetingCheck: the model's answer, null on any failure; no phrase list in the prompt's decision", async () => {
  const answering = (text: string): typeof fetch => (_input, _init) =>
    Promise.resolve(
      new Response(
        JSON.stringify({ id: "m", type: "message", role: "assistant", model: "claude-haiku-5-5", content: [{ type: "text", text }], stop_reason: "end_turn", stop_sequence: null, usage: { input_tokens: 120, output_tokens: 6 } }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );
  const ask = (text: string, message = "hola luna") => requestGreetingCheck({ apiKey: "k", model: "claude-haiku-5-5", message, fetchImpl: answering(text) });
  assertEquals(await ask('{"greeting": true}'), true);
  assertEquals(await ask('{"greeting": false}', "why do you sleep so much"), false);
  assertEquals(await ask("not json"), null);
  assertEquals(await requestGreetingCheck({ apiKey: "k", model: "m", message: "hi", fetchImpl: () => Promise.reject(new Error("down")) }), null);
  assertEquals(parseGreetingCheck({ greeting: "yes" }), null);
  // The prompt hands the model the message and the question; the languages are the model's job.
  const prompt = buildGreetingCheckPrompt("  こんにちは <b>  ");
  assertStringIncludes(prompt, "<message>こんにちは b</message>");
  assertStringIncludes(prompt, "In any language");
});

test("arkShowcaseTurn: the app's hello or a hello read by the model carries the photo, unless one went out in the last 3 hours", () => {
  assertEquals(arkShowcaseTurn({ appHello: true, read: null, sentLately: false }), { hello: true, selfie: true });
  assertEquals(arkShowcaseTurn({ appHello: false, read: true, sentLately: false }), { hello: true, selfie: true });
  assertEquals(arkShowcaseTurn({ appHello: false, read: true, sentLately: true }), { hello: true, selfie: false });
  assertEquals(arkShowcaseTurn({ appHello: true, read: null, sentLately: true }), { hello: true, selfie: false });
  assertEquals(arkShowcaseTurn({ appHello: false, read: false, sentLately: false }), { hello: false, selfie: false });
  // Unknown (the read failed or was not asked): the animal judges it itself, as before.
  assertEquals(arkShowcaseTurn({ appHello: false, read: null, sentLately: false }), { hello: null, selfie: false });
});

// --- The hello always carries the photo ---------------------------------------------------------------------------------

test("a hello, no fresh still: the reply carries a request for a new photo, every time, even when the words leave it out", async () => {
  const offer = parseArkSnapOffer({ on: true, snap: SNAP(95) });
  const turn = arkSnapPrompt(offer, { greeting: false, sent: false, requestId: REQ, povId: POV, clipId: CLIP, opening: true, selfie: true });
  assertEquals(turn.ensure, { kind: "request", id: REQ });
  const text = turn.lines.join("\n");
  assertStringIncludes(text, "a photo of you goes with your answer, every time");
  assertStringIncludes(text, "hang on, I'll show you where I am");
  assert(!text.includes("most of the time"), "a hello is no longer 'most of the time'");
  // The model forgot the block: the stream adds it last, before the follow-ups, and writes the request.
  const asked: Array<[string, string]> = [];
  const out = await run(`Hey, you!\n${T}\nWho are you?\nWhat now?`, turn, (id, kind) => asked.push([id, kind]));
  assertEquals(out, `Hey, you!\n\n${fence({ request: REQ })}\n${T}\nWho are you?\nWhat now?`);
  assertEquals(asked, [[REQ, "self"]]);
  // The model wrote it itself: still one fence, one request.
  asked.length = 0;
  const own = await run(`Hang on, I'll snap you one!\n${fence({ request: REQ })}\n${T}\nok?`, turn, (id, kind) => asked.push([id, kind]));
  assertEquals(own, `Hang on, I'll snap you one!\n\n${fence({ request: REQ })}\n${T}\nok?`);
  assertEquals(asked, [[REQ, "self"]]);
});

test("a hello with a still younger than 30 min: that still goes, no new shot", async () => {
  const offer = parseArkSnapOffer({ on: true, snap: SNAP(12) });
  const turn = arkSnapPrompt(offer, { greeting: false, sent: false, requestId: REQ, povId: POV, clipId: CLIP, opening: true, selfie: true });
  assertEquals(turn.ensure, { kind: "snap", id: ID });
  assertStringIncludes(turn.lines.join("\n"), "It is the latest photo above");
  const asked: string[] = [];
  const out = await run(`Mm, sunbathing.\n${T}\nok?`, turn, (id) => asked.push(id));
  assertEquals(out, `Mm, sunbathing.\n\n${fence({ snap: ID })}\n${T}\nok?`);
  assertEquals(asked, [], "a ready still asks nothing of the shooter");
  // 25 minutes old is still younger than 30: reused, not retaken.
  assertEquals(arkSnapPrompt(parseArkSnapOffer({ on: true, snap: SNAP(25) }), { greeting: false, sent: false, requestId: REQ, selfie: true }).ensure, { kind: "snap", id: ID });
  // 31 minutes old: a new one.
  assertEquals(arkSnapPrompt(parseArkSnapOffer({ on: true, snap: SNAP(31) }), { greeting: false, sent: false, requestId: REQ, selfie: true }).ensure, { kind: "request", id: REQ });
  // No still at all: a request.
  assertEquals(arkSnapPrompt({ on: true, snap: null }, { greeting: false, sent: false, requestId: REQ, selfie: true }).ensure, { kind: "request", id: REQ });
});

test("the app's own hello carries it too, with its follow-ups after it", async () => {
  const turn = arkSnapPrompt(parseArkSnapOffer({ on: true, snap: SNAP(5) }), { greeting: true, sent: false, requestId: REQ, selfie: true });
  assertEquals(turn.ensure, { kind: "snap", id: ID });
  assertStringIncludes(turn.lines.join("\n"), "This is your hello: a photo of you goes with it, every time");
  assertEquals(await run(`Hi, it's me.\n${T}\nWho?`, turn), `Hi, it's me.\n\n${fence({ snap: ID })}\n${T}\nWho?`);
});

test("a second hello within 3 hours: no new photo, no hello rule, the stream is untouched", async () => {
  const offer = parseArkSnapOffer({ on: true, snap: SNAP(40) });
  // `sent`: the chat already sent one in the last 3 hours, so no selfie is owed.
  const showcase = arkShowcaseTurn({ appHello: false, read: true, sentLately: true });
  const turn = arkSnapPrompt(offer, { greeting: false, sent: true, requestId: REQ, povId: POV, clipId: CLIP, opening: true, selfie: showcase.selfie });
  assertEquals(turn.ensure, null);
  const text = turn.lines.join("\n");
  assert(!text.includes("every time"));
  assertStringIncludes(text, "you already sent a photo in this conversation");
  const reply = `Hi again!\n${T}\nok?`;
  assertEquals(await run(reply, turn), reply);
});

test("never a photo of a napping animal drawn on its feet, even for a hello: its view instead", () => {
  const offer = parseArkSnapOffer({ on: true, snap: { ...SNAP(5), state: { ...SNAP(5).state, activity: "standing", pose_reads: false } } });
  const turn = arkSnapPrompt(offer, { greeting: false, sent: false, requestId: REQ, povId: POV, opening: true, selfie: true });
  assertEquals(turn.ensure, null);
  assertEquals(turn.allowed.snap, null);
  assert(!turn.lines.join("\n").includes("every time"));
});

test("a message the model says is no hello gets no hello rules; unknown keeps today's", () => {
  const offer = parseArkSnapOffer({ on: true, snap: SNAP(10) });
  const no = arkSnapPrompt(offer, { greeting: false, sent: false, requestId: REQ, opening: true, notGreeting: true }).lines.join("\n");
  assert(!no.includes("If their message is a greeting"));
  const unknown = arkSnapPrompt(offer, { greeting: false, sent: false, requestId: REQ, opening: true }).lines.join("\n");
  assertStringIncludes(unknown, "If their message is a greeting");
});

test("a turn that is not a hello is byte for byte what it was: the filter output is the same with or without the showcase", async () => {
  const offer = parseArkSnapOffer({ on: true, snap: SNAP(12) });
  const without = arkSnapPrompt(offer, { greeting: false, sent: false, requestId: REQ, povId: POV, clipId: CLIP, opening: false });
  const showcase = arkShowcaseTurn({ appHello: false, read: false, sentLately: false });
  const withShowcase = arkSnapPrompt(offer, { greeting: false, sent: false, requestId: REQ, povId: POV, clipId: CLIP, opening: false, selfie: showcase.selfie, notGreeting: showcase.hello === false });
  assertEquals(withShowcase.lines, without.lines);
  assertEquals(withShowcase.allowed, without.allowed);
  assertEquals(withShowcase.ensure, null);
  const replies = [
    "Plain words, no block.",
    `Look at this.\n${fence({ snap: ID })}\nNice, right?`,
    `Hang on.\n${fence({ request: REQ })}\n${T}\nok?`,
    `Words\n${T}\nA\nB\nC`,
    `Words only, no follow-ups`,
    `\`\`\`text\nA → B\n\`\`\`\nDone`,
    `Made up.\n${fence({ snap: "00000000-0000-4000-8000-000000000000" })}`,
  ];
  const hashes: string[] = [];
  const baseline: string[] = [];
  for (const reply of replies) {
    hashes.push(await md5ish(await run(reply, withShowcase)));
    let plain = "";
    await arkSnapFilteredSource(stream(reply), without.allowed, undefined, T)((d) => plain += d);
    baseline.push(await md5ish(plain));
  }
  assertEquals(hashes, baseline);
});

test("ensure: streamed piece by piece, each answer extends the last; no words, no block; one fence only", async () => {
  const turn = arkSnapPrompt(parseArkSnapOffer({ on: true, snap: null }), { greeting: false, sent: false, requestId: REQ, selfie: true });
  const reply = `Hello there, friend!\n${T}\nOne\nTwo`;
  const seen: string[] = [];
  let out = "";
  await arkSnapFilteredSource(stream(reply), turn.allowed, undefined, T, turn.ensure)((delta) => {
    out += delta;
    seen.push(out);
  });
  for (let i = 1; i < seen.length; i++) assert(seen[i].startsWith(seen[i - 1]));
  assertEquals(out, `Hello there, friend!\n\n${fence({ request: REQ })}\n${T}\nOne\nTwo`);
  // The follow-ups never show before the reply is whole (they are held while a block is still owed).
  assert(seen.every((shown) => !shown.includes("One")) || seen.findIndex((s) => s.includes("One")) === seen.length - 1);
  // No words: nothing is added.
  assertEquals(await run(`${T}\nOne`, turn), `${T}\nOne`);
  // A second, made-up block from the model is still taken out.
  assertEquals(await run(`Hi\n${fence({ request: "2f3269da-e310-433a-b4c5-2b69138a37b5" })}`, turn), `Hi\n\n${fence({ request: REQ })}`);
});

// --- The chips come from the species' own data -------------------------------------------------------------------------

const baseChips = { name: "Luna", ordersReady: true, speciesSlug: "red-fox", bestFriend: { name: "Red Deer" }, viewPossible: true, seedKey: "card:2026-12-18" };

test("planShowcaseChips: an order from THIS kind's own moves, a best friend when it has one, its view when it can be shot", () => {
  const fox = planShowcaseChips(baseChips);
  assertEquals(fox.map((chip) => chip.kind), ["order", "friend", "view"]);
  assertEquals(fox[1].seed, "Who's your best friend?");
  assertEquals(fox[2].seed, "Show me what you see");
  assertStringIncludes(fox[0].seed, "Ask Luna to ");
  // The move is one of the fox's own signature acts (the Orders catalog, generated from the species data), not a fixed one.
  const foxMove = signatureMoveFor("red-fox", baseChips.seedKey)!;
  assert(["pounce", "cache_food", "stretch_yawn", "groom_self"].includes(foxMove.id), foxMove.id);
  assertEquals(fox[0].seed, `Ask Luna to ${foxMove.gloss}`);
  // Another kind, another move: nothing is shared by fixed list.
  const eagle = planShowcaseChips({ ...baseChips, speciesSlug: "bald-eagle", name: "Sky" });
  assert(["talon_grab", "nest_build", "preen_stretch", "bathe"].includes(signatureMoveFor("bald-eagle", baseChips.seedKey)!.id));
  assertNotEquals(eagle[0].seed.replace("Sky", "Luna"), fox[0].seed);
});

test("planShowcaseChips: only what works for this animal right now", () => {
  // No best friend: no friend chip. Orders off: no order. Its view cannot be shot: no view.
  assertEquals(planShowcaseChips({ ...baseChips, bestFriend: null }).map((chip) => chip.kind), ["order", "view"]);
  assertEquals(planShowcaseChips({ ...baseChips, ordersReady: false }).map((chip) => chip.kind), ["friend", "view"]);
  assertEquals(planShowcaseChips({ ...baseChips, viewPossible: false }).map((chip) => chip.kind), ["order", "friend"]);
  // A kind the catalog has no moves for: no order chip, never a made-up one.
  assertEquals(planShowcaseChips({ ...baseChips, speciesSlug: "no-such-kind" }).map((chip) => chip.kind), ["friend", "view"]);
  assertEquals(planShowcaseChips({ ...baseChips, speciesSlug: null }).map((chip) => chip.kind), ["friend", "view"]);
  // Nothing works: no chips at all.
  assertEquals(planShowcaseChips({ ...baseChips, ordersReady: false, bestFriend: null, viewPossible: false }), []);
  // At most `max`.
  assertEquals(planShowcaseChips({ ...baseChips, max: 2 }).length, 2);
  // A name cannot break the line or the markdown.
  assertStringIncludes(planShowcaseChips({ ...baseChips, name: "Lu\n*na* <b>" })[0].seed, "Ask Lu na b to ");
});

test("signatureMoveFor: stable within a day, the kind's rarer moves first, never the young-only or a move it lacks", () => {
  const a = signatureMoveFor("domestic-dog", "card:2026-12-18")!;
  assertEquals(signatureMoveFor("domestic-dog", "card:2026-12-18"), a);
  const days = new Set(Array.from({ length: 30 }, (_, i) => signatureMoveFor("domestic-dog", `card:day${i}`)!.id));
  assert(days.size > 1, "it varies from day to day");
  // The dog's own: play_run, sniff_trail, call_bout, dig_burrow, roll, groom_self, stretch_yawn. The rarer half, never the commonest.
  for (const id of days) assert(!["groom_self", "stretch_yawn"].includes(id), id);
  // A kind with only the plain moves still gets one of its own (not nothing, not an invented one).
  assert(["groom_self", "stretch_yawn"].includes(signatureMoveFor("aardwolf", "x")!.id));
  assertEquals(signatureMoveFor(null, "x"), null);
  // Only what it can show where it lives: a robin has no bath of its own, a cat at home no burrow.
  const over = (slug: string, home?: string) => new Set(Array.from({ length: 60 }, (_, i) => signatureMoveFor(slug, `card:day${i}`, { home })?.id));
  assert(!over("american-robin").has("bathe") && over("american-robin").size > 1);
  assert(!over("domestic-cat", "house").has("dig_burrow") && over("domestic-cat", "house").has("pounce"));
});

test("showcaseChipLines: data for the animal to word in their language, and English seeds if it writes none", () => {
  const chips = planShowcaseChips(baseChips);
  const lines = showcaseChipLines(chips);
  assertEquals(lines.length, 1);
  assertStringIncludes(lines[0], "EXACTLY these 3 lines");
  assertStringIncludes(lines[0], "THEIR language");
  assertStringIncludes(lines[0], "Who's your best friend?");
  assertStringIncludes(lines[0], "Write no NEXT line");
  assertEquals(showcaseChipLines([]), []);
  assertEquals(showcaseFallbackFollowUps(chips), chips.map((chip) => chip.seed));
  // The animal's own words win; the seeds only stand in for none, and never for a reply with no words.
  assertEquals(withFallbackFollowUps({ answer: "Hi", followUps: ["Dime más", "¿Quién es tu mejor amigo?"] }, ["Who?"]).followUps, ["Dime más", "¿Quién es tu mejor amigo?"]);
  assertEquals(withFallbackFollowUps({ answer: "Hi", followUps: [] }, ["A", "B", "C", "D"]).followUps, ["A", "B", "C"]);
  assertEquals(withFallbackFollowUps({ answer: "  ", followUps: [] }, ["A"]).followUps, []);
  assertEquals(withFallbackFollowUps({ answer: "Hi", followUps: [] }, undefined).followUps, []);
});

