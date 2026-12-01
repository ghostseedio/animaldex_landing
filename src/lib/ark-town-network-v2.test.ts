/**
 * WORLD-TOWN (stage 4): today's town's road ends as the network classifier reads them (`islands/town/network.ts`),
 * recorded: the 27 ends in grass and the 14 corner ends cut flat that the new layout (v3) has none of
 * (`ark-town-network.test.ts`). Today's town is not changed by the stage (`ark-town-layout-v2-pinned.test.ts`).
 */
import assert from "node:assert/strict";
import test from "node:test";
import {TOWN_LAYOUT} from "@/ark-scene/islands/town/layout";
import {townPlan} from "@/ark-scene/islands/town/plan";
import {townStreetEnds} from "@/ark-scene/islands/town/network";

test("today's town: its road ends as recorded", () => {
    assert.equal(TOWN_LAYOUT, "v2");
    const count: Record<string, number> = {};
    for (const e of townStreetEnds(townPlan())) count[e.kind] = (count[e.kind] ?? 0) + 1;
    assert.equal(count.grass, 27);
    assert.equal(count.corner, 14);
});
