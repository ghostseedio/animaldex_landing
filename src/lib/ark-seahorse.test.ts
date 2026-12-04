/**
 * SEAHORSE (the owner, 12-05: "check seahorses' locomotion is natural and as realistic as possible; if not give it a
 * signature player control and overall locomotion"): its paces and swim bladder (`seahorse.ts`, `species.ts`), the
 * current that carries it off its hold, its holds (F, and by itself idle by a stem: `seahorse-hold.ts`), the server's
 * check of all of it (`validate.ts`), the wild ones mostly held (`behaviour-profile.ts`, `behaviour-schedule.ts`, the
 * scene's water loop), and its look (`swim.ts` hippocampine: the dorsal fin's shimmer, the tail's curl held).
 */

import assert from "node:assert/strict";
import test from "node:test";
import {abilitiesOf} from "@/ark-control/species";
import {swimClimbRate, SWIM_FLOOR_CLEAR, type AnimalFacts} from "@/ark-control/rules";
import {CURRENT_MAX, HOLD_LOOK_M, holdTrySeconds, holdfastTarget, holdReach, holdSteer, isSeahorse, seaCurrentAt, seahorsePaces, wildDriftClock, wildDrifting, withCurrent, WILD_DRIFT_S, WILD_HOLD_S, type Holdfast} from "@/ark-control/seahorse";
import {NO_INPUT, type ControlInput} from "@/ark-control/movement";
import {newMotion, validatePose, type ValidateContext} from "@/ark-control/validate";
import type {PoseMessage} from "@/ark-control/protocol";
import {ControlMover, ControlWorld} from "@/ark-scene/control/mover";
import {holdfastIndex, SeahorseHold} from "@/ark-scene/control/seahorse-hold";
import {hudButtons} from "@/ark-scene/control/hud";
import {GridTerrain} from "@/lib/ark-control-fixtures";
import {behaviourProfile, swimSpeedOf} from "@/ark-scene/behaviour-profile";
import {swimBurst, swimCruise} from "@/ark-scene/behaviour-recipes";
import {locoStyle} from "@/ark-scene/locomotion/styles";
import {dorsalGain, softBody, swimGain, SWIM, tailBeatHz, type SoftBox} from "@/ark-scene/locomotion/swim";
import {l2BodyUniforms} from "@/ark-scene/locomotion/l2-scene";

const SEAHORSES = ["common-seahorse", "pot-bellied-seahorse", "pygmy-seahorse"];
const ID = "00000000-0000-4000-8000-0000000005e1";

test("seahorse: its kinds by slug, upright paces within the brief's 0.01-0.1 m/s, a dash under 0.15", () => {
    for (const slug of SEAHORSES) assert.ok(isSeahorse(slug), slug);
    for (const slug of ["weedy-seadragon", "dragonface-pipefish", "atlantic-salmon", "seahorse-like", ""]) assert.ok(!isSeahorse(slug), slug);
    for (const slug of SEAHORSES) {
        const a = abilitiesOf(slug);
        assert.ok(a.upright, `${slug}: upright`);
        const p = a.upright!;
        assert.ok(p.cruise >= 0.005 && p.cruise <= 0.1, `${slug} cruise ${p.cruise}`);
        assert.ok(p.dash > p.cruise && p.dash <= 0.15, `${slug} dash ${p.dash}`);
        assert.ok(p.bladder > 0 && p.bladder <= 0.04, `${slug} bladder ${p.bladder}`);
        assert.equal(a.swimCruise, p.cruise);
        assert.equal(a.swim, p.dash, `${slug}: its burst, not a fish's (a common seahorse burst at 1.67 m/s)`);
        assert.equal(swimClimbRate(a), p.bladder, "it rises and sinks by its swim bladder");
    }
    const common = abilitiesOf("common-seahorse");
    assert.ok(Math.abs(common.upright!.cruise - 0.35 * common.D) < 1e-9, "a third of a length a second");
    const salmon = abilitiesOf("atlantic-salmon");
    assert.equal(salmon.upright ?? null, null);
    assert.equal(swimClimbRate(salmon), salmon.swim * 0.5, "any other swimmer as before");
    assert.deepEqual(seahorsePaces(10), {cruise: 0.08, dash: 0.15, bladder: 0.04}, "capped whatever its size");
});

