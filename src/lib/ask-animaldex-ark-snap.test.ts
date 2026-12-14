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
  assertEquals(calls[1], ["ark_snap_request_for_v1", { p_user: "u", p_capture: "c", p_request: REQ, p_source: "fence" }]);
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
  assertEquals(arkSnapPrompt(null, { greeting: false, sent: false, requestId: REQ }), { lines: [], allowed: { snap: null, request: null } });
  // A 40-minute-old still: send it, or take a new one when asked.
  const old = arkSnapPrompt(parseArkSnapOffer(ROW), { greeting: true, sent: false, requestId: REQ });
  const text = old.lines.join("\n");
  assertStringIncludes(text, fence({ snap: ID }));
  assertStringIncludes(text, fence({ request: REQ }));
  assertStringIncludes(text, '"you_were":"asleep"');
  assertStringIncludes(text, "40 minutes ago");
  assertStringIncludes(text, "in any words or language: send one, always");
  assertStringIncludes(text, "and this is one");
  assertEquals(old.allowed, both);
  // A 5-minute-old still: no request offered.
  const recent = arkSnapPrompt(parseArkSnapOffer({ on: true, snap: { ...SNAP, minutes: 5 } }), { greeting: false, sent: false, requestId: REQ });
  assertEquals(recent.allowed, { snap: ID, request: null });
  assert(!recent.lines.join("\n").includes(REQ));
  // No still at all: only the request, never unasked.
  const none = arkSnapPrompt({ on: true, snap: null }, { greeting: false, sent: true, requestId: REQ });
  assertEquals(none.allowed, { snap: null, request: REQ });
  assertStringIncludes(none.lines.join("\n"), "There is no recent photo of you");
  assertStringIncludes(none.lines.join("\n"), "do not offer another unless they ask");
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
  assertEquals(filterArkSnapFences(asked, both, true, (f) => seen.push(`${f.kind}:${f.id}`)), asked);
  assertEquals(seen, [`request:${REQ}`]);
  assertEquals(filterArkSnapFences(asked, { snap: ID, request: null }, true), "Hang on, taking one now!");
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
      [`Taking one!\n${fence({ request: REQ })}\nOne sec.`, both],
      [`Hey.\n\n${fence({ snap: OTHER })}\nWhat's up?`, both],
      ['Text `code` and ``` inline\n```animaldex-card\n{"a":1}\n```\nend', null],
    ] as Array<[string, typeof both | null]>
  ) {
    let previous = "";
    for (let i = 1; i <= reply.length; i++) {
      const shown = filterArkSnapFences(reply.slice(0, i), allowed, false);
      assert(shown.startsWith(previous), `not monotonic at ${i}: ${JSON.stringify(previous)} → ${JSON.stringify(shown)}`);
      previous = shown;
    }
    assert(filterArkSnapFences(reply, allowed, true).startsWith(previous));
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
  await arkSnapFilteredSource(source(asked), both, (id) => requests.push(id))((delta) => (got += delta));
  assertEquals(got, asked);
  assertEquals(requests, [REQ]);
});
