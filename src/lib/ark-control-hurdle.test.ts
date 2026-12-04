import assert from "node:assert/strict";
import test from "node:test";
import {abilitiesOf} from "@/ark-control/species";
import {hurdleAhead} from "@/ark-control/hurdle";
import {NO_INPUT, startMover, stepMover, type ControlInput, type MoveContext} from "@/ark-control/movement";
import {SolidIndex, type Solid} from "@/ark-control/solids";
import {newMotion, validatePose} from "@/ark-control/validate";
import type {Terrain} from "@/ark-control/terrain";
import {GridTerrain} from "@/lib/ark-control-fixtures";

const T0 = 1_000_000;

/** The fixture's grassland with one solid in it (ground 0.5 m up there). */
function withSolid(solid: Solid): Terrain {
    const grid = new GridTerrain();
    return {island: grid.island, half: grid.half, cell: (x, z) => grid.cell(x, z), height: (x, z) => grid.height(x, z), solids: new SolidIndex([solid])};
}

/**
 * Runs a kind east at a log across its way, steering only (no Space), the live mover's way: `hurdleAhead` then
 * `stepMover`, every pose at 10 Hz through the server's own check. Where it got to, what the HUD said, and the
 * server's rejections.
 */
function runAt(slug: string, top: number, seconds = 5, hurdle?: Solid) {
    const log: Solid = hurdle ?? {kind: "log", id: "log:test", y0: 0.3, y1: 0.5 + top, gap: 0, shape: "segment", ax: -10, az: -33, bx: -10, bz: -27, r: 0.25};
    const terrain = withSolid(log);
    const a = abilitiesOf(slug);
    const c: MoveContext = {a, facts: {id: `t-${slug}`, slug, zone: "grassland", area: null, enclosure: null, pen: null}, terrain, sig: null, smooth: true};
    let s = startMover({x: -10 - 2.5 - a.radius, y: 0.5, z: -30, yaw: Math.PI / 2, mode: "ground"}, c);
    const m = newMotion(s, T0);
    const said = new Set<string>();
    const rejected: string[] = [];
    let jumps = 0;
    for (let i = 1; i <= seconds * 60; i++) {
        const steer: ControlInput = {...NO_INPUT, dirX: 1, amount: 1, run: true};
        const call = hurdleAhead(s, steer, c);
        if (call.say) said.add(call.say);
        if (call.input.jump) jumps++;
        s = stepMover(s, call.input, 1 / 60, c);
        if (i % 6 !== 0) continue;
        const now = T0 + Math.round((i / 60) * 1000);
        const v = validatePose(m, {seq: (m.last.seq + 1) & 0xffff, t: now, x: s.x, y: s.y, z: s.z, yaw: s.yaw, pitch: s.pitch, roll: s.roll, mode: s.mode, clip: s.clip, speed: s.speed, flags: 0}, now, c);
        if (v.kind === "reject") {
            rejected.push(`${(i / 60).toFixed(2)} ${v.reason} ${s.mode} ${s.clip} x ${s.x.toFixed(2)} y ${s.y.toFixed(2)}`);
            s = {...s, x: m.last.x, y: m.last.y, z: m.last.z, mode: m.last.mode, speed: 0};
        }
    }
    return {x: s.x, z: s.z, said: Array.from(said), rejected, jumps};
}

test("PC-FEEL item 6 live: steered into a log it can clear, it jumps it without Space, every pose accepted by the server's check", () => {
    for (const [slug, top] of [["red-deer", 0.8], ["red-fox", 0.4], ["domestic-cat", 0.4], ["impala", 0.9]] as const) {
        const r = runAt(slug, top);
        assert.ok(r.x > -9, `${slug}: over a ${top} m log to x ${r.x.toFixed(2)} (${r.said.join("; ")})`);
        assert.ok(r.jumps >= 1, `${slug}: it jumped on its own`);
        assert.ok(r.said.some((w) => w === "Over the log"), `${slug}: the HUD says "Over the log": ${r.said.join("; ")}`);
        assert.deepEqual(r.rejected, [], `${slug}: none of its poses corrected`);
    }
});

test("PC-FEEL item 6 live: a climber clambers over a log it can hold (the core's climb), no jump needed, never corrected", () => {
    const r = runAt("chimpanzee", 0.5);
    assert.ok(r.x > -9, `over to x ${r.x.toFixed(2)}`);
    assert.deepEqual(r.rejected, []);
});

test("PC-FEEL item 6 live: a log too high for its kind is not tried; it goes round it (steering item 5) and the HUD says why", () => {
    const r = runAt("red-fox", 2.0, 5);
    assert.ok(r.x > -9 && Math.abs(r.z + 30) > 3, `round the end of a 2 m log: (${r.x.toFixed(2)}, ${r.z.toFixed(2)})`);
    assert.equal(r.jumps, 0);
    assert.ok(r.said.includes("Too high to jump: going round the log"), r.said.join("; "));
    assert.deepEqual(r.rejected, []);
});

/** A low boulder on the way (a rock, round, its top `top` over the ground). */
const boulder = (top: number, radius = 0.5): Solid => ({kind: "rock", id: "rock:test", y0: 0.3, y1: 0.5 + top, gap: 0, shape: "circle", x: -10 + radius, z: -30, r: radius});

test("PC-FEEL steering item 5: an ostrich, a wolf and a dog run at a fallen log and a low boulder and jump each on their own; never corrected", () => {
    for (const slug of ["ostrich", "gray-wolf", "domestic-dog"]) {
        for (const [name, hurdle] of [["log", undefined], ["boulder", boulder(0.4, 0.35)]] as const) {
            const r = runAt(slug, 0.45, 5, hurdle);
            assert.ok(r.x > -8.5, `${slug} over the ${name} to x ${r.x.toFixed(2)} (${r.said.join("; ")})`);
            // (The ostrich, 2.4 m tall, steps over a 0.45 m boulder or log: a rock's or a log's top under half its height is a
            // step, `rockStepUp`. At its run from the stats (SURFACES b037bf030: 50 km/h) it strides on and over the log in
            // the step; it took the jump at its old 32 km/h only as its take-off window then fell on a frame.)
            if (slug !== "ostrich") assert.ok(r.jumps >= 1, `${slug}: jumped the ${name} on its own`);
            assert.ok(Math.abs(r.z + 30) < 0.5, `${slug}: straight over the ${name}, not round it (z ${r.z.toFixed(2)})`);
            assert.deepEqual(r.rejected, [], `${slug} at the ${name}: none of its poses corrected`);
        }
    }
});

test("PC-FEEL steering item 5: a tortoise can't jump: at a log or a boulder it goes round, the HUD saying so; never corrected", () => {
    const short: Solid = {kind: "log", id: "log:short", y0: 0.3, y1: 0.75, gap: 0, shape: "segment", ax: -10, az: -30.8, bx: -10, bz: -29.2, r: 0.2};
    for (const [name, hurdle] of [["log", short], ["boulder", boulder(0.45, 0.4)]] as const) {
        const r = runAt("leopard-tortoise", 0.45, 40, hurdle);
        assert.equal(r.jumps, 0, `no jump at the ${name}`);
        assert.ok(r.x > -8.8, `round the ${name} to (${r.x.toFixed(2)}, ${r.z.toFixed(2)}) (${r.said.join("; ")})`);
        assert.ok(r.said.includes(`It can't jump: going round the ${name === "log" ? "log" : "rock"}`), r.said.join("; "));
        assert.deepEqual(r.rejected, [], `${name}: none of its poses corrected`);
    }
});
