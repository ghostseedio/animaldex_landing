/**
 * C34-ANIM round 2: the catch by contact, the upright grapple and the blood layer (src/ark-scene/anim/), on the
 * locomotion fixtures' real skeletons. The owner, 12-12: "the animal appears caught when the predator is nowhere near
 * it", "the bears fighting ... aren't upright properly", "and where is the blood??".
 */

import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import path from "node:path";
import test from "node:test";
import {Matrix4, Vector3} from "three";
import {buildLocoRig, type RawSkeleton} from "@/ark-scene/locomotion/skeleton";
import {newLocoAnimal} from "@/ark-scene/locomotion/layer";
import {flatGround} from "@/ark-scene/locomotion/ground";
import type {LocoInput, LocoRig} from "@/ark-scene/locomotion/types";
import {animLayer, bodyDistance} from "@/ark-scene/anim/layers";
import {makePair, pairPose, pairSpacing, STAND_REAR} from "@/ark-scene/anim/contact";
import {animCues, animHeld, clearAnimCues} from "@/ark-scene/anim/cues";
import {animSpecies} from "@/ark-scene/anim/species";
import {jointNow} from "@/ark-scene/anim/rows";
import {setAnimLocator} from "@/ark-scene/anim/look";
import {AnimBlood, animBlood, markTexture, spotRest} from "@/ark-scene/anim/blood";
import {animDebug, animEvents} from "@/ark-scene/anim";

const FIXTURES = path.join(process.cwd(), "src/ark-scene/locomotion/fixtures");
const rigOf = (slug: string): LocoRig => buildLocoRig(JSON.parse(readFileSync(path.join(FIXTURES, `${slug}.json`), "utf8")) as RawSkeleton);

const restRow = (rig: LocoRig) => {
    const rows = new Float32Array(rig.bones.length * 12);
    for (let b = 0; b < rig.bones.length; b++) rows.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0], b * 12);
    return rows;
};

const inputOf = (rig: LocoRig, clock: number, id = "a1", extra: Partial<LocoInput> = {}, frame: Partial<NonNullable<LocoInput["anim"]>> = {}): LocoInput => ({
    instance: new Matrix4().makeScale(2 / rig.length, 2 / rig.length, 2 / rig.length),
    scale: 2 / rig.length,
    yaw: 0,
    dt: 1 / 60,
    clock,
    seed: 0.3,
    ground: flatGround(0),
    grounded: true,
    clipNow: "idle",
    clipFrom: null,
    clipPhase: 0,
    anim: {id, slug: rig.slug, lengthM: 2, clips: new Set(["idle", "walk"]), ...frame},
    ...extra
});

const withSwitches = (on: string, fn: () => void) => {
    const g = globalThis as {__arkAnim?: unknown};
    const before = g.__arkAnim;
    g.__arkAnim = on;
    try {
        fn();
    } finally {
        g.__arkAnim = before;
    }
};

const restJoint = (rig: LocoRig, b: number) => new Vector3().setFromMatrixPosition(rig.bones[b].restWorld);

