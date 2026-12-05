import assert from "node:assert/strict";
import {buttonLabels} from "@/ark-scene/control/hud";
import test from "node:test";
import {BLEND_MOST_S, blendSeconds, ControlMover, ControlWorld, localSampler, puppetAt, puppetOf, SNAP_DISTANCE, startPoseFor} from "@/ark-scene/control/mover";
import {BEHAVIOUR_GRACE_S, kindButtons, PracticeDriver, PlayerControl} from "@/ark-scene/control/index";
import {behaviourClipsAt, buttonsOf} from "@/ark-control/behaviours";
import {NO_INPUT, type ControlInput} from "@/ark-control/movement";
import {abilitiesOf} from "@/ark-control/species";
import {CELL} from "@/ark-control/terrain";
import {GridTerrain} from "@/lib/ark-control-fixtures";
import type {ArkWorldSampler, AttachTag} from "@/ark-scene/world-sampler";

const FOX = {id: "00000000-0000-4000-8000-0000000000f0", slug: "red-fox", zone: "grassland" as const, area: null};
const SALMON = {id: "00000000-0000-4000-8000-0000000000a0", slug: "atlantic-salmon", zone: "open_ocean" as const, area: null};
const OTTER = {id: "00000000-0000-4000-8000-0000000000a2", slug: "european-otter", zone: "river_lake" as const, area: null};
/** The town's origin across the strait in these tests (the scene's is `townWorldOrigin()`, rounded to 0.1 m). */
const TOWN = {x: 612.3, z: -208.7};

function run(m: {step: (input: ControlInput, dt: number) => unknown}, input: ControlInput, seconds: number) {
    for (let i = 0; i < Math.round(seconds * 60); i++) m.step(input, 1 / 60);
}

test("mover: a world-frame sampler (the town's across the strait) read in the island's own frame", () => {
    const seen: Array<[number, number]> = [];
    const world = {
        version: "town@x",
        half: 316.8,
        centre: TOWN,
        heightAt: (x: number, z: number) => {
            seen.push([x, z]);
            return x - TOWN.x;
        },
        isWater: (x: number) => x - TOWN.x > 10,
        waterSurface: (x: number) => (x - TOWN.x > 10 ? 0.4 : 0),
        slope: () => 0,
        zoneAt: () => "farm_garden",
        attachPoints: (_tag: AttachTag, near?: {x: number; z: number; r: number}) => (near ? [{x: near.x + 0.2, y: 2, z: near.z, tag: "bark"}] : []),
        blocked: () => false
    } as unknown as ArkWorldSampler;
    const local = localSampler(world, TOWN);
    assert.equal(local.heightAt(3, 4), 3);
    assert.deepEqual(seen.at(-1), [TOWN.x + 3, TOWN.z + 4], "asked at the world point");
    assert.equal(local.isWater(11, 0), true);
    assert.equal(local.waterSurface!(11, 0), 0.4);
    const p = local.attachPoints("bark", {x: 1, z: 2, r: 1})[0];
    assert.ok(Math.abs(p.x - 1.2) < 1e-9 && Math.abs(p.z - 2) < 1e-9, "places moved back into the island's frame");
    assert.deepEqual(local.centre, {x: 0, z: 0});
    assert.equal(localSampler(world, {x: 0, z: 0}), world, "the wild island's is used as it is");
});

test("mover: each island in its own frame; the world's frame in and out; off every island refused", () => {
    const world = ControlWorld.of({wild: {terrain: new GridTerrain("wild")}, town: {terrain: new GridTerrain("town"), origin: TOWN}});
    assert.equal(world.islandAt(0, 0), "wild");
    assert.equal(world.islandAt(TOWN.x - 10, TOWN.z + 30), "town");
    assert.equal(world.islandAt(300, 0), null, "the strait");
    const m = new ControlMover(world, FOX, {x: TOWN.x - 10, z: TOWN.z - 30, yaw: 0});
    assert.equal(m.island, "town");
    assert.deepEqual([m.state().x, m.state().z], [-10, -30].map((v, i) => v + 0 * i), "the state is in the town's frame");
    run(m, {...NO_INPUT, dirZ: 1, amount: 0.6}, 2);
    const p = m.pose();
    assert.ok(p.z > TOWN.z - 30 + 0.5 && Math.abs(p.x - (TOWN.x - 10)) < 1e-6, `walked, drawn in the world frame: ${p.x.toFixed(2)}, ${p.z.toFixed(2)}`);
    assert.equal(p.grounded, true);
    assert.throws(() => new ControlMover(world, FOX, {x: 300, z: 0, yaw: 0}), /not on an island/);
});

