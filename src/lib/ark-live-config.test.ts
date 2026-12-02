import assert from "node:assert/strict";
import test from "node:test";
import {controlLine, liveConfigOf, offersControl, ticketAnswer} from "@/lib/ark-live-config";
import {allowedButtons} from "@/ark-scene/control/index";
import {buttonsOf} from "@/ark-control/behaviours";

test("live-config: Control is offered only while reachable and the own answer allows it (or asks the age)", () => {
    const off = {allowed: false, reason: "off", hunting: false, pvp: false, signatures: false, mating: false};
    assert.equal(offersControl(liveConfigOf(true, {on: false}, undefined)), false, "signed out: never");
    assert.equal(offersControl(liveConfigOf(true, {on: false}, off)), false, "player_control off, or not listed: the same answer");
    assert.equal(offersControl(liveConfigOf(false, {on: true}, {allowed: true})), false, "ark-control unreachable");
    assert.equal(offersControl(liveConfigOf(true, {on: false}, {allowed: true})), true, "stage 1: listed owner, public status off");
    assert.equal(offersControl(liveConfigOf(true, {on: false}, {allowed: false, reason: "age_needed"})), true, "the age question first");
    assert.equal(offersControl(liveConfigOf(true, {on: true}, {allowed: false, reason: "age"})), false);
    assert.equal(offersControl(null), false);
});

test("live-config: an allowed reader's act flags are their own answer's, never the status read's", () => {
    const config = liveConfigOf(true, {on: true, hunting: true, signatures: true}, {allowed: true, hunting: false, signatures: false});
    assert.equal(config.hunting, false);
    assert.equal(config.signatures, false);
    assert.equal(liveConfigOf(true, "junk", undefined).on, false, "a malformed read is off");
});

test("stage 1: with every act flag off a kind shows no act button; no flags at all keeps its own list (decision 550)", () => {
    const own = buttonsOf("red-fox");
    assert.ok(own.length > 0);
    assert.deepEqual(allowedButtons(own, {hunting: false, signatures: false, mating: false}), []);
    assert.deepEqual(allowedButtons(own, {}), []);
    assert.deepEqual(allowedButtons(own, null).length, own.length);
    assert.ok(allowedButtons(own, {signatures: true}).every((b) => b.kind === "behaviour"));
});

test("control-ticket: the RPC's answer in camelCase, and a refusal's line", () => {
    assert.deepEqual(ticketAnswer({ok: true, ticket: "v1.x", expires_at: "t", island: "wild", animal_id: "a"}), {ok: true, ticket: "v1.x", expiresAt: "t", island: "wild", animalId: "a"});
    assert.deepEqual(ticketAnswer({ok: false, reason: "cooldown"}), {ok: false, reason: "cooldown"});
    assert.deepEqual(ticketAnswer(null), {ok: false, reason: "off"});
    assert.match(controlLine("refused", "age_needed"), /age question/);
    assert.match(controlLine("refused", "something_new"), /isn't available/);
});
