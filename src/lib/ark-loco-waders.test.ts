/**
 * The long-legged birds on their own feet (PETS-RIG lean stage 8; the owner, 2026-11-30: the grey crowned crane's
 * walking and turning "extremely bad"). On the re-rigged crane's skeleton (fixtures-waders/, written by
 * scripts/ark-loco-metrics.mts --fixtures from the stage's dry-run set): it walks in the wading gaits, and a turn on
 * the spot is stepped round, one foot at a time, the planted feet never sliding (before: the body pivoted over
 * twisted feet, 225 mm of slide over a half turn).
 */

import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import path from "node:path";
import test from "node:test";
import {buildLocoRig, type RawSkeleton} from "@/ark-scene/locomotion/skeleton";
import {GAITS, gaitLadder, longLegged} from "@/ark-scene/locomotion/gaits";
import {WADER_STEP_TURN} from "@/ark-scene/locomotion/legged";
import {leggedPoser, simulate} from "@/ark-scene/locomotion/sim";

const crane = buildLocoRig(JSON.parse(readFileSync(path.join(process.cwd(), "src/ark-scene/locomotion/fixtures-waders/grey-crowned-crane.json"), "utf8")) as RawSkeleton);
/** The crane drawn 1.0 m long (its rig file's length_m 0.91 over a mesh 1.0 long, rounded up). */
const scale = 1.0 / Math.max(crane.length, crane.height);

test("long-legged birds: cranes, herons, storks, ibises, flamingos and the rest by family; not a crane fly, a duck or a swan", () => {
    for (const slug of ["grey-crowned-crane", "sandhill-crane", "grey-heron", "great-egret", "white-stork", "sacred-ibis", "roseate-spoonbill", "greater-flamingo", "secretarybird", "black-winged-stilt"]) assert.ok(longLegged(slug, "flying_bird"), slug);
    for (const [slug, plan] of [["crane-fly", "insect"], ["mallard", "flying_bird"], ["trumpeter-swan", "flying_bird"], ["herring-gull", "flying_bird"], ["ostrich", "flightless_bird"]] as const) assert.ok(!longLegged(slug, plan), slug);
    assert.deepEqual(gaitLadder(crane).map(([g]) => g), ["wade_walk", "wade_run"]);
    // Lees et al. 2016 at the slow end; the foot lifted higher than any other biped's walk.
    assert.ok(GAITS.wade_walk.duty[0] >= 0.68 && GAITS.wade_walk.duty[0] <= 0.72);
    assert.ok(GAITS.wade_walk.swing > 2 * GAITS.biped_walk.swing);
});

test("a crane turning on the spot steps round, one foot at a time, its planted feet not sliding", () => {
    const {metrics, frames, gaits} = simulate(crane, "spin", scale, leggedPoser(), 7);
    // It never breaks into its walk to turn: it stands and steps.
    assert.deepEqual(Array.from(new Set(gaits)), ["stand"]);
    assert.ok(metrics.slideMeanMm < 1, `slide ${metrics.slideMeanMm} mm`);
    // Each foot lifts and is put down again several times over the half turn (about WADER_STEP_TURN a step).
    const lifts = crane.legs.map((_, i) => frames.reduce((n, f, k) => n + (k > 0 && frames[k - 1].feet[i].down && !f.feet[i].down ? 1 : 0), 0));
    const least = Math.floor(Math.PI / WADER_STEP_TURN / 2) - 1;
    for (const n of lifts) assert.ok(n >= least, `lifts ${lifts.join(",")} (at least ${least} each)`);
    // Never both feet up.
    assert.ok(frames.every((f) => f.feet.some((foot) => foot.down)), "both feet off the ground");
});

test("a crane's walk: planted feet don't slide and the stride matches the speed", () => {
    const {metrics, gaits} = simulate(crane, "walk", scale, leggedPoser(), 7);
    assert.ok(gaits.includes("wade_walk"));
    assert.ok(metrics.slideMeanMm < 1, `slide ${metrics.slideMeanMm} mm`);
    assert.ok(metrics.strideMismatch < 0.12, `stride ${metrics.strideMismatch}`);
});
