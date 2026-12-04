/**
 * Lane SURFACES (coordinator 70, 12-04, resume14 item 2.3; PC-FEEL resume8 item 3): a frog or toad pushed at the water
 * from the bank leaps in without Space (`ark-control/water-leap.ts`), on its own jump, every pose accepted by the server's
 * check; a wild one's way into the water is the same leap (`waterLeapLeg`, the schedule's enter leg). Frogs swim.
 */
import assert from "node:assert/strict";
import test from "node:test";
import {abilitiesOf} from "@/ark-control/species";
import {behaviourProfile} from "@/ark-scene/behaviour-profile";
import {amphibious} from "@/ark-scene/behaviour-schedule";
import {waterLeapAhead, waterLeapLeg, waterLeaper, frogSwims} from "@/ark-control/water-leap";
import {jumpArc, jumpOf} from "@/ark-control/jump";
import {NO_INPUT, startMover, stepMover, type ControlInput, type MoveContext} from "@/ark-control/movement";
import {newMotion, validatePose} from "@/ark-control/validate";
import {GridTerrain} from "@/lib/ark-control-fixtures";

const T0 = 1_000_000;

/** The fixture's pond (centre -20, -20, 8 m across, 2 m deep; the bank 0.5 m up): its north edge at z = -12, walked south. */
function runAtPond(slug: string, seconds = 3) {
    const terrain = new GridTerrain();
    const a = abilitiesOf(slug);
    const c: MoveContext = {a, facts: {id: `t-${slug}`, slug, zone: "grassland", area: null, enclosure: null, pen: null}, terrain, sig: null, smooth: true};
    let s = startMover({x: -20, y: 0.5, z: -11.8 + a.radius, yaw: Math.PI, mode: "ground"}, c);
    const m = newMotion(s, T0);
    const said = new Set<string>();
    const rejected: string[] = [];
    let jumps = 0;
    let airborne = 0;
    for (let i = 1; i <= seconds * 60; i++) {
        const steer: ControlInput = {...NO_INPUT, dirZ: -1, amount: 1};
        const call = waterLeapAhead(s, steer, c);
        if (call.say) said.add(call.say);
        if (call.input.jump) jumps++;
        s = stepMover(s, call.input, 1 / 60, c);
        if (s.leaping) airborne++;
        if (i % 6 !== 0) continue;
        const now = T0 + Math.round((i / 60) * 1000);
        const v = validatePose(m, {seq: (m.last.seq + 1) & 0xffff, t: now, x: s.x, y: s.y, z: s.z, yaw: s.yaw, pitch: s.pitch, roll: s.roll, mode: s.mode, clip: s.clip, speed: s.speed, flags: 0}, now, c);
        if (v.kind === "reject") rejected.push(`${(i / 60).toFixed(2)} ${v.reason} ${s.mode} ${s.clip} z ${s.z.toFixed(2)} y ${s.y.toFixed(2)}`);
    }
    return {s, said: Array.from(said), rejected, jumps, airborne};
}

test("frogs and toads swim and leap in; nobody else leaps in", () => {
    for (const slug of ["common-frog", "american-bullfrog", "cane-toad", "marsh-frog"]) {
        assert.ok(frogSwims(slug) && abilitiesOf(slug).canSwim, `${slug} swims`);
        assert.ok(waterLeaper(abilitiesOf(slug)), `${slug} leaps in`);
    }
    for (const slug of ["red-fox", "green-iguana", "mallard"]) assert.equal(waterLeaper(abilitiesOf(slug)), null, slug);
    // (No tadpole stage, in their own words: they stay on land, steered or wild.)
    for (const slug of ["desert-rain-frog", "hamiltons-frog", "turtle-frog"]) assert.equal(frogSwims(slug), false, slug);
});

test("wild frogs and toads swim by their profiles (order Anura), the ones with no tadpole stage aside", () => {
    for (const slug of ["common-frog", "american-bullfrog", "cane-toad", "wood-frog", "golden-poison-frog"]) {
        const p = behaviourProfile(slug);
        assert.ok(p.moves.includes("swim") && p.water === "amphibian" && amphibious(p), slug);
    }
    for (const slug of ["desert-rain-frog", "hamiltons-frog", "turtle-frog"]) assert.ok(!behaviourProfile(slug).moves.includes("swim"), slug);
});

test("steered at the pond from its bank, a frog leaps in on its own (no Space) and swims; every pose the server's", () => {
    for (const slug of ["common-frog", "american-bullfrog", "marsh-frog"]) {
        const r = runAtPond(slug);
        assert.ok(r.jumps >= 1 && r.airborne > 3, `${slug}: it leapt (${r.jumps} calls, ${r.airborne} frames in the air)`);
        assert.ok(r.said.includes("Into the water"), r.said.join("; "));
        assert.ok(r.s.mode === "paddle" || r.s.mode === "swim", `${slug} ends in the water: ${r.s.mode} z ${r.s.z.toFixed(2)}`);
        assert.deepEqual(r.rejected, [], `${slug}: none of its poses corrected`);
    }
    // A fox walks in (no leap): its way in is as before.
    const fox = runAtPond("red-fox");
    assert.equal(fox.jumps, 0);
});

test("a wild frog's way into the water is the same leap: its arc's height and time for the reach", () => {
    const a = abilitiesOf("common-frog");
    const arc = jumpArc(jumpOf(a)!, Math.max(a.run, a.walk), Math.max(a.run, a.walk));
    const leg = waterLeapLeg(a, arc.length)!;
    assert.ok(Math.abs(leg.height - arc.height) < 1e-9 && Math.abs(leg.seconds - arc.time) < 1e-9, JSON.stringify({leg, arc}));
    // Shorter than its leap: lower and quicker; never a slow slide (a fox's 2.2 s and up).
    const short = waterLeapLeg(a, arc.length / 2)!;
    assert.ok(short.height < leg.height && short.seconds < leg.seconds && short.seconds < 1);
    assert.equal(waterLeapLeg(abilitiesOf("red-fox"), 0.6), null);
});
