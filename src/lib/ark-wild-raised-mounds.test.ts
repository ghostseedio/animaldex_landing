/**
 * Lane SURFACES (coordinator 70 for the owner, 2026-12-04): the termite mounds raised while termites are aboard are
 * solid as drawn to the page's walkers (`props/drawn-mounds.ts`, the walkers' drawn rocks' `mounds` slot), gone when
 * the termites are; the forest's logging slot beside them leaves them be. The server has none.
 */
import "@/lib/ark-world-v3-first";
import assert from "node:assert/strict";
import test from "node:test";
import {openIsland} from "@/ark-control/islands";
import {LazyTerrain} from "@/ark-control/terrain";
import {moundTop, raisedMounds} from "@/ark-scene/mounds";
import {attachDrawnMounds, setDrawnMounds} from "@/ark-scene/props/drawn-mounds";

test("the raised termite mounds are the page's walkers' as drawn, while they are drawn", {timeout: 600_000}, async () => {
    const t = new LazyTerrain(await openIsland("wild", {code: "test"}), 1 << 22);
    const mounds = raisedMounds(["termite", "magnetic-termite"]);
    assert.ok(mounds.length >= 3, `${mounds.length} raised`);
    const standing = () => mounds.filter((m) => {
        const top = m.y + moundTop(m);
        const rock = t.rocks?.top(m.x, m.z, top + 1);
        return rock && rock.y > m.y + 0.3;
    }).length;
    assert.equal(standing(), 0, "none before they are drawn (the island has none)");
    attachDrawnMounds(t.rocks ?? null);
    setDrawnMounds(mounds);
    assert.equal(standing(), mounds.length, "each one drawn is stood on");
    // (The forest's slot, cleared, leaves them.)
    t.rocks!.setExtra([], new Map());
    assert.equal(standing(), mounds.length);
    setDrawnMounds([]);
    assert.equal(standing(), 0, "gone with the termites");
    attachDrawnMounds(null);
});
