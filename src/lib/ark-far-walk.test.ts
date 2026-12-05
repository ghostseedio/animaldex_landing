import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import path from "node:path";
import test from "node:test";
import {BufferAttribute, BufferGeometry} from "three";
import {bakeWalk, disposeWalkBake, farSkin, farWalkClip, farWalkRows, newFarWalk, seedFromRig, seedRig, stepFarWalk, FAR_WALK_BLEND} from "@/ark-scene/far-walk";
import {cyclesFor, type RigClipData, type RigModel} from "@/ark-scene/rig-player";

/** A box of points (n per axis) in [-0.5, 0.5], each skinned to bone (index % bones) with weight 1. */
function grid(n: number, jitter = 0, shift = 0): Float32Array {
    const out: number[] = [];
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) for (let k = 0; k < n; k++) {
        const wob = jitter ? Math.sin(i * 12.9 + j * 78.2 + k * 37.7) * jitter : 0;
        out.push(-0.5 + i / (n - 1) + wob + shift, -0.5 + j / (n - 1) - wob, -0.5 + k / (n - 1) + wob);
    }
    return new Float32Array(out);
}

const clip = (name: string, row: number, rows: number, extra: Partial<RigClipData> = {}): RigClipData =>
    ({name, row, rows, frames: rows - 1, loop: true, seconds: 1, pass: true, ...extra}) as RigClipData;

function fakeRig(bones = 3): RigModel {
    const positions = grid(9);
    const count = positions.length / 3;
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(positions, 3));
    const joints = new Uint8Array(count * 4);
    const weights = new Float32Array(count * 4);
    for (let v = 0; v < count; v++) {
        joints[v * 4] = v % bones;
        weights[v * 4] = 1;
    }
    geometry.setAttribute("arkJoints", new BufferAttribute(joints, 4));
    geometry.setAttribute("arkWeights", new BufferAttribute(weights, 4));
    // Rows: idle 0-3, walk 4-9, graze 10-13, run 14-17; each half = its row * 1000 + its index in the row.
    const rows = 18;
    const data = new Uint16Array(rows * bones * 12);
    for (let r = 0; r < rows; r++) for (let i = 0; i < bones * 12; i++) data[r * bones * 12 + i] = r * 1000 + i;
    return {
        slug: "test",
        geometry,
        data,
        bones,
        code: null,
        facingDeg: 0,
        clips: {
            idle: clip("idle", 0, 4),
            walk: clip("walk", 4, 6, {ground_speed: 0.5}),
            graze: clip("graze", 10, 4, {ground_speed: 0.1, loop: false}),
            run: clip("run", 14, 4, {ground_speed: 1.5, seconds: 0.5})
        }
    } as unknown as RigModel;
}

function farOf(positions: Float32Array): BufferGeometry {
    const far = new BufferGeometry();
    far.setAttribute("position", new BufferAttribute(positions, 3));
    return far;
}

test("a walk bake copies the rig's looping moving clips' rows, renumbered, into a texture of its own", () => {
    const rig = fakeRig();
    const far = farOf(grid(5, 0.01));
    const bake = bakeWalk("test", rig, far);
    assert.ok(bake);
    // Walk then run (looping, with a ground speed); idle and the one-shot graze stay out.
    assert.deepEqual(Object.keys(bake.clips), ["walk", "run"]);
    assert.equal(bake.clips.walk.row, 0);
    assert.equal(bake.clips.run.row, 6);
    assert.equal(bake.texture.image.width, rig.bones * 3);
    assert.equal(bake.texture.image.height, 10);
    const stride = rig.bones * 12;
    const data = bake.texture.image.data as unknown as Uint16Array;
    for (const name of ["walk", "run"]) {
        const own = rig.clips[name];
        const baked: RigClipData = bake.clips[name];
        assert.deepEqual(Array.from(data.subarray(baked.row * stride, (baked.row + baked.rows) * stride)), Array.from(rig.data.subarray(own.row * stride, (own.row + own.rows) * stride)), name);
        assert.equal(baked.ground_speed, own.ground_speed);
    }
    assert.ok(bake.bytes > 0 && bake.bytes < 20_000);
    // The far model's own position is shared (one copy on the GPU), and stays the far model's once the bake is let go.
    assert.equal(bake.geometry.getAttribute("position"), far.getAttribute("position"));
    disposeWalkBake(bake);
    assert.ok(far.getAttribute("position"));
});

test("a rig with no moving clip, or bound in another stance, makes no walk bake", () => {
    const rig = fakeRig();
    const far = farOf(grid(5));
    assert.equal(bakeWalk("test", {...rig, clips: {idle: rig.clips.idle, graze: rig.clips.graze}} as RigModel, far), null);
    assert.equal(bakeWalk("test", {...rig, code: "bigcat-v1"} as RigModel, far), null);
});

