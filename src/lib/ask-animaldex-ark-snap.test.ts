import nodeAssert from "node:assert/strict";
import test from "node:test";
import {
  ARK_SNAP_FENCE,
  arkSnapAgo,
  arkSnapAutoRequest,
  arkSnapFilteredSource,
  arkSnapPrompt,
  arkSnapSentInConversation,
  filterArkSnapFences,
  loadArkSnapOffer,
  parseArkSnapOffer,
  requestArkSnap,
} from "@/lib/ask-animaldex/ark-snap";

const assert = (value: unknown, message?: string) => nodeAssert.ok(value, message);
const assertEquals = (actual: unknown, expected: unknown, message?: string) => nodeAssert.deepStrictEqual(actual, expected, message);
const assertStringIncludes = (actual: string, expected: string) => nodeAssert.ok(actual.includes(expected), `${JSON.stringify(expected)} not in ${actual}`);

const ID = "b22daf4c-5f34-481f-b224-ec963150514b";
const OTHER = "2f3269da-e310-433a-b4c5-2b69138a37b5";
const REQ = "75b11df8-412b-4403-823d-21a8d57d1592";
const SNAP = {
  id: ID,
  taken_at: "2026-12-14T08:56:39Z",
  minutes: 40,
  state: { activity: "asleep", place_words: "in its burrow, the woodland on the wild island", near: ["Red Deer"], hour: 5.2, island: "wild" },
};
const ROW = { on: true, snap: SNAP };
const fence = (body: Record<string, string>) => "```" + ARK_SNAP_FENCE + "\n" + JSON.stringify(body) + "\n```";
const POV = "9c1d6f0e-1b2a-4c3d-8e9f-0a1b2c3d4e5f";
const CLIP = "3f2e1d0c-9b8a-4c7d-8e6f-5a4b3c2d1e0f";
const both = { snap: ID, request: REQ };

test("parseArkSnapOffer: on with its still, on without one, off, stale or malformed stills", () => {
  const offer = parseArkSnapOffer(ROW)!;
  assertEquals(offer.snap?.id, ID);
  assertEquals(offer.snap?.minutes, 40);
  assertEquals(offer.snap?.state.near, ["Red Deer"]);
  assertEquals(parseArkSnapOffer({ on: true, snap: null }), { on: true, snap: null });
  assertEquals(parseArkSnapOffer(null), null);
  assertEquals(parseArkSnapOffer({ snap: SNAP }), null);
  assertEquals(parseArkSnapOffer({ on: true, snap: { ...SNAP, minutes: 181 } })?.snap, null);
  assertEquals(parseArkSnapOffer({ on: true, snap: { ...SNAP, id: "x" } })?.snap, null);
  assertEquals(parseArkSnapOffer({ on: true, snap: { ...SNAP, state: { activity: "Made Up!" } } })?.snap, null);
});

test("loadArkSnapOffer and requestArkSnap: their RPCs; errors offer nothing", async () => {
  const calls: Array<[string, Record<string, unknown>]> = [];
  const admin = {
    rpc: (fn: string, args: Record<string, unknown>) => {
      calls.push([fn, args]);
      return Promise.resolve({ data: fn === "ark_snap_offer_v1" ? ROW : { status: "queued", request_id: REQ }, error: null });
    },
  };
  assertEquals((await loadArkSnapOffer(admin, { userId: "u", captureId: "c" }))?.snap?.id, ID);
  assertEquals(calls[0], ["ark_snap_offer_v1", { p_user: "u", p_capture: "c", p_fresh_minutes: 180 }]);
  assertEquals(await requestArkSnap(admin, { userId: "u", captureId: "c", request: REQ, source: "fence" }), "queued");
  assertEquals(calls[1], ["ark_snap_request_for_v1", { p_user: "u", p_capture: "c", p_request: REQ, p_source: "fence", p_kind: "self", p_event: null }]);
  const broken = { rpc: () => Promise.resolve({ data: null, error: { message: "missing" } }) };
  assertEquals(await loadArkSnapOffer(broken, { userId: "u", captureId: "c" }), null);
  assertEquals(await requestArkSnap(broken, { userId: "u", captureId: "c", source: "chat" }), null);
});