test("upright grapple: a bear stands, spine near vertical, hind feet planted, hips over its feet, face on its partner", () => {
    const rig = rigOf("brown-bear");
    const sp = animSpecies("brown-bear", rig.plan, 2);
    assert.equal(sp.upright, true);
    assert.equal(animSpecies("red-deer", "quadruped", 2).upright, false);
    clearAnimCues();
    animCues.pairs.push(makePair("grapple", "a1", "b1", 1000, 8, 0, 2));
    const rows = restRow(rig);
    withSwitches("contact", () => animLayer(rig, rows, 0, inputOf(rig, 1003), newLocoAnimal(), null));
    const hips = jointNow(rig, rows, 0, rig.hips, new Vector3());
    const chest = jointNow(rig, rows, 0, rig.chest, new Vector3());
    const spine = chest.clone().sub(hips);
    const fromVertical = Math.acos(spine.y / spine.length());
    assert.ok(fromVertical < 0.45, `spine ${((fromVertical * 180) / Math.PI).toFixed(0)}° from vertical`);
    // The head well above where it stands on all fours, and still ahead of the hips (facing its partner, not the sky).
    const head = jointNow(rig, rows, 0, rig.head, new Vector3());
    assert.ok(head.y > restJoint(rig, rig.head).y * 1.4, `head ${head.y} vs ${restJoint(rig, rig.head).y}`);
    // Hind feet on the ground (no lift), hips brought near the root.
    for (const leg of rig.legs.filter((l) => l.end === "hind")) {
        const foot = jointNow(rig, rows, 0, leg.foot, new Vector3());
        assert.ok(Math.abs(foot.y - restJoint(rig, leg.foot).y) < rig.length * 0.02, `hind foot y ${foot.y}`);
    }
    assert.ok(Math.abs(hips.z) < Math.abs(restJoint(rig, rig.hips).z) * 0.5 + rig.length * 0.05, `hips z ${hips.z}`);
    // The fore paws up near the chest's height, not on the ground.
    const fore = rig.legs.find((l) => l.end === "fore")!;
    assert.ok(jointNow(rig, rows, 0, fore.foot, new Vector3()).y > hips.y * 0.8);
    clearAnimCues();
});

test("upright grapple pose: stands to the peak, bites on its own contacts, stands closer", () => {
    const sp = animSpecies("brown-bear", "quadruped", 2);
    const cue = makePair("grapple", "a1", "b1", 1000, 8, 0, 2);
    const mid = pairPose(cue, "a1", 1004, sp);
    assert.ok(mid.rear > STAND_REAR * 0.85 && mid.stand > 0.95);
    assert.ok(mid.headDown > STAND_REAR * 0.6, "the neck takes back the rear");
    const own = cue.contacts[0];
    assert.ok(pairPose(cue, "a1", own, sp).bite > 0.9, "bites on its own contact");
    assert.ok(pairPose(cue, "b1", own, sp).bite < 0.05, "the other is bitten, not biting");
    assert.ok(pairSpacing(2, 2, "grapple", true).distance < pairSpacing(2, 2, "grapple").distance * 0.75);
    // A deer's grapple stays a lean (no stand).
    assert.equal(pairPose(cue, "a1", 1004, animSpecies("red-deer", "quadruped", 2)).stand, 0);
});

test("body distance: the trunk is a capsule along the heading", () => {
    const deer = {x: 0, y: 1, z: 0, length: 2, yaw: 0, height: 1.6};
    assert.equal(bodyDistance({x: 0, y: 1, z: 0}, deer).d, 0);
    const side = bodyDistance({x: 1, y: 1, z: 0}, deer);
    assert.ok(Math.abs(side.d - (1 - 0.32)) < 1e-6, `side ${side.d}`);
    assert.ok(bodyDistance({x: 0, y: 1, z: 3}, deer).d > 1.9);
});

test("catch by contact: nothing while the jaw is short of the prey, the catch on the frame it reaches it", () => {
    const rig = rigOf("domestic-dog");
    clearAnimCues();
    animBlood.clear();
    const preyAt = {x: 0, y: 0.5, z: 30, length: 1.8, yaw: Math.PI / 2, height: 1.4};
    setAnimLocator((id) => (id === "prey" ? preyAt : null));
    animDebug.catchOnContact("wolf", "prey", {die: true});
    assert.equal(animHeld("wolf", 1000), true);
    assert.equal(animHeld("prey", 1000), true);
    const animal = newLocoAnimal();
    withSwitches("contact,react", () => animLayer(rig, restRow(rig), 0, inputOf(rig, 1000, "wolf"), animal, null));
    assert.equal(animCues.catches[0].done, null, "no catch 30 m off");
    assert.equal(animCues.hits.get("prey"), undefined, "the prey never reacts before contact");
    // The prey's flank right at the wolf's muzzle.
    const rest = new Vector3();
    const bone = spotRest(rig, "muzzle", 1, rest);
    assert.ok(bone >= 0);
    const muzzle = rest.clone().multiplyScalar(2 / rig.length);
    preyAt.z = muzzle.z + 0.3;
    preyAt.y = muzzle.y;
    withSwitches("contact,react", () => animLayer(rig, restRow(rig), 0, inputOf(rig, 1001, "wolf"), animal, null));
    const done = animDebug.caught("wolf", "prey");
    assert.ok(done, "caught on contact");
    assert.equal(done!.at, 1001);
    assert.equal(animCues.hits.get("prey")?.[0].strength, 0.95);
    assert.ok(animCues.deaths.get("prey"));
    assert.equal(animCues.wounds.get("prey")?.length, 1);
    assert.ok((animCues.muzzles.get("wolf")?.amount ?? 0) > 0);
    const kinds = animEvents().map((e) => e.kind);
    assert.ok(kinds.includes("catch") && kinds.includes("death"));
    setAnimLocator(() => null);
    clearAnimCues();
});