test("seahorse: the current is gentle, the same wherever it is asked, swings with the tide; its swim plus the current never past its cap", () => {
    for (let t = 0; t < 1200; t += 37) {
        for (const [x, z] of [[0, 0], [36, -4], [-120, 300]]) {
            const c = seaCurrentAt(x, z, t);
            const v = Math.hypot(c.x, c.z);
            assert.ok(v >= 0.3 * CURRENT_MAX - 1e-12 && v <= CURRENT_MAX + 1e-12, `${v}`);
            assert.deepEqual(seaCurrentAt(x, z, t), c, "pure");
        }
    }
    const a = seaCurrentAt(36, 0, 0);
    const b = seaCurrentAt(36, 0, 300);
    assert.ok(Math.abs(Math.atan2(a.x, a.z) - Math.atan2(b.x, b.z)) > 0.3, "the tide turns it");
    const sum = withCurrent({x: 0.1, z: 0}, {x: 0.02, z: 0}, 0.1);
    assert.ok(Math.abs(Math.hypot(sum.x, sum.z) - 0.1) < 1e-12, "held to its cap");
    assert.deepEqual(withCurrent({x: 0, z: 0}, {x: 0.01, z: 0}, 0.1), {x: 0.01, z: 0}, "still, it drifts at the current's speed");
});

test("seahorse: its hold is the nearest upright stem in reach, gripped at its own height on it; else the bed; else none", () => {
    const D = 0.16;
    const stems: Holdfast[] = [
        {kind: "brain", x: 0.2, y: -3, z: 0, height: 0.5},
        {kind: "seagrass", x: 0.6, y: -3, z: 0, height: 0.4},
        {kind: "kelp", x: -0.9, y: -3, z: 0, height: 3}
    ];
    const at = {x: 0, y: -2, z: 0};
    const t = holdfastTarget(stems, at, D, -3)!;
    assert.equal(t.on, "stem");
    assert.equal(t.kind, "kelp", "the kelp at its own height beats the seagrass a metre below it (a brain coral is no hold)");
    assert.ok(Math.abs(t.y - -2) < 1e-9, "gripped where it is on the stem");
    assert.ok(Math.abs(Math.hypot(t.x - -0.9, t.z) - D * 0.25) < 1e-9 && t.x > -0.9, "beside it on the side it came from");
    const low = holdfastTarget([stems[1]], {x: 0.6, y: -2.2, z: 0}, D, -3)!;
    assert.ok(Math.abs(low.y - (-3 + 0.4 * 0.8)) < 1e-9, "no higher than four fifths up a stem");
    const bed = holdfastTarget([], {x: 0, y: -2.5, z: 0}, D, -3)!;
    assert.equal(bed.on, "bed");
    assert.ok(bed.y > -3 + SWIM_FLOOR_CLEAR && bed.y < -2.9, "just over the bed, over a swimmer's floor");
    assert.equal(holdfastTarget([], {x: 0, y: -1, z: 0}, D, -3), null, "nothing in reach: the bed 2 m under");
    assert.equal(holdfastTarget([{kind: "kelp", x: HOLD_LOOK_M + 0.1, y: -3, z: 0, height: 3}], {x: 0, y: -1, z: 0}, D, -3), null, "a stem out of reach");
    assert.equal(holdfastTarget([{kind: "seagrass", x: 0.3, y: -3, z: 0, height: 0.4}], {x: 0, y: -1.2, z: 0}, D, -3), null, "a stem far below: no further down than across");
    assert.ok(holdTrySeconds({x: 0, y: -2, z: 0}, {x: 0, y: -3, z: 0}, D) > 1 / seahorsePaces(D).bladder, "time enough to sink to it");
    assert.equal(holdSteer({x: t.x, y: t.y, z: t.z}, t, D), null, "there: it holds");
    const steer = holdSteer(at, t, D)!;
    assert.ok(steer.dirX < -0.99 && steer.amount > 0, "toward it");
    const index = holdfastIndex([{kind: "kelp", variant: 2, x: 5, y: -4, z: 5, scale: 1}, {kind: "table", variant: 0, x: 5, y: -4, z: 5, scale: 1}], (it) => (it.kind === "kelp" ? 7.5 : 0.62) * it.scale);
    assert.deepEqual(index(5.5, 5, 1).map((h) => [h.kind, h.height]), [["kelp", 7.5]], "the index keeps holds only");
    assert.equal(index(9, 5, 1).length, 0);
});