test("arkSnapAutoRequest: at a chat's start only, when the newest still is over 30 min old", () => {
  const offer = parseArkSnapOffer(ROW)!;
  assert(arkSnapAutoRequest(offer, { greeting: true, history: [] }));
  assert(arkSnapAutoRequest({ on: true, snap: null }, { greeting: false, history: [{ role: "assistant" }] }));
  assert(!arkSnapAutoRequest(parseArkSnapOffer({ on: true, snap: { ...SNAP, minutes: 20 } }), { greeting: true, history: [] }));
  assert(!arkSnapAutoRequest(offer, { greeting: false, history: [{ role: "assistant" }, { role: "user" }, { role: "assistant" }] }));
  assert(!arkSnapAutoRequest(null, { greeting: true, history: [] }));
});

test("arkSnapPrompt: the real ids and state, the rules, and nothing without an offer", () => {
  assertEquals(arkSnapPrompt(null, { greeting: false, sent: false, requestId: REQ }), { lines: [], allowed: { snap: null, request: null, pov: null, clip: null }, ensure: null });
  // A 40-minute-old still: send it, or take a new one when asked.
  const old = arkSnapPrompt(parseArkSnapOffer(ROW), { greeting: true, sent: false, requestId: REQ });
  const text = old.lines.join("\n");
  assertStringIncludes(text, fence({ snap: ID }));
  assertStringIncludes(text, fence({ request: REQ }));
  assertStringIncludes(text, '"you_were":"asleep"');
  assertStringIncludes(text, "40 minutes ago");
  assertStringIncludes(text, "in any words or language: send one, always");
  assertStringIncludes(text, "This is your hello");
  // 40 minutes old is not fresh: a hello takes a new one.
  assertStringIncludes(text, "hang on, I'll show you where I am");
  assert(!text.includes("snap you one"), "never promises a photo of it (SNAP-ROBUST)");
  assertEquals(old.allowed, { ...both, pov: null, clip: null, events: [] });
  // A 5-minute-old still: no request offered.
  // A reply at the start: a greeting in their message gets the fresh still; later replies get no greeting rule.
  const opening = arkSnapPrompt(parseArkSnapOffer({ on: true, snap: { ...SNAP, minutes: 20 } }), { greeting: false, sent: false, requestId: REQ, opening: true }).lines.join("\n");
  assertStringIncludes(opening, "If their message is a greeting");
  assertStringIncludes(opening, "Send the latest photo above, the way a friend answers");
  const later = arkSnapPrompt(parseArkSnapOffer({ on: true, snap: { ...SNAP, minutes: 20 } }), { greeting: false, sent: false, requestId: REQ, opening: false }).lines.join("\n");
  assert(!later.includes("If their message is a greeting"));
  const recent = arkSnapPrompt(parseArkSnapOffer({ on: true, snap: { ...SNAP, minutes: 5 } }), { greeting: false, sent: false, requestId: REQ });
  assertEquals(recent.allowed, { snap: ID, request: null, pov: null, clip: null, events: [] });
  assert(!recent.lines.join("\n").includes(REQ));
  // No still at all: only the request, never unasked.
  const none = arkSnapPrompt({ on: true, snap: null }, { greeting: false, sent: true, requestId: REQ });
  assertEquals(none.allowed, { snap: null, request: REQ, pov: null, clip: null, events: [] });
  assertStringIncludes(none.lines.join("\n"), "There is no recent photo of you");
  assertStringIncludes(none.lines.join("\n"), "do not send another unless they ask");
});

