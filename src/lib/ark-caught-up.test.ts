import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {caughtUp} from "@/ark-scene/meal-mouth";

const flat = () => 2;

test("a dead catch in its eater's mouth or feet is held up; one lying on the ground keeps its seat", () => {
    const at = {x: 0, z: 0};
    assert.equal(caughtUp({...at, dead: true, base: 2, atMouth: {k: 0.5}}, flat), true, "in the mouth");
    assert.equal(caughtUp({...at, dead: true, base: 4}, flat), true, "carried in the feet");
    assert.equal(caughtUp({...at, dead: true, base: 2.05}, flat), false, "on the ground");
    assert.equal(caughtUp({...at, base: 6}, flat), false, "alive: its own act has it");
    assert.equal(caughtUp(null, flat), false);
});

test("the scene leaves a caught-up body where its eater holds it (no seat on the ground)", () => {
    assert.match(readFileSync("src/ark-scene/index.ts", "utf8"), /const steeredOff = [^\n]*caughtUp\(entry\.act, heightAt\)/);
});
