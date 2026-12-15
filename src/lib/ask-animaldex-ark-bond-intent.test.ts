// Ported verbatim from the apps' supabase/functions/_shared/ark-bond-intent.test.ts (bond-chat lane; paths only).
import nodeAssert from "node:assert/strict";
import test from "node:test";
const assert = (value: unknown, message?: string) => nodeAssert.ok(value, message);
const assertEquals = (actual: unknown, expected: unknown, message?: string) => nodeAssert.deepStrictEqual(actual, expected, message);
import { BOND_FLAGS_OFF, decodeBondFlags } from "@/lib/ask-animaldex/ark-bond";
import {
  BOND_ENGINE_OFF,
  BOND_INTENT_KIND,
  BOND_INTENT_LABEL_LANGUAGES,
  BOND_INTENT_NAMES,
  BOND_INTENT_VISUAL,
  bondActingPromptLines,
  bondClientDrawsIntent,
  bondEligibleIntents,
  type BondIntentFacts,
  bondIntentChip,
  bondIntentLabel,
  bondIntentPromptLines,
  bondOfferedIntents,
  decodeBondEngineSwitches,
  extractIntentLine,
  isIntentLine,
  loadBondEngineSwitches,
  resetBondEngineCache,
} from "@/lib/ask-animaldex/ark-bond-intent";
import { POISON } from "./ask-animaldex-ark-bond.test";

const INTENTS_ON = decodeBondFlags({ bond_chat_intents: true });
const ENGINE_ALL = decodeBondEngineSwitches([
  { key: "bond_intents", value: true },
  { key: "bond_hunt_intent", value: true },
  { key: "bond_self_intents", value: true },
  { key: "bond_courtship", value: true },
  { key: "bond_groups", value: true },
  { key: "player_hunting", value: true },
  { key: "player_mating", value: true },
]);

function facts(over: Partial<BondIntentFacts> = {}, state: Partial<NonNullable<BondIntentFacts["state"]>> = {}): BondIntentFacts {
  return {
    status: "alive",
    age: { stage: "adult" },
    state: { hunger: "fed", season: "active", huntersHere: [], huntingHasStarted: false, ...state },
    bond: { traits: { predator: null, breedsInPairs: null, sociality: null } },
    ...over,
  };
}

test("engine switches: only true is on; one cached read; all off on error", async () => {
  assertEquals(decodeBondEngineSwitches(null), BOND_ENGINE_OFF);
  assertEquals(decodeBondEngineSwitches([{ key: "bond_groups", value: "true" }, { key: "bond_courtship", value: 1 }]).bond_groups, true);
  assertEquals(decodeBondEngineSwitches([{ key: "bond_courtship", value: 1 }]).bond_courtship, false);
  resetBondEngineCache();
  let reads = 0;
  const admin = {
    from: (_t: string) => ({
      select: (_c: string) => ({ in: (_k: string, _v: readonly string[]) => { reads++; return Promise.resolve({ data: [{ key: "bond_self_intents", value: true }], error: null }); } }),
    }),
  };
  assert((await loadBondEngineSwitches(admin, 0)).bond_self_intents);
  await loadBondEngineSwitches(admin, 10_000);
  assertEquals(reads, 1);
  resetBondEngineCache();
  const broken = { from: () => { throw new Error("down"); } } as unknown as Parameters<typeof loadBondEngineSwitches>[0];
  assertEquals(await loadBondEngineSwitches(broken, 0), BOND_ENGINE_OFF);
  resetBondEngineCache();
});

test("eligibility: nothing unless bond_chat_intents is on and the animal is alive", () => {
  assertEquals(bondEligibleIntents(facts(), BOND_FLAGS_OFF, ENGINE_ALL), []);
  assertEquals(bondEligibleIntents(null, INTENTS_ON, ENGINE_ALL), []);
  assertEquals(bondEligibleIntents(facts({ status: "recovering" }), INTENTS_ON, ENGINE_ALL), []);
  assertEquals(bondEligibleIntents(facts({ status: "gone" }), INTENTS_ON, ENGINE_ALL), []);
  assertEquals(bondEligibleIntents(facts(), INTENTS_ON, BOND_ENGINE_OFF), [], "engine switches off: nothing the engine would refuse");
});

