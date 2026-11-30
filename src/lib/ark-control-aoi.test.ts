import assert from "node:assert/strict";
import test from "node:test";
import {AreaTracker, chooseArea, clampRadius, KEEP_MARGIN_M, VIEW_R_DEFAULT, VIEW_R_MAX, VIEW_R_MIN, type Spot} from "@/ark-control/aoi";
import {CONTACT_HOLD_MS, CONTACT_REWIND_MS, inContact, mouthOf, penAttested, PoseTrail, strikeReach, TRAIL_MS} from "@/ark-control/contact";
import {GridTerrain} from "@/lib/ark-control-fixtures";

const spot = (idx: number, x: number, z = 0): Spot => ({idx, x, z});
const none = new Set<number>();

test("aoi: the view's radius defaults to 200 m and is clamped to 10–1000", () => {
    assert.equal(clampRadius(undefined), VIEW_R_DEFAULT);
    assert.equal(clampRadius(Number.NaN), VIEW_R_DEFAULT);
    assert.equal(clampRadius(1), VIEW_R_MIN);
    assert.equal(clampRadius(5000), VIEW_R_MAX);
    assert.equal(clampRadius(321), 321);
});

test("aoi: a socket's own animal first, then the nearest inside its view, at most its cap", () => {
    const spots = [spot(1, 0), spot(2, 50), spot(3, 150), spot(4, 260), spot(5, 30)];
    // A watcher looking at 0,0 with 200 m: 4 is outside.
    assert.deepEqual(chooseArea(null, {x: 0, z: 0, r: 200}, spots, none, 32), [1, 5, 2, 3]);
    // The cap keeps the nearest.
    assert.deepEqual(chooseArea(null, {x: 0, z: 0, r: 200}, spots, none, 2), [1, 5]);
    // A controller: its own animal first, the area round its own animal (its view's radius).
    assert.deepEqual(chooseArea(spot(4, 260), {x: 0, z: 0, r: 120}, spots, none, 32), [4, 3]);
    // A cap of 1 is its own animal only.
    assert.deepEqual(chooseArea(spot(4, 260), null, spots, none, 1), [4]);
    // No view and no animal: the whole island, nearest the middle first.
    assert.deepEqual(chooseArea(null, null, spots, none, 3), [1, 5, 2]);
    assert.deepEqual(chooseArea(null, null, spots, none, 32).length, 5);
});

test("aoi: a known animal stays until 20 m past the edge, and keeps its place against a newcomer less than 1 m nearer", () => {
    const view = {x: 0, z: 0, r: 100};
    assert.deepEqual(chooseArea(null, view, [spot(1, 110)], none, 8), [], "a newcomer 10 m outside is not in");
    assert.deepEqual(chooseArea(null, view, [spot(1, 110)], new Set([1]), 8), [1], "a known one 10 m outside stays");
    assert.deepEqual(chooseArea(null, view, [spot(1, 100 + KEEP_MARGIN_M + 1)], new Set([1]), 8), [], "but not past the margin");
    // A full area of 1: the known one at 50.5 keeps its place against a newcomer at 50; one at 49 takes it.
    assert.deepEqual(chooseArea(null, view, [spot(1, 50.5), spot(2, 50)], new Set([1]), 1), [1]);
    assert.deepEqual(chooseArea(null, view, [spot(1, 50.5), spot(2, 49)], new Set([1]), 1), [2]);
});

test("aoi: the tracker says who entered and left, who knew a released animal, and who hears an act", () => {
    const t = new AreaTracker();
    t.open(1);
    t.open(2);
    assert.deepEqual(t.set(1, [5, 6]), {entered: [5, 6], left: []});
    assert.deepEqual(t.set(1, [6, 7]), {entered: [7], left: [5]});
    assert.deepEqual(t.set(2, [7]), {entered: [7], left: []});
    assert.ok(t.knows(1, 6) && !t.knows(2, 6));
    assert.deepEqual(t.audience([6]), [1]);
    assert.deepEqual(t.audience([7, null, undefined]).sort(), [1, 2]);
    assert.deepEqual(t.audience([null]), []);
    assert.deepEqual(t.drop(7).sort(), [1, 2]);
    assert.deepEqual(t.audience([7]), []);
    t.close(1);
    assert.equal(t.knows(1, 6), false);
});