test("held: pairs, catches in play and the stager's holds keep animals on their marks", () => {
    clearAnimCues();
    assert.equal(animHeld("x", 1000), false);
    animDebug.hold("x");
    assert.equal(animHeld("x", 1000), true);
    animDebug.hold("x", false);
    animCues.pairs.push(makePair("spar", "p", "q", 1000, 5, 0));
    assert.equal(animHeld("q", 1002), true);
    assert.equal(animHeld("q", 1010), false);
    // Pair contacts come out as events, in time order.
    const ev = animEvents();
    assert.ok(ev.length > 0 && ev.every((e, i) => i === 0 || ev[i - 1].t <= e.t));
    clearAnimCues();
});

test("blood: a wound marks the coat, a spray lands as stains, a trail behind the wounded, a pool under the downed", () => {
    const rig = rigOf("red-deer");
    const blood = new AnimBlood();
    const inst = new Matrix4().makeScale(2 / rig.length, 2 / rig.length, 2 / rig.length);
    blood.begin();
    const sprays = blood.body("d", rig, restRow(rig), 0, inst, 2 / rig.length, [{point: null, spot: "neck", amount: 1, spray: true, dx: 1, dz: 0, at: 100}], undefined, 100.5);
    blood.end(100.5, 1 / 60);
    assert.ok(blood.counts().blots >= 3, `blots ${blood.counts().blots}`);
    assert.equal(sprays.length, 1);
    blood.spray(sprays[0], 1, 0, 2, 0, 100.5, 7);
    assert.ok(blood.counts().drops > 30);
    for (let t = 100.5; t < 102.5; t += 1 / 60) {
        blood.begin();
        blood.end(t, 1 / 60);
    }
    assert.equal(blood.counts().drops, 0, "every drop has landed");
    const stains = blood.counts().stains;
    assert.ok(stains > 30);
    // Wounded and running: drops behind it.
    for (let k = 0; k < 10; k++) blood.ground("d", {x: k * 0.5, y: 0, z: 0}, 0, 2, true, false, 103 + k);
    assert.ok(blood.counts().stains >= stains + 8);
    blood.ground("d", {x: 5, y: 0, z: 0}, 0, 2, false, true, 120);
    assert.equal(blood.counts().pools, 1);
    // A second wound at the same spot grows the mark rather than adding a cluster.
    blood.begin();
    blood.body("d", rig, restRow(rig), 0, inst, 2 / rig.length, [{point: null, spot: "neck", amount: 1, spray: false, dx: 1, dz: 0, at: 121}], undefined, 121);
    blood.end(121, 1 / 60);
    assert.ok(blood.woundOf("d") >= 2);
});