test("eligibility: the CONTRACT table, gate by gate", () => {
  assertEquals(bondEligibleIntents(facts(), INTENTS_ON, ENGINE_ALL), ["rest", "hide", "go_to_water"]);
  // flee only with hunters here and hunting started.
  assertEquals(bondEligibleIntents(facts({}, { huntersHere: [["Lion", 2]], huntingHasStarted: true }), INTENTS_ON, ENGINE_ALL), ["rest", "hide", "flee", "go_to_water"]);
  assertEquals(bondEligibleIntents(facts({}, { huntersHere: [["Lion", 2]], huntingHasStarted: false }), INTENTS_ON, ENGINE_ALL), ["rest", "hide", "go_to_water"]);
  // hunt: predator, hungry, player_hunting AND bond_hunt_intent.
  const predator = facts({ bond: { traits: { predator: true, breedsInPairs: null, sociality: null } } }, { hunger: "hungry" });
  assertEquals(bondEligibleIntents(predator, INTENTS_ON, ENGINE_ALL), ["rest", "hide", "go_to_water"], "bond_hunt_intent off keeps hunt off");
  const huntOn = decodeBondFlags({ bond_chat_intents: true, bond_hunt_intent: true });
  assertEquals(bondEligibleIntents(predator, huntOn, ENGINE_ALL), ["rest", "hide", "hunt", "go_to_water"]);
  assertEquals(bondEligibleIntents(predator, huntOn, { ...ENGINE_ALL, player_hunting: false }), ["rest", "hide", "go_to_water"]);
  assertEquals(bondEligibleIntents(facts({ bond: predator.bond }, { hunger: "fed" }), huntOn, ENGINE_ALL), ["rest", "hide", "go_to_water"], "not hungry");
  // seek_mate and not_now_mate: adults of a breeding kind; seek_mate needs player_mating and the season.
  const pairs = facts({ bond: { traits: { predator: false, breedsInPairs: true, sociality: null } } });
  assertEquals(bondEligibleIntents(pairs, INTENTS_ON, ENGINE_ALL), ["rest", "hide", "seek_mate", "go_to_water", "not_now_mate"]);
  assertEquals(bondEligibleIntents(pairs, INTENTS_ON, { ...ENGINE_ALL, player_mating: false }), ["rest", "hide", "go_to_water", "not_now_mate"]);
  assertEquals(bondEligibleIntents({ ...pairs, age: { stage: "young" } }, INTENTS_ON, ENGINE_ALL), ["rest", "hide", "go_to_water"]);
  assertEquals(bondEligibleIntents(facts({ bond: pairs.bond }, { season: "dormant" }), INTENTS_ON, ENGINE_ALL), ["rest", "hide", "go_to_water", "not_now_mate"]);
  // Groups: sociality group only.
  const herd = facts({ bond: { traits: { predator: false, breedsInPairs: null, sociality: "group" } } });
  assertEquals(bondEligibleIntents(herd, INTENTS_ON, ENGINE_ALL), ["rest", "hide", "join_group", "go_to_water", "stay_apart", "welcome"]);
  assertEquals(bondEligibleIntents(herd, INTENTS_ON, { ...ENGINE_ALL, bond_groups: false }), ["rest", "hide", "go_to_water"]);
  // Without the traits (bond-db amendment 2 not shipped), only the self intents.
  assertEquals(bondEligibleIntents(facts({ bond: undefined }), INTENTS_ON, ENGINE_ALL), ["rest", "hide", "go_to_water"]);
  // Kinds: one action plus one stance a day is the RPC's; the table is right here.
  assertEquals(BOND_INTENT_NAMES.filter((n) => BOND_INTENT_KIND[n] === "stance"), ["not_now_mate", "stay_apart", "welcome"]);
});

test("prompt line: only the eligible intents, in the user turn; none means no line", () => {
  assertEquals(bondIntentPromptLines([]), []);
  const [line] = bondIntentPromptLines(["rest", "hide"]);
  assert(line.startsWith("ark_wishes — "));
  assert(line.includes('"intent":"rest"') && line.includes('"intent":"hide"'));
  assertEquals(line.includes("flee"), false);
  assert(line.includes("INTENT: <one intent from the list>"));
  assert(line.includes("never make it about them being away"));
});

