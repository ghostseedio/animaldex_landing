/**
 * REACTION POSES (lane CALLS for coordinator 70, 2026-12-05; `locomotion/reaction-pose.ts`): the eleven cross-reaction
 * poses on real skeletons (the fixtures: a dog for the dogs and the cat's arch, a zebra, an elephant, a chimpanzee, a
 * mallard for the goose and the mobbing bird, a house mouse for the squirrel): each says what it is, and nothing of the
 * body goes under the ground standing on it.
 */

import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import path from "node:path";
import test from "node:test";
import {DataUtils, Matrix4, Vector3} from "three";
import {buildLocoRig, type RawSkeleton} from "@/ark-scene/locomotion/skeleton";
import {posedReactionRows, reactionCheck, reactionClipOf, ReactionPose, reactionsFor, REACTION_HELD, REACTION_LOOP, MEAL_POSES, REACTION_MAX_STRETCH, REACTION_MIN_TURN, REACTION_NAMES, REACTION_OWN, REACTION_SHAPES, REACTION_TORSO_MAX, type ReactionName, type ReactionRefusal} from "@/ark-scene/locomotion/reaction-pose";
import {reactiveClip} from "@/ark-scene/rig-player";
import {CROSS_RULES} from "@/ark-scene/cross-reactions";

const rawOf = (slug: string) => JSON.parse(readFileSync(path.join(process.cwd(), "src/ark-scene/locomotion/fixtures", `${slug}.json`), "utf8")) as RawSkeleton;
const at = (m: Matrix4) => new Vector3(m.elements[12], m.elements[13], m.elements[14]);
const poseOf = (slug: string) => {
    const raw = rawOf(slug);
    const rig = buildLocoRig(raw);
    return new ReactionPose(rig, {positions: raw.positions, joints: raw.joints, weights: raw.weights});
};
const fresh = (pose: ReactionPose) => pose.rig.bones.map(() => new Matrix4());
const frames = (name: ReactionName) => Array.from({length: REACTION_LOOP[name].frames}, (_, k) => k / REACTION_LOOP[name].frames);
/** The lowest skinned point of its feet (vertices mostly weighted to a leg's lower or foot bone) as posed. */
function feetLow(pose: ReactionPose, world: Matrix4[]): number {
    const raw = rawOf(pose.rig.slug);
    const feet = new Set(pose.rig.legs.flatMap((l) => [l.lower, l.foot]));
    const skin = world.map((m, i) => new Matrix4().multiplyMatrices(m, pose.rig.bones[i].restWorld.clone().invert()));
    let low = Infinity;
    for (let i = 0; i < raw.positions.length / 3; i++) {
        let y = 0;
        let main = -1;
        let most = 0;
        for (let k = 0; k < 4; k++) {
            const w = raw.weights[i * 4 + k];
            if (!w) continue;
            const j = raw.joints[i * 4 + k];
            const e = skin[j].elements;
            y += w * (e[1] * raw.positions[i * 3] + e[5] * raw.positions[i * 3 + 1] + e[9] * raw.positions[i * 3 + 2] + e[13]);
            if (w > most) [most, main] = [w, j];
        }
        if (feet.has(main) && y < low) low = y;
    }
    return low;
}

/** Which fixture stands in for each. */
const ON: Record<ReactionName, string> = {
    react_bark: "domestic-dog",
    react_play_bow: "domestic-dog",
    react_arch: "domestic-dog",
    react_mob_dive: "mallard",
    react_neck_hiss: "mallard",
    react_stand: "chimpanzee",
    react_groom: "chimpanzee",
    react_ears_out: "african-bush-elephant",
    react_kick: "plains-zebra",
    react_tail_flick: "house-mouse",
    react_climb: "house-mouse",
    // (No raptor fixture: the mallard's two legs and wings stand in for the mantle's geometry.)
    react_mantle: "mallard"
};

