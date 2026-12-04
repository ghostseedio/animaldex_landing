import assert from "node:assert/strict";
import test from "node:test";
import {herdAnchor, tendedPlantFood, TRAIL_SEEN, TRAIL_WIDTH, trailOpacity} from "@/ark-scene/ants/ant-draw";
import {antKindOf, eats, trailNow, trailPath, type AntFood, type Colony} from "@/ark-scene/ants/colony";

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

test("ant trails: carpenter ants tend a nearby tree's crown and fire ants a shrub, generic small life, on fed days only", () => {
    const carpenter = antKindOf("carpenter-ant")!;
    const fire = antKindOf("red-imported-fire-ant")!;
    assert.equal(carpenter.tendsPlants, "crown");
    assert.equal(fire.tendsPlants, "shrubs");
    const flat = (x: number, z: number) => 0 * x * z;
    const trees = [{cx: 0.3, cz: 0, r: 0.25, top: 12}, {cx: 18, cz: 4, r: 0.4, top: 14}, {cx: 80, cz: 0, r: 0.5, top: 20}];
    const host = {
        groundY: flat,
        trunkNear: (x: number, z: number, r: number, skip = 0) => trees.filter((t) => Math.hypot(t.cx - x, t.cz - z) >= skip && Math.hypot(t.cx - x, t.cz - z) <= r).sort((a, b) => Math.hypot(a.cx - x, a.cz - z) - Math.hypot(b.cx - x, b.cz - z))[0] ?? null,
        shrubNear: (x: number, z: number, r: number) => (Math.hypot(6 - x, 2 - z) <= r ? {cx: 6, cz: 2, r: 0.8} : null)
    };
    // Carpenter ants nesting in the tree at the origin: the next tree's crown, not their own, nor one out of reach.
    const crown = tendedPlantFood(host, carpenter, {x: 0, y: 0.35, z: 0}, {cx: 0.3, cz: 0, r: 0.25})!;
    assert.equal(crown.kind, "honeydew");
    assert.equal(crown.host, undefined);
    assert.ok(Math.hypot(crown.x - 18, crown.z - 4) < 0.5 && crown.trunk && crown.y >= 2 && crown.y <= 8, JSON.stringify(crown));
    assert.equal(tendedPlantFood({...host, trunkNear: () => null}, carpenter, {x: 0, y: 0, z: 0}, null), null);
    // Fed days only; the hosts it tends by name as before.
    assert.ok(eats(carpenter, crown, false) && !eats(carpenter, crown, true));
    assert.ok(eats(carpenter, {kind: "honeydew", label: "x", host: "hieroglyphic-cicada"}, true));
    assert.ok(!eats(antKindOf("ghost-ant")!, crown, false), "a kind without tendsPlants takes none");
    // Its trail climbs the trunk to the crown's foot.
    const colony = {key: "c", kind: carpenter, members: ["a"], name: "Carpenter Ant", speciesId: "s", zone: "woodland", nest: {x: 0, y: 0.35, z: 0}, trunk: {cx: 0.3, cz: 0, r: 0.25}, canopy: null, seed: 7, hungry: false} as unknown as Colony;
    const plan = trailNow(colony, [crown], 1_000_000)!;
    assert.equal(plan.food.key, crown.key);
    const path = trailPath(colony, crown, flat);
    let top = 0;
    for (let i = 1; i < path.p.length; i += 3) top = Math.max(top, path.p[i]);
    assert.ok(Math.abs(top - crown.y) < 0.1, `climbs to ${top.toFixed(2)} of ${crown.y.toFixed(2)}`);
    // Fire ants: the nearest shrub's foot, nest-side, within reach.
    const shrub = tendedPlantFood(host, fire, {x: 0, y: 0, z: 0}, null)!;
    assert.ok(shrub && Math.hypot(shrub.x - 6, shrub.z - 2) < 0.8 && shrub.y === 0);
    assert.equal(tendedPlantFood(host, fire, {x: 40, y: 0, z: 0}, null), null);
});
