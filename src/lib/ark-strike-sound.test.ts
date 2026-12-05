/**
 * A catch heard (`ark-strike-sound.ts`): the prey's distress cry (its bank's shortest call, loud, at once) unless it is
 * an invertebrate or a fish; the strike's synthesised snap always; the hunter's growl or hiss only where its kind gives
 * one (raptors, owls and herons strike silently).
 */
import assert from "node:assert/strict";
import test from "node:test";
import {callRepertoire} from "@/ark-scene/call-repertoire";
import {bodyOf} from "@/ark-scene/map/species";
import {DISTRESS_CALL, STRIKE_GROWL, strikeSounds} from "@/lib/ark-strike-sound";

const of = (prey: string, hunter: string) => strikeSounds({body: bodyOf(prey)}, {body: bodyOf(hunter), warning: callRepertoire(hunter).warning});

test("the owner's test kinds: a buzzard on a rodent, a barn owl on a mouse, a heron on a frog: the prey cries, the raptor is silent, the snap", () => {
    for (const [prey, hunter] of [["brown-rat", "common-buzzard"], ["house-mouse", "barn-owl"], ["common-frog", "grey-heron"]]) {
        const s = of(prey, hunter);
        assert.deepEqual(s.prey, DISTRESS_CALL, prey);
        assert.equal(s.hunter, null, hunter);
        assert.equal(s.snap, true);
    }
    assert.deepEqual(DISTRESS_CALL, {type: "alarm", urgency: 1, aerial: true});
});

test("silent prey: invertebrates and fish; a growl only from a hunter whose kind gives a warning call", () => {
    assert.equal(strikeSounds({body: "i"}, {body: "b", warning: false}).prey, null);
    assert.equal(strikeSounds({body: "f"}, {body: "b", warning: false}).prey, null);
    assert.deepEqual(strikeSounds({body: "m"}, {body: "r", warning: true}).hunter, STRIKE_GROWL);
    assert.deepEqual(of("european-rabbit", "american-alligator").hunter, STRIKE_GROWL);
    // (A bird with a warning flag still strikes silently.)
    assert.equal(strikeSounds({body: "m"}, {body: "b", warning: true}).hunter, null);
});
