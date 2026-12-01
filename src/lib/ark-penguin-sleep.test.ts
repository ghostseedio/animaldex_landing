/**
 * PETS-RIG lean stage 11 (the owner, 2026-12-01: "some types have their beak under their flipper"): how penguins sleep.
 * Sources: app-side ~/AnimalDex-work/pets/penguins/REFERENCE.md. The rigs (`pets/penguin.py`) carry `tuck_in` (ends
 * "tucked"), `sleep_stand` / `sleep_tuck` (base "tucked": the head turned back, the bill behind the flipper), `tuck_out`
 * (starts "tucked") and `sleep` (standing, the head sunk). Here: the scene goes into and out of the tuck through those
 * one-shots (never a 0.25 s cross-fade of a 165-degree head turn), every penguin sleeps standing first, the emperor huddles,
 * and an awake penguin nods off for seconds at a time (Libourel et al. 2023).
 */
import assert from "node:assert/strict";
import test from "node:test";
import {baseStep, clipBase} from "@/ark-scene/rig-player";
import {MICROSLEEP, clipDrawsSleep, microsleepEyes, sleepPostureClips, sleepPostureFor, sleepSpacing, sleepStyle} from "@/ark-scene/sleep";

const PENGUINS = ["adelie", "african", "emperor", "galapagos", "gentoo", "humboldt", "king", "macaroni", "magellanic", "southern-rockhopper"].map((s) => `${s}-penguin`);

// A penguin rig's clips as pets/penguin.py writes them (v6.json), by the names and fields the scene reads.
const RIG: Record<string, {loop?: boolean; base?: string; starts?: string; ends?: string}> = {
    idle: {loop: true},
    tuck_in: {loop: false, ends: "tucked"},
    sleep_stand: {loop: true, base: "tucked"},
    sleep_tuck: {loop: true, base: "tucked"},
    tuck_out: {loop: false, starts: "tucked"},
    sleep: {loop: true}
};
const has = (name: string) => Boolean(RIG[name]);

test("penguins sleep standing first, on their belly some nights; the emperor huddles", () => {
    for (const slug of PENGUINS) {
        const style = sleepStyle(slug);
        assert.equal(style.posture, "stand", slug);
        assert.deepEqual(style.alts, ["sternal"], slug);
        assert.ok(style.eyes && style.micro, `${slug} shuts its eyes and has microsleeps`);
    }
    assert.equal(sleepStyle("emperor-penguin").social, "huddle");
    assert.ok(sleepSpacing("emperor-penguin") < 0.6, "huddled close");
    // A standing night plays the rig's own standing sleep (on a penguin rig: the tuck).
    assert.deepEqual(sleepPostureClips("stand"), ["sleep_stand"]);
    // Most nights it is the tuck: over 200 nights of one emperor, its usual posture about 60% of them.
    let standing = 0;
    for (let n = 0; n < 200; n += 1) if (sleepPostureFor("emp-1", "emperor-penguin", n * 86400).posture === "stand") standing += 1;
    assert.ok(standing > 100 && standing < 150, `standing nights ${standing}/200`);
    // Others keep theirs (a bird that is not a penguin has no microsleeps).
    assert.equal(sleepStyle("mallard").micro, false);
});

test("into the tuck and out through its own one-shots, never a cross-fade", () => {
    assert.equal(clipBase(RIG.sleep_stand), "tucked");
    assert.equal(clipBase(RIG.sleep_tuck), "tucked");
    assert.equal(clipBase(RIG.tuck_in), "stand");
    assert.deepEqual(baseStep("stand", "tucked", has), {clip: "tuck_in", ends: "tucked"});
    assert.deepEqual(baseStep("tucked", "stand", has), {clip: "tuck_out", ends: "stand"});
    // Startled awake: still the way out (the head comes round before it does anything else).
    assert.deepEqual(baseStep("tucked", "stand", has, true), {clip: "tuck_out", ends: "stand"});
    // From the tuck to anything else: back to standing first.
    assert.deepEqual(baseStep("tucked", "lying", has), {clip: "tuck_out", ends: "stand"});
    // A rig without the one-shots never goes into the tucked base (it stays as it is).
    assert.equal(baseStep("stand", "tucked", (name) => name === "sleep_tuck"), null);
    // The way in and out draws the sleep itself (the procedural head gives way to the rig's).
    for (const name of ["tuck_in", "tuck_out", "sleep_stand", "sleep_tuck", "sleep"]) assert.ok(clipDrawsSleep(name, clipBase(RIG[name])), name);
    assert.equal(clipDrawsSleep("idle", "stand"), false);
});

test("microsleeps: about 4 s each, one every ~8.6 s, the same for every viewer", () => {
    const id = "pen-7";
    let shutFrames = 0;
    let bouts = 0;
    let boutSeconds = 0;
    let run = 0;
    const dt = 0.05;
    const hour = 3600;
    for (let t = 0; t < hour; t += dt) {
        const e = microsleepEyes(id, 1_700_000_000 + t);
        assert.ok(e >= 0 && e <= 1);
        if (e > 0) {
            shutFrames += 1;
            run += dt;
        } else if (run > 0) {
            bouts += 1;
            boutSeconds += run;
            run = 0;
        }
    }
    const perDay = (bouts / hour) * 86400;
    const mean = boutSeconds / bouts;
    assert.ok(perDay > 9000 && perDay < 11000, `microsleeps a day ${Math.round(perDay)}`);
    assert.ok(Math.abs(mean - MICROSLEEP.mean) < 0.4, `mean length ${mean.toFixed(2)} s`);
    const share = (shutFrames * dt) / hour;
    assert.ok(share > 0.35 && share < 0.55, `eyes shut ${Math.round(share * 100)}% of the time (Libourel: ~11 h a day)`);
    // Deterministic: the same nod for the same animal and moment.
    assert.equal(microsleepEyes(id, 1_700_000_123.4), microsleepEyes(id, 1_700_000_123.4));
});