test("contact: the hunter's mouth within 0.35·D_hunter + 0.25·D_prey of the prey as it was 150 ms ago", () => {
    assert.ok(Math.abs(strikeReach(1, 1) - 0.6) < 1e-9);
    const mouth = mouthOf({x: 0, z: 0, yaw: 0}, 1);
    assert.ok(Math.abs(mouth.z - 0.45) < 1e-9 && Math.abs(mouth.x) < 1e-9, "yaw 0 faces +z");
    const east = mouthOf({x: 0, z: 0, yaw: Math.PI / 2}, 1);
    assert.ok(Math.abs(east.x - 0.45) < 1e-9);
    const hunter = {x: 0, y: 0.5, z: 0, yaw: 0};
    const trail = new PoseTrail();
    // The prey stood just ahead of the mouth until 100 ms ago, then darted 3 m off.
    trail.push({x: 0, y: 0.5, z: 0.9, at: 1000});
    trail.push({x: 0, y: 0.5, z: 0.95, at: 1890});
    trail.push({x: 3, y: 0.5, z: 0.95, at: 1900});
    assert.equal(inContact(hunter, 1, trail, 1, 2000), true, "the hunter's page still showed it there (rewound 150 ms)");
    assert.equal(inContact(hunter, 1, trail, 1, 1900 + CONTACT_REWIND_MS + 1), false, "150 ms after the dart it is gone");
    // Between two poses the prey is where the line between them puts it.
    const between = trail.at(1895)!;
    assert.ok(Math.abs(between.x - 1.5) < 1e-9);
    // Older than the trail: its oldest pose. An empty trail is no contact.
    assert.deepEqual(trail.at(0), {x: 0, y: 0.5, z: 0.9});
    assert.equal(inContact(hunter, 1, new PoseTrail(), 1, 2000), false);
    // Behind the hunter, or a bird 5 m overhead, is no contact.
    const behind = new PoseTrail();
    behind.push({x: 0, y: 0.5, z: -0.5, at: 1000});
    assert.equal(inContact(hunter, 1, behind, 1, 2000), false);
    const overhead = new PoseTrail();
    overhead.push({x: 0, y: 5.5, z: 0.45, at: 1000});
    assert.equal(inContact(hunter, 1, overhead, 1, 2000), false);
    assert.equal(CONTACT_HOLD_MS, 300);
});

test("contact: a trail keeps about a second, never going back in time", () => {
    const trail = new PoseTrail();
    for (let t = 0; t <= 5000; t += 100) trail.push({x: t / 1000, y: 0, z: 0, at: t});
    assert.ok(trail.size() <= TRAIL_MS / 100 + 2, `kept ${trail.size()}`);
    trail.push({x: 99, y: 0, z: 0, at: 10});
    assert.equal(trail.at(5000)!.x, 5, "a pose older than the last is ignored");
});

test("contact: a farm raid is attested only on the town island, inside the pen the terrain names for that farm", () => {
    class FarmTerrain extends GridTerrain {
        penOf(key: string): number | null {
            return key === "smallholding-0" ? 100 : super.penOf(key);
        }
    }
    const town = new FarmTerrain("town");
    assert.equal(penAttested(town, "town", {x: 17, z: -45}, "smallholding-0"), true);
    assert.equal(penAttested(town, "town", {x: 10, z: -45}, "smallholding-0"), false, "outside the paddock");
    assert.equal(penAttested(town, "town", {x: 17, z: -45}, "smallholding-9"), false, "a container the terrain does not know");
    assert.equal(penAttested(town, "town", {x: -7, z: 32}, "big_cat-1"), false, "a zoo enclosure is no farm");
    assert.equal(penAttested(new FarmTerrain("wild"), "wild", {x: 17, z: -45}, "smallholding-0"), false, "not on the wild island");
    assert.equal(penAttested(town, "town", {x: 17, z: -45}, ""), false);
});
