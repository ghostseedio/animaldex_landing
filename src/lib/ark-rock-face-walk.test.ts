/**
 * PC-FEEL for coordinator 70 (12-05): a steered common frog walking into a boulder's drawn face, on the boulder's top
 * (a wild practice room at -102.07, -33.37, heading 3.6 or 4.4), was put back by the server's check. The drawn rock's
 * check lets a rim point that starts in a rock leave it; the mover's, 2 cm further out (its pad), started in the face where
 * the server's did not, so the mover slid 1-2 cm into the face along it and the server refused it ("terrain"). The mover
 * now passes the rock check at its own radius too (`rules.ts` pathVerdict): it slides along the face or stops, never
 * put back.
 */
import "@/lib/ark-world-v3-first";
import assert from "node:assert/strict";
import test from "node:test";
import {LazyTerrain} from "@/ark-control/terrain";
import {openIsland} from "@/ark-control/islands";
import {NO_INPUT} from "@/ark-control/movement";
import {practiceWildSource} from "@/ark-practice/terrain";
import {worldSampler} from "@/ark-scene/world-sampler";

test("a practice frog walking into a boulder's face on its top slides along it or stops, never put back", async () => {
    const island = await openIsland("wild", {code: "test"});
    const {PracticeRoom} = await import("@/ark-practice/room");
    const terrain = new LazyTerrain(practiceWildSource(island.half, worldSampler()), 1 << 16);
    for (const yaw of [3.6, 4.4]) {
        const lines: string[] = [];
        const room = new PracticeRoom({animal: {id: `frog-${yaw}`, slug: "common-frog", zone: "wetland", area: null}, start: {x: -102.07, z: -33.37, yaw}, terrain, now: 0, log: (line: string) => lines.push(line)} as never);
        let now = 0;
        let f = {x: 0, y: 0, z: 0, corrections: 0} as {x: number; y: number; z: number; corrections: number};
        for (let i = 0; i < 600; i++) {
            now += 1000 / 60;
            f = room.step({...NO_INPUT, dirX: Math.sin(yaw), dirZ: Math.cos(yaw), amount: 1}, 1 / 60, now) as unknown as typeof f;
        }
        assert.equal(f.corrections, 0, `heading ${yaw}: ${lines.filter((l) => l.includes("refused")).slice(0, 3).join("; ")}`);
        assert.ok(f.y > 14, `heading ${yaw}: still on the boulder's top (${f.y.toFixed(2)})`);
    }
    // (Heading 3.6 meets the face and goes on along it: it was put back three times there.)
});
