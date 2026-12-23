/**
 * EATING (coordinator 70 for the owner, 2026-12-04: "EATING MUST LOOK REAL ... we know where the mouth is on each rig"):
 * where an eater's mouth is as it is drawn, for its catch to be held there (`ActPose.atMouth`: a pelican's fish in its
 * pouch, a heron's tossed across its bill and swallowed head first).
 *
 * The mouth on each model is its talking model's own (`mouths.json`, built by `scripts/ark-mouths.mts`: the cavity's
 * centre and radii and the jaw's hinge, in the mesh's space, which the Ark model shares; +z its forward), read once on
 * the first meal drawn near (a lazy chunk: nothing on the page's first load). Drawn: the cavity's centre turned with the
 * head as the shader turns it (the look chain's neck and head pivots, `animal-material.ts` arkTurn: the meal's head
 * pitch rides that channel), then carried by its head bone as its clip poses it now (`HeadBone`: the rows the shader
 * reads for the instance, baked or live, blended as it blends them), then placed by the instance's matrix.
 */

import {Matrix4, Vector3} from "three";
import type {RigLookChain} from "@/ark-scene/rig-player";
import {loadMouthTable} from "@/ark-scene/mouths-data";

/** A model's mouth (mesh space): the cavity's centre and its half width, height and length, and the jaw's hinge. */
export type ModelMouth = {centre: [number, number, number]; radii: [number, number, number]; hinge: [number, number, number]; openDeg: number};

let table: Record<string, number[]> | null = null;
let loading: Promise<void> | null = null;

/** Read the table once (a lazy chunk); until it is in, `mouthOf` is null. */
export function loadMouths(): Promise<void> {
    loading ??= loadMouthTable().then((m) => {
        const file = ((m as {default?: unknown}).default ?? m) as {species?: Record<string, number[]>};
        table = file.species ?? null;
    }).catch(() => {
        loading = null;
    });
    return loading;
}

/** For the tests: the table as given. */
export function setMouths(species: Record<string, number[]> | null): void {
    table = species;
}

/** Its model's mouth, or null (no talking model, or the table not in yet). */
export function mouthOf(slug: string): ModelMouth | null {
    const r = table?.[slug];
    if (!r || r.length < 10) return null;
    return {centre: [r[0], r[1], r[2]], radii: [r[3], r[4], r[5]], hinge: [r[6], r[7], r[8]], openDeg: r[9]};
}

/** Where its mouth is drawn (world): the cavity's centre, its forward (unit), its down (unit), and its half length (m). */
export type MouthWorld = {x: number; y: number; z: number; fx: number; fy: number; fz: number; dx: number; dy: number; dz: number; half: number};

const turnTmp = new Matrix4();
const rotY = new Matrix4();
const rotX = new Matrix4();
const back = new Matrix4();

/** arkTurn: T(pivot) · Ry(yaw) · Rx(pitch) · T(-pivot), pitch + down (the shader's). */
function turn(out: Matrix4, pivot: readonly [number, number, number], yaw: number, pitch: number): Matrix4 {
    out.makeTranslation(pivot[0], pivot[1], pivot[2]);
    out.multiply(rotY.makeRotationY(yaw));
    out.multiply(rotX.makeRotationX(pitch));
    return out.multiply(back.makeTranslation(-pivot[0], -pivot[1], -pivot[2]));
}

/**
 * The head bone as drawn: `read(row, k)` its 3×4 rows' 12 floats at a bone-texture row (negative: the live pose's row,
 * `pose-texture.ts`); `a`, `b` the instance's `arkRigA`, `arkRigB` (rows, between, weight); `rest` the rig's rest row
 * (-1: the bind). As `animal-material.ts` skins it: the clip's rows blended (A then B by B's weight), the look's turn in
 * the rest pose under them, and from the rest by A's weight.
 */
export type HeadBone = {read: (row: number, k: number) => number; a: ArrayLike<number>; b: ArrayLike<number>; rest: number};

const boneTmp = new Matrix4();
const skinTmp = new Matrix4();
function boneRow(read: HeadBone["read"], row: number, out: Matrix4): Matrix4 {
    return out.set(read(row, 0), read(row, 1), read(row, 2), read(row, 3), read(row, 4), read(row, 5), read(row, 6), read(row, 7), read(row, 8), read(row, 9), read(row, 10), read(row, 11), 0, 0, 0, 1);
}
function addScaled(out: Matrix4, m: Matrix4, k: number): Matrix4 {
    for (let i = 0; i < 16; i++) out.elements[i] += m.elements[i] * k;
    return out;
}
function zero(out: Matrix4): Matrix4 {
    out.elements.fill(0);
    return out;
}
/** A clip row pair (rows, between) of the head bone: the shader's `arkBoneAt` without the look. */
function rowsAt(bone: HeadBone, at: ArrayLike<number>, out: Matrix4): Matrix4 {
    const t = Math.min(Math.max(at[2], 0), 1);
    zero(out);
    addScaled(out, boneRow(bone.read, Math.round(at[0]), boneTmp), 1 - t);
    return t > 0 ? addScaled(out, boneRow(bone.read, Math.round(at[1]), boneTmp), t) : out;
}
const clipM = new Matrix4();
const otherM = new Matrix4();
const restM = new Matrix4();
/** The head bone's skin with the look's turn `turn` (model space, rest to drawn). */
export function headSkin(bone: HeadBone, turn: Matrix4, out: Matrix4): Matrix4 {
    rowsAt(bone, bone.a, clipM);
    const wb = bone.b[3];
    if (wb > 0.001) {
        rowsAt(bone, bone.b, otherM);
        zero(skinTmp);
        addScaled(skinTmp, clipM, 1 - wb);
        clipM.copy(addScaled(skinTmp, otherM, wb));
    }
    clipM.multiply(turn);
    const wa = Math.min(Math.max(bone.a[3], 0), 1);
    if (wa >= 0.999) return out.copy(clipM);
    if (bone.rest >= 0) boneRow(bone.read, Math.round(bone.rest), restM);
    else restM.identity();
    zero(out);
    addScaled(out, restM, 1 - wa);
    return addScaled(out, clipM, wa);
}

