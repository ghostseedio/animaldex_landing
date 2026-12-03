/**
 * PETS-RIG lean stage 12 (the owner, 2026-12-01: "capybara's do not sleep standing up"; "same for kangaroos - they sleep
 * lying down"): a v3 rig whose lying set the app repo's `pets/lying.py` re-made (code "lying…") lies in its own clips
 * when its species is allowed (`OWN_LYING_V3`); every other four-legged v3 rig keeps its lying clips held.
 */

import assert from "node:assert/strict";
import test from "node:test";
import {OWN_LYING_V3, QUADRUPED_LYING_HELD, lyingV3Rig, ownLyingRig, rigClip, type RigManifest} from "@/ark-scene/rig-clips";
import {sleepPostureClips, sleepStyle, sleepsOnFeet} from "@/ark-scene/sleep";
import {baseStep, clipBase} from "@/ark-scene/rig-player";

const clip = {frames: 8, seconds: 3.1, loop: true, pass: true};
function manifest(slug: string, code: string): RigManifest {
    const clips: Record<string, unknown> = {idle: clip, walk: clip};
    for (const name of Array.from(QUADRUPED_LYING_HELD)) clips[name] = clip;
    return {version: 6, flight: false, species: {[slug]: {state: "passed", plan: "quadruped", code, clips}}} as unknown as RigManifest;
}

test("a re-made lying v3 rig of an allowed species plays its own lying clips", () => {
    assert.ok(OWN_LYING_V3.has("capybara") && OWN_LYING_V3.has("red-kangaroo"));
    assert.ok(lyingV3Rig("lying1+v6", "capybara"));
    assert.ok(ownLyingRig("lying1+v6", "capybara"));
    for (const name of ["lie_down", "lie", "sleep", "get_up", "get_up_fast"]) assert.ok(rigClip(manifest("capybara", "lying1+v6"), "capybara", name), name);
});

test("the live v3 rig, or another species with the same code, stays held", () => {
    for (const name of Array.from(QUADRUPED_LYING_HELD)) {
        assert.equal(rigClip(manifest("capybara", "v6"), "capybara", name), null, `live capybara ${name}`);
        assert.equal(rigClip(manifest("addax", "lying1+v6"), "addax", name), null, `addax ${name}`);
    }
    assert.ok(!lyingV3Rig("baked1", "capybara"));
    assert.ok(!lyingV3Rig(undefined, "capybara"));
});

test("a capybara sleeps on its belly, huddled with its group, and lies when its clip is in", () => {
    const style = sleepStyle("capybara");
    assert.equal(style.posture, "sternal");
    assert.equal(style.social, "huddle");
    const base = {slept: true, rigged: true, water: false, lying: true, flat: false, legsUnder: true};
    assert.equal(sleepsOnFeet({...base, sleepClipped: true, clipShare: 1}), false);
    assert.equal(sleepsOnFeet({...base, sleepClipped: false, clipShare: 0}), true);
});

test("a red kangaroo lies on its side most nights and dozes sitting on some: its own clips for both", () => {
    const style = sleepStyle("red-kangaroo");
    assert.equal(style.posture, "side");
    assert.deepEqual(style.alts, ["sit"]);
    assert.deepEqual(sleepPostureClips("side"), ["sleep_side", "sleep"]);
    assert.deepEqual(sleepPostureClips("sit"), ["sleep"]);
    for (const name of ["lie_down", "lie", "sleep_side", "sleep", "get_up"]) assert.ok(rigClip(manifest("red-kangaroo", "lying1+v6"), "red-kangaroo", name), name);
    // its side sleep is on the lying base, so the way down is lie_down alone; its sitting doze is on its standing base
    assert.equal(clipBase({base: "lying"}), "lying");
    assert.deepEqual(baseStep("stand", "lying", (n) => n === "lie_down"), {clip: "lie_down", ends: "lying"});
    assert.equal(baseStep("stand", "stand", () => true), null);
});

test("stage 13: a made side-lying rig's lying clips take no head look", async () => {
    // (the look turns the neck and head about their standing pivots: on a body rolled onto its flank it swung them round)
    const {SIDE_LYING_CLIPS} = await import("@/ark-scene/rig-player");
    assert.deepEqual([...SIDE_LYING_CLIPS], ["lie_down", "lie", "sleep_side", "get_up", "get_up_fast"]);
    assert.ok(!SIDE_LYING_CLIPS.includes("sleep" as never), "the sitting doze keeps its look");
});

test("stage 13: the macropods that passed from every side lie in their own clips; the held ones do not", () => {
    for (const slug of ["parma-wallaby", "quokka", "tasmanian-pademelon"]) assert.ok(lyingV3Rig("lying1+v6", slug), slug);
    for (const slug of ["dusky-pademelon", "yellow-footed-rock-wallaby", "agile-wallaby", "red-necked-wallaby"]) assert.ok(!lyingV3Rig("lying1+v6", slug), slug);
});

test("STRUGGLE: a felid with a side set made on its posed lie plays only that set; the rest of its lying clips stay held", async () => {
    const {SIDE_ON_POSED, SIDE_SET, sideOnPosedRig} = await import("@/ark-scene/rig-clips");
    for (const slug of ["bengal-tiger", "cheetah", "amur-leopard", "eurasian-lynx", "cougar", "jaguar", "ocelot"]) assert.ok(SIDE_ON_POSED.has(slug), slug);
    assert.ok(sideOnPosedRig("v5+side1+v6", "bengal-tiger"));
    assert.ok(!sideOnPosedRig("v5+v6", "bengal-tiger"), "the live rig");
    assert.ok(!sideOnPosedRig("v5+side1+v6", "addax"), "another species");
    const m = manifest("bengal-tiger", "v5+side1+v6");
    (m.species["bengal-tiger"]!.clips as Record<string, unknown>).lie_side = clip;
    for (const name of Array.from(SIDE_SET)) assert.ok(rigClip(m, "bengal-tiger", name), name);
    for (const name of ["lie_down", "lie", "sleep", "sleep_curl", "get_up", "get_up_fast"]) assert.equal(rigClip(m, "bengal-tiger", name), null, name);
    for (const name of Array.from(SIDE_SET)) assert.equal(rigClip(manifest("bengal-tiger", "v5+v6"), "bengal-tiger", name), null, `live ${name}`);
    // the four re-rigged (one hind leg placed from the top of the rump) take the same side set; Pallas's cat is held
    for (const slug of ["bobcat", "margay", "serval", "snow-leopard"]) assert.ok(sideOnPosedRig("v5.2+side1+v6", slug), slug);
    assert.ok(!sideOnPosedRig("v5.2+side1+v6", "pallass-cat"));
});
