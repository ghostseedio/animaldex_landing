/**
 * Animal Bond live autopilot (lane bond-live step 3), on the wire and the page: the `goal` field, the card's words (never a
 * name), the eased join, and the store's claim reader.
 */

import assert from "node:assert/strict";
import test from "node:test";
import {encodeText, parseServerText} from "@/ark-control/protocol";
import {joinBlend, remoteLine, steererName, AUTO_JOIN_S} from "@/ark-scene/control/scene-watch";
import {readAutopilotClaims} from "../../ark-control/store-pg";
import type {Drawn} from "@/ark-control/interp";

const FOX = "00000000-0000-4000-8000-0000000000f0";
const U = "00000000-0000-4000-8000-00000000000a";
const I = "00000000-0000-4000-8000-0000000001a1";
const N = "00000000-0000-4000-8000-0000000001b1";

test("autopilot wire: joined/presence carry a goal only when one is sent; a steered frame reads exactly as before", () => {
    const steered = {t: "joined", idx: 3, animalId: FOX, slug: "red-fox", island: "wild", label: "@sam", named: true} as const;
    assert.deepEqual(parseServerText(encodeText(steered)), steered);
    assert.equal(encodeText(steered), '{"t":"joined","idx":3,"animalId":"00000000-0000-4000-8000-0000000000f0","slug":"red-fox","island":"wild","label":"@sam","named":true}');
    const auto = {...steered, label: "Voyager", named: false, goal: "go_to_water"} as const;
    assert.deepEqual(parseServerText(encodeText(auto)), auto);
    // (A goal the reader doesn't know is dropped, as every unknown field is.)
    assert.deepEqual(parseServerText(JSON.stringify({...steered, goal: "teleport"})), steered);
    assert.deepEqual(parseServerText(JSON.stringify({t: "presence", idx: 3, label: "Voyager", named: false, goal: "hide"})), {t: "presence", idx: 3, label: "Voyager", named: false, goal: "hide"});
});

test("autopilot card: the intent's words and never a name; a steered card unchanged", () => {
    const d = {x: 0, y: 0, z: 0, yaw: 0, roll: 0, mode: "ground", clip: "walk", speed: 1, flags: 0} as unknown as Drawn;
    assert.equal(remoteLine(d, null, "go_to_water"), "Heading to water · Walking");
    assert.equal(remoteLine(d, "@alice", "rest"), "Heading home · Walking", "even handed a name, the goal line has none");
    assert.equal(remoteLine({...d, speed: 0, clip: "idle"} as Drawn, null, "hide"), "Heading for cover · Standing");
    assert.equal(remoteLine(d, steererName({label: "@sam", named: true})), "Being guided by @sam · Walking");
    assert.equal(remoteLine(d, null), "Being guided by a player · Walking");
    for (const goal of ["rest", "hide", "go_to_water", "join_group", "build_nest"] as const) assert.ok(!remoteLine(d, "@alice", goal).includes("alice"));
});

test("autopilot join: eases from where the page drew it onto the room's pose, smoothly, then follows the room exactly", () => {
    const from = {x: 0, z: 0, yaw: 0};
    const at = {x: 6, z: 0, yaw: Math.PI / 2, moving: true};
    assert.deepEqual(joinBlend(from, at, 0), {...at, x: 0, z: 0, yaw: 0});
    assert.deepEqual(joinBlend(from, at, 1), at);
    let prev = joinBlend(from, at, 0);
    const frames = Math.round(AUTO_JOIN_S * 60);
    for (let i = 1; i <= frames; i++) {
        const p = joinBlend(from, at, i / frames);
        assert.ok(Math.hypot(p.x - prev.x, p.z - prev.z) < 0.1, "no jump between frames");
        prev = p;
    }
});

test("autopilot claims: the store's rows read strictly; a bad row is dropped, anything else is no claims", () => {
    const row = {intent_id: I, intent: "go_to_water", user_id: U, animal_id: FOX, island: "wild", nonce: N, slot: 4, slot_rank: 1, species_profile_id: null};
    assert.deepEqual(readAutopilotClaims([row]), [{intentId: I, intent: "go_to_water", userId: U, animalId: FOX, island: "wild", nonce: N, slot: 4, slotRank: 1, speciesProfileId: null}]);
    // (bond-db D20: the intent id is a bigint, a JSON number, as the migration answers it; kept as text.)
    assert.deepEqual(readAutopilotClaims([{...row, intent_id: 4127}]).map((c) => c.intentId), ["4127"]);
    assert.deepEqual(readAutopilotClaims([{...row, intent_id: 0}, {...row, intent_id: 1.5}, {...row, intent_id: "drop"}, {...row, intent_id: null}]), []);
    assert.deepEqual(readAutopilotClaims([{...row, intent: "seek_mate"}, {...row, nonce: "x"}, {...row, island: "moon"}]), []);
    assert.deepEqual(readAutopilotClaims(null), []);
    assert.deepEqual(readAutopilotClaims({ok: true}), []);
});
