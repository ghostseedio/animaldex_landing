/**
 * Lane SURFACES, coordinator 70's canal item (12-05): every town bridge's deck standable live and in practice, with
 * passage under the arch; and a pavement's kerb a step, not a wall.
 *
 * - Under a bridge: the town's server ground is the drawn ground with its walk surfaces (`GroundMesh.tops`), the deck
 *   included, so a paddler's or a swimmer's ground under it was the deck, 3.2 m up, and a mallard paddling under
 *   mill_lane was stopped "steep" at its edge. In the water its ground is the bed (`Terrain.bedHeight`: the drawn ground
 *   without its tops), on its feet what is drawn there (`terrain.ts` standingCell, waterAtPoint).
 * - Kerbs: for the same reason every pavement's kerb (10 cm over the road, 16 cm over the verge at its back) was a sheer
 *   rise, refused by the mover and the server alike: no steered walker got onto a pavement. Up a drawn top's edge of at
 *   most `KERB_STEP_M` is a step, as a room's threshold (`rules.ts` kerbStep).
 */
import "@/lib/ark-world-v3-first";
import assert from "node:assert/strict";
import test from "node:test";

import {islandSource} from "@/ark-control/islands";
import {NO_INPUT, startMover, stepMover} from "@/ark-control/movement";
import {kerbStep, KERB_STEP_M, surfaceY} from "@/ark-control/rules";
import {abilitiesOf} from "@/ark-control/species";
import {LazyTerrain, type Terrain} from "@/ark-control/terrain";
import {newMotion, validatePose} from "@/ark-control/validate";
import {CentredTerrain, practiceTownPens} from "@/ark-practice/terrain";
import {launchEnclosures} from "@/ark-scene/islands/town/areas";
import {canalBridges} from "@/ark-scene/islands/town/canal-bridges";
import {townColliderSet} from "@/ark-scene/islands/town/colliders";
import {townWorldSampler} from "@/ark-scene/islands/town/sampler";

const OPEN = launchEnclosures();
const CENTRE = {x: 686.4, z: -284.3};
type P = {x: number; z: number};

/** A steered walk from `from` to `to` (the town's own frame), every pose the server's; its refusals and how far it got. */
function walk(terrain: Terrain, slug: string, from: P, to: P, mode: "ground" | "paddle", off: P = {x: 0, z: 0}) {
    const a = abilitiesOf(slug);
    const facts = {id: "w", slug, zone: "grassland", area: null, enclosure: null, pen: null};
    const ctx = {a, facts, terrain, sig: null, smooth: true, wire: !off.x} as never;
    const c0 = terrain.cell(from.x + off.x, from.z + off.z)!;
    const y0 = mode === "paddle" ? surfaceY(c0) : terrain.height(from.x + off.x, from.z + off.z);
    let s = startMover({x: from.x + off.x, y: y0, z: from.z + off.z, yaw: Math.atan2(to.x - from.x, to.z - from.z), mode} as never, ctx);
    const m = newMotion({x: s.x, y: s.y, z: s.z, yaw: s.yaw, pitch: 0, roll: 0, mode: s.mode, clip: "idle", speed: 0} as never, 0);
    const refused: string[] = [];
    for (let i = 1; i <= 60 * 60; i++) {
        const dx = to.x + off.x - s.x;
        const dz = to.z + off.z - s.z;
        const d = Math.hypot(dx, dz);
        if (d < 0.3) break;
        s = stepMover(s, {...NO_INPUT, dirX: dx / d, dirZ: dz / d, amount: 1}, 1 / 60, ctx);
        if (i % 6) continue;
        const now = Math.round((i / 60) * 1000);
        const v = validatePose(m, {seq: (m.last.seq + 1) & 0xffff, t: now, x: s.x, y: s.y, z: s.z, yaw: s.yaw, pitch: s.pitch, roll: s.roll, mode: s.mode, clip: s.clip, speed: s.speed, flags: 0} as never, now, ctx) as {kind: string; reason?: string};
        if (v.kind === "reject") {
            refused.push(`${v.reason}@${(s.x - off.x).toFixed(1)},${(s.z - off.z).toFixed(1)}`);
            const b = m.last;
            s = {...s, x: b.x, y: b.y, z: b.z, mode: b.mode, speed: 0, trail: undefined, carry: null} as typeof s;
        }
    }
    return {left: Math.hypot(to.x + off.x - s.x, to.z + off.z - s.z), refused};
}

