import assert from "node:assert/strict";
import {test} from "node:test";
import {buttonsOf, courtsOf} from "@/ark-control/behaviours";
import {ANTLER_NONE, antlerUniform, foldAntler, trainCode, trainOf} from "@/ark-scene/antler-cycle";
import {SEX_COATS} from "@/ark-scene/sex-coat";
import {LOOK_VERTEX} from "@/ark-scene/animal-look-shader";
import {DISPLAY_CHECK, DISPLAY_NEAR_M, DISPLAY_REST, DISPLAY_SECONDS, displayPoseAt, displayStart, displaysOnTheSpot} from "@/ark-scene/spontaneous-display";

const male = {id: "peacock-1", x: 0, z: 0, base: 0, yaw: 0};
const hen = (x: number, z: number, id = "peahen-1") => ({id, x, z, base: 0, yaw: 0});
/** The first check in [t, t + 600) whose chance he takes (the chance is his id's and the check's, the same for every viewer). */
function firstStart(females: ReturnType<typeof hen>[], opts: {inSeason?: boolean; lastEnd?: number; from?: number} = {}) {
    const from = opts.from ?? 1_000_000;
    for (let t = from; t < from + 600; t += DISPLAY_CHECK) {
        const run = displayStart({now: t, male, females, inSeason: opts.inSeason ?? true, free: true, lastEnd: opts.lastEnd});
        if (run) return run;
    }
    return null;
}

test("the peafowl display on the spot: its own recipes say it displays", () => {
    assert.equal(displaysOnTheSpot("indian-peafowl"), true);
    assert.equal(displaysOnTheSpot("green-peafowl"), true);
    assert.equal(displaysOnTheSpot("african-lion"), false);
});

test("a peacock displays to a peahen within 10 m in the season, facing her, for its clip's length", () => {
    const run = firstStart([hen(3, 4)]);
    assert.ok(run, "he displays within ten minutes near her");
    assert.equal(run.pose.state, "display");
    assert.equal(run.toward, "peahen-1");
    assert.ok(Math.abs(run.pose.yaw - Math.atan2(3, 4)) < 1e-9, "turned to her");
    assert.equal(displayPoseAt(run, run.t0 + DISPLAY_SECONDS - 0.01)?.state, "display");
    assert.equal(displayPoseAt(run, run.t0 + DISPLAY_SECONDS), null);
});

test("no display with the hen beyond 10 m, out of season, or while he rests from the last one", () => {
    assert.equal(firstStart([hen(DISPLAY_NEAR_M + 1, 0)]), null);
    assert.equal(firstStart([hen(3, 4)], {inSeason: false}), null);
    const from = 2_000_000;
    assert.equal(displayStart({now: from + DISPLAY_REST - 1, male, females: [hen(1, 1)], inSeason: true, free: true, lastEnd: from}), null);
    assert.equal(displayStart({now: from, male, females: [hen(1, 1)], inSeason: true, free: false}), null);
});

test("he turns to the nearest of two hens", () => {
    const run = firstStart([hen(8, 0, "far"), hen(0, 2, "near")]);
    assert.equal(run?.toward, "near");
});

test("the court phase and the control buttons have the display (data only)", () => {
    assert.equal(courtsOf("indian-peafowl"), true);
    const buttons = buttonsOf("indian-peafowl");
    const strut = buttons.find((b) => b.kind === "behaviour" && b.behaviour.id === "strut_display");
    assert.ok(strut && strut.kind === "behaviour" && strut.behaviour.clips.includes("display"), "Strut display plays the display clip");
    assert.ok(buttons.some((b) => b.kind === "court"));
});

test("a peahen has no train: the antlers' fold takes the male's off her", () => {
    assert.ok(trainOf("indian-peafowl"));
    assert.equal(trainOf("african-lion"), null);
    assert.equal(trainCode("indian-peafowl", "female"), ANTLER_NONE);
    assert.equal(trainCode("indian-peafowl", "male"), 0);
    assert.equal(trainCode("indian-peafowl", null), 0, "an unknown keeps the model as drawn");
    assert.equal(trainCode("eurasian-elk", "female"), 0);
    const u = antlerUniform("indian-peafowl");
    assert.equal(u[3], -1, "the uniform says: the points behind");
    const cut: [number, number, number] = [u[0], u[1], u[2]];
    // the train's tip (behind the cut) folds into the rump; the body, the head and the rump's back stay
    assert.deepEqual(foldAntler([0.02, -0.4, -1.0], cut, ANTLER_NONE, true), [0, u[0], u[2]]);
    for (const p of [[0, 0.4, 0.2], [0.1, -0.1, 0], [0, -0.1, -0.33]] as [number, number, number][]) assert.deepEqual(foldAntler(p, cut, ANTLER_NONE, true), p);
    assert.deepEqual(foldAntler([0, -0.4, -1.0], cut, 0, true), [0, -0.4, -1.0], "a male's as drawn");
    assert.ok(LOOK_VERTEX.includes("arkAntler.w < 0.0 ? position.z < arkAntler.y"), "the shader folds the points behind for a train");
});

test("a peahen wears her own map on the same mesh, and the train's strip has its sheen (data and shader only)", async () => {
    const {FEATHER_STRIPS, SEX_COAT_FRAGMENT, FEATHER_LIGHT, featherUniform, sexCoatUniforms, sexCoatUrl} = await import("@/ark-scene/sex-coat");
    assert.equal(sexCoatUniforms("african-lion", "0123456789ab", "https://x/ark"), null, "no female map: one map for both");
    assert.equal(sexCoatUniforms("indian-peafowl", null, "https://x/ark"), null, "no model version: nothing to load");
    const u = sexCoatUniforms("indian-peafowl", "0123456789ab", "https://x/ark");
    assert.ok(u && u.arkSexReady.value === 0 && u.arkSexMap.value === null, "until it arrives she wears the male's");
    assert.equal(sexCoatUrl("https://x/ark/", "indian-peafowl", "0123456789ab"), "https://x/ark/indian-peafowl/0123456789ab.female.jpg");
    assert.ok(SEX_COAT_FRAGMENT.includes("vArkHen > 0.5 && arkSexReady > 0.5"));
    assert.ok(LOOK_VERTEX.includes("vArkHen = arkAntler.w < 0.5 && arkAntlerCode > 14.5"), "a female is the fold's none on a train or a kind with nothing to fold");
    assert.equal(ANTLER_NONE, 15);
    const f = featherUniform("indian-peafowl");
    assert.ok(f && f.x === FEATHER_STRIPS["indian-peafowl"].top && f.w > f.x);
    assert.equal(featherUniform("african-lion"), null);
    assert.ok(FEATHER_LIGHT.includes("saturate(-arkFnl)"), "light through the vanes when the sun is behind");
});

test("a red kangaroo female wears her own map: the none code on a kind with nothing to fold", () => {
    assert.ok(SEX_COATS.has("red-kangaroo"));
    assert.equal(trainCode("red-kangaroo", "female"), ANTLER_NONE);
    assert.equal(trainCode("red-kangaroo", "male"), 0);
    assert.equal(trainCode("red-kangaroo", null), 0);
    const u = antlerUniform("red-kangaroo");
    assert.equal(u[3], 0, "no antlers, no train: w 0 (the shader's female test is w < 0.5)");
    const cut: [number, number, number] = [u[0], u[1], u[2]];
    for (const p of [[0, 0.45, 0.3], [0.05, 0.1, -0.4], [0, 0.0, 0.0]] as [number, number, number][]) assert.deepEqual(foldAntler(p, cut, ANTLER_NONE), p, "nothing folds");
});