test("mover: a swimmer starts in the water's mode, a fish never leaves the water, an otter comes out onto its feet", () => {
    const t = new GridTerrain();
    const world = ControlWorld.of({wild: {terrain: t}});
    assert.equal(startPoseFor(abilitiesOf("atlantic-salmon"), t.cell(-10, -30), 0.5), null, "a fish on land");
    const fish = new ControlMover(world, SALMON, {x: 40, z: 0, yaw: -Math.PI / 2});
    assert.equal(fish.pose().mode, "swim");
    run(fish, {...NO_INPUT, dirX: -1, amount: 1}, 12);
    assert.ok(t.cell(fish.state().x, fish.state().z)!.depth > 0, `still in the water at x ${fish.state().x.toFixed(2)}`);
    const otter = new ControlMover(world, OTTER, {x: 34, z: 0, yaw: -Math.PI / 2});
    assert.equal(otter.pose().mode, "paddle");
    run(otter, {...NO_INPUT, dirX: -1, amount: 0.7}, 10);
    // (It wades only to its belly, the scene's own depth (`contact.ts` wadeDepth: 9.5 cm): over the fixture's 25 cm
    // shallows it paddles, then out onto its feet on the bank.)
    assert.ok(abilitiesOf("european-otter").wadeDepth < 0.25);
    assert.equal(otter.pose().mode, "ground", "out onto its feet on the bank (the fixture's bank is a 0.5 m step)");
    assert.throws(() => new ControlMover(world, SALMON, {x: -10, z: -30, yaw: 0}), /fish out of the water/);
});

test("mover: the server's correction eases (0.15 s under 1.5 m, longer over it, never a snap); an act holds it; it starts again where the act left it", () => {
    const world = ControlWorld.of({wild: {terrain: new GridTerrain()}});
    const m = new ControlMover(world, FOX, {x: -10, z: -30, yaw: 0});
    m.correct({x: -10.5, y: 0.5, z: -30, yaw: 0, mode: "ground"});
    assert.ok(Math.abs(m.pose().x - -10) < 1e-6, "drawn where it was at first");
    m.step(NO_INPUT, 0.075);
    assert.ok(m.pose().x < -10.1 && m.pose().x > -10.5, `half way there: ${m.pose().x.toFixed(3)}`);
    m.step(NO_INPUT, 0.1);
    assert.ok(Math.abs(m.pose().x - -10.5) < 1e-6, "there");
    const far = -10.5 + SNAP_DISTANCE + 1;
    m.correct({x: far, y: 0.5, z: -30, yaw: 0, mode: "ground"});
    assert.ok(Math.abs(m.pose().x - -10.5) < 1e-6, "far: still drawn where it was (no snap)");
    assert.ok(Math.abs(blendSeconds(SNAP_DISTANCE + 1) - 0.19) < 1e-9 && blendSeconds(100) === BLEND_MOST_S);
    let prev = m.pose().x;
    for (let i = 0; i < 12; i++) {
        m.step(NO_INPUT, 1 / 60);
        const x = m.pose().x;
        assert.ok(x >= prev - 1e-9 && x - prev < 0.6, `eases there frame by frame (${prev.toFixed(3)} → ${x.toFixed(3)})`);
        prev = x;
    }
    assert.ok(Math.abs(m.pose().x - far) < 1e-6, "there after its 0.19 s");
    // A correction into another mode (out of the water, say) eases too, from where the body is drawn.
    m.correct({x: far, y: 0.2, z: -30.5, yaw: 0, mode: "wade"});
    assert.ok(Math.abs(m.pose().z - -30) < 1e-6 && Math.abs(m.pose().y - 0.5) < 1e-6, "a new mode: no snap either");
    m.step(NO_INPUT, 0.1);
    m.step(NO_INPUT, 0.1);
    m.hold(true);
    const before = m.pose();
    run(m, {...NO_INPUT, dirZ: 1, amount: 1}, 1);
    assert.deepEqual([m.pose().x, m.pose().z], [before.x, before.z], "held by the act");
    m.hold(false);
    m.reseed({x: -20, z: -32, yaw: 1});
    assert.deepEqual([m.pose().x, m.pose().z, m.pose().yaw], [-20, -32, 1]);
    assert.equal(m.corrections, 3);
});

