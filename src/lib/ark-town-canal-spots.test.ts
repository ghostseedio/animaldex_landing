/**
 * SURFACES (coordinator 70's canal item, 12-06: "a Red-tailed Hawk's meal drawn under the quay at the canal wall's foot;
 * meals and perches must sit on the quay top or walkway; count wild animals under or inside canal quays and walls"):
 * in the v3 town no land spot is in the canal's channel, under its walls' coping or under a bridge's deck. Before: eleven
 * (the canal's five outfall drains, inside its walls, and two street drains under bridges; the quay's perch on the canal's
 * bed where the quay crosses its mouth, 3.2 m under the deck; three of the park's at its edge, on the bank sloping into
 * the bed): each now on the towpath behind the coping, or on the bridge's deck.
 */
import "./__fixtures__/ark-town-v3";
import assert from "node:assert/strict";
import test from "node:test";
import {townAreas} from "@/ark-scene/islands/town/areas";
import {CANAL, CANAL_WIDTH, TOWN_LEVEL} from "@/ark-scene/islands/town/plan";
import {polylineDistance} from "@/ark-scene/islands/town/geom";
import {bridgeHeight} from "@/ark-scene/islands/town/canal-bridges";
import {townHeight} from "@/ark-scene/islands/town/ground";

const WATER = new Set(["canal", "millpond", "farm_pond", "pool"]);

test("v3: every land spot by the canal on its towpath or a bridge's deck, none in the channel or the walls", () => {
    const bad: string[] = [];
    let near = 0;
    for (const s of townAreas().spots) {
        if (WATER.has(s.where) || s.wall) continue;
        const d = polylineDistance(CANAL, s.x, s.z);
        if (d > CANAL_WIDTH / 2 + 3) continue;
        near++;
        const deck = bridgeHeight(s.x, s.z, townHeight);
        if (deck !== null) {
            if (s.y < deck - 0.01) bad.push(`${s.where} ${s.x.toFixed(1)},${s.z.toFixed(1)} under a bridge's deck (${s.y.toFixed(2)} < ${deck.toFixed(2)})`);
            continue;
        }
        if (d < CANAL_WIDTH / 2 + 0.55) bad.push(`${s.where} ${s.x.toFixed(1)},${s.z.toFixed(1)} ${d.toFixed(2)} m from the canal's line, at ${s.y.toFixed(2)}`);
        else if (s.y < TOWN_LEVEL - 0.7) bad.push(`${s.where} ${s.x.toFixed(1)},${s.z.toFixed(1)} low by the canal (${s.y.toFixed(2)})`);
    }
    assert.ok(near > 10, `spots by the canal: ${near}`);
    assert.deepEqual(bad, []);
});
