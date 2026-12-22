import assert from "node:assert/strict";
import test from "node:test";
import type {Camera, Object3D, WebGLRenderer} from "three";
import {warmShaders} from "@/ark-scene/runtime/load";

/**
 * The shader warm-up (runtime/load.ts warmShaders; a release fix for the town joining the one world, decision 153): a
 * material that loses its program while it warms (disposed, replaced) or whose readiness check throws is skipped, never
 * an uncaught error; the rest still resolve "ready"; a program that never gets ready times out and the polling stops.
 */

type Program = {isReady?: () => boolean} | null | undefined;

function renderer(programs: Map<object, () => Program>): WebGLRenderer {
    return {
        compile: () => new Set(programs.keys()),
        properties: {get: (material: object) => ({currentProgram: programs.get(material)?.()})}
    } as unknown as WebGLRenderer;
}

const scene = {} as Object3D;
const camera = {} as Camera;

test("a material whose program goes away while it warms is skipped; the rest resolve ready", async () => {
    let polls = 0;
    const slow = {};
    const programs = new Map<object, () => Program>([
        [{}, () => ({isReady: () => true})],
        [{}, () => undefined],
        [{}, () => ({isReady: () => {
            throw new Error("Cannot read properties of undefined (reading 'isReady')");
        }})],
        [slow, () => ({isReady: () => ++polls > 3})]
    ]);
    const errors: unknown[] = [];
    const onError = (error: unknown) => errors.push(error);
    process.on("uncaughtException", onError);
    try {
        assert.equal(await warmShaders(renderer(programs), scene, camera, 2000), "ready");
        assert.ok(polls > 3, "it waited for the slow one");
    } finally {
        process.off("uncaughtException", onError);
    }
    assert.deepEqual(errors, []);
});

test("a program that never gets ready times out, and the polling stops then", async () => {
    let polls = 0;
    const programs = new Map<object, () => Program>([[{}, () => ({isReady: () => (polls++, false)})]]);
    assert.equal(await warmShaders(renderer(programs), scene, camera, 80), "timeout");
    const after = polls;
    await new Promise((resolve) => setTimeout(resolve, 60));
    assert.equal(polls, after, "no polling after it settled");
});

test("a renderer without compile, or one that throws, fails without throwing", async () => {
    assert.equal(await warmShaders({} as WebGLRenderer, scene, camera, 50), "failed");
    const throwing = {compile: () => {
        throw new Error("lost context");
    }, properties: {get: () => ({})}} as unknown as WebGLRenderer;
    assert.equal(await warmShaders(throwing, scene, camera, 50), "failed");
});

// ARK-SLOW-3 (12-21): every program a warm-up's compile made is waited for (a material drawn by two kinds of object has
// two, `currentProgram` only the last), compiles that are over are read ahead within a budget, and the scene is cut
// into parts for a warm-up spread over frames.

import {Group, Mesh, MeshBasicMaterial, Points, BufferGeometry} from "three";
import {lastProgramId, programState, settlePrograms, warmedPrograms, warmParts} from "@/ark-scene/runtime/load";

type FakeProgram = {id: number; usedTimes: number; program: object | undefined; isReady: () => boolean; getUniforms: () => unknown};
function fakeProgram(id: number, ready: () => boolean, reads: number[] = []): FakeProgram {
    return {id, usedTimes: 1, program: {}, isReady: ready, getUniforms: () => reads.push(id)};
}

test("a warm-up waits for every program its compile made, not only each material's last", async () => {
    const material = {};
    let otherReady = false;
    const old = fakeProgram(3, () => true);
    const current = fakeProgram(4, () => true);
    const other = fakeProgram(5, () => otherReady);
    const programs: FakeProgram[] = [old];
    const r = {
        info: {programs},
        compile: () => {
            programs.push(other, current);
            return new Set([material]);
        },
        properties: {get: (m: object) => (m === material ? {currentProgram: current} : {})}
    } as unknown as WebGLRenderer;
    assert.equal(lastProgramId(r), 3);
    let settled: string | null = null;
    void warmShaders(r, scene, camera, 2000).then((how) => (settled = how));
    await new Promise((resolve) => setTimeout(resolve, 50));
    assert.equal(settled, null, "the other kind of object's program is still compiling");
    otherReady = true;
    await new Promise((resolve) => setTimeout(resolve, 50));
    assert.equal(settled, "ready");
    // (Seen ready once: a later warm-up of the same material waits for nothing, and the shader hold asks nothing.)
    assert.deepEqual([...warmedPrograms(r, [material], 3)], []);
    assert.equal(programState(other), "ready");
});

test("settled programs are read ahead within the budget, the rest later; a gone one is dropped unread", async () => {
    const reads: number[] = [];
    let clock = 1000;
    const slow = (id: number): FakeProgram => ({...fakeProgram(id, () => true, reads), getUniforms: () => {
        reads.push(id);
        clock += 4;
    }});
    const gone = fakeProgram(9, () => true, reads);
    gone.program = undefined;
    const waiting = fakeProgram(10, () => false, reads);
    const pending = new Set<FakeProgram>([slow(1), slow(2), slow(3), gone, waiting]);
    assert.equal(settlePrograms(pending as never, () => clock), false, "one still compiling");
    // (6 ms a 32 ms window: two 4 ms reads begun, the third left for an idle moment.)
    assert.deepEqual(reads, [1, 2]);
    assert.deepEqual([...pending].map((p) => p.id), [10]);
    await new Promise((resolve) => setTimeout(resolve, 700));
    assert.ok(reads.includes(3), "read later");
    assert.ok(!reads.includes(9) && !reads.includes(10));
});

test("the scene is cut into parts of at most so many drawn objects, in its own order, covering every one", () => {
    const material = new MeshBasicMaterial();
    const geometry = new BufferGeometry();
    const root = new Group();
    const big = new Group();
    for (let i = 0; i < 30; i++) big.add(new Mesh(geometry, material));
    const small = new Group();
    small.add(new Mesh(geometry, material), new Points(geometry, material));
    const empty = new Group();
    const parent = new Mesh(geometry, material);
    for (let i = 0; i < 30; i++) parent.add(new Mesh(geometry, material));
    root.add(big, small, empty, parent);
    const parts = warmParts(root, 24);
    assert.equal(parts.length, 30 + 1 + 1, "the big group by its meshes, the small whole, the mesh with children whole, the empty left out");
    assert.equal(parts[30], small);
    assert.equal(parts[31], parent);
    let covered = 0;
    for (const part of parts) part.traverse((o) => void ((o as Mesh).material && covered++));
    assert.equal(covered, 30 + 2 + 31);
});
