/**
 * PC-FEEL item 5 (owner, 2026-12-04: "we need to get this ready for the public"): what a first-time player meets when
 * they take control. Every refusal and every end has its own line (never the generic one); the HUD has a one-line goal
 * and the session's time left from the server.
 */
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {CONTROL_DENIED_REASONS, PAGE_RELEASE_REASONS, RELEASE_REASONS} from "@/ark-control/protocol";
import {controlLine} from "@/lib/ark-live-config";
import {ANIMAL_END_REASONS} from "@/lib/ark-control-end";
import {goalLine, HUD_WORDS, limitsLine, timeLeftWords} from "@/ark-scene/control/hud";

const GENERIC = new Set(["Control isn't available just now.", "Control ended."]);

test("public: every refusal a player can meet says why (the start's, the ticket route's), never the generic line", () => {
    for (const reason of [...CONTROL_DENIED_REASONS, "signed_out", "network", "bad_request", "cross_site"]) {
        if (reason === "off") continue;
        assert.ok(!GENERIC.has(controlLine("refused", reason)), reason);
    }
});

test("public: every end says why (the animal's own ends have their moment instead)", () => {
    for (const reason of [...RELEASE_REASONS, ...PAGE_RELEASE_REASONS]) {
        if (reason === "player" || ANIMAL_END_REASONS.has(reason)) continue;
        assert.ok(!GENERIC.has(controlLine("ended", reason)), reason);
    }
});

test("public: the HUD's one-line goal and the session's time left (20 min a session, 60 a day: the server's)", () => {
    assert.equal(goalLine([{index: 0, id: "hunt", label: "Hunt", enabled: false, why: null}]), HUD_WORDS.goal.hunter);
    assert.equal(goalLine([{index: 0, id: "bask_sun", label: "Bask sun", enabled: true, why: null}]), HUD_WORDS.goal.explorer);
    assert.equal(limitsLine({sessionLeft: 20 * 60, dayLeft: 60 * 60}), "20 min left · 60 min today");
    assert.equal(limitsLine({sessionLeft: 20 * 60, dayLeft: 95}), "1 min 35 s left today");
    assert.equal(timeLeftWords(42.7), "42 s");
    const hud = readFileSync(new URL("../ark-scene/control/hud.ts", import.meta.url), "utf8");
    assert.match(hud, /dataset\.arkGoal/);
    assert.match(hud, /dataset\.arkLeft/);
    assert.match(readFileSync(new URL("../ark-scene/control/index.ts", import.meta.url), "utf8"), /left: this\.driver\.limits\?\.\(\) \?\? null, goal: goalLine\(actions\)/);
});