test("arkSnapPrompt: a photo from its eyes (pov), with what was in its sight", () => {
  const sight = { in_sight: [{ name: "Red Deer", distance_m: 6, relation: "hunts you" }, { name: "x".repeat(200) }], water: true, junk: { a: 1 } };
  const offer = parseArkSnapOffer({ on: true, snap: { ...SNAP, state: { ...SNAP.state, height_m: 0.04, sight } } });
  assertEquals(offer?.snap?.state.sight, { in_sight: [{ name: "Red Deer", distance_m: 6, relation: "hunts you" }, { name: "x".repeat(60) }], water_in_sight: true });
  const turn = arkSnapPrompt(offer, { greeting: false, sent: false, requestId: REQ, povId: POV });
  const text = turn.lines.join("\n");
  assertStringIncludes(text, fence({ request: POV, kind: "pov" }));
  assertStringIncludes(text, '"your_eyes_above_ground_m":0');
  assertStringIncludes(text, '"relation":"hunts you"');
  assertStringIncludes(text, "send it when they ask what you see");
  assertEquals(turn.allowed.pov, POV);
  // Without a still: offered, with nothing claimed about the sight.
  assertStringIncludes(arkSnapPrompt({ on: true, snap: null }, { greeting: false, sent: false, requestId: REQ, povId: POV }).lines.join("\n"), "is not known");
  // The filter: the pov fence with its own id and kind only.
  const seen: string[] = [];
  const reply = `Look who's here.\n${fence({ request: POV, kind: "pov" })}`;
  assertEquals(filterArkSnapFences(reply, turn.allowed, true, (f) => seen.push(f.kind)), `Look who's here.\n\n${fence({ request: POV, kind: "pov" })}`);
  assertEquals(seen, ["pov"]);
  assertEquals(filterArkSnapFences(`a\n${fence({ request: POV, kind: "view" })}`, turn.allowed, true), "a");
  assertEquals(filterArkSnapFences(`a\n${fence({ request: POV })}`, turn.allowed, true), "a");
});

test("arkSnapPrompt: a short film (clip) when something is happening", () => {
  const turn = arkSnapPrompt(parseArkSnapOffer(ROW), { greeting: false, sent: false, requestId: REQ, povId: POV, clipId: CLIP });
  const text = turn.lines.join("\n");
  assertStringIncludes(text, fence({ request: CLIP, kind: "clip" }));
  // ARK-CLIPS (owner 2026-12-19): sent when asked for a video or what it is doing; offered (never sent) at a real moment.
  const flat = text.replace(/\n\s+/g, " ");
  assertStringIncludes(flat, "Send it, always, when they ask for a video, a clip or a film, to film you, to see you move, or to see what you are doing right now");
  assertStringIncludes(flat, "Worth offering (ask first, as above; never sent unasked)");
  assertEquals(turn.allowed.clip, CLIP);
  const seen: string[] = [];
  const reply = `Watch this.\n${fence({ request: CLIP, kind: "clip" })}`;
  assertEquals(filterArkSnapFences(reply, turn.allowed, true, (f) => seen.push(f.kind)), `Watch this.\n\n${fence({ request: CLIP, kind: "clip" })}`);
  assertEquals(seen, ["clip"]);
  assertEquals(filterArkSnapFences(`a\n${fence({ request: POV, kind: "clip" })}`, turn.allowed, true), "a");
});

test("filterArkSnapFences: a request goes last (before the follow-ups), never alone; a ready still stays put", () => {
  const T = "---FOLLOW---";
  const early = `${fence({ request: REQ })}\nI'm on the rocks today.\nHold on, I'll show you.\n${T}\nok?`;
  assertEquals(filterArkSnapFences(early, both, true, undefined, T), `I'm on the rocks today.\nHold on, I'll show you.\n\n${fence({ request: REQ })}\n${T}\nok?`);
  assertEquals(filterArkSnapFences(`${fence({ request: REQ })}\n${T}\nok?`, both, true, undefined, T), `${T}\nok?`);
  assertEquals(filterArkSnapFences(fence({ request: REQ }), both, true), "");
  const still = `Look.\n${fence({ snap: ID })}\nNice, right?`;
  assertEquals(filterArkSnapFences(still, both, true, undefined, T), still);
});

test("filterArkSnapFences: a replay only of an event offered this turn", () => {
  const allowed = { ...both, clip: CLIP, events: ["139119"] };
  const ok = `I caught one yesterday. Want to see?\n${fence({ request: CLIP, kind: "clip", event: "139119" })}`;
  const seen: string[] = [];
  assertEquals(filterArkSnapFences(ok, allowed, true, (f) => seen.push(`${f.kind}:${f.event}`)), `I caught one yesterday. Want to see?\n\n${fence({ request: CLIP, kind: "clip", event: "139119" })}`);
  assertEquals(seen, ["clip:139119"]);
  assertEquals(filterArkSnapFences(`Look.\n${fence({ request: CLIP, kind: "clip", event: "999" })}`, allowed, true), "Look.");
});