test("mover: practice checks its own poses at 10 Hz (a refused step goes back), and works out its meters", () => {
    let now = 0;
    const world = ControlWorld.of({wild: {terrain: new GridTerrain()}});
    const m = new ControlMover(world, FOX, {x: -10, z: -30, yaw: 0}, {selfCheck: true, localMeters: true, now: () => now});
    for (let i = 0; i < 120; i++) {
        now += 1000 / 60;
        m.step({...NO_INPUT, dirZ: 1, amount: 1, run: true}, 1 / 60);
    }
    assert.equal(m.corrections, 0, "its own steps pass the check");
    assert.ok(m.meters()!.stamina < 1, "running costs stamina");
    assert.ok(m.meters()!.habitat > 0.5, "the fox at home on the grassland");
    // A step the check can't accept (a teleport, as a cheat's would be): back to the last accepted pose.
    const s = m.state();
    m.place({x: s.x + 20});
    now += 150;
    m.step(NO_INPUT, 1 / 60);
    assert.equal(m.corrections, 1);
    assert.ok(Math.abs(m.state().x - s.x) < 1, "back where it was accepted");
});

test("puppet: grounded on the scene's ground, in the water at its own height with its swim pose", () => {
    assert.deepEqual(puppetAt({x: 1, y: 0.5, z: 2, yaw: 0.3, pitch: 0, mode: "ground", moving: true, grounded: true}), {x: 1, z: 2, yaw: 0.3, moving: true, water: null});
    assert.deepEqual(puppetAt({x: 1, y: -2, z: 2, yaw: 0.3, pitch: -0.2, mode: "swim", moving: false, grounded: false}), {x: 1, z: 2, yaw: 0.3, moving: false, water: "under", base: -2, pitch: -0.2});
    assert.equal(puppetAt({x: 0, y: 0, z: 0, yaw: 0, pitch: 0, mode: "paddle", moving: false, grounded: false}).water, "surface");
    assert.equal(puppetAt({x: 0, y: 0, z: 0, yaw: 0, pitch: 0, mode: "wade", moving: false, grounded: true}).water, "wade");
    assert.equal(puppetOf("a", () => null).at(), null);
});