test("every pose the cross reactions ask for is made, and each rule with a pose wanted names one", () => {
    const wanted = Object.entries(CROSS_RULES).filter(([, rule]) => rule.wants).map(([id]) => id);
    assert.equal(wanted.length, 11);
    const action: Record<string, string> = {dog_bark: "threat_display", dog_meet: "play", mob: "sally", waterfowl_guard: "threat_display", allogroom: "groom", elephant_charge: "threat_display", squirrel_spiral: "chase"};
    const made = new Set(wanted.map((id) => reactionClipOf(id as never, action[id] ?? "alert", 1)));
    assert.equal(made.size, 11, `rules to poses: ${Array.from(made).join(", ")}`);
    for (const name of REACTION_NAMES) if (!MEAL_POSES.has(name)) assert.ok(made.has(name), name);
    // (The raptor's mantle is a meal's, not a cross rule's: `room.ts` and the live meal play it.)
    assert.deepEqual(Array.from(MEAL_POSES), ["react_mantle"]);
    // Not while it runs, hops or is on the ground (its own clips).
    assert.equal(reactionClipOf("dog_bark", "chase"), null);
    assert.equal(reactionClipOf("mob", "alert"), null);
    assert.equal(reactionClipOf("squirrel_spiral", "chase", 0), null);
    assert.equal(reactionClipOf("dog_chase", "chase"), null);
});

test("the kinds take theirs by role and skeleton: a dog its bark and bow, not a zebra's kick; a cat's arch; an elephant's; a chimpanzee's stand and groom", () => {
    const rig = (slug: string) => buildLocoRig(rawOf(slug));
    assert.deepEqual(reactionsFor("domestic-dog", rig("domestic-dog")), ["react_bark", "react_play_bow"]);
    assert.deepEqual(reactionsFor("domestic-cat", rig("domestic-dog")), ["react_arch"]);
    assert.deepEqual(reactionsFor("plains-zebra", rig("plains-zebra")), ["react_kick"]);
    assert.deepEqual(reactionsFor("african-bush-elephant", rig("african-bush-elephant")), ["react_ears_out"]);
    assert.deepEqual(reactionsFor("chimpanzee", rig("chimpanzee")), ["react_stand", "react_groom"]);
    assert.deepEqual(reactionsFor("canada-goose", rig("mallard")), ["react_neck_hiss"]);
    assert.deepEqual(reactionsFor("american-crow", rig("mallard")), ["react_mob_dive"]);
    assert.deepEqual(reactionsFor("eastern-gray-squirrel", rig("house-mouse")), ["react_tail_flick", "react_climb"]);
    assert.deepEqual(reactionsFor("african-lion", rig("african-lion")), []);
    // A raptor mantles (two legs, wings); a duck does not.
    assert.deepEqual(reactionsFor("common-buzzard", rig("mallard")), ["react_mantle"]);
    assert.deepEqual(reactionsFor("barn-owl", rig("mallard")), ["react_mantle"]);
    assert.deepEqual(reactionsFor("mallard", rig("mallard")), []);
    assert.equal(posedReactionRows("african-lion", rig("african-lion"), new Uint16Array(0), rig("african-lion").bones.length, DataUtils.toHalfFloat), null);
});

test("standing on it: in every frame of every grounded pose its lowest foot is on the ground and no vertex is under it", () => {
    for (const name of REACTION_NAMES) {
        if (name === "react_mob_dive" || name === "react_climb") continue;
        const pose = poseOf(ON[name]);
        const ground = pose.groundY;
        const eps = 2e-3 * pose.rig.height;
        for (let shape = 0; shape < REACTION_SHAPES[name]; shape++) for (const t of frames(name)) {
            const w = pose.pose(name, t, fresh(pose), shape);
            const low = pose.lowestVertex(w);
            assert.ok(low >= ground - eps, `${name} t=${t.toFixed(2)}: a vertex ${((ground - low) / pose.rig.height).toFixed(3)} heights under the ground`);
            // Its feet by their own skin (a bent paw rolls onto its toes, under the rig's contact point). Sitting to groom,
            // its rump may be what is down: then its feet within a little of the ground.
            const foot = feetLow(pose, w) - ground;
            assert.ok(foot <= (name === "react_groom" ? 0.12 : 0.005) * pose.rig.height, `${name} t=${t.toFixed(2)}: lowest foot ${(foot / pose.rig.height).toFixed(3)} heights up`);
        }
    }
});