/** A seahorse steered in the fixture's sea (x > 30: the bed falls 0.5 m a metre), every pose through the server's check. */
function steered(holds: Holdfast[], start: {x: number; z: number; yaw: number; y?: number; mode?: "swim"} = {x: 36, z: 0.3, yaw: 0}) {
    const world = ControlWorld.of({wild: {terrain: new GridTerrain()}});
    let clock = 1_000_000;
    const m = new ControlMover(world, {id: ID, slug: "common-seahorse", zone: "coral_reef", area: null}, start, {selfCheck: true, now: () => clock, holdfasts: (x, z, r) => holds.filter((h) => Math.hypot(h.x - x, h.z - z) <= r)});
    const run = (seconds: number, input: (i: number) => ControlInput = () => NO_INPUT) => {
        const n = Math.round(seconds * 60);
        for (let i = 0; i < n; i++) {
            clock += 1000 / 60;
            m.step(input(i), 1 / 60);
        }
    };
    return {m, run};
}

test("seahorse steered: F swims it to the stem and it holds on there; held it stays; a push lets go", () => {
    const probe = steered([]);
    const s0 = probe.m.state();
    assert.equal(s0.mode, "swim");
    const kelp: Holdfast = {kind: "kelp", x: 36.6, y: probe.m.terrainNow().height(36.6, 0.3), z: 0.3, height: 3};
    const {m, run} = steered([kelp]);
    run(1 / 60, () => ({...NO_INPUT, climb: true}));
    assert.equal(m.hurdleWord, "Swimming to a hold");
    run(40);
    const held = m.state();
    assert.ok(held.hold, "holding on");
    assert.equal(held.hold!.on, "stem");
    assert.equal(m.pose().clip, "perch");
    assert.equal(m.pose().speed, 0);
    assert.ok(Math.hypot(held.x - kelp.x, held.z - kelp.z) < 0.04 + holdReach(abilitiesOf("common-seahorse").D), `by the kelp: ${held.x}, ${held.z}`);
    assert.equal(m.hurdleWord, "Holding on: move to let go");
    run(20);
    assert.deepEqual([m.state().x, m.state().y, m.state().z], [held.x, held.y, held.z], "held, the current never moves it");
    const away = Math.atan2(held.x - kelp.x, held.z - kelp.z);
    assert.ok(Math.abs(Math.atan2(Math.sin(m.state().yaw - away), Math.cos(m.state().yaw - away))) < 0.05, "turned with its back to the kelp, its tail round it");
    run(1.5, () => ({...NO_INPUT, dirX: 1, dirZ: 0, amount: 1}));
    assert.equal(m.state().hold ?? null, null, "pushed: it lets go");
    assert.ok(m.state().x > held.x, "and swims");
    assert.equal(m.corrections, 0, "every pose passed the server's check");
});

test("seahorse steered: off its hold it drifts with the current; W at its slow pace; E up by its bladder, upright", () => {
    // (High in the water column (the bed 7 m down), nothing in reach: no hold to take by itself.)
    const {m, run} = steered([], {x: 44, z: 0.3, yaw: 0, y: -3, mode: "swim"});
    const a = abilitiesOf("common-seahorse");
    m.step({...NO_INPUT, vertical: 1}, 1 / 60);
    const s0 = m.state();
    run(20);
    const s1 = m.state();
    const drifted = Math.hypot(s1.x - s0.x, s1.z - s0.z);
    assert.ok(drifted > 0.3 * CURRENT_MAX * 20 * 0.8 && drifted < CURRENT_MAX * 20 * 1.05, `drifted ${drifted} m in 20 s`);
    assert.equal(s1.hold ?? null, null);
    run(10, () => ({...NO_INPUT, dirX: 0, dirZ: 1, amount: 1, run: true, sprint: true}));
    const s2 = m.state();
    const swum = Math.hypot(s2.x - s1.x, s2.z - s1.z);
    assert.ok(swum < (a.upright!.dash + CURRENT_MAX) * 10 + 1e-6 && swum > a.upright!.cruise * 3, `swum ${swum} m in 10 s`);
    run(3, () => ({...NO_INPUT, vertical: 1}));
    const s3 = m.state();
    const rose = s3.y - s2.y;
    assert.ok(rose > 0 && rose <= a.upright!.bladder * 3 + 1e-6, `rose ${rose} m in 3 s at its bladder's ${a.upright!.bladder} m/s`);
    assert.equal(m.pose().pitch, 0, "upright: no nose up");
    assert.equal(m.corrections, 0);
});