test("extract: stripped wherever it landed; only an eligible name makes a chip", () => {
  const reply = "I'll curl up by the den today.\n§§FOLLOW_UPS§§\nWhere is your den?\nINTENT: rest";
  const got = extractIntentLine(reply, ["rest", "hide"]);
  assertEquals(got.intent, "rest");
  assertEquals(got.raw, "I'll curl up by the den today.\n§§FOLLOW_UPS§§\nWhere is your den?");
  // Not offered: stripped, no chip.
  const hunt = extractIntentLine("Sure.\nINTENT: hunt", ["rest"]);
  assertEquals(hunt, { raw: "Sure.", intent: null });
  // Bullets, case and a trailing full stop.
  assertEquals(extractIntentLine("ok\n- intent: Hide.", ["hide"]).intent, "hide");
  // Two lines: both stripped, the first valid wins.
  assertEquals(extractIntentLine("a\nINTENT: flee\nINTENT: rest", ["rest"]), { raw: "a", intent: "rest" });
  // No line: the text is untouched (byte for byte).
  const plain = "No wishes here. INTENT: rest is mid-sentence.";
  assertEquals(extractIntentLine(plain, ["rest"]), { raw: plain, intent: null });
  assert(isIntentLine("  INTENT: rest"));
  assertEquals(isIntentLine("I intend to rest"), false);
});

test("chip: the CONTRACT shape, a localised label with English fallback, nothing else", () => {
  const chip = bondIntentChip({ captureId: "c0ffee00-0000-4000-8000-000000000001", intent: "rest", languageName: "Spanish", newId: () => "r-1" });
  assertEquals(chip, { capture_id: "c0ffee00-0000-4000-8000-000000000001", intent: "rest", label: "¿Descansar junto a la guarida hoy?", request_id: "r-1" });
  assertEquals(bondIntentLabel("rest", null), "Rest by the den today?");
  assertEquals(bondIntentLabel("rest", "Klingon"), "Rest by the den today?");
  assertEquals(bondIntentLabel("welcome", "Chinese (Simplified)"), "今天欢迎新来的伙伴？");
  for (const language of BOND_INTENT_LABEL_LANGUAGES) {
    for (const intent of BOND_INTENT_NAMES) assert(bondIntentLabel(intent, language).length > 3, `${language}/${intent}`);
  }
  // A fresh uuid by default.
  assert(/^[0-9a-f-]{36}$/.test(bondIntentChip({ captureId: "c", intent: "hide", languageName: null }).request_id));
  // Anonymity: the chip carries only the reader's own capture, the intent, a fixed label and a fresh id.
  const text = JSON.stringify(chip);
  for (const bad of Object.values(POISON)) assertEquals(text.includes(bad), false, bad);
  assertEquals(Object.keys(chip).sort(), ["capture_id", "intent", "label", "request_id"]);
});

test("eligibility: the put RPC's switches (bond_intents; engine bond_hunt_intent); go_to_water and build_nest", () => {
  const all = { ...ENGINE_ALL };
  // No master engine switch: the put RPC would answer off, so nothing is offered.
  assertEquals(bondEligibleIntents(facts(), INTENTS_ON, { ...all, bond_intents: false }), []);
  const hungry = facts({ bond: { traits: { predator: true, breedsInPairs: null, sociality: null } } }, { hunger: "hungry" });
  const huntFlags = decodeBondFlags({ bond_chat_intents: true, bond_hunt_intent: true });
  assert(bondEligibleIntents(hungry, huntFlags, all).includes("hunt"));
  assert(!bondEligibleIntents(hungry, huntFlags, { ...all, bond_hunt_intent: false }).includes("hunt"));
  // go_to_water: any living animal while bond_self_intents is on.
  assert(bondEligibleIntents(facts(), INTENTS_ON, all).includes("go_to_water"));
  assert(!bondEligibleIntents(facts(), INTENTS_ON, { ...all, bond_self_intents: false }).includes("go_to_water"));
  // build_nest: a kind that nests, and only with ark_intent_autopilot on.
  const nester = facts({ bond: { traits: { predator: null, breedsInPairs: null, sociality: null, nests: true } } });
  assert(!bondEligibleIntents(nester, INTENTS_ON, all).includes("build_nest"));
  const autoFlags = decodeBondFlags({ bond_chat_intents: true, ark_intent_autopilot: true });
  assert(bondEligibleIntents(nester, autoFlags, all).includes("build_nest"));
  assert(!bondEligibleIntents(facts(), autoFlags, all).includes("build_nest"));
  assertEquals(BOND_INTENT_KIND.go_to_water, "action");
  assertEquals(BOND_INTENT_KIND.build_nest, "action");
  for (const lang of BOND_INTENT_LABEL_LANGUAGES) {
    assert(bondIntentLabel("go_to_water", lang).length > 0 && bondIntentLabel("build_nest", lang).length > 0, lang);
  }
});