test("practice driver: the kind's own buttons from its data (decision 550), as practice's room: behaviours play, Hunt and Court shared only", () => {
    let now = 0;
    const lines: string[] = [];
    const world = ControlWorld.of({wild: {terrain: new GridTerrain()}});
    const d = new PracticeDriver(world, FOX, {x: -10, z: -30, yaw: 0}, {now: () => now, log: (l) => lines.push(l)});
    // Its buttons are practice's (`buttonsOf`), never a fixed Share / Show food / Back off list.
    assert.deepEqual(d.buttons, buttonsOf("red-fox"));
    assert.ok(d.buttons.length > 0 && d.buttons.every((b) => b.kind !== "behaviour" || !["share", "show_food", "back_off"].includes(b.behaviour.id)));
    // (A behaviour's short word, the HUD's: UI clean-up 12-05, `control/hud.ts` buttonLabels.)
    assert.deepEqual(d.actions().map((a) => a.label), buttonLabels(d.buttons));
    const first = d.buttons[0];
    assert.equal(first.kind, "behaviour");
    if (first.kind !== "behaviour") return;
    d.act({kind: "button", index: 0}, now);
    now += 16;
    assert.deepEqual(d.step(NO_INPUT, 1 / 60, now).clips, behaviourClipsAt(first.behaviour, 0.016));
    assert.ok(lines.some((l) => l.includes(`${first.behaviour.id} (animation only`)));
    // Still while it plays (the steer waits), over at its own length.
    const z0 = d.mover.state().z;
    now += 100;
    d.step({...NO_INPUT, dirZ: 1, amount: 1}, 1 / 60, now);
    assert.equal(d.mover.state().z, z0, "the steer waits during the grace");
    now = first.behaviour.seconds * 1000 + 50;
    assert.equal(d.step(NO_INPUT, 1 / 60, now).clips, null, "over at its own length");
    // Moving on after the grace ends it.
    d.act({kind: "button", index: 0}, now);
    now += (BEHAVIOUR_GRACE_S + 0.1) * 1000;
    assert.equal(d.step({...NO_INPUT, dirZ: 1, amount: 1}, 1 / 60, now).clips, null, "the player moved on");
    // Hunt (a fox hunts): shared mode only; past the list, nothing.
    const hunt = d.buttons.findIndex((b) => b.kind === "hunt");
    assert.ok(hunt >= 0, "a fox has Hunt (its food links)");
    d.act({kind: "button", index: hunt}, now);
    assert.ok(lines.some((l) => /hunt: shared mode only/.test(l)));
    assert.deepEqual(d.actions().filter((a) => !a.enabled).map((a) => a.id), ["hunt"]);
    d.act({kind: "button", index: 99}, now);
    assert.ok(d.mover.terrainNow().cell(-10, -30)!.flags & CELL.WALK);
});

test("buttons: only what the rig can play (practice's filter); a kind whose data has none gets none", () => {
    const groomOnly = kindButtons("red-fox", (clip) => clip === "groom");
    assert.deepEqual(groomOnly.map((b) => (b.kind === "behaviour" ? b.behaviour.id : b.kind)), buttonsOf("red-fox", (b) => b.steps.some((s) => s.clips.includes("groom"))).map((b) => (b.kind === "behaviour" ? b.behaviour.id : b.kind)));
    assert.ok(groomOnly.every((b) => b.kind !== "behaviour" || b.behaviour.clips.includes("groom")));
    assert.ok(groomOnly.some((b) => b.kind === "hunt"), "Hunt and Court are not clips: kept");
    assert.deepEqual(kindButtons("no-such-kind"), []);
});

test("player control: holds the view in hand while it runs, steers by the view, Esc stops and lets go", () => {
    let now = 0;
    const keys = new EventTarget();
    const pointer = new EventTarget();
    const holds: string[] = [];
    let released = 0;
    const world = ControlWorld.of({wild: {terrain: new GridTerrain()}});
    const driver = new PracticeDriver(world, FOX, {x: -10, z: -30, yaw: 0}, {now: () => now});
    let stopped = 0;
    const pc = new PlayerControl(driver, {targets: {keys, pointer, now: () => now}, camera: {ground: () => 0.5, water: () => null}, name: "Red Fox", touch: false, look: true, now: () => now, holdInteraction: (reason) => {
        holds.push(reason);
        return () => released++;
    }, onStop: () => stopped++});
    assert.deepEqual(holds, ["control"]);
    const key = (type: string, code: string, k = "") => keys.dispatchEvent(Object.assign(new Event(type), {code, key: k}));
    key("keydown", "KeyW", "w");
    let out = pc.step(1 / 60);
    for (let i = 0; i < 90; i++) {
        now += 1000 / 60;
        out = pc.step(1 / 60);
    }
    assert.ok(out.frame!.pose.z > -30 + 0.5, "W walks it away from the camera (the view looks along +z)");
    assert.ok(out.camera && out.camera.eye.z < out.frame!.pose.z, "the camera behind it");
    assert.equal(pc.puppet.at()!.moving, true);
    key("keydown", "Digit4", "4");
    assert.ok(pc.step(1 / 60).frame!.clips, "key 4: its fourth button plays");
    key("keyup", "KeyW");
    key("keydown", "Escape", "Escape");
    assert.equal(stopped, 1);
    assert.equal(released, 1, "the view let go");
    assert.equal(pc.stopping(), true);
    assert.equal(pc.step(1 / 60).frame, null);
    pc.dispose();
    assert.equal(released, 1, "only once");
});
