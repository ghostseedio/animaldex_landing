/**
 * Lane SURFACES (coordinator 70, 12-04, resume14 item 2.6; PC-FEEL resume8 item 6): a goat or an ibex pushed at a rock
 * face too steep to walk jumps ledge to ledge, up and down, within its own jump (`ark-control/ledge-jump.ts`), every pose
 * accepted by the server's check; a face higher than its jump stops it as before, and other kinds are stopped by the
 * faces as before. A wild one's path takes the same jumps (`ark-scene/wild-ledges.ts`).
 */
import assert from "node:assert/strict";
import test from "node:test";
import {abilitiesOf} from "@/ark-control/species";
import {jumpArc, jumpOf, JUMP_RECORDS} from "@/ark-control/jump";
import {ledgeAhead, ledgeJumper} from "@/ark-control/ledge-jump";
import {leapCooldownOf} from "@/ark-control/ledge-kinds";
import {LEAP_COOLDOWN_S, LEDGE_COOLDOWN_S} from "@/ark-control/meters";
import {NO_INPUT, startMover, stepMover, type ControlInput, type MoveContext} from "@/ark-control/movement";
import {newMotion, validatePose} from "@/ark-control/validate";
import {GridTerrain} from "@/lib/ark-control-fixtures";
import {ledgeHops} from "@/ark-scene/wild-ledges";

const T0 = 1_000_000;

/**
 * The fixture with a stair of rock ledges across the grass strip (z 12 to 18), rising east: each face `rise` m up over
 * 0.12 m (steeper than any walker's limit, a mountain animal's 2.4 too), the ledges 5 m deep (its jump's cooldown, 0.8 s,
 * carries a running mountain goat 2 m on from where it lands, 3 m past its take-off); a last face `last` m up.
 */
class LedgeTerrain extends GridTerrain {
    constructor(readonly rise = 0.45, readonly last = 0.45, readonly faces = [-10, -5, 0, 5]) {
        super();
    }
    ground(x: number, z: number): number {
        if (z > 12 && z < 18 && x > -25 && x < 25) {
            const faces = this.faces;
            let y = 0.5;
            faces.forEach((f, i) => {
                const h = i === faces.length - 1 ? this.last : this.rise;
                y += h * Math.min(Math.max((x - f) / 0.12, 0), 1);
            });
            return y;
        }
        return super.ground(x, z);
    }
}

function run(slug: string, dirX: number, o: {rise?: number; last?: number; seconds?: number; x0?: number; faces?: number[]} = {}) {
    const terrain = new LedgeTerrain(o.rise, o.last, o.faces);
    const a = abilitiesOf(slug);
    const c: MoveContext = {a, facts: {id: `t-${slug}`, slug, zone: "mountains", area: null, enclosure: null, pen: null}, terrain, sig: null, smooth: true};
    const x0 = o.x0 ?? (dirX > 0 ? -13 : 8);
    let s = startMover({x: x0, y: terrain.ground(x0, 15), z: 15, yaw: dirX > 0 ? Math.PI / 2 : -Math.PI / 2, mode: "ground"}, c);
    const m = newMotion(s, T0);
    const rejected: string[] = [];
    const said = new Set<string>();
    let jumps = 0;
    for (let i = 1; i <= (o.seconds ?? 12) * 60; i++) {
        const steer: ControlInput = {...NO_INPUT, dirX, amount: 1};
        const call = ledgeAhead(s, steer, c);
        if (call.say) said.add(call.say);
        if (call.input.jump) jumps++;
        s = stepMover(s, call.input, 1 / 60, c);
        if (i % 6 !== 0) continue;
        const now = T0 + Math.round((i / 60) * 1000);
        const v = validatePose(m, {seq: (m.last.seq + 1) & 0xffff, t: now, x: s.x, y: s.y, z: s.z, yaw: s.yaw, pitch: s.pitch, roll: s.roll, mode: s.mode, clip: s.clip, speed: s.speed, flags: 0}, now, c);
        if (v.kind === "reject") rejected.push(`${(i / 60).toFixed(2)} ${v.reason} ${s.clip} x ${s.x.toFixed(2)} y ${s.y.toFixed(2)}`);
    }
    return {s, rejected, said, jumps, a};
}

test("who: goats, ibex, the chamois, tahrs, the cliff sheep; the mountain goat's measured bound", () => {
    for (const slug of ["alpine-ibex", "mountain-goat", "chamois", "markhor", "siberian-ibex", "himalayan-tahr", "domestic-goat", "bighorn-sheep", "barbary-sheep"]) {
        assert.ok(ledgeJumper(slug), slug);
        assert.ok(abilitiesOf(slug).maxSlope >= 1.5, `${slug} walks a 56 degree slope`);
    }
    for (const slug of ["domestic-sheep", "red-deer", "snow-leopard", "gelada", "red-fox"]) assert.ok(!ledgeJumper(slug), slug);
    assert.equal(JUMP_RECORDS["mountain-goat"].length, 3.5);
    const j = jumpOf(abilitiesOf("mountain-goat"))!;
    assert.ok(Math.abs(j.length - 3.5) < 1e-9 && Math.abs(j.height - 3.5 / 3) < 1e-9);
});

