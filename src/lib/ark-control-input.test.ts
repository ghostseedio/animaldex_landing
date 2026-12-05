import assert from "node:assert/strict";
import test from "node:test";
import {buttonsOf, BUTTONS_MOST} from "@/ark-control/behaviours";
import {actionForKey, BUTTON_KEYS, keyForButton, MOVE_SLOTS, ControlInputs, frameInput, keysTilt, keysVertical, stickTilt, tiltInput, type HeldButton, type InputFrame, type PressButton} from "@/ark-scene/control/input";
import {ChaseView} from "@/ark-scene/control/camera";
import {behaviourWord, buttonId, buttonLabel, buttonLabels, buttonsShown, BUTTON_WORDS, HUD_WORDS, hudButtons, outcomeLine} from "@/ark-scene/control/hud";
import type {KindButton} from "@/ark-control/behaviours";

/** practice-panel.tsx `buttonLabel` (a .tsx client module, not loaded here) is the HUD's: a behaviour's short word (UI clean-up, 12-05). */
const panelLabel = (b: KindButton) => (b.kind === "behaviour" ? behaviourWord(b.behaviour) : b.kind === "hunt" ? "Hunt" : "Court");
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

test("input: keys 1-6 the kind's own buttons in its list's order (decision 550), 7-9 its engine moves", () => {
    assert.equal(BUTTON_KEYS, BUTTONS_MOST, "as many keys as buttonsOf gives at most");
    assert.deepEqual(actionForKey("1"), {kind: "button", index: 0});
    assert.deepEqual(actionForKey("6"), {kind: "button", index: 5});
    assert.deepEqual(actionForKey("7"), {kind: "move", index: 0});
    assert.deepEqual(actionForKey("9"), {kind: "move", index: MOVE_SLOTS - 1});
    for (const key of ["0", "10", "a", "", "1.5", "-1"]) assert.equal(actionForKey(key), null, key);
    assert.equal(keyForButton(0), "1");
    assert.equal(keyForButton(5), "6");
    assert.equal(keyForButton(6), null);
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
    assert.deepEqual(acts, [{kind: "button", index: 1}]);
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
    // (Owner 12-03: a climber climbs by walking into a tree; no Climb button, on the ground or up the trunk.)
    assert.ok(abilitiesOf("northern-pig-tailed-macaque").canClimb && !ids("northern-pig-tailed-macaque", "ground").includes("climb") && !ids("northern-pig-tailed-macaque", "climb").includes("climb"));
    assert.ok(ids("northern-pig-tailed-macaque", "climb").includes("up") && ids("northern-pig-tailed-macaque", "climb").includes("down"));
    assert.equal(outcomeLine({kind: "hunt", result: "caught"}), "Caught");
    assert.equal(outcomeLine({kind: "refusal", code: "not_now"}), "Not just now");
    assert.match(outcomeLine({kind: "void", reason: "too_few"}), /Too few/);
});

test("hud: short words a five-year-old reads (UI clean-up, 12-05, agreed with PC-FEEL); never a \"~variant\"; no two alike; four shown, the kind's acts first", () => {
    assert.equal(behaviourWord({id: "call_bout", label: "Call bout"}), "Call");
    assert.equal(behaviourWord({id: "scent_mark", label: "Scent mark"}), "Mark");
    assert.equal(behaviourWord({id: "stretch_yawn~cat", label: "Stretch yawn~cat"}), "Stretch");
    assert.equal(behaviourWord({id: "tail_wave~still", label: "Tail wave~still"}), "Wave tail");
    assert.equal(behaviourWord({id: "something_new~x", label: "Something new~x"}), "Something new", "unmapped: its data's word, the variant dropped");
    for (const word of Object.values(BUTTON_WORDS)) assert.ok(word.length <= 12 && !/~/.test(word), word);
    const play = (id: string, label: string): KindButton => ({kind: "behaviour", behaviour: {id, label, about: "", source: "signature", clips: [], steps: [], seconds: 1}} as unknown as KindButton);
    assert.deepEqual(buttonLabels([play("play", "Play"), play("play_run", "Play run")]), ["Play", "Play run"], "two alike keep their data's words");
    const list: Array<{kind: string}> = [{kind: "behaviour"}, {kind: "behaviour"}, {kind: "behaviour"}, {kind: "behaviour"}, {kind: "behaviour"}, {kind: "court"}];
    assert.deepEqual(buttonsShown(list), {shown: [5, 0, 1, 2], more: [3, 4]});
    for (const slug of ["red-fox", "red-deer", "domestic-cat"]) for (const word of buttonLabels(buttonsOf(slug))) assert.ok(!/~/.test(word), `${slug}: ${word}`);
});

test("hud: a button's word is its kind's data's own (practice panel's), Hunt, Court, Eat eggs, Challenge, Bite and Swat the only fixed words; no Share / Show food / Back off", () => {
    for (const b of buttonsOf("red-fox")) assert.equal(buttonLabel(b), panelLabel(b));
    // (Eat eggs: an egg eater with no Hunt, coordinator 70 12-04: "species data says it eats eggs, so it gets the button".)
    // (Challenge: a steered male's challenge to a rival, lane CHALLENGE 9d4575995, owner 12-04; greyed with its reasons.)
    // (Bite: a steered female mosquito's bite of a host, app DECISIONS 639: a female of a blood-feeding kind only.)
    // (Swat: a steered person's swat at a mosquito in reach, app DECISIONS 641: with swatting on.)
    assert.deepEqual(Object.keys(HUD_WORDS.actions).sort(), ["bite", "challenge", "court", "eggs", "hunt", "swat"]);
    assert.doesNotMatch(JSON.stringify(HUD_WORDS), /Share|Show food|Back off|Caught!/);
    assert.match(HUD_WORDS.keysHint, /1-6/);
    assert.deepEqual(buttonsOf("red-fox").map(buttonId).slice(-1), ["hunt"]);
});