test("blood layer: the engine's meal blood is mirrored on the quarry, and the hunter's muzzle bloodied", () => {
    const rig = rigOf("red-deer");
    clearAnimCues();
    animBlood.clear();
    withSwitches("blood", () => {
        animBlood.begin();
        animLayer(rig, restRow(rig), 0, inputOf(rig, 2000, "deer", {}, {blood: {amount: 0.8, bite: "neck", fresh: 1}, meal: {with: "wolf", role: "quarry"}}), newLocoAnimal(), null);
        animBlood.end(2000, 1 / 60);
    });
    assert.ok(animBlood.woundOf("deer") > 0.5);
    assert.ok(animBlood.counts().drops > 0, "a fresh bite sprays");
    // (A mark is a cluster: its satellites spread in over the next half second.)
    withSwitches("blood", () => {
        animBlood.begin();
        animLayer(rig, restRow(rig), 0, inputOf(rig, 2001, "deer", {}, {blood: {amount: 0.8, bite: "neck", fresh: 1}, meal: {with: "wolf", role: "quarry"}}), newLocoAnimal(), null);
        animBlood.end(2001, 1 / 60);
    });
    assert.ok(animBlood.counts().blots >= 3, `blots ${animBlood.counts().blots}`);
    const wolf = rigOf("domestic-dog");
    withSwitches("blood", () => animLayer(wolf, restRow(wolf), 0, inputOf(wolf, 2002, "wolf", {dt: 0.1}, {meal: {with: "deer", role: "hunter"}}), newLocoAnimal(), null));
    assert.ok((animCues.muzzles.get("wolf")?.amount ?? 0) > 0);
    // Off: nothing drawn.
    animBlood.clear();
    clearAnimCues();
    withSwitches("contact", () => animLayer(rig, restRow(rig), 0, inputOf(rig, 2003, "deer", {}, {blood: {amount: 0.8, bite: "neck"}}), newLocoAnimal(), null));
    assert.equal(animBlood.woundOf("deer"), 0);
    clearAnimCues();
});

test("blood on the surface: splats sit on the trunk's skin, never on antlers above the head or off the body", async () => {
    const {BufferAttribute, BufferGeometry} = await import("three");
    const rig = rigOf("red-deer");
    // A trunk: an ellipsoid of skin round the body's middle (carried by the hips), and "antlers" above the head carried
    // by the neck (as some rigs skin them).
    const pos: number[] = [], nor: number[] = [], joints: number[] = [], weights: number[] = [];
    const y0 = rig.minY + rig.height * 0.55, ry = rig.height * 0.18, rx = rig.width * 0.45, rz = rig.length * 0.42;
    for (let i = 0; i < 40; i++)
        for (let j = 0; j < 20; j++) {
            const u = (i / 40) * Math.PI * 2, v = (j / 19) * Math.PI - Math.PI / 2;
            const n = [Math.cos(v) * Math.cos(u), Math.sin(v), Math.cos(v) * Math.sin(u)];
            pos.push(n[0] * rx, y0 + n[1] * ry, n[2] * rz);
            const l = Math.hypot(n[0] / rx, n[1] / ry, n[2] / rz);
            nor.push(n[0] / rx / l, n[1] / ry / l, n[2] / rz / l);
            joints.push(rig.hips, 0, 0, 0);
            weights.push(1, 0, 0, 0);
        }
    const headY = rig.bones[rig.head].restWorld.elements[13];
    for (let k = 0; k < 30; k++) {
        pos.push((k % 5) * 0.01 * rig.length, headY + rig.length * (0.05 + 0.01 * k), rig.length * 0.4);
        nor.push(0, 0, 1);
        joints.push(rig.neck >= 0 ? rig.neck : rig.hips, 0, 0, 0);
        weights.push(1, 0, 0, 0);
    }
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute("normal", new BufferAttribute(new Float32Array(nor), 3));
    g.setAttribute("arkJoints", new BufferAttribute(new Uint8Array(joints), 4));
    g.setAttribute("arkWeights", new BufferAttribute(new Float32Array(weights), 4));
    const blood = new AnimBlood();
    const inst = new Matrix4().makeScale(2 / rig.length, 2 / rig.length, 2 / rig.length);
    blood.begin();
    blood.body("d", rig, restRow(rig), 0, inst, 2 / rig.length, [{point: null, spot: "neck", amount: 1, spray: false, dx: 1, dz: 0, at: 0}], undefined, 5, g);
    blood.end(5, 1 / 60);
    const book = (blood as unknown as {books: Map<string, {blots: Array<{rest: Vector3}>}>}).books.get("d")!;
    assert.ok(book.blots.length >= 10, `splats ${book.blots.length}`);
    for (const b of book.blots) {
        assert.ok(b.rest.y <= headY + 1e-6, `a splat above the head (antler) at y ${b.rest.y}`);
        // On the ellipsoid's skin (within a few percent of it), not floating off it.
        const e = Math.hypot(b.rest.x / rx, (b.rest.y - y0) / ry, b.rest.z / rz);
        assert.ok(Math.abs(e - 1) < 0.12, `off the skin: ${e}`);
    }
});