test("each says what it is", () => {
    const rest = (pose: ReactionPose, bone: number) => at(pose.rig.bones[bone].restWorld);
    // A dog's bark: the head dips forward on the bark; its front lower than standing.
    {
        const pose = poseOf("domestic-dog");
        const r = pose.rig;
        const onBark = pose.pose("react_bark", 0.07, fresh(pose));
        const between = pose.pose("react_bark", 0.4, fresh(pose));
        assert.ok(at(onBark[r.head]).y < at(between[r.head]).y, "the head down on the bark");
        assert.ok(at(onBark[r.chest]).y < rest(pose, r.chest).y, "the front lowered");
        const bow = pose.pose("react_play_bow", 0, fresh(pose));
        assert.ok(at(bow[r.chest]).y < at(bow[r.hips]).y - 0.1 * r.height, "the bow: chest well below the rump");
        const tip = r.tail[r.tail.length - 1];
        assert.ok(at(bow[tip]).y > at(bow[r.hips]).y, "the tail up");
        const wags = [0, 0.0625, 0.125, 0.1875].map((t) => at(pose.pose("react_play_bow", t, fresh(pose))[tip]).x);
        assert.ok(Math.max(...wags) - Math.min(...wags) > 0.05 * r.length, "the tail wags");
        // The cat's arch on the same skeleton: the middle of the back the top, the hips and chest up on straight legs.
        const arch = pose.pose("react_arch", 0, fresh(pose));
        assert.ok(at(arch[r.chest]).y > at(arch[r.hips]).y && at(arch[r.chest]).y > at(arch[r.neck]).y, "the back's middle the highest");
        assert.ok(at(arch[r.chest]).y > rest(pose, r.chest).y, "up on stiff legs");
        assert.ok(at(arch[r.head]).y < at(arch[r.chest]).y, "the head low");
        assert.ok(at(arch[tip]).y > at(arch[r.hips]).y, "the tail up");
    }
    // A chimpanzee stands up to stare, and sits to groom.
    {
        const pose = poseOf("chimpanzee");
        const r = pose.rig;
        const stand = pose.pose("react_stand", 0, fresh(pose));
        assert.ok(at(stand[r.head]).y > rest(pose, r.head).y + 0.3 * r.height, `up: head ${(at(stand[r.head]).y - rest(pose, r.head).y).toFixed(2)} higher`);
        assert.ok(at(stand[r.chest]).y > at(stand[r.hips]).y + 0.2 * r.length, "the body upright");
        const fore = r.legs.filter((l) => l.end === "fore");
        for (const l of fore) assert.ok(at(stand[l.foot]).y > pose.groundY + 0.1 * r.height, "hands off the ground");
        const groom = pose.pose("react_groom", 0, fresh(pose));
        assert.ok(at(groom[r.hips]).y < rest(pose, r.hips).y, "sitting: the hips down");
        assert.ok(at(groom[r.chest]).y > at(groom[r.hips]).y, "the body up");
        const hands = [0, 0.125, 0.25, 0.375].map((t) => at(pose.pose("react_groom", t, fresh(pose))[fore[0].foot]));
        const travel = Math.max(...hands.map((h) => h.distanceTo(hands[0])));
        assert.ok(travel > 0.04 * r.height, `a hand picking: ${(travel / r.height).toFixed(3)} heights`);
    }
    // A zebra's kick: both hind feet off the ground and back at the top; all four down standing.
    {
        const pose = poseOf("plains-zebra");
        const r = pose.rig;
        const hind = r.legs.filter((l) => l.end === "hind");
        const top = pose.pose("react_kick", 0.46, fresh(pose));
        for (const l of hind) assert.ok(at(top[l.foot]).y > pose.groundY + 0.25 * r.legHeight, `${l.key} kicked up`);
        for (const l of hind) assert.ok(pose.fwd * (at(top[l.foot]).z - at(top[r.hips]).z) < -0.1 * r.length, `${l.key} out behind`);
        const stood = pose.pose("react_kick", 0.95, fresh(pose));
        for (const l of hind) assert.ok(at(stood[l.foot]).y < pose.groundY + 0.1 * r.legHeight, `${l.key} back down`);
    }
    // An elephant's head high.
    {
        const pose = poseOf("african-bush-elephant");
        const r = pose.rig;
        const w = pose.pose("react_ears_out", 0.07, fresh(pose));
        assert.ok(at(w[r.head]).y > rest(pose, r.head).y + 0.05 * r.height, "the head up");
    }
    // A goose's neck out low and forward; a mobber's wings open in the dive.
    {
        const pose = poseOf("mallard");
        const r = pose.rig;
        const hiss = pose.pose("react_neck_hiss", 0.1, fresh(pose));
        assert.ok(at(hiss[r.head]).y < rest(pose, r.head).y - 0.1 * r.height, "the head low");
        assert.ok(pose.fwd * (at(hiss[r.head]).z - rest(pose, r.head).z) > 0.05 * r.length, "the head out forward");
        const tipOf = (w: Matrix4[]) => Math.abs(at(w[r.wings.left[r.wings.left.length - 1]]).x);
        assert.ok(tipOf(hiss) > tipOf(r.bones.map((b) => b.restWorld)) + 0.1 * r.length, "the wings out from the body");
        const dive = pose.pose("react_mob_dive", 0, fresh(pose));
        assert.ok(tipOf(dive) > tipOf(r.bones.map((b) => b.restWorld)) + 0.15 * r.length, "the wings half open");
        assert.ok(at(dive[r.head]).y < at(dive[r.hips]).y, "nose down");
    }
    // A squirrel's tail flicks up over its back; climbing, its body up the bark.
    {
        const pose = poseOf("house-mouse");
        const r = pose.rig;
        const tip = r.tail[r.tail.length - 1];
        const ys = [0, 0.05, 0.1, 0.25].map((t) => at(pose.pose("react_tail_flick", t, fresh(pose))[tip]));
        assert.ok(ys.every((p) => p.y > at(pose.pose("react_tail_flick", 0, fresh(pose))[r.hips]).y), "the tail up");
        assert.ok(Math.max(...ys.map((p) => p.z)) - Math.min(...ys.map((p) => p.z)) > 0.05 * r.length, "the flick");
        const climb = pose.pose("react_climb", 0, fresh(pose));
        // (Its body, hips to head: a mouse's length is mostly tail.)
        const body = rest(pose, r.head).distanceTo(rest(pose, r.hips));
        assert.ok(at(climb[r.head]).y > at(climb[r.hips]).y + 0.8 * body, "up the trunk");
    }
});