test("arkSnapPrompt: the recorded events a film can replay, and the offer rule", () => {
  const offer = parseArkSnapOffer({ ...ROW, events: [{ id: "139119", kind: "meal", whose: "you", hours_ago: 20, how: "tick", other: "Field Mouse" }, { id: "x", kind: "meal" }] });
  assertEquals(offer?.events?.length, 1);
  const turn = arkSnapPrompt(offer, { greeting: false, sent: false, requestId: REQ, povId: POV, clipId: CLIP });
  const text = turn.lines.join("\n");
  assertStringIncludes(text, "139119: you caught and ate a Field Mouse, 20 hours ago");
  assertStringIncludes(text, '"event":"139119"');
  const flat = text.replace(/\s+/g, " ");
  assertStringIncludes(flat, "then offer that event's film (ask first, as above)");
  assertStringIncludes(flat, "it shows it better than words");
  assertStringIncludes(text, "always comes LAST");
  // Showing beats telling, and the words with any picture are its caption.
  assertStringIncludes(text, "Showing beats telling");
  assertStringIncludes(flat, "are its caption: one short line, at most about 12 words");
  assertEquals(turn.allowed.events, ["139119"]);
});

test("arkSnapPrompt: napping but drawn on its feet: no photo of it, its view instead", () => {
  const offer = parseArkSnapOffer({ on: true, snap: { ...SNAP, minutes: 5, state: { ...SNAP.state, activity: "standing", pose_reads: false } } });
  assertEquals(offer?.snap?.state.poseReads, false);
  const turn = arkSnapPrompt(offer, { greeting: true, sent: false, requestId: REQ, povId: POV, opening: true });
  const text = turn.lines.join("\n");
  assertEquals([turn.allowed.snap, turn.allowed.request, turn.allowed.pov], [null, null, POV]);
  assert(!text.includes(ID), "the still's id is not offered");
  assertStringIncludes(text, "never send a photo of yourself now");
  assertStringIncludes(text, "your napping spot from your own eyes");
});

test("arkSnapSentInConversation and arkSnapAgo", () => {
  assert(arkSnapSentInConversation([{ role: "assistant", content: `hi\n\n${fence({ snap: ID })}` }]));
  assert(!arkSnapSentInConversation([{ role: "user", content: fence({ snap: ID }) }, { role: "assistant", content: "hello" }]));
  assertEquals(arkSnapAgo(1), "just now");
  assertEquals(arkSnapAgo(40), "40 minutes ago");
  assertEquals(arkSnapAgo(65), "about an hour ago");
  assertEquals(arkSnapAgo(150), "about 2.5 hours ago");
});

test("filterArkSnapFences: one offered fence passes; others, made-up ids and unclosed ones are taken out", () => {
  const reply = `Mm, still half asleep.\n\n${fence({ snap: ID })}\n\nWhat's up?`;
  assertEquals(filterArkSnapFences(reply, both, true), reply);
  assertEquals(filterArkSnapFences(reply, null, true), "Mm, still half asleep.\n\n\nWhat's up?");
  assertEquals(filterArkSnapFences(reply, { snap: OTHER, request: null }, true), "Mm, still half asleep.\n\n\nWhat's up?");
  const asked = `Hang on, taking one now!\n${fence({ request: REQ })}`;
  const seen: string[] = [];
  assertEquals(filterArkSnapFences(asked, both, true, (f) => seen.push(`${f.kind}:${f.id}`)), `Hang on, taking one now!\n\n${fence({ request: REQ })}`);
  assertEquals(seen, [`request:${REQ}`]);
  // SNAP-FIX: a new photo asked for when its still is from the last few minutes: that still, never a broken promise.
  assertEquals(filterArkSnapFences(asked, { snap: ID, request: null }, true), `Hang on, taking one now!\n${fence({ snap: ID })}`);
  assertEquals(filterArkSnapFences(asked, { snap: null, request: null }, true), "Hang on, taking one now!");
  // At most one block a reply, of either form.
  const twice = `a\n${fence({ snap: ID })}\nb\n${fence({ request: REQ })}\nc`;
  assertEquals(filterArkSnapFences(twice, both, true), `a\n${fence({ snap: ID })}\nb\nc`);
  assertEquals(filterArkSnapFences(`a\n${fence({ snap: ID, request: REQ })}`, both, true), "a");
  assertEquals(filterArkSnapFences('a\n```animaldex-snap\n{"snap":"x"', both, true), "a");
  // Other fences, and a snap opener inside one, pass untouched.
  const card = 'x\n```animaldex-card\n{"kind":"trial"}\n```\ny';
  assertEquals(filterArkSnapFences(card, null, true), card);
  const code = "x\n```\n```animaldex-snap\n```\ny";
  assertEquals(filterArkSnapFences(code, null, true), code);
});

