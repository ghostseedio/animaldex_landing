/**
 * BIG-CATS: the re-made big-cat rigs (code "bigcat…": shoulder blades, toes, baked gaits). Their gaits play from their
 * own rows, the five species may play lying clips of their own, and the scene's generated lying pose folds their
 * deeper-set hind legs and their toes so they lie down instead of sleeping on their feet.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {Matrix4, Vector3} from "three";
import {LIE_FOLD, LIE_HIND_UPPER_DEEP, LiePose} from "@/ark-scene/locomotion/lie-pose";
import {buildLocoRig, type RawSkeleton} from "@/ark-scene/locomotion/skeleton";
import {BAKED_GAIT_CLIPS, OWN_LYING_SPECIES, QUADRUPED_LYING_HELD, bakedGaitRig, rigClip} from "@/ark-scene/rig-clips";
import {recipeClip} from "@/ark-scene/rig-player";

/** A plain four-legged skeleton (x left, y up, z forward) with toe bones; `blades`: its forelegs hang from `_scap` bones. */
function cat(blades: boolean): {raw: RawSkeleton; mesh: {positions: number[]; joints: number[]; weights: number[]}} {
    const bones: Array<[string, string | null, [number, number, number]]> = [["hips", null, [0, 0.8, -0.4]], ["chest", "hips", [0, 0.8, 0.4]]];
    for (const [s, x] of [["L", 0.15], ["R", -0.15]] as const) {
        const blade = `leg0${s}_${blades ? "scap" : "shoulder"}`;
        bones.push([blade, "chest", [x, 0.85, 0.35]], [`leg0${s}_upper`, blade, [x, 0.6, 0.45]], [`leg0${s}_lower`, `leg0${s}_upper`, [x, 0.35, 0.4]]);
        bones.push([`leg0${s}_foot`, `leg0${s}_lower`, [x, 0.1, 0.42]], [`leg0${s}_toe`, `leg0${s}_foot`, [x, 0.03, 0.47]]);
        bones.push([`leg1${s}_upper`, "hips", [x, 0.7, -0.45]], [`leg1${s}_lower`, `leg1${s}_upper`, [x, 0.4, -0.38]]);
        bones.push([`leg1${s}_foot`, `leg1${s}_lower`, [x, 0.15, -0.5]], [`leg1${s}_toe`, `leg1${s}_foot`, [x, 0.03, -0.44]]);
    }
    const names = bones.map((b) => b[0]);
    const positions: number[] = [];
    const joints: number[] = [];
    const weights: number[] = [];
    const vertex = (bone: string, p: [number, number, number]) => {
        positions.push(...p);
        joints.push(names.indexOf(bone), 0, 0, 0);
        weights.push(1, 0, 0, 0);
    };
    // The trunk (a box, its floor at 0.45), each leg bone at its joint and half way to the next, the soles on the ground.
    for (const x of [-0.18, 0.18]) for (const y of [0.45, 0.95]) for (const z of [-0.55, 0.55]) vertex(z < 0 ? "hips" : "chest", [x, y, z]);
    for (const [name, parent, at] of bones) {
        if (!parent) continue;
        vertex(name, at);
        const child = bones.find((b) => b[1] === name);
        if (child) vertex(name, [(at[0] + child[2][0]) / 2, (at[1] + child[2][1]) / 2, (at[2] + child[2][2]) / 2]);
        if (/_toe$/.test(name)) vertex(name, [at[0], 0, at[2] + 0.05]);
        if (/_foot$/.test(name)) vertex(name, [at[0], 0.02, at[2] + 0.02]);
    }
    const raw: RawSkeleton = {
        slug: "test-cat",
        plan: "quadruped",
        bones: names,
        parents: bones.map((b) => b[1]),
        rest: bones.map((b) => new Matrix4().makeTranslation(b[2][0], b[2][1], b[2][2]).toArray()),
        positions,
        joints,
        weights
    };
    return {raw, mesh: {positions, joints, weights}};
}

/** Lying, how far a hind thigh points down (1 straight down, 0 level). */
function thighDown(blades: boolean): number {
    const {raw, mesh} = cat(blades);
    const rig = buildLocoRig(raw);
    const world = new LiePose(rig, mesh).pose(1, rig.bones.map(() => new Matrix4()));
    const leg = rig.legs.find((l) => l.end === "hind")!;
    const hip = new Vector3().setFromMatrixPosition(world[leg.upper]);
    const knee = new Vector3().setFromMatrixPosition(world[leg.lower]);
    return -knee.sub(hip).normalize().y;
}

test("big-cat rigs: gaits from their own rows, lying clips for the five species only", () => {
    assert.ok(bakedGaitRig("bigcat1") && bakedGaitRig("bigcat2+v6"));
    for (const code of ["v5", "v5+v6", "pilot3-lion", undefined, 7]) assert.equal(bakedGaitRig(code), false, String(code));
    assert.deepEqual(Array.from(BAKED_GAIT_CLIPS).sort(), ["idle", "run", "stalk", "trot", "walk"]);
    assert.deepEqual(Array.from(OWN_LYING_SPECIES).sort(), ["african-lion", "bengal-tiger", "indochinese-tiger", "malayan-tiger", "sumatran-tiger"]);
    const clip = {frames: 12, loop: false, seconds: 1, pass: true, row: 0, rows: 13};
    const lying = Array.from(QUADRUPED_LYING_HELD);
    const clips = Object.fromEntries(["idle", "walk", ...lying].map((name) => [name, clip]));
    const entry = (code: string) => ({state: "passed", plan: "quadruped", code, clips});
    const manifest = {species: {"bengal-tiger": entry("bigcat1"), "sumatran-tiger": entry("v5+v6"), "plains-zebra": entry("bigcat1")}};
    for (const name of lying) {
        assert.ok(rigClip(manifest, "bengal-tiger", name), `the re-made tiger's own ${name} plays`);
        assert.equal(rigClip(manifest, "sumatran-tiger", name), null, `today's tiger rig: ${name} held`);
        assert.equal(rigClip(manifest, "plains-zebra", name), null, `no other species: ${name} held`);
    }
    for (const slug of Object.keys(manifest.species)) assert.ok(rigClip(manifest, slug, "walk"), `${slug} walks`);
});

test("big-cat rigs: a stalk plays the rig's own stalk clip, else its walk", () => {
    assert.equal(recipeClip("stalk", (name) => name === "stalk" || name === "walk")?.name, "stalk");
    assert.equal(recipeClip("stalk", (name) => name === "walk")?.name, "walk");
});

test("big-cat rigs: the generated lying pose folds a blade-and-toe rig's thigh deeper, and no other rig's", () => {
    assert.ok(LIE_HIND_UPPER_DEEP < LIE_FOLD.hind[0]);
    const deep = thighDown(true);
    const plain = thighDown(false);
    assert.ok(deep > plain + 0.15, `thigh down ${deep.toFixed(2)} with shoulder blades, ${plain.toFixed(2)} without`);
});
