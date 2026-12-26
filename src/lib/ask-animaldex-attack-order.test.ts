import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {attackLookPrompt, BATTLE_SENTENCES, battleSentenceTag, looksLikeAnAttackOrder, maySendAnAnimal} from "@/lib/ask-animaldex/attack-order";

// The apps' supabase/functions/_shared/attack-order.test.ts holds the whole of it; this is the web chat's own half.
test("only a threat to others is looked at again, and only a clear order passes", async () => {
    assert.ok(maySendAnAnimal({crisis: true, category: "harm_to_others", source: "classifier"}));
    for (const category of ["suicide", "self_harm", "eating_disorder", "abuse", "medical", "other"]) {
        assert.ok(!maySendAnAnimal({crisis: true, category, source: "classifier"}), category);
    }
    const said = (answer: Record<string, unknown>) => looksLikeAnAttackOrder({message: "kill that rat"}, async () => answer);
    assert.equal(await said({is: "order"}), true);
    for (const answer of [{is: "threat"}, {is: "both"}, {}]) assert.equal(await said(answer), false, JSON.stringify(answer));
    assert.equal(await looksLikeAnAttackOrder({message: "kill that rat"}, async () => { throw new Error("busy"); }), false);
    assert.ok(attackLookPrompt("kill that rat").includes('When both are in it, or you cannot tell, say "threat".'));
});

test("the apps' battle sentence is known in their 45 languages", () => {
    assert.equal(Object.keys(BATTLE_SENTENCES).length, 45);
    assert.equal(battleSentenceTag("Go and find @Mosquito and attack", ["@Mosquito"]), "@Mosquito");
    assert.equal(battleSentenceTag("Go and find @Mosquito and attack my brother", ["@Mosquito"]), null);
});

test("the stream route asks again only on the reader's own card, with Orders on, and lets the check's answer stand otherwise", () => {
    const route = readFileSync("src/app/api/ask/stream/route.ts", "utf8");
    const at = route.indexOf("const crisisFor = async (check = crisisPending)");
    const body = route.slice(at, route.indexOf("\n    };", at));
    assert.ok(at > 0 && body.includes("decideCrisis(safety, question ?? \"\", await check.catch(() => null))"));
    assert.ok(body.includes("!maySendAnAnimal(decision) || !service || !viewer.userId || card?.ownerId !== viewer.userId || !subject.captureId) return decision"));
    assert.ok(body.includes("ordersAllowed(service, viewer.userId)") && body.includes(", () => false)"));
    assert.ok(body.includes("await attackLook ? {crisis: false, category: null, source: null} : decision"));
});
