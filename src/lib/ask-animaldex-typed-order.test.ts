import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {mayBeOrder} from "@/lib/ask-animaldex/animal-order-words";
import {vocabularyOf} from "@/lib/ask-animaldex/ark-orders/acts";
import {parseRawOrder} from "@/lib/ask-animaldex/ark-orders/parse";
import {callOrderReadPrompt} from "@/lib/ask-animaldex/call-order-read";
import type {AskTurnRead} from "@/lib/ask-animaldex/kind-verdict";
import {asksTypedOrder, readWithTypedOrder, saidInOneSentence, withTypedOrder} from "@/lib/ask-animaldex/typed-order-read";

// The apps' supabase/functions/_shared/typed-order-read.test.ts holds the whole of it; this is the web chat's own half.
const duck = vocabularyOf("mallard", {})!;
const REEDS = "Swim over to the reeds and hide there";
const read = (over: Partial<AskTurnRead> = {}): AskTurnRead => ({kind: "chat", needs: "n", depth: "full", open_to_action: true, sensitive: false, safety: false, app: false, verdict: null, ...over}) as AskTurnRead;
const found = (act: string, place?: string) => ({order: {act, tone: "neutral" as const, from: "read" as const, ...(place ? {place: place as "water"} : {})}});

test("an order read as a problem in somebody's life is an order, and nothing but that (a duck, 26 December)", () => {
    assert.ok(mayBeOrder(REEDS, {language: "English"}));
    const both = withTypedOrder(read({kind: "problem"}), found("hide", "water"), REEDS, true);
    assert.equal(both.from, "second");
    assert.deepEqual([both.read?.kind, both.read?.depth, both.read?.verdict], ["chat", "light", null]);
    const raw = parseRawOrder(both.read?.order, duck);
    assert.deepEqual([raw?.act, raw?.place], ["hide", "water"]);
});

test("talk stays talk, and what weighs on them is never made an order", () => {
    const talk = read(), weighs = read({kind: "problem", sensitive: true});
    assert.equal(withTypedOrder(talk, {order: null}, "what do you eat?", true).read, talk);
    assert.equal(withTypedOrder(weighs, found("hide"), "I want to hide from everyone", true).read, weighs);
    assert.ok(!asksTypedOrder("@GreatEgret") && asksTypedOrder("go hide"));
    assert.ok(saidInOneSentence("Can you go to sleep now?") && !saidInOneSentence("Go hide. What should I do about my boss?"));
});

test("nobody waits for the second answer once the first has an order", async () => {
    const never = new Promise<null>(() => undefined);
    assert.deepEqual((await readWithTypedOrder(Promise.resolve(read({order: {act: "hide"}})), never, "hide", true))?.order, {act: "hide"});
    assert.equal((await readWithTypedOrder(Promise.resolve(read()), never, "hello there", false, undefined, 20))?.order, undefined);
});

test("the route asks it beside the turn read and hands it to the order turn; a typed message is told apart from a call", () => {
    const route = readFileSync("src/app/api/ask/stream/route.ts", "utf8");
    for (const needed of ["readWithTypedOrder(", "readTypedOrder({", "{typedRead: typedOrderRead}", "!isCall && !chipAct && !skipsRead"]) assert.ok(route.includes(needed), needed);
    assert.ok(readFileSync("src/lib/ask-animaldex/ark-chat.ts", "utf8").includes("typedAlone?.order ?? fromWords?.order"));
    assert.ok(callOrderReadPrompt({vocabulary: duck, message: REEDS, typed: true}).startsWith("Someone is writing to their animal"));
});