test("blood is skinned as its vertex is: a splat on skin shared by two bones moves by their blend, not its main bone", async () => {
    const {BufferAttribute, BufferGeometry} = await import("three");
    const rig = rigOf("red-deer");
    // A patch of trunk skin weighted 0.6 hips, 0.4 a second trunk bone.
    const other = rig.bones.findIndex((_, i) => i !== rig.hips && i !== rig.head && !rig.tail.includes(i) && !rig.legs.some((l) => [l.upper, l.lower, l.foot].includes(i)));
    assert.ok(other >= 0);
    const pos: number[] = [], nor: number[] = [], joints: number[] = [], weights: number[] = [];
    const y0 = rig.minY + rig.height * 0.75;
    for (let i = 0; i < 12; i++)
        for (let j = 0; j < 12; j++) {
            pos.push((i - 6) * rig.width * 0.04, y0, (j - 6) * rig.length * 0.03);
            nor.push(0, 1, 0);
            joints.push(rig.hips, other, 0, 0);
            weights.push(0.6, 0.4, 0, 0);
        }
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute("normal", new BufferAttribute(new Float32Array(nor), 3));
    g.setAttribute("arkJoints", new BufferAttribute(new Uint8Array(joints), 4));
    g.setAttribute("arkWeights", new BufferAttribute(new Float32Array(weights), 4));
    const rows = restRow(rig);
    // The second bone lifted by 1 (mesh units): the skin there by 0.4.
    rows[other * 12 + 7] += 1;
    const blood = new AnimBlood();
    const inst = new Matrix4();
    const wound = [{point: null, spot: "flank" as const, amount: 1, spray: false, dx: 1, dz: 0, at: 0}];
    blood.begin();
    blood.body("d", rig, rows, 0, inst, 1, wound, undefined, 5, g);
    blood.end(5, 1 / 60);
    const book = (blood as unknown as {books: Map<string, {blots: Array<{rest: Vector3}>}>}).books.get("d")!;
    assert.ok(book.blots.length > 0);
    const mesh = (blood as unknown as {blotMesh: {count: number; getMatrixAt: (i: number, m: Matrix4) => void}}).blotMesh;
    assert.ok(mesh.count > 0);
    const m = new Matrix4(), p = new Vector3();
    for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, m);
        p.setFromMatrixPosition(m);
        assert.ok(Math.abs(p.y - (y0 + 0.4)) < 0.05, `splat at y ${p.y}, the blended skin at ${y0 + 0.4}`);
    }
});

