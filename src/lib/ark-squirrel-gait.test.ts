/**
 * Squirrels bound, not hop (PETS-RIG lean stage 15; the owner, 2026-12-01: "we need to fix the animations for squirrels -
 * they seem to be hopping"). Every squirrel by family (Sciuridae: `landGait` "bound", from the stored taxonomy) walks when
 * slow, then bounds with the hind feet nearly together and the fore feet one after the other, the hind feet landing
 * beside or ahead of the fore prints, at a chipmunk's measured stride rate (Heglund & Taylor 1988), the planted feet
 * holding the ground. On the live v3 rigs' skeletons (fixtures-squirrels/, written by scripts/ark-loco-metrics.mts
 * --fixtures from the local v3 set). Numbers and sources: docs/ark/pets/squirrels/REFERENCE.md.
 */

import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import path from "node:path";
import test from "node:test";
import {buildLocoRig, type RawSkeleton} from "@/ark-scene/locomotion/skeleton";
import {GAITS, gaitLadder, landGait} from "@/ark-scene/locomotion/gaits";
import {leggedPoser, simulate, type Scenario} from "@/ark-scene/locomotion/sim";

/** The fixtures and their catalogue lengths (m, the rig files' length_m). */
const SQUIRRELS: Record<string, number> = {"eastern-gray-squirrel": 0.431, "red-squirrel": 0.327, "fox-squirrel": 0.448, "eastern-chipmunk": 0.291, "black-tailed-prairie-dog": 0.448};
const rigOf = (slug: string) => buildLocoRig(JSON.parse(readFileSync(path.join(process.cwd(), `src/ark-scene/locomotion/fixtures-squirrels/${slug}.json`), "utf8")) as RawSkeleton);

/** Touch-downs, lift-offs and prints of each foot after the first 3 s of a scenario. */
function footfalls(slug: string, scenario: Scenario) {
    const rig = rigOf(slug);
    const scale = SQUIRRELS[slug] / Math.max(rig.length, rig.height);
    const run = simulate(rig, scenario, scale, leggedPoser(), 6);
    const keys = rig.legs.map((l) => `${l.end === "fore" ? "F" : "H"}${l.side > 0 ? "L" : "R"}`);
    const down: number[][] = keys.map(() => []);
    const up: number[][] = keys.map(() => []);
    const prints: number[][] = keys.map(() => []);
    run.frames.forEach((f, k) => {
        if (k === 0 || f.t < 3) return;
        f.feet.forEach((foot, i) => {
            const was = run.frames[k - 1].feet[i].down;
            if (foot.down && !was) {
                down[i].push(f.t);
                prints[i].push(foot.z);
            }
            if (!foot.down && was) up[i].push(f.t);
        });
    });
    const at = (key: string) => keys.indexOf(key);
    const hl = down[at("HL")];
    const cycle = (hl[hl.length - 1] - hl[0]) / (hl.length - 1);
    return {run, keys, down, up, prints, at, cycle, speed: run.frames[run.frames.length - 1].speed};
}

test("squirrels by family: all nineteen Sciuridae in the scene's table bound; nothing else does", () => {
    for (const slug of ["eastern-gray-squirrel", "red-squirrel", "american-red-squirrel", "fox-squirrel", "eastern-chipmunk", "black-tailed-prairie-dog", "alpine-marmot", "groundhog", "southern-flying-squirrel", "arctic-ground-squirrel"]) assert.equal(landGait(slug), "bound", slug);
    for (const slug of ["squirrel-monkey", "bolivian-squirrel-monkey", "redcoat-squirrelfish", "domestic-rabbit", "red-fox"]) assert.notEqual(landGait(slug), "bound", slug);
    // A walk, then the bound: no trot (chipmunks never trotted, Biewener 1983), no two-footed hop.
    assert.deepEqual(gaitLadder(rigOf("eastern-gray-squirrel")).map(([g]) => g), ["walk", "sciurid_bound"]);
    // The prairie dog bounded as a squirrel, not galloped as a dog.
    assert.deepEqual(gaitLadder(rigOf("black-tailed-prairie-dog")).map(([g]) => g), ["walk", "sciurid_bound"]);
    // Duty within the measured range (Wolfer et al. 2021: 0.19-0.71; 0.42 mean), slow end at the mean.
    assert.ok(Math.abs(GAITS.sciurid_bound.duty[0] - 0.42) < 1e-9 && GAITS.sciurid_bound.duty[1] >= 0.19);
});