test("seahorse steered: it starts down among the seagrass, just over the bed; left there it holds on to the bottom", () => {
    const {m, run} = steered([]);
    const s = m.state();
    const bed = m.terrainNow().height(s.x, s.z);
    assert.ok(s.y - bed > 0.1 && s.y - bed < 0.3, `${s.y - bed} m over the bed`);
    run(9);
    assert.equal(m.state().hold?.on, "bed", "it sinks to the bottom by its bladder and holds on");
    assert.equal(m.corrections, 0);
});

test("seahorse steered: left alone by a stem it takes hold by itself", () => {
    const probe = steered([]);
    const s = probe.m.state();
    const grass: Holdfast = {kind: "seagrass", x: s.x + 0.2, y: s.y - 0.3, z: s.z, height: 0.6};
    const {m, run} = steered([grass]);
    run(6);
    assert.ok(m.state().hold, "it took hold");
    assert.equal(m.corrections, 0);
});

test("seahorse: the server rejects a seahorse at a fish's pace and takes one at its own", () => {
    const terrain = new GridTerrain();
    const facts: AnimalFacts = {id: ID, slug: "common-seahorse", zone: "coral_reef", area: null, enclosure: null};
    const c: ValidateContext = {a: abilitiesOf("common-seahorse"), facts, terrain, sig: null};
    const T0 = 1_000_000;
    const y = -2;
    const send = (speed: number, dy = 0) => {
        const m = newMotion({x: 38, y, z: 0, yaw: 0, pitch: 0, roll: 0, mode: "swim", clip: "swim", speed: 0}, T0);
        const out: string[] = [];
        let now = T0;
        for (let i = 1; i <= 100; i++) {
            now += 100;
            const p: PoseMessage = {seq: i, t: now, x: 38, y: y + dy * i * 0.1, z: speed * i * 0.1, yaw: 0, pitch: 0, roll: 0, mode: "swim", clip: "swim", speed, flags: 0};
            out.push(validatePose(m, p, now, c).kind);
        }
        return out;
    };
    assert.ok(send(0.06).every((k) => k === "accept"), "its cruise");
    const fast = send(0.6);
    const first = fast.findIndex((k) => k !== "accept");
    assert.ok(first >= 0 && first < 45, `0.6 m/s: a fish's, not a seahorse's (first refused at step ${first})`);
    assert.ok(send(0, 0.03).every((k) => k === "accept"), "rising by its bladder");
    assert.ok(send(0, 0.4).some((k) => k !== "accept"), "0.4 m/s up: as a fish rose before");
});

test("seahorse: the page's hold helper: F with nothing near says so; a push calls the swim to a hold off", () => {
    const hold = new SeahorseHold(0.16, () => [{kind: "kelp", x: 0.5, y: -3, z: 0, height: 3}], () => -3);
    const base = {x: 0, y: -2, z: 0, yaw: 0, pitch: 0, roll: 0, mode: "swim" as const, clip: "swim" as const, speed: 0, t: 0, vy: 0, switchUntil: 0, sprintTokens: 1, paddled: 0} as unknown as Parameters<SeahorseHold["step"]>[0];
    const aim = hold.step(base, {...NO_INPUT, climb: true}, 1 / 60);
    assert.ok(aim.input.amount > 0 && aim.input.dirX > 0.99 && !aim.input.climb);
    assert.ok(hold.aiming());
    const off = hold.step({...base, t: 0.1}, {...NO_INPUT, dirX: -1, amount: 1}, 1 / 60);
    assert.equal(hold.aiming(), null);
    assert.equal(off.input.dirX, -1);
    const none = new SeahorseHold(0.16, () => [], () => -10);
    assert.equal(none.step(base, {...NO_INPUT, climb: true}, 1 / 60).word, "Nothing to hold on to here");
    assert.deepEqual(hudButtons({canFly: false, canBurrow: false, upright: abilitiesOf("common-seahorse").upright}, "swim").find((b) => b.id === "climb"), {id: "climb", held: false, label: "Hold on"});
    assert.equal(hudButtons(abilitiesOf("atlantic-salmon"), "swim").find((b) => b.id === "climb"), undefined);
});

