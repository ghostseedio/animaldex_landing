/**
 * BIG-CATS: the re-made big-cat rigs (code "bigcat…": shoulder blades, toes, baked gaits). Their gaits play from their
 * own rows, the five species may play lying clips of their own, and the scene's generated lying pose folds their
 * deeper-set hind legs and their toes so they lie down instead of sleeping on their feet.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {DataTexture, Matrix4, ShaderLib, Vector3} from "three";
import {animalMaterial} from "@/ark-scene/animal-material";
import {behaviourProfile, bodyLengthsPerSecond, PACE_CAP, PACE_FLOOR, runFactor} from "@/ark-scene/behaviour-profile";
import {RUN_SPRINT} from "@/ark-scene/behaviour-recipes";
import {LIE_FOLD, LIE_HIND_UPPER_DEEP, LiePose} from "@/ark-scene/locomotion/lie-pose";
import {buildLocoRig, type RawSkeleton} from "@/ark-scene/locomotion/skeleton";
import {liteStanding} from "@/ark-scene/lite/arrival-plan";
import {createArkPowerClips} from "@/ark-scene/power-clips";
import {BAKED_GAIT_CLIPS, BAKED_STRIDES, NEAR_STANCE_CLIP, OWN_LYING_HELD, OWN_LYING_SPECIES, QUADRUPED_LYING_HELD, bakedGaitRig, ownLyingRig, ownPowerAct, rigClip} from "@/ark-scene/rig-clips";
import {ASLEEP_CLIPS, bakedPaceClip, recipeClip, type RigClipData} from "@/ark-scene/rig-player";
import {sleepPostureClips} from "@/ark-scene/sleep";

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
    assert.ok(bakedGaitRig("bigcat1") && bakedGaitRig("bigcat2+v6") && bakedGaitRig("baked1"), "the big cats' and the pets' solver rigs");
    for (const code of ["v5", "v5+v6", "pilot3-lion", "pets1", undefined, 7]) assert.equal(bakedGaitRig(code), false, String(code));
    assert.deepEqual(Array.from(BAKED_GAIT_CLIPS).sort(), ["bound", "canter", "gallop", "hop", "idle", "run", "stalk", "stroll", "trot", "walk"]);
    assert.deepEqual(BAKED_STRIDES, ["stroll", "walk", "hop", "trot", "canter", "run", "gallop", "bound"]);
    for (const name of BAKED_STRIDES) assert.ok(BAKED_GAIT_CLIPS.has(name), `${name} plays from its own rows`);
    assert.deepEqual(Array.from(OWN_LYING_SPECIES).sort(), ["african-lion", "african-lion-female", "bengal-tiger", "domestic-cat", "domestic-cat-bicolor", "domestic-cat-black", "domestic-cat-brown-tabby",
        "domestic-cat-calico", "domestic-cat-dilute-calico", "domestic-cat-tortoiseshell", "domestic-dog", "domestic-horse", "domestic-rabbit", "eastern-cottontail", "european-rabbit",
        "indochinese-tiger", "malayan-tiger", "ring-tailed-lemur", "sumatran-tiger"]);
    assert.ok(ownLyingRig("baked1", "domestic-dog") && ownLyingRig("bigcat1", "african-lion"));
    assert.ok(!ownLyingRig("pilot2", "domestic-dog") && !ownLyingRig("baked1", "poodle"), "the pilot dog, and a pet not yet looked at lying");
    assert.ok(ownLyingRig("baked1", "domestic-rabbit") && ownLyingRig("baked1", "eastern-cottontail") && ownLyingRig("baked1", "european-rabbit"), "the baked rabbits");
    assert.ok(ownLyingRig("baked1", "ring-tailed-lemur") && !ownLyingRig("pilot2", "ring-tailed-lemur"), "the baked ring-tailed lemur sleeps sitting, in its own clip (PETS-RIG stage 17)");
    const clip = {frames: 12, loop: false, seconds: 1, pass: true, row: 0, rows: 13};
    const lying = Array.from(QUADRUPED_LYING_HELD);
    // (Looked at on screen: the curl and the side lie of the baked cat and dog.)
    const HELD = ["sleep_curl", "sleep_side", "side_down", "side_up"];
    const clips = Object.fromEntries(["idle", "walk", ...lying].map((name) => [name, clip]));
    const entry = (code: string) => ({state: "passed", plan: "quadruped", code, clips});
    const manifest = {species: {"bengal-tiger": entry("bigcat1"), "sumatran-tiger": entry("v5+v6"), "plains-zebra": entry("bigcat1"), "domestic-dog": entry("baked1"), "domestic-cat": entry("baked1"), "domestic-horse": entry("baked1"), "siamese-cat": entry("baked1")}};
    for (const name of lying) {
        assert.ok(rigClip(manifest, "bengal-tiger", name), `the re-made tiger's own ${name} plays`);
        assert.equal(rigClip(manifest, "domestic-dog", name) !== null, !HELD.includes(name), `the baked dog's own ${name}`);
        assert.equal(rigClip(manifest, "domestic-cat", name) !== null, !HELD.includes(name), `the baked cat's own ${name} (the live cat's hold is not applied)`);
        assert.ok(rigClip(manifest, "domestic-horse", name), `the baked horse's own ${name} plays`);
        assert.equal(rigClip(manifest, "siamese-cat", name), null, `a breed not yet rebuilt: ${name} held`);
        assert.equal(rigClip(manifest, "sumatran-tiger", name), null, `today's tiger rig: ${name} held`);
        assert.equal(rigClip(manifest, "plains-zebra", name), null, `no other species: ${name} held`);
    }
    for (const slug of Object.keys(manifest.species)) assert.ok(rigClip(manifest, slug, "walk"), `${slug} walks`);
});

test("a cat and a dog sleep on the chest in both Arks, never curled or on the side", () => {
    const clip = {frames: 12, loop: true, seconds: 4, pass: true, row: 0, rows: 13};
    const clips = Object.fromEntries(["idle", "lie_down", "lie", "get_up", "sleep", "sleep_curl", "sleep_side", "side_down", "side_up", "lie_side"].map((name) => [name, clip]));
    for (const slug of Object.keys(OWN_LYING_HELD)) {
        const manifest = {species: {[slug]: {state: "passed", plan: "quadruped", code: "baked1", clips}}};
        const has = (name: string) => rigClip(manifest, slug, name) !== null;
        for (const posture of ["curl", "side", "sternal"] as const) assert.equal(sleepPostureClips(posture).find(has), "sleep", `${slug} ${posture}`);
        assert.equal(ASLEEP_CLIPS.find(has), "sleep", slug);
        assert.ok(has("lie_down") && has("lie") && has("get_up"), `${slug} still lies down and gets up`);
        const played = liteStanding({clips: Object.fromEntries(Object.keys(clips).filter(has).map((name) => [name, {seconds: 4}])) as never, asleep: true} as never).pose(0).plays;
        assert.deepEqual(played.map((play) => play.name), ["sleep"], `${slug} in the light Ark`);
    }
    assert.deepEqual(Object.keys(OWN_LYING_HELD).filter((slug) => !OWN_LYING_SPECIES.has(slug)), [], "only rigs that lie in clips of their own");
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

/**
 * Each tiger's gaits as its rig bakes them (model lengths a second; app repo `scripts/talking-models/rig/bigcats/specs`):
 * the stroll, the walk at the scene's own walking pace for the species, the trot at 1.2 times it, the gallop at its
 * run's. The table (`behaviours.json`) is not regenerated for these rigs: if a row here no longer matches it, re-bake
 * the rig at the new pace (its spec's `timing.walk.pace` and `timing.run.pace`) or put the row back.
 */