test("filterArkSnapFences: streamed character by character, each answer extends the last", () => {
  for (
    const [reply, allowed] of [
      [`Hey, sorry.\n\n${fence({ snap: ID })}\n\nWhat's up?\n---FOLLOW---\nok`, both],
      [`Taking one!\n${fence({ request: REQ })}\nOne sec.\n---FOLLOW---\nok`, both],
      [`Hey.\n\n${fence({ snap: OTHER })}\nWhat's up?`, both],
      ['Text `code` and ``` inline\n```animaldex-card\n{"a":1}\n```\nend', null],
    ] as Array<[string, typeof both | null]>
  ) {
    let previous = "";
    for (let i = 1; i <= reply.length; i++) {
      const shown = filterArkSnapFences(reply.slice(0, i), allowed, false, undefined, "---FOLLOW---");
      assert(shown.startsWith(previous), `not monotonic at ${i}: ${JSON.stringify(previous)} → ${JSON.stringify(shown)}`);
      previous = shown;
    }
    assert(filterArkSnapFences(reply, allowed, true, undefined, "---FOLLOW---").startsWith(previous));
  }
});

test("arkSnapFilteredSource: the stream a client gets, and the request written once", async () => {
  const source = (text: string) => async (emit: (delta: string) => void) => {
    for (let i = 0; i < text.length; i += 3) emit(text.slice(i, i + 3));
  };
  const reply = `Still half asleep, look.\n\n${fence({ snap: ID })}\n\nWhat's up?`;
  let got = "";
  await arkSnapFilteredSource(source(reply), both)((delta) => (got += delta));
  assertEquals(got, reply);
  got = "";
  await arkSnapFilteredSource(source(reply), null)((delta) => (got += delta));
  assertEquals(got, "Still half asleep, look.\n\n\nWhat's up?");
  const asked = `Sure, one sec!\n\n${fence({ request: REQ })}\n\nThere.`;
  const requests: string[] = [];
  got = "";
  await arkSnapFilteredSource(source(asked), both, (id, kind) => requests.push(`${kind}:${id}`))((delta) => (got += delta));
  // The request goes last, after all the words.
  assertEquals(got, `Sure, one sec!\n\n\nThere.\n\n${fence({ request: REQ })}`);
  assertEquals(requests, [`self:${REQ}`]);
});

test("filterArkSnapFences (SNAP-FIX): a promised picture keeps its block; a made-up request id is this turn's", () => {
  const allowed = { snap: ID, request: REQ, pov: POV, clip: CLIP, events: ["139119"] };
  const seen: string[] = [];
  // A made-up or cut-off id: the request offered for its kind goes out (and is written).
  assertEquals(
    filterArkSnapFences(`One sec!\n${fence({ request: "<uuid>" })}`, allowed, true, (f) => seen.push(`${f.kind}:${f.id}`)),
    `One sec!\n\n${fence({ request: REQ })}`,
  );
  assertEquals(filterArkSnapFences(`Look.\n${fence({ request: OTHER, kind: "pov" })}`, allowed, true, (f) => seen.push(`${f.kind}:${f.id}`)), `Look.\n\n${fence({ request: POV, kind: "pov" })}`);
  assertEquals(seen, [`request:${REQ}`, `pov:${POV}`]);
  // Napping (no still of it may go, none may be taken): a request for one is its view.
  assertEquals(filterArkSnapFences(`Here.\n${fence({ request: OTHER })}`, { snap: null, request: null, pov: POV }, true), `Here.\n\n${fence({ request: POV, kind: "pov" })}`);
  // Still taken out: an offered id under another kind, a replay not offered, a ready still with a wrong id.
  assertEquals(filterArkSnapFences(`a\n${fence({ request: CLIP, kind: "pov" })}`, allowed, true), "a");
  assertEquals(filterArkSnapFences(`a\n${fence({ request: OTHER, kind: "clip", event: "1" })}`, allowed, true), "a");
  assertEquals(filterArkSnapFences(`a\n${fence({ snap: OTHER })}`, allowed, true), "a");
});