async function terrains() {
    const source = await islandSource("town", townWorldSampler(OPEN, {x: 0, z: 0}, townColliderSet(OPEN, {x: 0, z: 0})), {open: OPEN, code: "test"});
    const live = new LazyTerrain(source, 1 << 21);
    const sampler = townWorldSampler(OPEN, CENTRE, townColliderSet(OPEN, CENTRE));
    const practice = new CentredTerrain("town", source.half, sampler, CENTRE, await practiceTownPens(sampler, OPEN, CENTRE));
    return {live, practice};
}

test("every canal bridge: a fox crosses its deck and a mallard paddles under its arch, live and in practice, never refused", async () => {
    const {live, practice} = await terrains();
    const bridges = canalBridges();
    assert.equal(bridges.length, 4);
    for (const b of bridges) {
        const at = (v: number, u: number) => ({x: b.x + b.dx * v - b.dz * u, z: b.z + b.dz * v + b.dx * u});
        for (const [name, t, off] of [["live", live, {x: 0, z: 0}], ["practice", practice, CENTRE]] as const) {
            for (const u of [0, b.band - 0.6]) {
                const over = walk(t, "red-fox", at(-b.reach - 3, u), at(b.reach + 3, u), "ground", off);
                assert.deepEqual(over.refused, [], `${b.street} ${name} deck u ${u.toFixed(1)}`);
                assert.ok(over.left < 0.5, `${b.street} ${name} deck u ${u.toFixed(1)}: crossed (${over.left.toFixed(1)} m left)`);
            }
            // Along the canal under the arch, from 8 m before it to 8 m past it (harbour_road's lock gates stand 10 m on).
            const along = {x: -b.dz, z: b.dx};
            const under = walk(t, "mallard", {x: b.x - along.x * 8, z: b.z - along.z * 8}, {x: b.x + along.x * 8, z: b.z + along.z * 8}, "paddle", off);
            assert.deepEqual(under.refused, [], `${b.street} ${name} under`);
            assert.ok(under.left < 0.5, `${b.street} ${name}: paddled under (${under.left.toFixed(1)} m left)`);
        }
    }
});

test("a pavement's kerb is a step: walkers up and down it from the road and from the verge, live and in practice", async () => {
    const {live, practice} = await terrains();
    // harbour_road's north side at x 0: road 2.66 m to z 112, pavement 2.76 m to z 114.2, verge 2.60 m behind it.
    assert.ok(live.height(0, 110) < live.height(0, 113) - 0.08 && live.height(0, 116) < live.height(0, 113) - 0.14, "the kerbs are where they were drawn");
    for (const slug of ["red-fox", "domestic-cat", "house-mouse", "european-hedgehog"]) {
        for (const [from, to] of [[{x: 0, z: 109}, {x: 0, z: 116}], [{x: 0, z: 116}, {x: 0, z: 109}]] as const) {
            for (const [name, t, off] of [["live", live, {x: 0, z: 0}], ["practice", practice, CENTRE]] as const) {
                const w = walk(t, slug, from, to, "ground", off);
                assert.deepEqual(w.refused, [], `${slug} ${name} ${from.z}→${to.z}`);
                assert.ok(w.left < 0.5, `${slug} ${name} ${from.z}→${to.z}: over both kerbs (${w.left.toFixed(1)} m left)`);
            }
        }
    }
    // Only up a drawn top's edge, no higher than a step: never on the wild island's slopes, never a wall.
    const fox = abilitiesOf("red-fox");
    assert.equal(kerbStep(fox, live, 0, 113, live.height(0, 113), live.height(0, 110)), true);
    assert.equal(kerbStep(fox, live, 0, 113, live.height(0, 113) + KERB_STEP_M, live.height(0, 110)), false);
    assert.equal(kerbStep(fox, live, 0, 116, live.height(0, 116), live.height(0, 116) - 0.1), false, "the verge is no top");
    assert.equal(kerbStep(fox, {...live, bedHeight: undefined} as unknown as Terrain, 0, 113, 2.76, 2.66), false);
});
