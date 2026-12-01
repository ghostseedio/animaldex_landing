import assert from "node:assert/strict";
import test from "node:test";
import {pushPace, pushToward, PUSH_SNAP} from "@/ark-scene/push-pace";

test("CROWD: a neighbour's push moves a standing body at a walk, not at the cluster's 2-3.5 m/s", () => {
    // The farm's donkey: its push went from 0 to 1.9 m in under a second (the cluster's answer at the next easing moment).
    let shown = {dx: 0, dz: 0};
    const toward = {dx: 0, dz: -1.9};
    const most = pushPace(2);
    let frames = 0;
    let fastest = 0;
    while (Math.hypot(shown.dx - toward.dx, shown.dz - toward.dz) > 1e-9 && frames < 600) {
        const next = pushToward(shown, toward, 1 / 60, most);
        fastest = Math.max(fastest, Math.hypot(next.dx - shown.dx, next.dz - shown.dz) * 60);
        shown = next;
        frames++;
    }
    assert.ok(fastest <= most + 1e-9, `never faster than a walk: ${fastest.toFixed(2)} m/s`);
    assert.equal(most, 1);
    assert.ok(frames > 100 && frames < 130, `there in about two seconds (${frames} frames)`);
});

test("CROWD: walking along a wall its push out keeps up with it (its own pace); a new layout's push is taken at once", () => {
    const along = pushToward({dx: 0, dz: 0}, {dx: 0.05, dz: 0}, 1 / 60, 0.4, 3);
    assert.equal(along.dx, 0.05, "3 m/s of its own: no lag");
    const relaid = pushToward({dx: 0, dz: 0}, {dx: PUSH_SNAP + 0.5, dz: 0}, 1 / 60, 0.4);
    assert.equal(relaid.dx, PUSH_SNAP + 0.5);
    assert.deepEqual(pushToward({dx: 0.2, dz: 0}, {dx: 0.2, dz: 0}, 1 / 60, 1), {dx: 0.2, dz: 0});
    assert.equal(pushPace(0.1), 0.4);
    assert.equal(pushPace(10), 2);
});