test("arkSnapPrompt (SNAP-FIX): on a call the block is allowed and never spoken", () => {
  const call = arkSnapPrompt(parseArkSnapOffer(ROW), { greeting: false, sent: false, requestId: REQ, povId: POV, call: true }).lines.join("\n");
  assertStringIncludes(call, "You are on a voice call");
  assert(!arkSnapPrompt(parseArkSnapOffer(ROW), { greeting: false, sent: false, requestId: REQ }).lines.join("\n").includes("voice call"));
});

test("SNAP-ROBUST: a still that is not a plain photo of it says what it shows; a portrait is never its latest photo", () => {
    const den = parseArkSnapOffer({on: true, snap: {...SNAP, minutes: 5, state: {...SNAP.state, sight: {light: "night", shown: "den"}}}})!;
    assertEquals(den.snap?.state.shown, "den");
    const text = arkSnapPrompt(den, {greeting: false, sent: false, requestId: REQ}).lines.join("\n");
    assertStringIncludes(text, '"it_shows":"the way into your burrow or den: you are inside it, out of sight"');
    assertStringIncludes(text, fence({snap: ID}));
    const portrait = parseArkSnapOffer({on: true, snap: {...SNAP, minutes: 5, state: {...SNAP.state, sight: {light: "day", shown: "portrait"}}}})!;
    const turn = arkSnapPrompt(portrait, {greeting: false, sent: false, requestId: REQ});
    assertEquals(turn.allowed.snap, null);
    assertEquals(turn.allowed.request, REQ);
    assertEquals(parseArkSnapOffer({on: true, snap: {...SNAP, state: {...SNAP.state, sight: {shown: "selfie"}}}})?.snap?.state.shown, null);
});

// LEVEL-PERKS (owner 2026-12-19; migration 20270241100000): the card's level sets the films and new photos a day.
test("LEVEL-PERKS: the day's films and photos; used up, none is offered (a ready still stays); no media, as before", () => {
  const media = (films: number, photos: number) => ({ level: 23, films_day: 4, photos_day: 14, films_left: films, photos_left: photos });
  const offer = parseArkSnapOffer({ ...ROW, media: media(2, 5) })!;
  assertEquals(offer.media, { level: 23, filmsDay: 4, photosDay: 14, filmsLeft: 2, photosLeft: 5 });
  assertEquals(parseArkSnapOffer({ ...ROW, media: { level: 3 } })!.media, undefined, "a broken media reads as none");
  const turn = { greeting: false, sent: false, requestId: REQ, povId: POV, clipId: CLIP };
  const plain = arkSnapPrompt(parseArkSnapOffer(ROW), turn);
  const left = arkSnapPrompt(offer, turn);
  assertEquals(left.lines, plain.lines, "with some left: the very same lines");
  assertEquals(left.allowed, plain.allowed);
  const noFilms = arkSnapPrompt(parseArkSnapOffer({ ...ROW, media: media(0, 5) }), turn);
  assertEquals(noFilms.allowed.clip, null);
  assertEquals(noFilms.allowed.request, REQ);
  assert(!noFilms.lines.join("\n").includes(CLIP));
  assertStringIncludes(noFilms.lines.join("\n"), "all the films you can today (4)");
  const none = arkSnapPrompt(parseArkSnapOffer({ ...ROW, media: media(0, 0) }), turn);
  assertEquals(none.allowed, { snap: ID, request: null, pov: null, clip: null, events: [] });
  const text = none.lines.join("\n");
  assert(!text.includes(REQ) && !text.includes(POV) && !text.includes(CLIP), "no new photo or film offered");
  assertStringIncludes(text, fence({ snap: ID }));
  assertStringIncludes(text, "all the new photos and films you can today (14 photos, 4 films)");
  // A hello with no fresh still and nothing left: no selfie is forced (no request to make).
  const hello = arkSnapPrompt(parseArkSnapOffer({ ...ROW, media: media(0, 0) }), { ...turn, greeting: true, selfie: true });
  assertEquals(hello.ensure, null);
  assertEquals(arkSnapPrompt(parseArkSnapOffer(ROW), { ...turn, greeting: true, selfie: true }).ensure, { kind: "request", id: REQ });
});
