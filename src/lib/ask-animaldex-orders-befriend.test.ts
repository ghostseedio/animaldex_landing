// Web port of AnimalDex supabase/functions/_shared/animal-order-befriend.test.ts (node:test; written by scripts/port-orders-tests-from-app.py: assert calls and import specifiers only).
// Befriending in the chat (lane F-BEFRIEND): the pre-parser's lexicon (read only while the chat offers `befriend`), the kind's
// vocabulary, and the gate that says whether it is offered. Everything is byte-identical with it off.
//   deno test -A --no-lock supabase/functions/_shared/animal-order-befriend.test.ts
import assert from "node:assert/strict";
import test from "node:test";
import { preParseOrder } from "@/lib/ask-animaldex/animal-order-words";
import { lexicons } from "@/lib/ask-animaldex/animal-order-lexicon";
import { vocabularyOf } from "@/lib/ask-animaldex/ark-orders/acts";
import { type BefriendAdmin, befriendOffered, engineBefriendOn, resetBefriendCache } from "@/lib/ask-animaldex/ark-orders/befriend";
import { isKindName } from "@/lib/ask-animaldex/ark-orders/resolve";

const kind = (name: string) => isKindName(name);
const read = (m: string, o: { befriend?: boolean; language?: string } = {}) => preParseOrder(m, { knownKind: kind, language: o.language, ...(o.befriend === undefined ? {} : { befriend: o.befriend }) });

test("English: 'go say hello to the crow' is `approach` until befriend is offered, then `befriend` (kind tone, never confident), with the kind", () => {
  for (const m of ["go say hello to the crow", "go say hi to the crow", "go greet the crow"]) {
    const off = read(m);
    assert.deepEqual(off!.order.act, "approach", m);
    assert.deepEqual(off!.order.target, "crow");
    assert.deepEqual(read(m, { befriend: false }), off, "false is the default");
    const on = read(m, { befriend: true });
    assert.deepEqual([on!.order.act, on!.order.target, on!.order.tone, on!.confident], ["befriend", "crow", "kind", false], m);
  }
  for (const m of ["make friends with the crow", "befriend the crow", "become friends with the crow", "be friends with the crow", "say hello to the crow",
    "go make friends with a crow", "introduce yourself to the crow", "please go befriend the otter", "greet the otter", "get to know the otter", "hang out with the otter"]) {
    const on = read(m, { befriend: true });
    assert.deepEqual(on?.order.act, "befriend", m);
    assert.ok(on!.order.target === "crow" || on!.order.target === "otter", `${m}: ${on!.order.target}`);
    assert.notDeepEqual(read(m)?.order.act, "befriend", `${m}: off never reads it`);
  }
});

test("befriend needs a kind to go to: a person, a pronoun or nothing is not an order to the animal; other acts are untouched", () => {
  for (const m of ["make friends with me", "befriend me", "say hello to me", "be friends with us", "make friends", "go make friends with everyone"]) {
    assert.deepEqual(read(m, { befriend: true })?.order.act === "befriend", false, m);
  }
  // the greetings that are `welcome` stay welcome
  assert.deepEqual(read("say hello to the others", { befriend: true })?.order.act, "welcome");
  assert.deepEqual(read("greet the newcomer", { befriend: true })?.order.act, "welcome");
  // the other acts, with befriend on: the same parse as off, whole
  const corpus = [
    "spin 10 times", "jump", "go to the river", "come here", "run away", "rest", "go to sleep", "watch out there's a lion", "careful of the polar bear",
    "fight that bear", "go meet the crow", "go visit the otter", "sniff the fox", "follow the herd", "join your herd", "stay apart", "find a mate",
    "go to the snowy biome", "hide behind the rocks", "play", "eat something", "drink water", "make a nest", "stay", "explore", "wander off", "call 3 times",
    "can you swim?", "what's your name", "tell the herd there's a lion", "go hunting", "dance for me", "please roll over twice",
  ];
  for (const m of corpus) assert.deepEqual(read(m, { befriend: true }), read(m), m);
  // a warning that names a danger is still a warning
  assert.deepEqual(read("make friends with the lion, careful it's dangerous", { befriend: true })?.order.act, "befriend");
});

test("the locales: a greeting `approach` also holds, and 'make friends with', are `befriend` when offered (target after the verb); off: unchanged", () => {
  const cases: Array<{ language: string; m: string; off?: string | null; target: string }> = [
    { language: "Spanish", m: "hazte amigo del cuervo", off: null, target: "cuervo" },
    { language: "Spanish", m: "ve a saludar al cuervo", off: "approach", target: "cuervo" },
    { language: "French", m: "fais toi ami avec le corbeau", off: null, target: "corbeau" },
    { language: "French", m: "va saluer le corbeau", off: "approach", target: "corbeau" },
    { language: "German", m: "freunde dich mit dem Raben an", off: null, target: "raben" },
    { language: "German", m: "sag hallo zu dem Raben", off: "approach", target: "raben" },
    { language: "Portuguese", m: "faz amizade com o corvo", off: "approach", target: "corvo" },
    { language: "Portuguese", m: "vai dizer oi para o corvo", off: "approach", target: "corvo" },
    { language: "Italian", m: "fai amicizia con il corvo", off: "approach", target: "corvo" },
    { language: "Italian", m: "vai a salutare il corvo", off: "approach", target: "corvo" },
    { language: "Indonesian", m: "berteman dengan gagak itu", off: null, target: "gagak" },
    { language: "Dutch", m: "maak vrienden met de kraai", off: "call", target: "kraai" },
    { language: "Dutch", m: "zeg hallo tegen de kraai", off: "approach", target: "kraai" },
    { language: "Russian", m: "подружись с вороной", off: null, target: "вороной" },
    { language: "Turkish", m: "selamla kargayı", off: "approach", target: "kargayı" },
    { language: "Korean", m: "가서 인사해 까마귀한테", off: "approach", target: "까마귀한테" },
    { language: "Chinese (Simplified)", m: "去问候那只乌鸦", off: "approach", target: "乌鸦" },
    { language: "Chinese (Traditional)", m: "去問候那隻烏鴉", off: "approach", target: "烏鴉" },
  ];
  // (Japanese puts the kind before the verb, which the pre-parser does not read for any targeted act: the turn read does.)
  for (const m of ["カラスに挨拶しに行って", "友達になって"]) {
    assert.deepEqual(preParseOrder(m, { language: "Japanese", befriend: true }), preParseOrder(m, { language: "Japanese" }));
  }
  for (const c of cases) {
    const off = preParseOrder(c.m, { language: c.language });
    assert.deepEqual(off?.order.act ?? null, c.off ?? null, `${c.language} off: ${c.m}`);
    const on = preParseOrder(c.m, { language: c.language, befriend: true });
    assert.deepEqual(on?.order.act, "befriend", `${c.language} on: ${c.m}`);
    assert.deepEqual(on!.order.target, c.target, `${c.language} target: ${c.m}`);
    assert.deepEqual(on!.order.tone, "kind");
    assert.deepEqual(on!.confident, false);
  }
});

