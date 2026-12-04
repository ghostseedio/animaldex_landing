import assert from "node:assert/strict";
import test from "node:test";
import {startMover, stepMover, NO_INPUT, type ControlInput, type MoverState} from "@/ark-control/movement";
import {newMotion, validatePose, type Motion} from "@/ark-control/validate";
import {jumpArc, jumpBounds, jumpOf} from "@/ark-control/jump";
import {abilitiesOf} from "@/ark-control/species";
import {drainKind, LEAP_COOLDOWN_S} from "@/ark-control/meters";
import type {AnimalFacts} from "@/ark-control/rules";
import {GridTerrain} from "@/lib/ark-control-fixtures";

/** The test island with a log across the way: 0.45 m high, 1 m deep (z ∈ [−27, −26)), for x ∈ [−14, −6). */
class LogTerrain extends GridTerrain {
    ground(x: number, z: number): number {
        if (x >= -14 && x < -6 && z >= -27 && z < -26) return 0.95;
        return super.ground(x, z);
    }
}

const FOX = abilitiesOf("red-fox");
const facts = (slug: string): AnimalFacts => ({id: "00000000-0000-4000-8000-0000000000f0", slug, zone: "grassland", area: null, enclosure: null, pen: null});

/** The page's mover at 60 Hz, its pose checked by the server's validator at 10 Hz; every verdict and where it ended. */
function drive(terrain: GridTerrain, slug: string, start: {x: number; z: number; yaw: number}, script: (t: number) => ControlInput, seconds: number) {
    const a = abilitiesOf(slug);
    const ctx = {a, facts: facts(slug), terrain, sig: null};
    let s: MoverState = startMover({x: start.x, y: terrain.height(start.x, start.z), z: start.z, yaw: start.yaw, mode: "ground"}, ctx);
    const motion: Motion = newMotion(s, 0);
    const rejected: string[] = [];
    let top = s.y;
    let leaped = false;
    let seq = 0;
    for (let i = 1; i <= seconds * 60; i++) {
        const t = (i * 1000) / 60;
        s = stepMover(s, script(t), 1 / 60, ctx);
        top = Math.max(top, s.y - terrain.height(s.x, s.z));
        leaped ||= s.clip === "leap";
        if (i % 6 === 0) {
            const v = validatePose(motion, {...s, seq: ++seq, t, flags: 0}, t, ctx);
            if (v.kind === "reject") rejected.push(`${v.reason} at ${t.toFixed(0)} ms (${s.x.toFixed(2)}, ${s.y.toFixed(2)}, ${s.z.toFixed(2)})`);
        }
    }
    return {s, rejected, top, leaped, motion};
}

const toward = (dirX: number, dirZ: number, jumpAt: number | null, run = true) => (t: number): ControlInput => ({...NO_INPUT, dirX, dirZ, amount: 1, run, jump: jumpAt !== null && t >= jumpAt && t < jumpAt + 17});

test("jump: who jumps and how far, by the data first (hunt acts, signature recipes, land gaits), else the body plan", () => {
    assert.equal(jumpOf(FOX)?.kind, "leaper", "the fox's hunt act is a leap");
    assert.equal(jumpOf(abilitiesOf("domestic-cat"))?.kind, "leaper", "the cat's is a pounce");
    assert.equal(jumpOf(abilitiesOf("african-bush-elephant")), null, "elephants can't jump");
    assert.equal(jumpOf(abilitiesOf("roman-snail")), null);
    assert.equal(jumpOf(abilitiesOf("atlantic-salmon")), null, "no fish on land");
    assert.equal(jumpOf(abilitiesOf("american-bullfrog"))?.kind, "amphibian_leap");
    const fox = jumpOf(FOX)!;
    assert.ok(fox.length > 2 && fox.length <= 4 && fox.height > 0.7 && fox.height <= 1.3, `the fox: ${fox.length.toFixed(1)} m long, ${fox.height.toFixed(1)} m high`);
    const standing = jumpArc(fox, 0, FOX.run);
    const running = jumpArc(fox, FOX.run, FOX.run);
    assert.ok(running.length > standing.length * 1.4 && running.height > standing.height, "a run-up goes further and higher");
    assert.equal(drainKind("ground", "leap", 2, FOX), "leap", "a jump costs stamina");
});