const TIGER_STRIDES = ["stroll", "walk", "trot", "run"];
const TIGER_PACES: Record<string, [number, number, number, number]> = {
    "bengal-tiger": [0.515, 1.006, 1.207, 3.004],
    "indochinese-tiger": [0.515, 1.035, 1.242, 3.328],
    "sumatran-tiger": [0.515, 1.143, 1.372, 3.272],
    "malayan-tiger": [0.442, 0.951, 1.141, 2.796]
};

test("big-cat rigs: a trip plays the walk, a run the gallop, the trot only in between, at the scene's own paces", () => {
    for (const [slug, paces] of Object.entries(TIGER_PACES)) {
        const gaits = TIGER_STRIDES.map((name, i) => ({name, ground_speed: paces[i], seconds: 1, loop: true, frames: 24, row: 0, rows: 25}) as unknown as RigClipData);
        const profile = behaviourProfile(slug, "quadruped");
        const walk = bodyLengthsPerSecond(profile);
        assert.equal(walk, paces[1], `${slug}: its walk is baked at the table's walking pace`);
        assert.equal(profile.runPace, paces[3], `${slug}: its gallop is baked at the table's running pace`);
        const run = walk * Math.min(runFactor(profile), 2.3);
        const pick = (speed: number, current?: string, fading = false) => bakedPaceClip(speed, gaits, current, fading)?.name;
        // Whatever it was playing: every pace walking goes plays the walk, a run, a sprint or a clash the gallop.
        for (const current of [undefined, ...TIGER_STRIDES]) {
            for (const share of [PACE_FLOOR, 0.85, 1, 1.2, PACE_CAP]) assert.equal(pick(walk * share, current), "walk", `${slug}: a trip at ${share} of its pace, from ${current}`);
            for (const speed of [run, run * RUN_SPRINT, walk * Math.min(runFactor(profile), 2.1)]) assert.equal(pick(speed, current), "run", `${slug}: a run at ${speed.toFixed(2)}, from ${current}`);
        }
        assert.equal(pick(paces[0]), "stroll", `${slug}: slower than a trip, its stroll`);
        assert.equal(pick(walk * 0.6), "stroll", `${slug}: a crawl's pace`);
        assert.equal(pick(walk * 1.55, "walk"), "trot", `${slug}: hurrying, between a trip and a run`);
        assert.equal(pick(walk * 1.45, "walk"), "walk", `${slug}: the one playing keeps a margin`);
        assert.equal(pick(50), "run", `${slug}: faster than all, its fastest`);
        // Speeding up into a run while the walk still fades in: the walk stays until the fade is over, then the gallop.
        assert.equal(pick(run, "walk", true), "walk");
        assert.equal(pick(run, "idle", true), "run", `${slug}: no gait playing, nothing to keep`);
    }
    assert.equal(bakedPaceClip(1, []), null);
});

