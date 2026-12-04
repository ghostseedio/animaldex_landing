/**
 * EATING (coordinator 70 for the owner, 2026-12-04: "EATING MUST LOOK REAL ... we know where the mouth is on each rig"):
 * where an eater's mouth is as it is drawn, for its catch to be held there (`ActPose.atMouth`: a pelican's fish in its
 * pouch, a heron's tossed across its bill and swallowed head first).
 *
 * The mouth on each model is its talking model's own (`mouths.json`, built by `scripts/ark-mouths.mts`: the cavity's
 * centre and radii and the jaw's hinge, in the mesh's space, which the Ark model shares; +z its forward), read once on
 * the first meal drawn near (a lazy chunk: nothing on the page's first load). Drawn: the cavity's centre turned with the
 * head as the shader turns it (the look chain's neck and head pivots, `animal-material.ts` arkTurn: the meal's head
 * pitch rides that channel), then placed by the instance's matrix. Stage 1 leaves out the clip's own head bones (a
 * swallow's beats hold the body still and move the head through the look); stage 2, the jaw, adds them.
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

const head = new Matrix4();
const p = new Vector3();
const tip = new Vector3();
const under = new Vector3();

/**
 * The mouth drawn: `instance` the instance's matrix (model to world), `look` the head look written for it (`arkLook`:
 * yaw + left, pitch + up, its weight) and `chain` its rig's look chain (null: no look drawn, the rest pose's head).
 */
export function mouthWorld(mouth: ModelMouth, instance: Matrix4, look: readonly [number, number, number] | null, chain: RigLookChain | null): MouthWorld {
    head.identity();
    if (chain && look && look[2] > 0.001) {
        const yaw = Math.min(Math.max(look[0], -chain.yaw), chain.yaw) * look[2];
        const pitch = Math.min(Math.max(-look[1], -chain.up), chain.down) * look[2];
        const share = chain.neck >= 0 ? chain.neckShare : 0;
        turn(head, chain.neckPivot, yaw * share, pitch * share);
        head.multiply(turn(turnTmp, chain.headPivot, yaw * (1 - share), pitch * (1 - share)));
    }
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