test("rows and clips: every loop starts where it ends, appended after the rig's own", () => {
    const raw = rawOf("domestic-dog");
    const rig = buildLocoRig(raw);
    const per = rig.bones.length * 12;
    const own = new Uint16Array(per * 5);
    const out = posedReactionRows("domestic-dog", rig, own, rig.bones.length, DataUtils.toHalfFloat, {positions: raw.positions, joints: raw.joints, weights: raw.weights})!;
    assert.deepEqual(out.clips.map((c) => c.name), ["react_bark", "react_play_bow"]);
    assert.equal(out.clips[0].row, 5);
    assert.equal(out.clips[1].row, 5 + out.clips[0].rows);
    assert.equal(out.data.length, own.length + out.clips.reduce((s, c) => s + c.rows, 0) * per);
    for (const clip of out.clips) {
        const first = out.data.slice(clip.row * per, (clip.row + 1) * per);
        const last = out.data.slice((clip.row + clip.rows - 1) * per, (clip.row + clip.rows) * per);
        assert.deepEqual(Array.from(last), Array.from(first), `${clip.name} loops`);
        assert.ok(clip.loop && clip.posed && clip.lookShare > 0 && clip.lookShare <= 1);
    }
    const squirrel = buildLocoRig(rawOf("house-mouse"));
    const climb = posedReactionRows("eastern-gray-squirrel", squirrel, new Uint16Array(0), squirrel.bones.length, DataUtils.toHalfFloat)!.clips.find((c) => c.name === "react_climb")!;
    assert.ok(climb.ground_speed > 0 && climb.stride! > 0, "the climb plays by the distance climbed");
});