test("jump: a fox can't walk over a log, but jumps it and lands; every pose passes the server's check", () => {
    const terrain = new LogTerrain();
    const walk = drive(terrain, "red-fox", {x: -10, z: -30, yaw: 0}, toward(0, 1, null), 3);
    assert.ok(walk.s.z < -27, `stopped at the log: z ${walk.s.z.toFixed(2)}`);
    // A run at it, and a jump just short of it.
    const a = FOX;
    const ctx = {a, facts: facts("red-fox"), terrain, sig: null};
    let s = startMover({x: -10, y: 0.5, z: -32, yaw: 0, mode: "ground"}, ctx);
    const motion = newMotion(s, 0);
    const rejected: string[] = [];
    let seq = 0;
    let top = 0;
    let wasLeaping = false;
    let landedAt: number | null = null;
    for (let i = 1; i <= 240; i++) {
        const t = (i * 1000) / 60;
        // (Taken half a metre short of the log: the leap goes at its own pace (3.1 m/s for a fox), not the run's, which is
        // the gallop's cover since the gallop covers (8.9 m/s); a quarter second of that run short, it landed on the log's face.)
        const jump = !wasLeaping && landedAt === null && s.z > -28.1;
        s = stepMover(s, {...NO_INPUT, dirZ: 1, amount: 1, run: true, jump}, 1 / 60, ctx);
        if (s.leaping) wasLeaping = true;
        if (wasLeaping && !s.leaping && landedAt === null) landedAt = t;
        top = Math.max(top, s.y);
        if (i % 6 === 0) {
            const v = validatePose(motion, {...s, seq: ++seq, t, flags: 0}, t, ctx);
            if (v.kind === "reject") rejected.push(`${v.reason} at ${t.toFixed(0)} ms (${s.z.toFixed(2)}, ${s.y.toFixed(2)})`);
        }
    }
    assert.ok(wasLeaping, "it jumped");
    assert.ok(landedAt !== null, "and landed");
    assert.ok(top > 0.95, `over the log's top: ${top.toFixed(2)} m`);
    assert.ok(s.z > -25, `beyond the log: z ${s.z.toFixed(2)}`);
    assert.equal(s.mode, "ground");
    assert.deepEqual(rejected, [], "the server accepted every pose");
});

test("jump: nothing jumps through a wall, and the server refuses an arc through it or higher than its kind's", () => {
    const terrain = new GridTerrain();
    // At the wall (x ∈ [0, 1)): the fox jumps at it from just short and drops at its foot.
    const at = drive(terrain, "red-fox", {x: -3, z: 0, yaw: Math.PI / 2}, toward(1, 0, 400), 3);
    assert.ok(at.leaped, "it jumped");
    assert.ok(at.s.x < 0, `still this side of the wall: x ${at.s.x.toFixed(2)}`);
    assert.deepEqual(at.rejected, []);
    // A made-up arc through the wall, and one higher than a fox's: both refused.
    const ctx = {a: FOX, facts: facts("red-fox"), terrain, sig: null};
    const from = startMover({x: -0.4, y: 0.5, z: 0, yaw: Math.PI / 2, mode: "ground"}, ctx);
    const through = newMotion(from, 0);
    const pose = (x: number, y: number, t: number, seq: number) => ({...from, x, y, clip: "leap" as const, seq, t, flags: 0});
    assert.equal(validatePose(through, pose(-0.1, 0.9, 100, 1), 100, ctx).kind, "accept", "the take-off");
    const v = validatePose(through, pose(0.5, 1.2, 300, 2), 300, ctx);
    assert.ok(v.kind === "reject" && v.reason === "terrain", `through the wall: ${JSON.stringify(v)}`);
    const high = newMotion({...from, x: -10, z: -30}, 0);
    const b = jumpBounds(jumpOf(FOX)!);
    const tooHigh = validatePose(high, {...from, x: -10, z: -29.8, y: 0.5 + b.height + 0.5, clip: "leap", seq: 1, t: 100, flags: 0}, 100, ctx);
    assert.ok(tooHigh.kind === "reject" && tooHigh.reason === "altitude", "higher than its arc");
    // An elephant has no jump: a leap pose is refused.
    const elephant = abilitiesOf("african-bush-elephant");
    const ectx = {a: elephant, facts: facts("african-bush-elephant"), terrain, sig: null};
    const e = startMover({x: -10, y: 0.5, z: -30, yaw: 0, mode: "ground"}, ectx);
    const em = newMotion(e, 0);
    assert.equal(validatePose(em, {...e, y: 0.7, z: -29.9, clip: "leap", seq: 1, t: 100, flags: 0}, 100, ectx).kind, "reject");
    // The cooldown: a second jump straight after landing is held back on the page.
    const twice = drive(terrain, "red-fox", {x: -10, z: -40, yaw: 0}, (t) => ({...NO_INPUT, dirZ: 1, amount: 1, run: true, jump: t > 0}), 3);
    assert.deepEqual(twice.rejected, [], "held-down jump: each after its cooldown, all accepted");
    assert.ok(LEAP_COOLDOWN_S > 0);
});

test("jump records (PC-FEEL item 6): measured kinds jump what they really clear; macropods hop; the rest keep the rule", async () => {
    const {JUMP_RECORDS} = await import("@/ark-control/jump");
    const j = (slug: string) => jumpOf(abilitiesOf(slug)!);
    assert.equal(j("roe-deer")!.height, 1.5, "roe deer: the 1.5 m roe fence");
    assert.equal(j("red-deer")!.height, 1.8);
    assert.deepEqual([j("impala")!.height, j("impala")!.length], [3, 10]);
    assert.equal(j("eastern-grey-kangaroo")!.kind, "hopper", "it had no jump at all");
    assert.ok(j("red-necked-wallaby")!.height > 1, "a wallaby jumps well over 1 m");
    for (const [slug, r] of Object.entries(JUMP_RECORDS)) assert.ok(r.source.length > 8 && r.height > 0, slug);
    // The validator's bound follows: a roe deer's 1.4 m arc is accepted, as the page's mover makes it.
    assert.ok(jumpBounds(j("roe-deer")!).height >= 1.4);
    assert.deepEqual(j("red-fox"), {kind: "leaper", length: Math.min(4 * abilitiesOf("red-fox")!.D, 8), height: Math.min(1.5 * abilitiesOf("red-fox")!.D, 2.5)});
});
