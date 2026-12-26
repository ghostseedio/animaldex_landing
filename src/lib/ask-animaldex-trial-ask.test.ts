import assert from "node:assert/strict";
import test from "node:test";
import {preParseOrder} from "@/lib/ask-animaldex/animal-order-words";
import {vocabularyOf} from "@/lib/ask-animaldex/ark-orders/acts";
import {parseRawOrder} from "@/lib/ask-animaldex/ark-orders/parse";
import {callOrderReadPrompt} from "@/lib/ask-animaldex/call-order-read";
import type {AskTurnRead} from "@/lib/ask-animaldex/kind-verdict";
import {isTrialButton, namesTrial, TRIAL_BUTTON_SENTENCES, trialNotOrder} from "@/lib/ask-animaldex/trial-ask";
import {trialWord} from "@/lib/ask-animaldex/trial-words";
import {withTypedOrder} from "@/lib/ask-animaldex/typed-order-read";

// The apps' supabase/functions/_shared/trial-ask.test.ts (which also holds the sentences to the migration that wrote them).
const EN = "Let's do a Trial together, so you're safer on the Ark.";
const read = (over: Partial<AskTurnRead> = {}): AskTurnRead => ({kind: "advice", needs: "n", depth: "full", open_to_action: true, sensitive: false, safety: false, app: false, verdict: null, ...over}) as AskTurnRead;

test("the button is never an order, whatever act a read made of it; written with a curly apostrophe or without the full stop too", () => {
  for (const [language, sentence] of Object.entries(TRIAL_BUTTON_SENTENCES)) {
    assert(isTrialButton(sentence) && namesTrial(sentence), language);
    for (const act of ["other", "come", "sleep", "follow", undefined]) assert(trialNotOrder(sentence, act), language);
  }
  assert(isTrialButton("Let’s do a Trial together, so you’re safer on the Ark"));
  // In Indonesian its first words parse as "come to me".
  assert.deepEqual(preParseOrder(TRIAL_BUTTON_SENTENCES.id, { language: "Indonesian" })?.order.act, "come");
});

test("a message that names a Trial is no order when no act of the animal's own was found; one of its own stays", () => {
  for (const said of ["Do a Trial with me", "give me your trial", "Mach eine Prüfung mit mir", "Faisons une épreuve", "试炼吧", "Vamos fazer uma prova"]) {
    assert(trialNotOrder(said, "other"), said);
  }
  assert(!trialNotOrder("Prueba la hierba", "eat"));
  assert(!trialNotOrder("Do a backflip", "other"));
  for (const said of ["Don't trialise it", "improbable jump", "hide in the reeds", "approve of it"]) assert(!namesTrial(said), said);
  // The word the animal itself uses for a Trial is known too.
  for (const language of ["German", "French", "Spanish", "Indonesian", "Japanese", "Arabic", "Polish", "Swedish", "Finnish", "Malay", "Hindi", "Chinese (Traditional)"]) {
    assert(namesTrial(trialWord(language)!), language);
  }
});

test("the sea star of 26 December: both reads called it an order, the turn stays what it was read as", () => {
  const act = { act: "other", verb: "do a Trial together", tone: "kind" };
  const vocabulary = vocabularyOf("mallard", {})!;
  const both = withTypedOrder(read({ order: act }), { order: parseRawOrder(act, vocabulary)! }, EN, true);
  assert.deepEqual([both.from, both.read?.kind, both.read?.depth, both.read?.open_to_action, "order" in both.read!], ["none", "advice", "full", true, false]);
  assert.deepEqual(withTypedOrder(null, { order: parseRawOrder(act, vocabulary)! }, EN, true), { read: null, from: "none" });
  assert(callOrderReadPrompt({ vocabulary, message: EN, typed: true }).includes("never an order"));
});
