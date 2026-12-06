/**
 * Lane SURFACES for PC-FEEL (12-06): out of the water at a bank at every tide. The fixture's shore at x = 30 (its bed
 * −0.05 m, its bank's top 0.5 m): with the sea at +0.3 m a fox paddles there, 0.35 m deep, under the bank's face.
 *
 * Its exit leap (`movement.ts` hopOut) began under the bank's top. Its first step went into the bank's face, stopped it
 * there, and lifted it onto the bank's top at its full rise: it rose to 1.1 m, over the exit leap's reach from the
 * water's surface as the server measures it (`validate.ts`), refused ("altitude"), then came down in the water where it
 * rose, refused again ("terrain"). Now it rises in place at the face until its feet clear the top (`ledgeUp`), then goes
 * on over it, and a lift onto the ground mid-arc never raises the arc's top.
 */
import assert from "node:assert/strict";
import test from "node:test";
import {abilitiesOf} from "@/ark-control/species";
import {newMotion, validatePose} from "@/ark-control/validate";
import {NO_INPUT, startMover, stepMover, type MoveContext} from "@/ark-control/movement";
import {setSeaLevelSource} from "@/ark-control/sea-level";
import type {AnimalFacts} from "@/ark-control/rules";
import {GridTerrain} from "@/lib/ark-control-fixtures";

const T0 = 1_000_000;

/** The validate suite's fox wandering for 50 s (it reaches the shore at x = 30 twice), with the sea at `sea`. */
function wander(sea: number): {rejects: number; exits: number} {
    setSeaLevelSource(() => sea);
    try {
        const terrain = new GridTerrain();
        const a = abilitiesOf("red-fox");
        const facts: AnimalFacts = {id: "a", slug: "red-fox", zone: "grassland", area: null, enclosure: null};
        const mc: MoveContext = {a, facts, terrain, sig: null};
        const from = {x: -10, y: 0.5, z: -30, yaw: 0, pitch: 0, roll: 0, mode: "ground" as const, clip: "idle" as const, speed: 0};
        let s = startMover({x: from.x, y: from.y, z: from.z, yaw: from.yaw, mode: from.mode}, mc);
        const m = newMotion(from, T0);
        let rejects = 0;
        let exits = 0;
        for (let i = 1; i <= 50 * 60; i++) {
            const t = i / 60;
            const was = s.mode;
            s = stepMover(s, {...NO_INPUT, dirX: Math.sin(t * 0.4), dirZ: Math.cos(t * 0.4), amount: 1, run: t % 10 > 5, sprint: t % 20 > 18}, 1 / 60, mc);
            if (was === "paddle" && s.clip === "leap") exits++;
            if (i % 6 === 0) {
                const now = T0 + Math.round(t * 1000);
                const v = validatePose(m, {seq: (m.last.seq + 1) & 0xffff, t: now, x: s.x, y: s.y, z: s.z, yaw: s.yaw, pitch: s.pitch, roll: s.roll, mode: s.mode, clip: s.clip, speed: s.speed, flags: 0}, now, {a, facts, terrain, sig: null});
                if (v.kind === "reject") {
                    rejects++;
                    s = {...s, x: m.last.x, y: m.last.y, z: m.last.z, mode: m.last.mode, speed: 0};
                }
            }
        }
        return {rejects, exits};
    } finally {
        setSeaLevelSource(null);
    }
}

test("a fox paddling under a bank leaps out onto it at high water, low water and between, never corrected", () => {
    for (const sea of [0.3, 0.15, 0, -0.3]) assert.equal(wander(sea).rejects, 0, `sea at ${sea} m`);
    assert.ok(wander(0.3).exits > 0, "at high water it paddles and hops out");
});
