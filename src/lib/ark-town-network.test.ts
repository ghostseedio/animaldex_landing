/**
 * WORLD-TOWN (docs/ark/world-layout/PLAN.md §3.2, stage 4): the town's new layout's roads are one network. Every end of
 * every street, walk, lane, track and zoo path is a junction, a continuation, a filled corner or a destination
 * (`islands/town/network.ts`): none ends in grass, every corner is drawn round, and every continuation bent by more
 * than 2° has its wedge drawn. Today's town (v2) is recorded in `ark-town-network-v2.test.ts`.
 */
import "./__fixtures__/ark-town-v3";
import assert from "node:assert/strict";
import test from "node:test";
import {TOWN_V3} from "@/ark-scene/islands/town/layout";
import {townPlan} from "@/ark-scene/islands/town/plan";
import {townCorners, townStreetEnds} from "@/ark-scene/islands/town/network";

test("the new layout: no street ends in grass", () => {
    assert.ok(TOWN_V3, "the fixture asks for v3");
    const ends = townStreetEnds(townPlan());
    const grass = ends.filter((e) => e.kind === "grass").map((e) => `${e.street}:${e.end} (${e.x.toFixed(1)}, ${e.z.toFixed(1)})`);
    assert.deepEqual(grass, []);
    // (Every street has both its ends classified: none is left out.)
    assert.equal(ends.length, townPlan().streets.filter((s) => s.kind !== "towpath").length * 2);
});

test("the new layout: every corner is filled, every bent continuation's wedge drawn; no corner is clipped", () => {
    const plan = townPlan();
    const ends = townStreetEnds(plan);
    const fills = townCorners(plan);
    const filled = new Set(fills.flatMap(({a, b}) => [`${a.street}:${a.end}`, `${b.street}:${b.end}`]));
    for (const e of ends.filter((x) => x.kind === "corner")) assert.ok(filled.has(`${e.street}:${e.end}`), `${e.street}:${e.end} meets ${e.with} at an angle and is drawn round`);
    for (const e of ends.filter((x) => x.kind === "continuation")) {
        const o = ends.find((x) => x.street === e.with && x.with === e.street && Math.hypot(x.x - e.x, x.z - e.z) < 6);
        assert.ok(o, `${e.street}:${e.end}'s partner end`);
        const bend = 180 - (Math.acos(Math.max(-1, Math.min(1, e.ux * o.ux + e.uz * o.uz))) * 180) / Math.PI;
        if (bend > 2) assert.ok(filled.has(`${e.street}:${e.end}`), `${e.street} into ${e.with} bends ${bend.toFixed(1)}°: its wedge drawn`);
    }
    // (Every pair met end to end at one point.)
    for (const {a, b} of fills) assert.ok(Math.hypot(a.x - b.x, a.z - b.z) < 0.75, `${a.street}/${b.street}`);
});

test("the new layout: the east and west ends join the shore and west roads; the zoo paths end at plazas or paths", () => {
    const ends = townStreetEnds(townPlan());
    const kind = (street: string, end: "start" | "end") => ends.find((e) => e.street === street && e.end === end);
    for (const id of ["high_street_east", "mill_lane_east", "harbour_road_east"]) assert.equal(kind(id, "end")?.with, "shore_road", `${id} meets Shore Road`);
    assert.equal(kind("high_street", "start")?.with, "west_road");
    assert.equal(kind("harbour_road", "start")?.with, "west_road");
    assert.equal(kind("mill_lane", "start")?.kind, "destination");
    assert.equal(kind("country_lane", "start")?.with, "zoo_service_gate");
    // (0dca8ad7: the perimeter path now starts at zoo_c's west end and ends at the south walk's, each pair meeting end to end at
    // a right angle: a corner, drawn round, which the test above holds filled; a zoo path's end at another zoo path's end.)
    for (const e of ends.filter((x) => x.street.startsWith("zoo_"))) assert.ok(e.kind === "junction" || e.kind === "destination" || e.kind === "continuation" || (e.kind === "corner" && e.with?.startsWith("zoo_")), `${e.street}:${e.end} is ${e.kind}`);
});