test("ark_intent_autopilot alone turns nothing on in the chat (no guard)", async () => {
  const { bondAnyOn, bondGuardOn } = await import("@/lib/ask-animaldex/ark-bond");
  const only = decodeBondFlags({ ark_intent_autopilot: true });
  assertEquals(bondAnyOn(only), false);
  assertEquals(bondGuardOn(only), false);
});

test("supported_visuals gate: a client that does not list intent is never offered a wish or a button line", () => {
  const wolf = facts({ bond: { traits: { predator: true, breedsInPairs: true, sociality: "group", nests: true } } });
  const all = bondEligibleIntents(wolf, INTENTS_ON, ENGINE_ALL);
  assert(all.length > 0, "the animal is eligible for something with every switch on");
  assertEquals(BOND_INTENT_VISUAL, "intent");
  assertEquals(bondOfferedIntents(wolf, INTENTS_ON, ENGINE_ALL, ["rich", "next", "intent"]), all);
  assert(bondClientDrawsIntent(["intent"]));
  for (const visuals of [undefined, null, [], ["rich", "next", "snap"], ["Intent"], ["intents"], "intent", { intent: true }, [7, null]]) {
    assertEquals(bondClientDrawsIntent(visuals), false, JSON.stringify(visuals));
    const offered = bondOfferedIntents(wolf, INTENTS_ON, ENGINE_ALL, visuals);
    assertEquals(offered, []);
    assertEquals(bondIntentPromptLines(offered), []);
  }
  assertEquals(bondOfferedIntents(wolf, BOND_FLAGS_OFF, ENGINE_ALL, ["intent"]), []);
  assertEquals(bondOfferedIntents(wolf, INTENTS_ON, BOND_ENGINE_OFF, ["intent"]), []);
});

test("acting lines: never narrate an action as done; offer the nearest listed wish, or none", () => {
  const withWishes = bondActingPromptLines(["rest", "hide"]);
  assertEquals(withWishes.length, 1);
  const [line] = withWishes;
  assert(line.startsWith("ark_no_acting — "));
  // It must say what it cannot do and what it must never write.
  assert(line.includes("cannot be made to do anything on the Ark from this chat"));
  assert(line.includes("no stage directions in asterisks or italics"));
  assert(line.includes('no "Running." or "Done."'));
  // The nearest listed wish is offered through its INTENT line; none close, none.
  assert(line.includes("ark_wishes"));
  assert(line.includes("close to what they asked"));
  assert(line.includes("INTENT line"));
  assert(line.includes("If none is close, no INTENT line."));
  // It names no fixed reply: the words are the model's own.
  assert(line.includes("in your own words"));
  // A build that draws no chip (nothing offered): nothing is promised or offered.
  const none = bondActingPromptLines([]);
  assertEquals(none.length, 1);
  assert(none[0].startsWith("ark_no_acting — "));
  assert(none[0].includes("offer nothing of that kind and promise nothing"));
  assertEquals(none[0].includes("INTENT:"), false);
  // It never lists the wishes itself: they are ark_wishes' data, not this line's.
  for (const name of ["flee", "hunt", "seek_mate"]) assertEquals(line.includes(name), false, name);
});
