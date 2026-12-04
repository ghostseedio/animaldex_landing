/**
 * A steered bird on a flat roof (the owner, 2026-12-05: a jackdaw on the brick houses' flat grey roof "can't turn or
 * move, it thinks there's a wall"). The town's building colliders run up to the plan's top, which on a flat roof is
 * 0.44 m over the drawn roof (flats-1: roof 12.21 m, box 12.65 m), so practice took the roof's own box for a wall in
 * the way (`hurdle` steered round it, `solid` pushed out of it). Now the building under it is its floor: it lands,
 * walks every way, turns to the input and takes off, as live has it.
 */
import assert from "node:assert/strict";
import test from "node:test";
import {townPlan} from "@/ark-scene/islands/town/plan";
import {CentredTerrain, practiceTownPens} from "@/ark-practice/terrain";
import {PracticeRoom} from "@/ark-practice/room";
import {townWorldSampler} from "@/ark-scene/islands/town/sampler";
import {townColliderSet} from "@/ark-scene/islands/town/colliders";
import {NO_INPUT} from "@/ark-control/movement";
import {standingCell} from "@/ark-control/terrain";

type Building = {id: string; roof: string; at: {x: number; z: number; w: number; d: number; rot: number}};
type Frame = {x: number; y: number; z: number; mode: string; yaw: number; corrections: number; notice?: string};

test("practice: a jackdaw on a flat roof lands, walks every way, turns to the input and takes off, never 'round the wall'", async () => {
    const open: string[] = [];
    const centre = {x: 601.2, z: -249};
    const sampler = townWorldSampler(open, centre, townColliderSet(open, centre));
    const terrain = new CentredTerrain("town", sampler.half ?? 300, sampler, centre, await practiceTownPens(sampler, open, centre));
    const plan = townPlan() as unknown as {buildings: Building[]};
    for (const id of ["flats-1", "flats-4"]) {
        const b = plan.buildings.find((x) => x.id === id && x.roof === "flat");
        assert.ok(b, id);
        const x = b.at.x + centre.x, z = b.at.z + centre.z;
        const roof = (standingCell(terrain as never, x, z, "ground", 400).cell as unknown as {roof?: number} | null)?.roof;
        assert.ok(roof !== undefined && roof > 5, `${id}: a drawn roof`);
        const room = new PracticeRoom({
            animal: {id: `roof-${id}`, slug: "jackdaw", zone: "urban_wildlife", area: null},
            start: {x, z, yaw: 0, y: roof + 2},
            terrain,
            now: 0,
            colliders: terrain.colliders,
            waterSurface: sampler.waterSurface ? (a: number, c: number) => sampler.waterSurface!(a, c) : undefined,
        } as never);
        let now = 0;
        const notices = new Set<string>();
        const step = (input: typeof NO_INPUT): Frame => {
            now += 1000 / 60;
            const f = room.step(input, 1 / 60, now) as unknown as Frame;
            if (f.notice) notices.add(f.notice);
            return f;
        };
        let p = step(NO_INPUT);
        for (let i = 0; i < 240 && p.mode !== "ground"; i++) p = step({...NO_INPUT, vertical: -1});
        for (let i = 0; i < 30; i++) p = step(NO_INPUT);
        assert.equal(p.mode, "ground", `${id}: landed`);
        assert.ok(Math.abs(p.y - roof) < 0.3, `${id}: on the roof (${(p.y - roof).toFixed(2)} m)`);
        for (const [dx, dz] of [[-1, 0], [0, 1], [0, -1], [1, 0]]) {
            const a = p;
            for (let i = 0; i < 90; i++) p = step({...NO_INPUT, dirX: dx, dirZ: dz, amount: 1});
            const moved = Math.hypot(p.x - a.x, p.z - a.z);
            assert.ok(moved > 0.25, `${id}: walked ${moved.toFixed(2)} m toward (${dx}, ${dz})`);
            const want = Math.atan2(dx, dz);
            const off = Math.abs(Math.atan2(Math.sin(p.yaw - want), Math.cos(p.yaw - want)));
            assert.ok(off < 0.35, `${id}: faced the input (${off.toFixed(2)} rad off)`);
            assert.equal(p.mode, "ground");
        }
        const before = p.y;
        for (let i = 0; i < 60; i++) p = step({...NO_INPUT, takeoff: true, vertical: 1});
        assert.equal(p.mode, "air", `${id}: took off`);
        assert.ok(p.y > before + 1, `${id}: rose ${(p.y - before).toFixed(2)} m`);
        assert.ok(!Array.from(notices).some((n) => /round the wall/i.test(n)), `${id}: ${Array.from(notices).join(", ")}`);
        assert.equal(p.corrections ?? 0, 0, `${id}: corrections`);
    }
});
