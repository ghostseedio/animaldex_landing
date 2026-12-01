import assert from "node:assert/strict";
import test from "node:test";
import {actionForKey, ControlInputs, frameInput, keysTilt, keysVertical, stickTilt, tiltInput, type HeldButton, type InputFrame, type PressButton} from "@/ark-scene/control/input";
import {ChaseView} from "@/ark-scene/control/camera";
import {hudButtons, outcomeLine} from "@/ark-scene/control/hud";
import {abilitiesOf} from "@/ark-control/species";

const frame = (more: Partial<InputFrame> = {}): InputFrame => ({keys: new Set(), edges: new Set(), held: new Set(), pressed: new Set(), stick: null, pad: null, sprintLatch: false, ...more});

test("input: practice's helpers unchanged (stick, keys, up and down, steering by the camera)", () => {
    assert.deepEqual(stickTilt(0, 0), {x: 0, y: 0});
    assert.ok(stickTilt(0, -56).y > 0.99, "up the screen is forward");
    const diagonal = keysTilt(new Set(["KeyW", "KeyD"]));
    assert.ok(Math.abs(diagonal.x - Math.SQRT1_2) < 1e-9 && Math.abs(diagonal.y - Math.SQRT1_2) < 1e-9);
    assert.equal(keysVertical(new Set(["KeyE"])), 1);
    assert.equal(keysVertical(new Set(["KeyC"])), -1);
    const ahead = tiltInput({x: 0, y: 1}, Math.PI / 2, false);
    assert.ok(Math.abs(ahead.dirX - 1) < 1e-9 && Math.abs(ahead.dirZ) < 1e-9, "forward is the camera's heading");
});

test("input: one frame from keys, held buttons, the stick and a pad; presses last one frame", () => {
    const walk = frameInput(frame({keys: new Set(["KeyW", "ShiftLeft", "ControlLeft"])}), 0);
    assert.ok(walk.amount > 0.99 && walk.run && walk.sprint && walk.dirZ > 0.99);
    const touch = frameInput(frame({stick: {x: 0.05, y: 0.05}, held: new Set<HeldButton>(["up", "run"]), pressed: new Set<PressButton>(["takeoff"])}), 0);
    assert.equal(touch.amount, 0, "inside the dead zone");
    assert.equal(touch.vertical, 1);
    assert.equal(touch.takeoff, true);
    const pad = frameInput(frame({pad: {move: {x: 1, y: 0}, look: {x: 0, y: 0}, a: false, b: true, run: true}}), 0);
    assert.ok(Math.abs(pad.dirX) > 0.99 && pad.run && pad.land, "the pad's stick steers (right of a camera looking along +z is −x)");
    assert.equal(frameInput(frame({keys: new Set(["Space"])}), 0).takeoff, false, "Space held flaps; only its press takes off");
    assert.equal(frameInput(frame({keys: new Set(["Space"]), edges: new Set(["Space"])}), 0).takeoff, true);
});

test("input: keys 1-5 the five buttons, 6-9 the species' moves", () => {
    assert.deepEqual(actionForKey("1"), {kind: "action", slot: "share"});
    assert.deepEqual(actionForKey("4"), {kind: "action", slot: "hunt"});
    assert.deepEqual(actionForKey("5"), {kind: "action", slot: "court"});
    assert.deepEqual(actionForKey("6"), {kind: "move", index: 0});
    assert.equal(actionForKey("0"), null);
});

test("input: the page's listeners (no keys while typing, drags look round off the HUD, Esc lets go, dispose removes all)", () => {
    const keys = new EventTarget();
    const pointer = new EventTarget();
    const view = new ChaseView(0, -0.25);
    const acts: unknown[] = [];
    let released = 0;
    const inputs = new ControlInputs({keys, pointer, now: () => 0}, {view, onAction: (a) => acts.push(a), onRelease: () => released++});
    const key = (type: string, code: string, k = "", target?: unknown) => {
        const e = Object.assign(new Event(type, {cancelable: true}), {code, key: k});
        if (target) Object.defineProperty(e, "target", {value: target});
        keys.dispatchEvent(e);
    };
    key("keydown", "KeyD", "d");
    assert.ok(inputs.sample(0, 1 / 60).dirX < -0.99, "D: right of a camera looking along +z");
    key("keyup", "KeyD", "d");
    assert.equal(inputs.sample(0, 1 / 60).amount, 0);
    key("keydown", "KeyW", "w", {tagName: "INPUT"});
    assert.equal(inputs.sample(0, 1 / 60).amount, 0, "typing in a field steers nothing");
    key("keydown", "Digit2", "2");
    assert.deepEqual(acts, [{kind: "action", slot: "show_food"}]);
    // (The press on the scene's element; the move and the release on the window, so a drag off the canvas still ends.)
    const drag = (type: string, x: number, ui = false) => {
        const e = Object.assign(new Event(type), {clientX: x, clientY: 0, pointerId: 1, button: 0, pointerType: "mouse"});
        Object.defineProperty(e, "target", {value: {closest: (s: string) => (ui && s.includes("data-ark-control-ui") ? {} : null)}});
        (type === "pointerdown" ? pointer : keys).dispatchEvent(e);
    };
    drag("pointerdown", 0);
    drag("pointermove", 100);
    drag("pointerup", 100);
    assert.ok(view.yaw !== 0, "a drag turned the view");
    const turned = view.yaw;
    drag("pointerdown", 0, true);
    drag("pointermove", 100, true);
    assert.equal(view.yaw, turned, "not from the HUD");
    key("keydown", "Escape", "Escape");
    assert.equal(released, 1);
    inputs.dispose();
    key("keydown", "Digit1", "1");
    assert.equal(acts.length, 1, "gone after dispose");
});

test("hud: the buttons follow the body plan and where it is; the line says only the engine's words", () => {
    const ids = (slug: string, mode: Parameters<typeof hudButtons>[1]) => hudButtons(abilitiesOf(slug), mode).map((b) => b.id);
    assert.deepEqual(ids("red-fox", "ground"), ["run", "dig"].filter((id) => id === "run" || abilitiesOf("red-fox").canBurrow));
    assert.ok(ids("golden-eagle", "air").includes("land") && ids("golden-eagle", "air").includes("up") && !ids("golden-eagle", "air").includes("run"));
    assert.ok(ids("golden-eagle", "ground").includes("takeoff"));
    assert.ok(ids("atlantic-salmon", "swim").includes("down"));
    assert.equal(outcomeLine({kind: "hunt", result: "caught"}), "Caught");
    assert.equal(outcomeLine({kind: "refusal", code: "not_now"}), "Not just now");
    assert.match(outcomeLine({kind: "void", reason: "too_few"}), /Too few/);
});
