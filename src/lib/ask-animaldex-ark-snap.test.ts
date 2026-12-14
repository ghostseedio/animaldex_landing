import nodeAssert from "node:assert/strict";
import test from "node:test";
import {
  ARK_SNAP_FENCE,
  arkSnapAgo,
  arkSnapFilteredSource,
  arkSnapPromptLines,
  arkSnapSentInConversation,
  filterArkSnapFences,
  loadArkSnapOffer,
  parseArkSnapOffer,
} from "@/lib/ask-animaldex/ark-snap";

const assert = (value: unknown, message?: string) => nodeAssert.ok(value, message);
const assertEquals = (actual: unknown, expected: unknown, message?: string) => nodeAssert.deepStrictEqual(actual, expected, message);
const assertStringIncludes = (actual: string, expected: string) => nodeAssert.ok(actual.includes(expected), `${JSON.stringify(expected)} not in ${actual}`);

const ID = "b22daf4c-5f34-481f-b224-ec963150514b";
const OTHER = "2f3269da-e310-433a-b4c5-2b69138a37b5";
const ROW = {
  id: ID,
  taken_at: "2026-12-14T08:56:39Z",
  minutes: 40,
  state: { activity: "asleep", place_words: "in its burrow, the woodland on the wild island", near: ["Red Deer"], hour: 5.2, island: "wild" },
};
const fence = (id: string) => "```" + ARK_SNAP_FENCE + "\n" + JSON.stringify({ snap: id }) + "\n```";

test("parseArkSnapOffer: the RPC's shape, and nothing stale or malformed", () => {
  const offer = parseArkSnapOffer(ROW)!;
  assertEquals(offer.id, ID);
  assertEquals(offer.minutes, 40);
  assertEquals(offer.state.activity, "asleep");
  assertEquals(offer.state.near, ["Red Deer"]);
  assertEquals(parseArkSnapOffer(null), null);
  assertEquals(parseArkSnapOffer({ ...ROW, minutes: 181 }), null);
  assertEquals(parseArkSnapOffer({ ...ROW, id: "not-a-uuid" }), null);
  assertEquals(parseArkSnapOffer({ ...ROW, state: { activity: "Made Up!" } }), null);
});

test("loadArkSnapOffer: calls the offer RPC; an error offers nothing", async () => {
  const calls: Array<[string, Record<string, unknown>]> = [];
  const ok = await loadArkSnapOffer({
    rpc: (fn, args) => {
      calls.push([fn, args]);
      return Promise.resolve({ data: ROW, error: null });
    },
  }, { userId: "u", captureId: "c" });
  assertEquals(ok?.id, ID);
  assertEquals(calls[0][0], "ark_snap_offer_v1");
  assertEquals(calls[0][1], { p_user: "u", p_capture: "c", p_fresh_minutes: 180 });
  const failed = await loadArkSnapOffer({ rpc: () => Promise.resolve({ data: null, error: { message: "missing" } }) }, {
    userId: "u",
    captureId: "c",
  });
  assertEquals(failed, null);
});

test("arkSnapPromptLines: the real id and state, the rules, and nothing without an offer", () => {
  const offer = parseArkSnapOffer(ROW)!;
  assertEquals(arkSnapPromptLines(null, { greeting: false, sent: false }), []);
  const lines = arkSnapPromptLines(offer, { greeting: true, sent: false }).join("\n");
  assertStringIncludes(lines, fence(ID));
  assertStringIncludes(lines, '"you_were":"asleep"');
  assertStringIncludes(lines, "40 minutes ago");
  assertStringIncludes(lines, "at most once in a whole conversation");
  assertStringIncludes(lines, "and this is one");
  const sent = arkSnapPromptLines(offer, { greeting: false, sent: true }).join("\n");
  assert(!sent.includes(ID), "an already-sent conversation is never given the id again");
  assertStringIncludes(sent, "never send another");
});

test("arkSnapSentInConversation and arkSnapAgo", () => {
  assert(arkSnapSentInConversation([{ role: "assistant", content: `hi\n\n${fence(ID)}` }]));
  assert(!arkSnapSentInConversation([{ role: "user", content: fence(ID) }, { role: "assistant", content: "hello" }]));
  assertEquals(arkSnapAgo(1), "just now");
  assertEquals(arkSnapAgo(40), "40 minutes ago");
  assertEquals(arkSnapAgo(65), "about an hour ago");
  assertEquals(arkSnapAgo(150), "about 2.5 hours ago");
});

test("filterArkSnapFences: the offered id passes once; others, made-up ones and unclosed ones are taken out", () => {
  const reply = `Mm, still half asleep.\n\n${fence(ID)}\n\nWhat's up?`;
  assertEquals(filterArkSnapFences(reply, ID, true), reply);
  assertEquals(filterArkSnapFences(reply, null, true), "Mm, still half asleep.\n\n\nWhat's up?");
  assertEquals(filterArkSnapFences(reply, OTHER, true), "Mm, still half asleep.\n\n\nWhat's up?");
  const twice = `a\n${fence(ID)}\nb\n${fence(ID)}\nc`;
  assertEquals(filterArkSnapFences(twice, ID, true), `a\n${fence(ID)}\nb\nc`);
  assertEquals(filterArkSnapFences("a\n```animaldex-snap\n{\"snap\":\"x\"", ID, true), "a");
  // Other fences, and a snap opener inside one, pass untouched.
  const card = 'x\n```animaldex-card\n{"kind":"trial"}\n```\ny';
  assertEquals(filterArkSnapFences(card, null, true), card);
  const code = "x\n```\n```animaldex-snap\n```\ny";
  assertEquals(filterArkSnapFences(code, null, true), code);
});

test("filterArkSnapFences: streamed character by character, each answer extends the last", () => {
  for (
    const [reply, allowed] of [
      [`Hey, sorry.\n\n${fence(ID)}\n\nWhat's up?\n---FOLLOW---\nok`, ID],
      [`Hey.\n\n${fence(OTHER)}\nWhat's up?`, ID],
      ['Text `code` and ``` inline\n```animaldex-card\n{"a":1}\n```\nend', null],
      [`a\n\`\`\nb ${fence(ID)}`, ID],
    ] as Array<[string, string | null]>
  ) {
    let previous = "";
    for (let i = 1; i <= reply.length; i++) {
      const shown = filterArkSnapFences(reply.slice(0, i), allowed, false);
      assert(shown.startsWith(previous), `not monotonic at ${i}: ${JSON.stringify(previous)} → ${JSON.stringify(shown)}`);
      previous = shown;
    }
    const final = filterArkSnapFences(reply, allowed, true);
    assert(final.startsWith(previous));
  }
});

test("arkSnapFilteredSource: the stream a client gets", async () => {
  const reply = `Still half asleep, look.\n\n${fence(ID)}\n\nWhat's up?`;
  const source = (text: string) => async (emit: (delta: string) => void) => {
    for (let i = 0; i < text.length; i += 3) emit(text.slice(i, i + 3));
  };
  let got = "";
  await arkSnapFilteredSource(source(reply), ID)((delta) => (got += delta));
  assertEquals(got, reply);
  got = "";
  await arkSnapFilteredSource(source(reply), null)((delta) => (got += delta));
  assertEquals(got, "Still half asleep, look.\n\n\nWhat's up?");
  got = "";
  await arkSnapFilteredSource(source("Plain reply."), null)((delta) => (got += delta));
  assertEquals(got, "Plain reply.");
});