test("seahorse wild: drifting between holds at its slow pace, held three quarters of the time", () => {
    for (const slug of SEAHORSES) {
        const p = behaviourProfile(slug);
        const a = abilitiesOf(slug);
        const wild = swimSpeedOf(p, a.D);
        assert.ok(wild > 0 && wild < a.upright!.cruise, `${slug}: ${wild} m/s (it was 0.15 for a common seahorse)`);
        assert.equal(swimCruise(p, a.D), wild);
        assert.equal(swimBurst(p, a.D), a.upright!.dash);
    }
    let drifting = 0;
    const N = 12000;
    for (let i = 0; i < N; i++) drifting += wildDrifting(i * 0.1, 0.37);
    const share = drifting / N;
    assert.ok(share > 0.2 && share < WILD_DRIFT_S / (WILD_HOLD_S + WILD_DRIFT_S) + 1e-9, `drifting ${share}`);
    let last = wildDriftClock(0, 0.81);
    for (let t = 0.25; t < 400; t += 0.25) {
        const c = wildDriftClock(t, 0.81);
        assert.ok(c >= last && c - last <= 0.25 + 1e-9, "its drift clock never jumps and never runs back");
        if (wildDrifting(t, 0.81) === 0 && wildDrifting(t - 0.25, 0.81) === 0) assert.ok(Math.abs(c - last) < 1e-9, "held, it stands still");
        last = c;
    }
    assert.ok(Math.abs(wildDriftClock(3 * (WILD_HOLD_S + WILD_DRIFT_S), 0) - 3 * WILD_DRIFT_S) < 1e-9);
});

test("seahorse look: hippocampine, the dorsal fin shimmers behind the trunk, the body still; held, the fin rests and the tail curls in", () => {
    const backs: Record<string, number> = {"common-seahorse": 0.49, "pot-bellied-seahorse": 0.19, "pygmy-seahorse": 0.55};
    for (const slug of SEAHORSES) {
        const style = locoStyle(slug, "fish");
        assert.equal(style.swim, "hippocampine", slug);
        assert.equal(style.swimShape, backs[slug]);
        const u = l2BodyUniforms(slug, {motion: {kind: "swim", axis: "x", amplitude: 0.072, period: 2, waves: 0.8}} as never);
        assert.equal(u?.motionFin, 6, "the dorsal branch of the shader");
        assert.equal(u?.motionHead, backs[slug]);
    }
    // Its true fin rate (Ashley-Ross 2002: 30-42 Hz) hovering and slow.
    assert.ok(tailBeatHz(0, "hippocampine") >= 30 && tailBeatHz(0.35, "hippocampine") <= 70);
    assert.equal(dorsalGain(0), 0, "still: held, the fin rests");
    assert.equal(dorsalGain(0.2), 1);
    assert.equal(swimGain(0, "hippocampine", 0.16), 0);
    // The common seahorse's box (its live near: x ±0.124, y ±0.61, z ±0.5).
    const box: SoftBox = {rear: -0.5, mid: 0, bottom: -0.608, top: 0.609, span: 0.124};
    const j = backs["common-seahorse"];
    const H = box.top - box.bottom;
    const at = (h: number) => box.bottom + h * H;
    const finPoint: [number, number, number] = [0, at(0.5), box.rear + (j - 0.08)];
    const trunkPoint: [number, number, number] = [0.06, at(0.5), box.rear + (j + 0.1)];
    const tailTip: [number, number, number] = [0, at(0.02), box.rear + 0.1];
    let finMoved = 0;
    for (let k = 0; k < 16; k++) {
        const beat = (k / 16) * Math.PI * 2;
        finMoved = Math.max(finMoved, Math.abs(softBody("hippocampine", finPoint, beat, box, 1, j)[0] - finPoint[0]));
        assert.deepEqual(softBody("hippocampine", trunkPoint, beat, box, 1, j), trunkPoint, "the trunk still");
        assert.deepEqual(softBody("hippocampine", tailTip, beat, box, 1, j), tailTip, "swimming: the tail as it is");
        assert.deepEqual(softBody("hippocampine", finPoint, beat, box, 0, j), finPoint, "held: the fin rests");
    }
    assert.ok(finMoved > 0.02 && finMoved < 0.08 * SWIM.hippocampine.tip * 2.5, `the fin's rays swing ${finMoved}`);
    const curled = softBody("hippocampine", tailTip, 0, box, 0, j);
    assert.ok(Math.hypot(curled[1] - tailTip[1], curled[2] - tailTip[2]) > 0.05, "held: the tail draws in its curl");
});