test("baked rigs: a rabbit's hop and bound sit among its strides by their own paces, in any order given", () => {
    const at = (name: string, ground_speed: number) => ({name, ground_speed, seconds: 1, loop: true, frames: 24, row: 0, rows: 25}) as unknown as RigClipData;
    const gaits = BAKED_STRIDES.flatMap((name) => (name === "hop" ? [at("hop", 0.6)] : name === "bound" ? [at("bound", 2.8)] : name === "walk" ? [at("walk", 0.35)] : []));
    const pick = (speed: number, current?: string) => bakedPaceClip(speed, gaits, current)?.name;
    assert.equal(pick(0.3), "walk");
    assert.equal(pick(0.7), "hop");
    assert.equal(pick(2), "bound");
    assert.equal(pick(9), "bound", "faster than all, its fastest");
    assert.equal(pick(0.85, "hop"), "hop", "the one playing keeps a margin");
});

test("baked rigs: a sprint gallop above the run plays once the pace is past the run's (STRUGGLE pet_gallop.py)", () => {
    const at = (name: string, ground_speed: number) => ({name, ground_speed, seconds: 1, loop: true, frames: 24, row: 0, rows: 25}) as unknown as RigClipData;
    const gaits = BAKED_STRIDES.flatMap((name) => (name === "walk" ? [at("walk", 1.2)] : name === "trot" ? [at("trot", 2.4)] : name === "run" ? [at("run", 4)] : name === "gallop" ? [at("gallop", 18)] : []));
    const pick = (speed: number, current?: string) => bakedPaceClip(speed, gaits, current)?.name;
    assert.equal(pick(4.5), "run", "an ordinary run keeps the run");
    assert.equal(pick(10), "gallop", "a chase's pace: the gallop");
    assert.equal(pick(5.8, "run"), "run", "the run playing keeps its margin");
    assert.equal(pick(40), "gallop", "faster than all, its fastest");
});