test("the far model takes the nearest rig vertex's skin, and only when the two share one space", () => {
    const rig = fakeRig();
    // A decimated copy (fewer vertices, moved a little): every vertex gets a skin.
    const near = farSkin(farOf(grid(5, 0.01)), rig);
    assert.ok(near);
    const joints = near.getAttribute("arkJoints");
    assert.equal(joints.count, 125);
    // Its corner (-0.5, -0.5, -0.5) is the rig's vertex 0, skinned to bone 0; its far corner the rig's last.
    assert.equal(joints.getX(0), 0);
    assert.equal(joints.getX(124), (9 ** 3 - 1) % 3);
    // Shifted by a fifth of its size: refused (the cheap gait, not a torn mesh).
    assert.equal(farSkin(farOf(grid(5, 0, 0.2)), rig), null);
    // Its vertices far off the rig's (a third of them pushed 0.1 out on z): refused.
    const off = grid(5);
    for (let v = 0; v < 125; v += 3) off[v * 3 + 2] += 0.1;
    assert.equal(farSkin(farOf(off), rig), null);
});

test("the far walk plays its walk, its run well past the walk's pace (with hysteresis), and a handed-in clip while it fits", () => {
    const rig = fakeRig();
    assert.equal(farWalkClip(rig, 0.5, null)?.name, "walk");
    assert.equal(farWalkClip(rig, 0.85, "walk")?.name, "run");
    assert.equal(farWalkClip(rig, 0.75, "walk")?.name, "walk");
    // Back to the walk only under 1.3 times its pace.
    assert.equal(farWalkClip(rig, 0.7, "run")?.name, "run");
    assert.equal(farWalkClip(rig, 0.6, "run")?.name, "walk");
    // A trot handed over from the near rig plays on within half to twice its own pace.
    const withTrot = {clips: {...rig.clips, trot: clip("trot", 18, 4, {ground_speed: 1})}};
    assert.equal(farWalkClip(withTrot, 1.2, "trot")?.name, "trot");
    assert.equal(farWalkClip(withTrot, 0.4, "trot")?.name, "walk");
});

test("its phase follows the distance covered (feet planted), and it eases in moving and out still", () => {
    const rig = fakeRig();
    const walk = newFarWalk(0);
    const dt = 1 / 60;
    for (let f = 0; f < 60; f++) stepFarWalk(walk, rig, 0.5 * dt, dt, 1, true);
    assert.equal(walk.name, "walk");
    assert.equal(walk.weight, 1);
    // One second at the walk's own ground speed: one cycle (`cyclesFor`).
    assert.ok(Math.abs(walk.phase - cyclesFor(rig.clips.walk, 0.5)) < 1e-6, String(walk.phase));
    const a: [number, number, number, number] = [0, 0, 0, 0];
    const b: [number, number, number, number] = [0, 0, 0, 0];
    farWalkRows(walk, rig, a, b);
    assert.equal(a[3], 1);
    assert.ok(a[0] >= rig.clips.walk.row && a[1] <= rig.clips.walk.row + rig.clips.walk.rows - 1);
    // Still: gone within the blend, the far model's own pose.
    for (let f = 0; f < Math.ceil(FAR_WALK_BLEND / dt) + 1; f++) stepFarWalk(walk, rig, 0, dt, 1, false);
    assert.equal(walk.weight, 0);
    farWalkRows(walk, rig, a, b);
    assert.deepEqual(a, [0, 0, 0, 0]);
});

test("in and out of the full rig the stride carries on: the same clip at the same phase and weight", () => {
    const rig = fakeRig();
    const walk = newFarWalk(0);
    // Rig to far walk: from its walk.
    assert.ok(seedFromRig(walk, {now: {name: "walk", phase: 3.4}, weight: 0.8, pace: 0.5}, rig));
    assert.deepEqual([walk.name, walk.phase, walk.weight, walk.pace], ["walk", 3.4, 0.8, 0.5]);
    // Not from an idle or a one-shot (the rig fades out as before).
    const other = newFarWalk(0);
    assert.equal(seedFromRig(other, {now: {name: "idle", phase: 1}, weight: 1, pace: 0}, rig), false);
    assert.equal(seedFromRig(other, {now: {name: "graze", phase: 0.2}, weight: 1, pace: 0}, rig), false);
    // Far walk to rig: the rig starts in its stride, not from the bind.
    const state = {now: {name: "idle", phase: 0}, from: {name: "idle", phase: 0}, fade: 0, weight: 0, pace: 0, entering: true};
    assert.ok(seedRig(state, walk, rig));
    assert.deepEqual([state.now.name, state.now.phase, state.weight, state.from, state.entering], ["walk", 3.4, 0.8, null, false]);
    walk.weight = 0;
    assert.equal(seedRig(state, walk, rig), false);
});

test("the scene hands far movers to the walk bake both ways and keeps bakes past the rig", () => {
    const source = readFileSync(path.join(process.cwd(), "src/ark-scene/index.ts"), "utf8");
    assert.match(source, /seedFromRig\(\(entry\.farWalk \?\?= newFarWalk\(entry\.phase\)\), entry\.rig, walk\)/);
    assert.match(source, /seedRig\(state, entry\.farWalk, rig\)/);
    // A rig let go leaves its kind's walk bake (and the far movers on it) alone.
    const evict = source.slice(source.indexOf("rigs.onEvict = (slug) => {"), source.indexOf("let entries: Entry[] = [];"));
    assert.doesNotMatch(evict, /dropFarRig|dropWalkBake/);
});
