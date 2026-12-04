import assert from "node:assert/strict";
import test from "node:test";
import {herdAnchor, TRAIL_SEEN, TRAIL_WIDTH, trailOpacity} from "@/ark-scene/ants/ant-draw";
import {antKindOf, type AntFood} from "@/ark-scene/ants/colony";

/**
 * ANT TRAILS (the owner, 12-05: "ant trails are invisible"): a trail is drawn by its own distance from the camera, out
 * to about 30 m, as a worn path 5–10 cm wide and at least a quarter opaque at the middle distances; and a colony that
 * tends sap-suckers nests by them, so its trail to them forms.
 */

test("ant trails: seen out to 30 m by the trail's own distance, a quarter opaque or more at the middle distances", () => {
    assert.ok(TRAIL_SEEN >= 28 && TRAIL_SEEN <= 35);
    assert.ok(TRAIL_WIDTH >= 0.05 && TRAIL_WIDTH <= 0.1);
    for (const d of [2, 5, 10, 15, 20]) assert.ok(trailOpacity(1, d) >= 0.25 && trailOpacity(0.5, d) >= 0.25, `at ${d} m`);
    // Lighter right by it (its ants show it), fading out at the edge, gone past it.
    assert.ok(trailOpacity(1, 0.3) < trailOpacity(1, 5));
    assert.ok(trailOpacity(1, 27) < trailOpacity(1, 20));
    assert.equal(trailOpacity(1, TRAIL_SEEN + 1), 0);
});

test("ant trails: a tending colony nests at its member nearest a host it tends (the carpenter ants by the cicada)", () => {
    const kind = antKindOf("carpenter-ant")!;
    const members = [
        {id: "a", x: 0, z: 0},
        {id: "b", x: 140, z: 10},
        {id: "c", x: 60, z: 0}
    ];
    const cicada: AntFood = {key: "host:1", kind: "honeydew", host: "hieroglyphic-cicada", x: 150, y: 0, z: 0, from: -Infinity, until: Infinity, label: "Hieroglyphic Cicada"};
    assert.equal(herdAnchor(members, kind, [cicada])?.id, "b");
    // Not a host it tends, or none aboard, or none within twice its reach: no anchor (its first member's place).
    assert.equal(herdAnchor(members, kind, [{...cicada, host: "garden-snail"}]), null);
    assert.equal(herdAnchor(members, kind, []), null);
    assert.equal(herdAnchor([{id: "a", x: 0, z: 0}], kind, [cicada]), null);
    // The same answer whatever the members' order.
    assert.equal(herdAnchor([...members].reverse(), kind, [cicada])?.id, "b");
});
