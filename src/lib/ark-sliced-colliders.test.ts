/**
 * ARK-SMOOTH: the world's colliders and landform pieces are built a piece at a time while the Ark loads
 * (`collide/colliders.ts` colliderSteps, `art/landforms.ts` landformSteps): the same list as all at once, and the set the
 * slices keep is the one asked for afterwards.
 */

import {test} from "node:test";
import assert from "node:assert/strict";
import {buildColliders, colliderSetFor, colliderSetSteps, colliderSteps, resetColliders} from "@/ark-scene/collide/colliders";
import {setArkWorld} from "@/ark-scene/world";

const drain = <T>(steps: Generator<void, T>): {value: T; pauses: number} => {
    for (let pauses = 0; ; pauses++) {
        const step = steps.next();
        if (step.done) return {value: step.value, pauses};
    }
};

test("colliders built in pieces are the ones built at once", () => {
    setArkWorld("v3");
    resetColliders();
    const sliced = drain(colliderSteps(null));
    assert.ok(sliced.pauses > 100, `paused ${sliced.pauses} times`);
    assert.deepEqual(sliced.value, buildColliders(null));
    resetColliders();
    const set = drain(colliderSetSteps(null)).value;
    assert.equal(colliderSetFor(null), set);
    assert.equal(drain(colliderSetSteps(null)).pauses, 0);
});