const head = new Matrix4();
const skin = new Matrix4();
const p = new Vector3();
const tip = new Vector3();
const under = new Vector3();

/**
 * The mouth drawn: `instance` the instance's matrix (model to world), `look` the head look written for it (`arkLook`:
 * yaw + left, pitch + up, its weight), `chain` its rig's look chain (null: no look drawn) and `bone` its head bone as
 * its clip poses it (null: the rest pose's head).
 */
export function mouthWorld(mouth: ModelMouth, instance: Matrix4, look: readonly [number, number, number] | null, chain: RigLookChain | null, bone: HeadBone | null = null): MouthWorld {
    head.identity();
    if (chain && look && look[2] > 0.001) {
        const yaw = Math.min(Math.max(look[0], -chain.yaw), chain.yaw) * look[2];
        const pitch = Math.min(Math.max(-look[1], -chain.up), chain.down) * look[2];
        const share = chain.neck >= 0 ? chain.neckShare : 0;
        turn(head, chain.neckPivot, yaw * share, pitch * share);
        head.multiply(turn(turnTmp, chain.headPivot, yaw * (1 - share), pitch * (1 - share)));
    }
    if (bone) head.copy(headSkin(bone, head, skin));
    const [cx, cy, cz] = mouth.centre;
    const len = Math.max(mouth.radii[2], 1e-4);
    p.set(cx, cy, cz).applyMatrix4(head).applyMatrix4(instance);
    tip.set(cx, cy, cz + len).applyMatrix4(head).applyMatrix4(instance).sub(p);
    under.set(cx, cy - len, cz).applyMatrix4(head).applyMatrix4(instance).sub(p);
    const half = tip.length();
    tip.divideScalar(Math.max(half, 1e-9));
    under.normalize();
    return {x: p.x, y: p.y, z: p.z, fx: tip.x, fy: tip.y, fz: tip.z, dx: under.x, dy: under.y, dz: under.z, half};
}

/**
 * Where a catch held at the mouth is (world): `along` and `drop` in shares of the mouth's half length (+ toward the tip,
 * - into the throat; + under it, a pouch), eased from `own` (where it is without the drawn mouth) by `k`.
 */
export function heldAt(m: MouthWorld, at: {k: number; along: number; drop: number}, own: {x: number; y: number; z: number}): {x: number; y: number; z: number} {
    const a = at.along * m.half;
    const d = at.drop * m.half;
    const x = m.x + m.fx * a + m.dx * d;
    const y = m.y + m.fy * a + m.dy * d;
    const z = m.z + m.fz * a + m.dz * d;
    const k = Math.min(Math.max(at.k, 0), 1);
    return {x: own.x + (x - own.x) * k, y: own.y + (y - own.y) * k, z: own.z + (z - own.z) * k};
}

/**
 * The head pitch (radians, + up) that brings its mouth down to its food: `at(pitch)` the mouth's height drawn at that
 * pitch (`mouthWorld` with it in the look), `y` the food's top. A secant from the head level, within `down` below and
 * `up` above it; the nearest it can get when the food is past its reach (a short neck over a big carcass).
 */
export function reachPitch(at: (pitch: number) => number, y: number, down: number, up: number): number {
    const lo = -Math.max(down, 0);
    const hi = Math.max(up, 0);
    let p0 = 0;
    let y0 = at(p0) - y;
    let p1 = Math.max(-0.4, lo);
    if (p1 === p0) return 0;
    let y1 = at(p1) - y;
    for (let i = 0; i < 4 && Math.abs(y1) > 0.005; i++) {
        const slope = (y1 - y0) / (p1 - p0);
        if (!Number.isFinite(slope) || Math.abs(slope) < 1e-6) break;
        const p2 = Math.min(Math.max(p1 - y1 / slope, lo), hi);
        if (p2 === p1) break;
        p0 = p1;
        y0 = y1;
        p1 = p2;
        y1 = at(p1) - y;
    }
    return Math.min(Math.max(p1, lo), hi);
}

/** A dead catch held off the ground by its eater (in its mouth, or carried in its feet): nothing sets it down (the seat's rule). */
export function caughtUp(act: {dead?: boolean; atMouth?: {k: number}; x: number; z: number; base: number} | null | undefined, ground: (x: number, z: number) => number): boolean {
    if (!act?.dead) return false;
    return (act.atMouth?.k ?? 0) > 0 || act.base > Math.max(ground(act.x, act.z), 0) + 0.3;
}