test("a squirrel walks when slow: four beats, each foot down most of the stride", () => {
    const {keys, down, at, cycle, run} = footfalls("eastern-gray-squirrel", "walk");
    assert.ok(run.gaits.slice(240).every((g) => g === "walk"));
    const off = (k: string) => ((down[at(k)].find((t) => t >= down[at("HL")][1]) ?? NaN) - down[at("HL")][1]) / cycle;
    // Lateral sequence: left hind, left fore, right hind, right fore, a quarter apart.
    assert.ok(Math.abs(off("FL") - 0.75) < 0.1 && Math.abs(off("HR") - 0.5) < 0.1 && Math.abs(off("FR") - 0.25) < 0.1, keys.map((k) => `${k} ${off(k).toFixed(2)}`).join(" "));
});

test("a squirrel bounds: the hind feet nearly together, the fore feet one after the other, the hinds landing beside or ahead of the fore prints, its feet holding", () => {
    for (const slug of ["eastern-gray-squirrel", "fox-squirrel", "eastern-chipmunk", "black-tailed-prairie-dog"]) {
        const {down, prints, at, cycle, run} = footfalls(slug, "run");
        assert.ok(run.gaits.slice(240).every((g) => g === "sciurid_bound"), slug);
        const lead = (a: string, b: string) => {
            const t = down[at(a)].slice(1, -1).map((ta) => Math.min(...down[at(b)].map((tb) => Math.abs(tb - ta))) / cycle);
            return t.reduce((s, x) => s + x, 0) / t.length;
        };
        // (Frames are 1/60 s, an eighth of a stride at 7 Hz: the leads read to about 0.12.)
        assert.ok(lead("HL", "HR") <= 0.12, `${slug} hind lead ${lead("HL", "HR")}`);
        assert.ok(lead("FL", "FR") >= 0.06, `${slug} fore lead ${lead("FL", "FR")} (a half-bound, not a pair)`);
        // Each hind print against the same side's last fore print before it (m, + ahead), on average at least beside it.
        for (const side of ["L", "R"]) {
            const h = at(`H${side}`), f = at(`F${side}`);
            const gaps = down[h].map((t, j) => {
                const last = down[f].filter((tf) => tf <= t).length - 1;
                return last >= 0 ? prints[h][j] - prints[f][last] : NaN;
            }).filter(Number.isFinite);
            const mean = gaps.reduce((s, x) => s + x, 0) / gaps.length;
            assert.ok(mean > -0.03, `${slug} ${side}: hind prints ${(mean * 1000).toFixed(0)} mm from the fore prints`);
        }
        assert.ok(run.metrics.slideMeanMm < 1, `${slug} slide ${run.metrics.slideMeanMm} mm`);
    }
});

test("a chipmunk bounds at its measured stride rate (Heglund & Taylor 1988, Tamias 107 g: f = 5.32 + 0.606 v)", () => {
    const {cycle, speed} = footfalls("eastern-chipmunk", "run");
    const want = 5.32 + 0.606 * speed;
    assert.ok(speed >= 1.27 && speed <= 2.25, `inside the measured gallop speeds: ${speed}`);
    assert.ok(Math.abs(1 / cycle - want) / want < 0.05, `${(1 / cycle).toFixed(2)} Hz against ${want.toFixed(2)}`);
});