test("an ibex pushed up a stair of rock faces jumps ledge to ledge to the top; every pose accepted", () => {
    for (const slug of ["alpine-ibex", "mountain-goat", "chamois"]) {
        const r = run(slug, 1);
        assert.deepEqual(r.rejected, [], slug);
        assert.ok(r.jumps >= 4, `${slug} jumps ${r.jumps}`);
        assert.ok(r.s.x > 5.3 && r.s.y > 0.5 + 4 * 0.45 - 0.05, `${slug} at the top: x ${r.s.x.toFixed(2)} y ${r.s.y.toFixed(2)}`);
        assert.ok(r.said.has("Up onto the ledge"), slug);
    }
});

test("and back down them, no further than its jump each time; every pose accepted", () => {
    const r = run("alpine-ibex", -1);
    assert.deepEqual(r.rejected, []);
    assert.ok(r.said.has("Down to the ledge"), JSON.stringify(Array.from(r.said)));
    assert.ok(r.s.x < -10.2 && r.s.y < 0.6, `at the bottom: x ${r.s.x.toFixed(2)} y ${r.s.y.toFixed(2)}`);
});

test("a face higher than its jump stops it; a sheep or a deer is stopped by the faces as before", () => {
    const ibex = abilitiesOf("alpine-ibex");
    const tall = jumpArc(jumpOf(ibex)!, ibex.run, ibex.run).height + 0.4;
    const high = run("alpine-ibex", 1, {last: tall});
    assert.deepEqual(high.rejected, []);
    assert.ok(high.s.x < 5.05 && high.s.y < 0.5 + 3 * 0.45 + 0.05, `under the tall face: x ${high.s.x.toFixed(2)} y ${high.s.y.toFixed(2)}`);
    for (const slug of ["domestic-sheep", "red-deer"]) {
        const r = run(slug, 1);
        assert.equal(r.jumps, 0, slug);
        assert.ok(r.s.x < -9.8, `${slug} below the first face: x ${r.s.x.toFixed(2)}`);
    }
});

test("wild: its path's steps up and down the faces become hops within its jump, the same rule", () => {
    const t = new LedgeTerrain();
    const h = (x: number, z: number) => t.ground(x, z);
    const ibex = abilitiesOf("alpine-ibex");
    const reach = jumpArc(jumpOf(ibex)!, ibex.run, ibex.run);
    const path = [
        {x: -13, z: 15},
        {x: 8, z: 15}
    ];
    const hops = ledgeHops(h, path, {height: reach.height, length: reach.length}, 2.4);
    assert.ok(hops && hops.length === 4, JSON.stringify(hops));
    for (const hop of hops!) {
        assert.ok(hop.b - hop.a <= reach.length + 1e-6 && hop.b > hop.a, JSON.stringify(hop));
        assert.ok(hop.y1 - hop.y0 > 0.4 && hop.y1 - hop.y0 <= reach.height, JSON.stringify(hop));
    }
    const tooHigh = new LedgeTerrain(0.45, reach.height + 0.4);
    assert.equal(ledgeHops((x, z) => tooHigh.ground(x, z), path, {height: reach.height, length: reach.length}, 2.4), null, "a face it can't jump: no way that way");
});

test("a goat chains ledge hops: its next jump may start a quarter second after it lands, every other kind's after 0.8 s", () => {
    // (Coordinator 70, 2026-12-04: the cooldown, counted from landing as before, is a ledge jumper's own: 0.25 s.)
    assert.equal(leapCooldownOf("alpine-ibex"), LEDGE_COOLDOWN_S);
    assert.equal(leapCooldownOf("mountain-goat"), LEDGE_COOLDOWN_S);
    assert.equal(leapCooldownOf("red-deer"), LEAP_COOLDOWN_S);
    assert.equal(leapCooldownOf("domestic-sheep"), LEAP_COOLDOWN_S);
    // Faces 2.5 m apart (its run's arc is 2.4 m long): with the old 0.8 s a running ibex (4.1 m/s) went 3.3 m on its
    // feet before it could jump again, past the next face's take-off; now it bounds up the stair, every pose accepted by
    // the server's check.
    const faces = [-8, -5.5, -3, -0.5];
    const top = 0.5 + 0.45 * faces.length;
    const r = run("alpine-ibex", 1, {faces, x0: -11, seconds: 8});
    assert.deepEqual(r.rejected, []);
    assert.ok(r.jumps >= faces.length, `jumps ${r.jumps}`);
    assert.ok(Math.abs(r.s.y - top) < 0.05 && r.s.x > -0.5, `at the top: y ${r.s.y.toFixed(2)} x ${r.s.x.toFixed(2)}`);
});