test("every lexicon carries befriend phrases, none is empty, none steals another act's own words (the sanity of the data)", () => {
  for (const lexicon of lexicons()) {
    const list = lexicon.befriend ?? [];
    assert.ok(list.length >= 4, `${lexicon.code}: ${list.length} phrases`);
    assert.ok(list.every((p) => typeof p === "string" && p.trim().length > 0), lexicon.code);
    assert.deepEqual(new Set(list).size, list.length, `${lexicon.code}: no duplicates`);
    // with befriend off the lexicon's own `acts` are what they were: the field is separate and never read
    assert.ok(!("befriend" in lexicon.acts), lexicon.code);
  }
});

test("vocabulary: the kind's act list is unchanged off; on, `befriend (make friends with a kind)` joins it", () => {
  for (const slug of ["plains-zebra", "cheetah", "sea-otter", "bornean-orangutan", "american-crow", "goldfish"]) {
    const base = vocabularyOf(slug)!;
    assert.deepEqual(vocabularyOf(slug, { befriend: false })!.line, base.line);
    assert.ok(!base.ids.includes("befriend") && !base.line.includes("befriend"), slug);
    const on = vocabularyOf(slug, { befriend: true })!;
    assert.ok(on.ids.includes("befriend"), slug);
    assert.ok(on.line.includes("befriend (make friends with a kind)"), slug);
    assert.deepEqual(on.ids.filter((id) => id !== "befriend"), base.ids.slice(0, on.ids.length - 1));
  }
});

// ---------------------------------------------------------------------------------------------------------------------------

function fakeAdmin(opts: { flag?: unknown; flagError?: boolean; config?: unknown; configError?: boolean; throws?: boolean }) {
  const calls: string[] = [];
  const admin = {
    rpc: (fn: string, args: Record<string, unknown>) => {
      calls.push(`${fn}:${args.p_key}`);
      if (opts.throws) throw new Error("down");
      return Promise.resolve({ data: opts.flag ?? false, error: opts.flagError ? { message: "x" } : null });
    },
    from: (table: string) => {
      calls.push(`from:${table}`);
      return { select: () => ({ in: () => Promise.resolve({ data: opts.config ?? [], error: opts.configError ? { message: "x" } : null }) }) };
    },
  };
  return { admin: admin as unknown as BefriendAdmin, calls };
}
const ON = [{ key: "ties", value: true }, { key: "befriend", value: true }];

test("the gate: the app flag AND ties AND befriend, each a JSON true; any failure is no; read once a minute", async () => {
  resetBefriendCache();
  const t0 = 1_000_000;
  const yes = fakeAdmin({ flag: true, config: ON });
  assert.deepEqual(await befriendOffered(yes.admin, t0), true);
  assert.deepEqual(yes.calls, ["app_feature_enabled:ark_befriend", "from:voyage_config"]);
  assert.deepEqual(await befriendOffered(yes.admin, t0 + 59_000), true);
  assert.deepEqual(yes.calls.length, 2, "cached for a minute");
  // a minute later it asks again
  const later = fakeAdmin({ flag: false, config: ON });
  assert.deepEqual(await befriendOffered(later.admin, t0 + 61_000), false);
  assert.deepEqual(later.calls, ["app_feature_enabled:ark_befriend"], "the flag off: the config is not even read");
  for (const [i, o] of [
    { flag: true, config: [{ key: "ties", value: true }] },
    { flag: true, config: [{ key: "befriend", value: true }] },
    { flag: true, config: [{ key: "ties", value: "false" }, { key: "befriend", value: true }] },
    { flag: true, config: [] },
    { flag: true, config: ON, configError: true },
    { flag: true, config: ON, flagError: true },
    { flag: "true", config: ON },
    { flag: true, config: ON, throws: true },
    { flag: true, config: "junk" },
  ].entries()) {
    resetBefriendCache();
    assert.deepEqual(await befriendOffered(fakeAdmin(o).admin, t0 + 200_000 + i), false, JSON.stringify(o));
  }
  resetBefriendCache();
  assert.deepEqual(await befriendOffered(fakeAdmin({ flag: true, config: [{ key: "ties", value: "true" }, { key: "befriend", value: "true" }] }).admin), true, "'true' text counts, as the engine reads it");
  assert.deepEqual(engineBefriendOn(null), false);
  assert.deepEqual(engineBefriendOn([null, 3, { key: 1 }]), false);
});