/** A three-vertex skin at its hind toes: `onChest` the middle one skinned to its chest (as the live chimpanzee's are), or to `stray`. */
function toeSkin(rig: ReturnType<typeof buildLocoRig>, onChest: boolean, stray = rig.chest) {
    const leg = rig.legs.find((l) => l.end === "hind")!;
    const foot = leg.foot >= 0 ? leg.foot : leg.lower;
    const [x, y, z] = leg.contact;
    return {
        positions: [x, y, z, x + 0.01, y, z + 0.02, x - 0.01, y, z + 0.02],
        joints: [foot, 0, 0, 0, onChest ? stray : foot, 0, 0, 0, foot, 0, 0, 0],
        weights: [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0],
        index: [0, 1, 2]
    };
}

test("the gate: no pose that tears its skin (a toe skinned to the chest drawn up into a blade): the next shape that does not, else none, unless its own clips tear as much", () => {
    const rig = buildLocoRig(rawOf("chimpanzee"));
    const torn = new ReactionPose(rig, toeSkin(rig, true));
    const sound = new ReactionPose(rig, toeSkin(rig, false));
    // Up on its legs (shapes 0-2) the chest goes up from the feet: the toe's skin tears. Sat up (3) the feet come along.
    for (let shape = 0; shape < 3; shape++) assert.ok(reactionCheck(torn, "react_stand", null, shape).stretch > REACTION_MAX_STRETCH, `shape ${shape}: the toe's skin torn`);
    assert.ok(reactionCheck(torn, "react_stand", null, 3).stretch <= REACTION_MAX_STRETCH, "sat up: not torn");
    for (let shape = 0; shape < REACTION_SHAPES.react_stand; shape++) assert.equal(reactionCheck(sound, "react_stand", null, shape).stretch, 0, `shape ${shape}: skin on one bone does not stretch`);
    const rows = (skin: ReturnType<typeof toeSkin>, opts: {baked?: Matrix4[][]; only?: ReactionName[]} = {}) => {
        const refused: ReactionRefusal[] = [];
        // (A primate not held: the chimpanzee's own stand and groom wait for its skin, `REACTION_HELD`.)
        const out = posedReactionRows("bolivian-squirrel-monkey", rig, new Uint16Array(0), rig.bones.length, DataUtils.toHalfFloat, skin, {...opts, refused});
        return {made: new Map(out?.clips.map((c) => [c.name, c.shape]) ?? []), refused};
    };
    assert.equal(rows(toeSkin(rig, true)).made.get("react_stand"), 3, "the torn stand falls to sitting up");
    assert.equal(rows(toeSkin(rig, false)).made.get("react_stand"), 0, "on sound skin it stands");
    // Held to what its own clips do: a rig whose own clip tears as far keeps the full display.
    const ownTear = torn.pose("react_stand", 0.25, fresh(torn), 0).map((m) => m.clone());
    assert.equal(rows(toeSkin(rig, true), {baked: [ownTear]}).made.get("react_stand"), 0, "as torn as its own: the full stand");
    // One shape and a torn skin: refused (a toe skinned to the tail's tip, which a cat's arch carries up over its back).
    const cat = buildLocoRig(rawOf("domestic-dog"));
    const refused: ReactionRefusal[] = [];
    const out = posedReactionRows("domestic-cat", cat, new Uint16Array(0), cat.bones.length, DataUtils.toHalfFloat, toeSkin(cat, true, cat.tail[cat.tail.length - 1]), {refused});
    assert.equal(out, null);
    assert.deepEqual(refused.map((r) => [r.name, r.why]), [["react_arch", "torn"]]);
});