test("big-cat rigs: the rig's weight blends from the near model's own stance, a row of the rig's", () => {
    assert.equal(NEAR_STANCE_CLIP, "near");
    const bones = new DataTexture(new Float32Array(16), 2, 2);
    const composed = (restRow?: number) => {
        const material = animalMaterial({map: null, behaviour: null, minY: 0, maxY: 1, animated: true, rig: bones, lookChain: null, level: "near", restRow});
        const shader = {vertexShader: ShaderLib.physical.vertexShader, fragmentShader: ShaderLib.physical.fragmentShader, uniforms: {} as Record<string, {value: unknown}>, defines: material.defines};
        (material.onBeforeCompile as (s: typeof shader, r: unknown) => void)(shader, null);
        return shader;
    };
    assert.equal(composed(354).uniforms.arkRigRest.value, 354);
    assert.equal(composed().uniforms.arkRigRest.value, -1, "every other rig: its bind is the near model's stance");
    const vertex = composed(354).vertexShader;
    assert.ok(vertex.includes("uniform float arkRigRest;"));
    assert.ok(vertex.includes("arkSkin = arkRest * (1.0 - arkRigA.w) + arkSkin * arkRigA.w;"), "the weight blends from the stance row, not from the bind");
});

test("big-cat rigs: a Power act among the rig's own clips plays from them, with no list and no bin", () => {
    // The camouflage chain as the rig bakes it (the Power clips' names and keys), among its other clips.
    const clips = {
        idle: {loop: true, seconds: 6},
        power_uncrouch: {loop: false, seconds: 0.5, starts: "crouched"},
        power_crouched: {loop: true, seconds: 3, base: "crouched"},
        power_crouch: {loop: false, seconds: 0.7, ends: "crouched"}
    };
    assert.deepEqual(ownPowerAct("bigcat1", clips), {main: "power_crouch", seconds: 0.7, hold: "power_crouched"});
    assert.equal(ownPowerAct("v5+v6", clips), null, "any other rig: the list's clips, made on it");
    assert.equal(ownPowerAct("bigcat1", {idle: {loop: true, seconds: 6}}), null);
    // A stand that loops by itself (the lion's): the act is that loop.
    assert.deepEqual(ownPowerAct("bigcat1", {power_anchor: {loop: true, seconds: 6}}), {main: "power_anchor", seconds: 6, hold: null});
    // A one-shot that ends where it began (the cottontail's sprint, `power_burst`), on a pet's baked rig: the act is that clip.
    assert.deepEqual(ownPowerAct("baked1", {idle: {loop: true, seconds: 6}, power_burst: {loop: false, seconds: 0.478}}), {main: "power_burst", seconds: 0.478, hold: null});
    // A loop that rises from the stand and comes back to it (the domestic rabbit's sit-up, `power_alert`): the act is that loop.
    assert.deepEqual(ownPowerAct("baked1", {idle: {loop: true, seconds: 6}, sit: {loop: true, seconds: 5, base: "sitting"}, power_alert: {loop: true, seconds: 3}}), {main: "power_alert", seconds: 3, hold: null});
    assert.equal(ownPowerAct("baked1", {stretch: {loop: false, seconds: 3.4}}), null, "a one-shot that is not a Power clip");
    // The Power layer asks nothing of the network for it, and holds the loop once the way in has run.
    const asked: string[] = [];
    const power = createArkPowerClips({
        base: "https://example.invalid/ark-rig/v3",
        loaded: (slug) => (slug === "bengal-tiger" ? {set: 5, version: "abc", bones: 62, has: (name) => name in clips, power: ownPowerAct("bigcat1", clips)} : null),
        request: (slug) => void asked.push(slug),
        flight: () => false,
        add: () => assert.fail("no bin is added to a rig that carries its own")
    });
    assert.equal(power.clipFor("bengal-tiger", 0.2), "power_crouch");
    assert.equal(power.clipFor("bengal-tiger", 0.71), "power_crouched");
    assert.deepEqual(asked, []);
    power.dispose();
});