test("blood on the head turns with the shader's head look (arkLook), about the head's pivot", async () => {
    const {BufferAttribute, BufferGeometry} = await import("three");
    const rig = rigOf("domestic-dog");
    const e = rig.bones[rig.head].restWorld.elements;
    const pivot = [e[12], e[13], e[14]];
    // A patch of skin ahead of the head joint (a muzzle), on the head bone only.
    const pos: number[] = [], nor: number[] = [], joints: number[] = [], weights: number[] = [];
    for (let i = 0; i < 10; i++)
        for (let j = 0; j < 10; j++) {
            pos.push(pivot[0] + (i - 5) * rig.width * 0.02, pivot[1] + (j - 5) * rig.height * 0.01, pivot[2] + rig.length * 0.15);
            nor.push(0, 0, 1);
            joints.push(rig.head, 0, 0, 0);
            weights.push(1, 0, 0, 0);
        }
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute("normal", new BufferAttribute(new Float32Array(nor), 3));
    g.setAttribute("arkJoints", new BufferAttribute(new Uint8Array(joints), 4));
    g.setAttribute("arkWeights", new BufferAttribute(new Float32Array(weights), 4));
    const chain = {neck: -1, head: rig.head, neckPivot: [0, 0, 0], headPivot: pivot, yaw: 1.2, up: 0.8, down: 0.8, neckShare: 0};
    const at = (yaw: number) => {
        const blood = new AnimBlood();
        blood.begin();
        blood.body("w", rig, restRow(rig), 0, new Matrix4(), 1, [{point: null, spot: "neck", amount: 1, spray: false, dx: 1, dz: 0, at: 0}], {amount: 1, paws: 0}, 5, g, 0, {yaw, pitch: 0, weight: 1, chain});
        blood.end(5, 1 / 60);
        const mesh = (blood as unknown as {blotMesh: {count: number; getMatrixAt: (i: number, m: Matrix4) => void}}).blotMesh;
        const m = new Matrix4(), p = new Vector3(), sum = new Vector3();
        let n = 0;
        for (let i = 0; i < mesh.count; i++) {
            mesh.getMatrixAt(i, m);
            p.setFromMatrixPosition(m);
            // (The muzzle's: those ahead of the head joint.)
            if (p.distanceTo(new Vector3(pivot[0], pivot[1], pivot[2])) > rig.length * 0.1) {
                sum.add(p);
                n++;
            }
        }
        assert.ok(n > 0, "no muzzle splats");
        return sum.divideScalar(n);
    };
    const still = at(0), turned = at(0.6);
    // Turned 0.6 rad to its left (+x) about the head's pivot: the muzzle's offset from the pivot turns by the same.
    const a0 = Math.atan2(still.x - pivot[0], still.z - pivot[2]);
    const a1 = Math.atan2(turned.x - pivot[0], turned.z - pivot[2]);
    assert.ok(Math.abs(a1 - a0 - 0.6) < 0.08, `turned ${a1 - a0}`);
});

test("blood marks are soft and ragged: no hard edge, darker and opaque in the middle, clear at the rim", () => {
    for (const kind of ["streak", "pool", "drop"] as const) {
        const tex = markTexture(kind, 64, 3);
        const {data, width: w, height: h} = tex.image as {data: Uint8Array; width: number; height: number};
        const px = (i: number, j: number) => (Math.min(Math.max(j, 0), h - 1) * w + Math.min(Math.max(i, 0), w - 1)) * 4;
        // The rim of the card is clear.
        for (let i = 0; i < w; i++) assert.ok(data[px(i, 0) + 3] < 40 && data[px(i, h - 1) + 3] < 40, `${kind}: hard top/bottom edge`);
        // Somewhere in the body it is near opaque, and darker there than at its soft rim.
        let maxA = 0, darkest = 255;
        for (let k = 0; k < w * h; k++) {
            if (data[k * 4 + 3] > maxA) maxA = data[k * 4 + 3];
            if (data[k * 4 + 3] > 200) darkest = Math.min(darkest, data[k * 4]);
        }
        assert.ok(maxA > 220, `${kind}: never opaque (${maxA})`);
        assert.ok(darkest < 200, `${kind}: no darker middle (${darkest})`);
        // Soft: alpha steps between neighbours stay small (no cut-out edge).
        let jump = 0;
        for (let j = 1; j < h; j++) for (let i = 1; i < w; i++) jump = Math.max(jump, Math.abs(data[px(i, j) + 3] - data[px(i - 1, j) + 3]), Math.abs(data[px(i, j) + 3] - data[px(i, j - 1) + 3]));
        assert.ok(jump < 140, `${kind}: a hard edge (alpha jump ${jump})`);
    }
});