test("the gate: each reads against its idle (its bones turned at least REACTION_MIN_TURN on average), none made that does not", () => {
    for (const name of REACTION_NAMES) {
        const pose = poseOf(ON[name]);
        assert.ok(reactionCheck(pose, name, null).turn >= REACTION_MIN_TURN, `${name}: ${reactionCheck(pose, name, null).turn.toFixed(1)}° from rest`);
    }
    // A cat whose idle were its arch: not made (it would read as its idle).
    const raw = rawOf("domestic-dog");
    const rig = buildLocoRig(raw);
    const pose = new ReactionPose(rig);
    const idle = pose.pose("react_arch", 0, fresh(pose)).map((m) => m.clone());
    const refused: ReactionRefusal[] = [];
    assert.equal(posedReactionRows("domestic-cat", rig, new Uint16Array(0), rig.bones.length, DataUtils.toHalfFloat, null, {idle, refused}), null);
    assert.deepEqual(refused.map((r) => [r.name, r.why]), [["react_arch", "faint"]]);
});

test("a rig that bakes the display plays its own: a dog with a play_bow is not posed one, and the play reaction plays it", () => {
    const raw = rawOf("domestic-dog");
    const rig = buildLocoRig(raw);
    const out = posedReactionRows("domestic-dog", rig, new Uint16Array(0), rig.bones.length, DataUtils.toHalfFloat, null, {has: (clip) => clip === "play_bow"})!;
    assert.deepEqual(out.clips.map((c) => c.name), ["react_bark"]);
    assert.equal(REACTION_OWN.react_play_bow, "play_bow");
    const has = (names: string[]) => (name: string) => names.includes(name);
    assert.deepEqual(reactiveClip("play", has(["idle", "play_bow"]), false, "dog_meet"), {name: "play_bow", byDistance: false});
    assert.deepEqual(reactiveClip("play", has(["idle", "play_bow", "react_play_bow"]), false, "dog_meet"), {name: "react_play_bow", byDistance: false});
    assert.deepEqual(reactiveClip("threat_display", has(["idle"]), false, "primate_snake"), null);
});

test("the gate: no body flipped or folded over (its torso turned past REACTION_TORSO_MAX from its idle's); the held kinds not posed", () => {
    // Every shape of each, on its fixture, within its own limit (a rise by design: the stand's, the climb's, the groom's sit).
    for (const name of REACTION_NAMES) {
        const pose = poseOf(ON[name]);
        for (let shape = 0; shape < REACTION_SHAPES[name]; shape++) {
            const {flip} = reactionCheck(pose, name, null, shape);
            assert.ok(flip <= REACTION_TORSO_MAX[name], `${name} shape ${shape}: torso ${flip.toFixed(0)} deg from rest`);
        }
    }
    // An idle lying on its side (every bone turned a quarter round its long axis): each display would turn it upright, past 60.
    const raw = rawOf("domestic-dog");
    const rig = buildLocoRig(raw);
    const side = new Matrix4().makeRotationZ(Math.PI / 2);
    const idle = rig.bones.map((b) => side.clone().multiply(b.restWorld));
    const refused: ReactionRefusal[] = [];
    assert.equal(posedReactionRows("domestic-dog", rig, new Uint16Array(0), rig.bones.length, DataUtils.toHalfFloat, null, {idle, refused}), null);
    assert.deepEqual(refused.map((r) => [r.name, r.why]), [["react_bark", "flipped"], ["react_play_bow", "flipped"]]);
    // The chimpanzee and bonobo wait for RIG-FIX's re-skin of their toes: not posed, whatever their skin.
    const ape = buildLocoRig(rawOf("chimpanzee"));
    for (const slug of ["chimpanzee", "bonobo"]) {
        assert.deepEqual(REACTION_HELD[slug], ["react_stand", "react_groom"]);
        const held: ReactionRefusal[] = [];
        assert.equal(posedReactionRows(slug, ape, new Uint16Array(0), ape.bones.length, DataUtils.toHalfFloat, null, {refused: held}), null);
        assert.deepEqual(held.map((r) => [r.name, r.why]), [["react_stand", "held"], ["react_groom", "held"]]);
    }
});
