// Survival world, the talk path (the app's `ark-survival-talk.test.ts` checks the module; here: the web's copy and its read).
import assert from "node:assert/strict";
import {test} from "node:test";

import {parsePlanChange, planReadLines} from "@/lib/ask-animaldex/ark-orders/survival-talk";
import {askOrderPromptLines, parseAskTurnRead} from "@/lib/ask-animaldex/kind-verdict";

test("off: the order question is what it was; on: it may answer a plan", () => {
    const order = {acts: "rest, stay", places: ["home"]};
    assert.ok(!askOrderPromptLines(order).join("\n").includes('"plan"'));
    const lines = planReadLines({animalId: "a", place: "home", pet: true, near: [], friends: [], plan: null});
    assert.ok(askOrderPromptLines({...order, extra: lines}).join("\n").includes('"plan"'));
});

test("the read keeps the plan only when orders were asked, and it parses", () => {
    const raw = {kind: "chat", safety: false, plan: {add: [{do: "hide"}], home: "home"}};
    assert.deepEqual(parseAskTurnRead(raw, [], {order: true}).plan, raw.plan);
    assert.equal(parseAskTurnRead(raw, []).plan, undefined);
    assert.equal(parsePlanChange(raw.plan)?.home, "home");
});
