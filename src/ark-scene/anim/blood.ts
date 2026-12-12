/**
 * C34-ANIM, the blood layer (switch `ark_anim_blood`; off live: films and the sandbox only for now). The owner, 12-12:
 * "and where is the blood??" — a fight or kill film shows it clearly, at a nature documentary's level: wet dark red
 * matted into the coat at each bite or claw contact, growing with repeated hits; a short burst of droplets on the
 * decisive hit; wet blood on the hunter's muzzle and claws after the bite; a trail of drops behind wounded prey that
 * runs; a stain pooling under a downed animal. No wounds opened, no dismemberment.
 *
 * Marks on a body ride its bones: a wound's world point is taken into the body's rest pose through the nearest bone's
 * skin row on the frame it lands, and each frame it is put back through that bone's row and the instance (so it moves
 * with the coat as the body kicks, rolls and lies). Droplets fly under gravity and land as stains; stains, a trail and a
 * pool lie on the ground. Everything is drawn in four instanced meshes; nothing drawn when the switch is off.
 */

import {CircleGeometry, Color, DynamicDrawUsage, Group, IcosahedronGeometry, InstancedMesh, Matrix4, MeshPhysicalMaterial, Quaternion, Vector3, type BufferGeometry} from "three";
import type {LocoRig} from "@/ark-scene/locomotion/types";
import type {Vec3, WoundCue} from "@/ark-scene/anim/cues";
import {unitOf} from "@/ark-scene/anim/cues";

/** Fresh (sRGB) and dried; blood clots in minutes and darkens as it dries (as `blood-setting.ts`). */
const FRESH = new Color(0x720806);
const DRIED = new Color(0x2c0403);
/** On the ground it soaks in: darker, and matte. */
const GROUND_FRESH = new Color(0x3f0503);
const POOL_FRESH = new Color(0x380403);
const DRIES_S = 120;

const MAX_BLOTS = 1600;
const MAX_STAINS = 500;
const MAX_DROPS = 400;

/** A mark on a body, in its rest pose (mesh space), carried by one bone. */
/** A splat on a body, in its rest pose (mesh space), carried by one bone; `group` 1 the muzzle, 3 the paws (shown past `show`). */
type Blot = {bone: number; vtx: number; rest: Vector3; normal: Vector3; size: number; at: number; seed: number; group: number; show: number};
type Centre = {rest: Vector3; normal: Vector3; bone: number; reach: number; hits: number};
type Stain = {x: number; y: number; z: number; r: number; at: number; grow: number; pool: boolean; nx: number; nz: number; rot: number; long: number};
type Drop = {p: Vector3; v: Vector3; r: number; born: number; floor: number};

type Book = {blots: Blot[]; centres: Centre[]; trailFrom: {x: number; z: number} | null; wound: number; pool: Stain | null; lastSeen: number};

const v1 = new Vector3();
const v2 = new Vector3();
const v3 = new Vector3();
const m1 = new Matrix4();
const m2 = new Matrix4();
const q1 = new Quaternion();
const q2 = new Quaternion();
const up = new Vector3(0, 1, 0);

/** A skin row (3×4, row-major) as a Matrix4. */
function rowMatrix(rows: Float32Array, offset: number, bone: number, out: Matrix4): Matrix4 {
    const o = offset + bone * 12;
    return out.set(rows[o], rows[o + 1], rows[o + 2], rows[o + 3], rows[o + 4], rows[o + 5], rows[o + 6], rows[o + 7], rows[o + 8], rows[o + 9], rows[o + 10], rows[o + 11], 0, 0, 0, 1);
}

/**
 * The shader's head look (`animal-material.ts` arkLook): the instance's (yaw, pitch, weight) and its rig's chain. The GPU
 * turns the head's and neck's subtrees about their pivots in the rest pose, before the bone rows; the CPU rows never see
 * it, so blood on the head or neck (a muzzle, a throat) must be turned the same way or it is left in the air.
 */
export type BloodLook = {
    yaw: number;
    pitch: number;
    weight: number;
    chain: {neck: number; head: number; neckPivot: readonly number[]; headPivot: readonly number[]; yaw: number; up: number; down: number; neckShare: number; neckMask?: number; headMask?: number};
};
type LookTurns = {neck: Matrix4; head: Matrix4; chain: BloodLook["chain"]};
const turnR = new Matrix4(), turnX = new Matrix4();
/** `arkTurn`: yaw about y then pitch about x, about a pivot (rest space). */
function turnAbout(pivot: readonly number[], yaw: number, pitch: number, out: Matrix4): Matrix4 {
    turnR.makeRotationY(yaw).multiply(turnX.makeRotationX(pitch));
    const [px, py, pz] = [pivot[0] ?? 0, pivot[1] ?? 0, pivot[2] ?? 0];
    const e = turnR.elements;
    out.copy(turnR);
    out.elements[12] = px - (e[0] * px + e[4] * py + e[8] * pz);
    out.elements[13] = py - (e[1] * px + e[5] * py + e[9] * pz);
    out.elements[14] = pz - (e[2] * px + e[6] * py + e[10] * pz);
    return out;
}
/** The look's two turns this frame (as the shader's `arkLookNeck`, `arkLookHead`), or null when it is not turning. */
export function lookTurns(look: BloodLook | null | undefined): LookTurns | null {
    if (!look || look.weight <= 0.001 || look.chain.head < 0) return null;
    const c = look.chain;
    const yaw = Math.min(Math.max(look.yaw, -c.yaw), c.yaw) * look.weight;
    const pitch = Math.min(Math.max(-look.pitch, -c.up), c.down) * look.weight;
    const share = c.neck >= 0 ? c.neckShare : 0;
    const neck = turnAbout(c.neckPivot, yaw * share, pitch * share, new Matrix4());
    const head = neck.clone().multiply(turnAbout(c.headPivot, yaw * (1 - share), pitch * (1 - share), new Matrix4()));
    return {neck, head, chain: c};
}
const bitOf = (mask: number | undefined, one: number, bone: number) => (mask !== undefined ? bone < 31 && ((mask >> bone) & 1) === 1 : bone === one);
/** A bone's look turn (head subtree, neck subtree), or null. */
function lookOf(turns: LookTurns | null, bone: number): Matrix4 | null {
    if (!turns) return null;
    if (bitOf(turns.chain.headMask, turns.chain.head, bone)) return turns.head;
    if (turns.chain.neck >= 0 && bitOf(turns.chain.neckMask, turns.chain.neck, bone)) return turns.neck;
    return null;
}
const skinK = new Matrix4();
/** A bone's matrix as drawn: its row, after the look's turn on the head and neck. */
function boneDrawn(rows: Float32Array, offset: number, bone: number, turns: LookTurns | null, out: Matrix4): Matrix4 {
    rowMatrix(rows, offset, bone, out);
    const l = lookOf(turns, bone);
    return l ? out.multiply(l) : out;
}

/** A vertex's skinning as drawn: its four bones (each as `boneDrawn`) blended by its weights (what the GPU does to it). */
function skinMatrix(sf: Surface, vtx: number, rows: Float32Array, offset: number, out: Matrix4, turns: LookTurns | null = null): Matrix4 {
    const e = out.elements;
    e.fill(0);
    for (let k = 0; k < 4; k++) {
        const w = sf.weights[vtx * 4 + k];
        if (w <= 0) continue;
        const k4 = boneDrawn(rows, offset, sf.joints[vtx * 4 + k], turns, skinK).elements;
        for (let i = 0; i < 16; i++) e[i] += w * k4[i];
    }
    e[15] = 1;
    return out;
}

/** A bone's rest joint (mesh space). */
function restJoint(rig: LocoRig, bone: number, out: Vector3): Vector3 {
    const e = rig.bones[bone].restWorld.elements;
    return out.set(e[12], e[13], e[14]);
}

/** The body's middle line height at rest (mesh units): above the legs, half way up the trunk. */
function axisY(rig: LocoRig): number {
    const top = rig.minY + rig.height;
    const belly = rig.minY + (rig.legHeight > 0 ? rig.legHeight * 0.85 : rig.height * 0.3);
    return (belly + top) / 2;
}

/** A named spot on a body at rest (mesh space) and the bone that carries it. */
export function spotRest(rig: LocoRig, spot: "neck" | "rump" | "shoulder" | "flank" | "muzzle" | "paws", side: 1 | -1, out: Vector3): number {
    const y0 = axisY(rig);
    const halfW = Math.max(rig.width * 0.42, 1e-3);
    const halfH = Math.max((rig.minY + rig.height - y0) * 0.9, 1e-3);
    const chest = rig.chest >= 0 ? rig.chest : rig.hips;
    const hips = rig.hips >= 0 ? rig.hips : chest;
    if (spot === "muzzle" && rig.head >= 0) {
        restJoint(rig, rig.head, out);
        out.z += rig.length * 0.07;
        out.y -= rig.length * 0.015;
        return rig.head;
    }
    if (spot === "paws") {
        const fore = rig.legs.find((l) => l.end === "fore" && l.side === side) ?? rig.legs.find((l) => l.end === "fore");
        if (fore && fore.foot >= 0) {
            out.set(fore.contact[0], fore.contact[1] + rig.length * 0.03, fore.contact[2] + rig.length * 0.01);
            return fore.foot;
        }
    }
    if (spot === "neck") {
        const at = rig.neck >= 0 ? rig.neck : chest;
        restJoint(rig, at, out);
        out.x += side * halfW * 0.55;
        out.y = Math.max(out.y, y0) + halfH * 0.2;
        return at >= 0 ? at : 0;
    }
    if (spot === "rump") {
        restJoint(rig, hips, out);
        out.x += side * halfW * 0.6;
        out.y = y0 + halfH * 0.55;
        return hips >= 0 ? hips : 0;
    }
    if (spot === "shoulder") {
        restJoint(rig, chest, out);
        out.x += side * halfW * 0.85;
        out.y = y0 + halfH * 0.35;
        return chest >= 0 ? chest : 0;
    }
    // flank: half way between chest and hips, on its side.
    restJoint(rig, chest, out);
    restJoint(rig, hips, v3);
    out.lerp(v3, 0.5);
    out.x = side * halfW;
    out.y = y0;
    return hips >= 0 ? hips : 0;
}

/**
 * The body's own surface, from the rig's rest geometry (`rig-player.ts` restGeometry: mesh space, its texture bones'
 * joints and weights): a mark sits on the coat where it is, rides the bone that coat rides, and faces out along its
 * normal. (Without it, a capsule's guess: a mark at a rump's end floated off the body.)
 */
type Surface = {pos: ArrayLike<number>; nor: ArrayLike<number> | null; bone: Uint8Array; joints: Uint8Array; weights: Float32Array; count: number};
const SURFACES = new WeakMap<BufferGeometry, Surface | null>();
function surfaceOf(geometry: BufferGeometry | null | undefined): Surface | null {
    if (!geometry) return null;
    if (SURFACES.has(geometry)) return SURFACES.get(geometry) ?? null;
    const pos = geometry.getAttribute("position");
    const joints = geometry.getAttribute("arkJoints");
    const weights = geometry.getAttribute("arkWeights");
    let out: Surface | null = null;
    if (pos && joints && weights) {
        const bone = new Uint8Array(pos.count);
        const js = new Uint8Array(pos.count * 4);
        const ws = new Float32Array(pos.count * 4);
        for (let i = 0; i < pos.count; i++) {
            let best = 0, sum = 0;
            for (let k = 0; k < 4; k++) {
                js[i * 4 + k] = joints.getComponent(i, k);
                ws[i * 4 + k] = weights.getComponent(i, k);
                sum += ws[i * 4 + k];
                if (k && ws[i * 4 + k] > ws[i * 4 + best]) best = k;
            }
            if (sum > 1e-6) for (let k = 0; k < 4; k++) ws[i * 4 + k] /= sum;
            bone[i] = js[i * 4 + best];
        }
        out = {pos: pos.array as ArrayLike<number>, nor: (geometry.getAttribute("normal")?.array as ArrayLike<number> | undefined) ?? null, bone, joints: js, weights: ws, count: pos.count};
    }
    SURFACES.set(geometry, out);
    return out;
}

/** Which vertices a wound may sit on: its bones, and (the trunk's) none above the head's joint (antlers, horns, ears). */
type VertexFilter = {bones: ReadonlySet<number>; maxY: number};

/** The vertex nearest a rest point (mesh space), optionally on one side (+x left, -x right) and passing a filter. */
function nearestRest(sf: Surface, p: Vector3, side: 0 | 1 | -1 = 0, only: VertexFilter | null = null): number {
    let best = -1, bestD = Infinity;
    for (let i = 0; i < sf.count; i++) {
        const x = sf.pos[i * 3];
        if (side && x * side < 0) continue;
        if (only && (!only.bones.has(sf.bone[i]) || sf.pos[i * 3 + 1] > only.maxY)) continue;
        const dx = x - p.x, dy = sf.pos[i * 3 + 1] - p.y, dz = sf.pos[i * 3 + 2] - p.z;
        const d = dx * dx + dy * dy + dz * dz;
        if (d < bestD) {
            bestD = d;
            best = i;
        }
    }
    return best;
}

/** The trunk's bones (the body and neck, not the head, legs or tail), below the head's joint: where a wound may sit. */
const TRUNKS = new WeakMap<LocoRig, VertexFilter>();
function trunkOf(rig: LocoRig): VertexFilter {
    let t = TRUNKS.get(rig);
    if (t) return t;
    const out = new Set<number>(rig.bones.map((_, i) => i));
    const drop = (b: number) => {
        if (b < 0) return;
        out.delete(b);
        for (const c of rig.below[b] ?? []) out.delete(c);
    };
    for (const l of rig.legs) [l.upper, l.lower, l.foot].forEach(drop);
    rig.tail.forEach(drop);
    drop(rig.head);
    const head = rig.head >= 0 ? rig.bones[rig.head].restWorld.elements[13] : Infinity;
    t = {bones: out.size ? out : new Set<number>(rig.bones.map((_, i) => i)), maxY: head};
    TRUNKS.set(rig, t);
    return t;
}

/** The head's skin: the head bone and what it carries (the jaw, the lips), so muzzle blood never lands on the neck. */
const HEADS = new WeakMap<LocoRig, VertexFilter | null>();
function headOnly(rig: LocoRig, sf: Surface | null): VertexFilter | null {
    if (HEADS.has(rig)) return HEADS.get(rig) ?? null;
    // (No higher than just over the nose tip: the lips and chin, not the bridge of the nose or the brow.)
    const nose = sf ? noseTip(sf, rig) : null;
    const t = rig.head >= 0 ? {bones: new Set<number>([rig.head, ...(rig.below[rig.head] ?? [])]), maxY: nose ? nose.y + rig.length * 0.008 : Infinity} : null;
    if (sf) HEADS.set(rig, t);
    return t;
}

/** The head's frontmost vertex (the nose tip) at rest, or null. */
const NOSES = new WeakMap<object, Vector3 | null>();
function noseTip(sf: Surface, rig: LocoRig): Vector3 | null {
    if (NOSES.has(sf)) return NOSES.get(sf) ?? null;
    let out: Vector3 | null = null;
    if (rig.head >= 0) {
        const head = new Set<number>([rig.head, ...(rig.below[rig.head] ?? [])]);
        let best = -Infinity;
        for (let i = 0; i < sf.count; i++) {
            if (!head.has(sf.bone[i])) continue;
            const z = sf.pos[i * 3 + 2];
            if (z > best) {
                best = z;
                out = new Vector3(sf.pos[i * 3], sf.pos[i * 3 + 1], z);
            }
        }
    }
    NOSES.set(sf, out);
    return out;
}

/** The vertex nearest a point in mesh space as the body is posed now (each vertex through its main bone's row). */
function nearestPosed(sf: Surface, rows: Float32Array, offset: number, p: Vector3, only: VertexFilter | null = null): number {
    let best = -1, bestD = Infinity;
    for (let i = 0; i < sf.count; i++) {
        if (only && (!only.bones.has(sf.bone[i]) || sf.pos[i * 3 + 1] > only.maxY)) continue;
        const o = offset + sf.bone[i] * 12;
        const x = sf.pos[i * 3], y = sf.pos[i * 3 + 1], z = sf.pos[i * 3 + 2];
        const px = rows[o] * x + rows[o + 1] * y + rows[o + 2] * z + rows[o + 3];
        const py = rows[o + 4] * x + rows[o + 5] * y + rows[o + 6] * z + rows[o + 7];
        const pz = rows[o + 8] * x + rows[o + 9] * y + rows[o + 10] * z + rows[o + 11];
        const d = (px - p.x) ** 2 + (py - p.y) ** 2 + (pz - p.z) ** 2;
        if (d < bestD) {
            bestD = d;
            best = i;
        }
    }
    return best;
}

/** A vertex's rest position, normal (or `fallback`) and bone. */
function vertexAt(sf: Surface, i: number, rest: Vector3, normal: Vector3, fallback: (p: Vector3, out: Vector3) => Vector3): number {
    rest.set(sf.pos[i * 3], sf.pos[i * 3 + 1], sf.pos[i * 3 + 2]);
    if (sf.nor) normal.set(sf.nor[i * 3], sf.nor[i * 3 + 1], sf.nor[i * 3 + 2]).normalize();
    else fallback(rest, normal);
    return sf.bone[i];
}

/** The outward normal of a rest point on the trunk (from its middle line). */
function restNormal(rig: LocoRig, p: Vector3, out: Vector3): Vector3 {
    out.set(p.x, p.y - axisY(rig), 0);
    if (out.lengthSq() < 1e-8) out.set(0, 1, 0);
    return out.normalize();
}

export class AnimBlood {
    readonly group = new Group();
    private blotMesh: InstancedMesh;
    private stainMesh: InstancedMesh;
    private dropMesh: InstancedMesh;
    private books = new Map<string, Book>();
    private stains: Stain[] = [];
    private drops: Drop[] = [];
    private blotCount = 0;
    private color = new Color();

    constructor() {
        // (Wet: low roughness and a clear coat's sheen, as fresh blood on fur reads in sunlight.)
        // (A faint glow of its own red: in shade blood still reads dark red on camera, never black.)
        const wet = new MeshPhysicalMaterial({color: 0xffffff, emissive: 0x2a0303, roughness: 0.4, metalness: 0, clearcoat: 0.45, clearcoatRoughness: 0.3, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2});
        // (A flattened dome whose normals all face out along the skin's: lit as a film of wet blood on the coat, not as a
        // bead sitting on it.)
        const blot = new IcosahedronGeometry(1, 1);
        const bn = blot.getAttribute("normal");
        for (let i = 0; i < bn.count; i++) bn.setXYZ(i, 0, 1, 0);
        this.blotMesh = new InstancedMesh(blot, wet, MAX_BLOTS);
        const flat = new CircleGeometry(1, 14);
        flat.rotateX(-Math.PI / 2);
        this.stainMesh = new InstancedMesh(flat, new MeshPhysicalMaterial({color: 0xffffff, roughness: 0.55, metalness: 0, clearcoat: 0.25, clearcoatRoughness: 0.4, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2}), MAX_STAINS);
        this.dropMesh = new InstancedMesh(new IcosahedronGeometry(1, 0), new MeshPhysicalMaterial({color: 0xffffff, roughness: 0.25, clearcoat: 0.8, clearcoatRoughness: 0.1}), MAX_DROPS);
        for (const m of [this.blotMesh, this.stainMesh, this.dropMesh]) {
            m.instanceMatrix.setUsage(DynamicDrawUsage);
            m.count = 0;
            m.frustumCulled = false;
            m.name = "anim-blood";
            m.userData.arkAnimal = true; // (sight tests skip it, as an animal's body)
            this.group.add(m);
        }
        this.group.name = "anim-blood";
    }

    private book(id: string): Book {
        let b = this.books.get(id);
        if (!b) {
            b = {blots: [], centres: [], trailFrom: null, wound: 0, pool: null, lastSeen: 0};
            this.books.set(id, b);
        }
        return b;
    }

    /** How wounded an animal is (0 none, about 1 a bad wound, more for several). */
    woundOf(id: string): number {
        return this.books.get(id)?.wound ?? 0;
    }

    begin(): void {
        this.blotCount = 0;
    }

    /**
     * Takes an animal's waiting wounds onto its body and draws every mark on it this frame. A wound is a patch of small
     * thin splats, each on the skin nearest it (the rest geometry's vertex, riding that vertex's own bone, laid along its
     * normal): small, they follow the coat's curve where one disc stood off it. The patch spreads over half a second,
     * runs a little down the body, and a hit near an old one spreads it further. `instance`: mesh to world.
     */
    body(id: string, rig: LocoRig, rows: Float32Array, offset: number, instance: Matrix4, scale: number, wounds: WoundCue[] | undefined, muzzle: {amount: number; paws: number} | undefined, now: number, geometry: BufferGeometry | null = null, upSide: 1 | -1 | 0 = 0, look: BloodLook | null = null): Array<Vec3 & {dx: number; dz: number}> {
        const sf = surfaceOf(geometry);
        const turns = lookTurns(look);
        const normalOf = (p: Vector3, out: Vector3) => restNormal(rig, p, out);
        const book = this.book(id);
        book.lastSeen = now;
        const sprays: Array<Vec3 & {dx: number; dz: number}> = [];
        const base = rig.length * 0.075;
        if (wounds?.length) {
            const inv = m2.copy(instance).invert();
            for (const w of wounds) {
                const seed = unitOf(`${id}:${w.at}:${book.blots.length}`);
                let bone: number;
                const rest = new Vector3();
                const normal = new Vector3();
                const side: 1 | -1 = w.side ?? (upSide || (seed < 0.5 ? 1 : -1));
                if (w.point && sf) {
                    v1.set(w.point.x, w.point.y, w.point.z).applyMatrix4(inv);
                    bone = vertexAt(sf, nearestPosed(sf, rows, offset, v1, trunkOf(rig)), rest, normal, normalOf);
                } else if (sf) {
                    spotRest(rig, w.spot ?? "neck", side, rest);
                    bone = vertexAt(sf, nearestRest(sf, rest, side, trunkOf(rig)), rest, normal, normalOf);
                } else if (w.point) {
                    v1.set(w.point.x, w.point.y, w.point.z).applyMatrix4(inv);
                    bone = this.nearestTrunk(rig, rows, offset, v1);
                    rest.copy(v1).applyMatrix4(rowMatrix(rows, offset, bone, m1).invert());
                    restNormal(rig, rest, normal);
                } else {
                    bone = spotRest(rig, w.spot ?? "neck", side, rest);
                    restNormal(rig, rest, normal);
                }
                // A hit near an old patch spreads it (its centre and reach grow) rather than starting another.
                const near = book.centres.find((c) => c.rest.distanceTo(rest) < c.reach * 1.2);
                const amount = Math.min(Math.max(w.amount, 0.1), 1);
                if (near) {
                    near.hits += 1;
                    const reach = Math.min(near.reach * 1.25, base * 2.4);
                    this.splats(book, sf, rig, near.rest, near.normal, near.bone, reach, Math.round(10 + 8 * amount), w.at, seed, 0);
                    near.reach = reach;
                } else {
                    const reach = base * (0.6 + 0.6 * amount);
                    book.centres.push({rest: rest.clone(), normal: normal.clone(), bone, reach, hits: 1});
                    this.splats(book, sf, rig, rest, normal, bone, reach, Math.round(22 + 20 * amount), w.at, seed, 0);
                }
                book.wound += amount;
                if (w.spray) {
                    v3.copy(rest).applyMatrix4(rowMatrix(rows, offset, bone, m1)).applyMatrix4(instance);
                    sprays.push({x: v3.x, y: v3.y, z: v3.z, dx: w.dx, dz: w.dx === 0 && w.dz === 0 ? -1 : w.dz});
                }
                if (book.blots.length > 260) book.blots.splice(0, book.blots.length - 260);
            }
        }
        // The hunter's muzzle and claws: patches made once, more of them shown as the amount grows.
        if (muzzle && (muzzle.amount > 0.01 || muzzle.paws > 0.01)) this.hunterMarks(book, rig, muzzle, sf);
        const shown = {1: muzzle?.amount ?? 0, 3: muzzle?.paws ?? 0} as Record<number, number>;
        // Draw.
        for (const b of book.blots) {
            if (now < b.at || this.blotCount >= MAX_BLOTS) continue;
            if (b.group && (shown[b.group] ?? 0) < b.show) continue;
            const grow = 1 - Math.exp(-(now - b.at) / 0.35);
            const r = b.size * (0.4 + 0.6 * grow);
            // (Skinned as its vertex is, so it stays on the skin where several bones share it: lips, neck, haunch.)
            if (sf && b.vtx >= 0 && b.vtx < sf.count) skinMatrix(sf, b.vtx, rows, offset, m1, turns);
            else boneDrawn(rows, offset, b.bone, turns, m1);
            v1.copy(b.rest).applyMatrix4(m1);
            v2.copy(b.normal).transformDirection(m1);
            // (Thin, and half into the coat: matted in, not standing off it; the muzzle's further in, its fur short.
            // Each turned its own way about the skin's normal, so a patch is ragged, not a ring of same-way ovals.)
            v1.addScaledVector(v2, -r * (b.group === 1 ? 0.06 : 0.03));
            q1.setFromUnitVectors(up, v2).multiply(q2.setFromAxisAngle(up, b.seed * Math.PI * 2));
            m2.compose(v1, q1, v3.set(r, r * (b.group === 1 ? 0.08 : 0.12), r * (0.55 + 0.9 * b.seed)));
            m2.premultiply(instance);
            this.blotMesh.setMatrixAt(this.blotCount, m2);
            // (The muzzle stays wet: licked and fed on, it does not dry in a film's minutes.)
            this.blotMesh.setColorAt(this.blotCount, this.tint(b.group === 1 ? (now - b.at) * 0.25 : now - b.at, FRESH));
            this.blotCount++;
        }
        void scale;
        return sprays;
    }

    /**
     * `n` splats round a centre on the coat, within `reach` (mesh units): denser at the middle, running a little down the
     * body (gravity, as the body stood when hit), each snapped to the skin nearest it; they appear outward over 0.5 s.
     */
    private splats(book: Book, sf: Surface | null, rig: LocoRig, centre: Vector3, normal: Vector3, bone: number, reach: number, n: number, at: number, seed: number, group: number, show = 0): void {
        // A tangent frame at the centre: u across, v as near "down" (−y) as the surface allows.
        const down = new Vector3(0, -1, 0).addScaledVector(normal, normal.y);
        if (down.lengthSq() < 1e-6) down.set(0, 0, 1).addScaledVector(normal, -normal.z);
        down.normalize();
        const across = new Vector3().crossVectors(normal, down).normalize();
        const normalOf = (p: Vector3, out: Vector3) => restNormal(rig, p, out);
        for (let k = 0; k < n; k++) {
            const s = unitOf(`${seed}:${k}:${group}`);
            const a = unitOf(`${s}a`) * Math.PI * 2;
            const d = Math.sqrt(unitOf(`${s}d`)) * reach;
            const run = Math.max(Math.sin(a), 0) * 0.6 + 1; // (further downhill than up)
            const p = centre.clone().addScaledVector(across, Math.cos(a) * d * 0.85).addScaledVector(down, Math.sin(a) * d * run);
            let b = bone, vi = -1;
            const nn = normal.clone();
            if (sf) {
                const i = nearestRest(sf, p, 0, group === 0 ? trunkOf(rig) : group === 1 ? headOnly(rig, sf) : null);
                if (i < 0) continue;
                {
                    const vtx = new Vector3();
                    b = vertexAt(sf, i, vtx, nn, normalOf);
                    vi = i;
                    // (No skin near where it would fall: the patch has run off the body's edge there; no splat.)
                    if (vtx.distanceTo(p) > reach * 0.45 || nn.dot(normal) < 0.2) continue;
                    // (On that vertex's tangent plane: where the splat falls, not the vertex itself.)
                    p.addScaledVector(nn, -p.clone().sub(vtx).dot(nn));
                }
            }
            const size = reach * (0.12 + 0.15 * unitOf(`${s}r`)) * (1.15 - 0.5 * (d / Math.max(reach, 1e-6)));
            book.blots.push({bone: b, vtx: vi, rest: p, normal: nn, size, at: at + 0.5 * (d / Math.max(reach, 1e-6)) * (0.6 + 0.4 * s), seed: s, group, show: show || 0});
        }
    }

    private hunterMarks(book: Book, rig: LocoRig, muzzle: {amount: number; paws: number}, sf: Surface | null): void {
        const make = (group: 1 | 3, spot: "muzzle" | "paws", side: 1 | -1, n: number, reach: number) => {
            const rest = new Vector3();
            let bone = spotRest(rig, spot, side, rest);
            if (bone < 0) return;
            const normal = spot === "muzzle" ? new Vector3(side * 0.7, -0.1, 0.7).normalize() : new Vector3(0, 0.2, 1).normalize();
            // (The lips: the side of the muzzle a little back from the nose tip, about the mouth's line; not under the
            // chin, where a patch hangs like something held.)
            const nose = spot === "muzzle" && sf ? noseTip(sf, rig) : null;
            if (nose) rest.set(nose.x + side * rig.width * 0.12, nose.y - rig.length * 0.012, nose.z - rig.length * 0.05);
            if (sf) {
                let vi = nearestRest(sf, rest, side, spot === "muzzle" ? headOnly(rig, sf) : null);
                if (vi < 0) vi = nearestRest(sf, rest, side);
                if (vi >= 0) bone = vertexAt(sf, vi, rest, normal, (p, o) => o.copy(normal));
            }
            // Each splat shows once the amount passes its own share (more blood, more of the patch).
            const seed = unitOf(`${rig.slug}:${group}:${side}`);
            const before = book.blots.length;
            this.splats(book, sf, rig, rest, normal, bone, reach, n, 0, seed, group);
            for (let i = before; i < book.blots.length; i++) book.blots[i].show = 0.05 + 0.9 * unitOf(`${seed}:${i - before}:show`);
        };
        if (muzzle.amount > 0.01 && !book.blots.some((b) => b.group === 1)) {
            make(1, "muzzle", 1, 20, rig.length * 0.04);
            make(1, "muzzle", -1, 20, rig.length * 0.04);
        }
        if (muzzle.paws > 0.01 && !book.blots.some((b) => b.group === 3)) {
            make(3, "paws", 1, 10, rig.length * 0.035);
            make(3, "paws", -1, 10, rig.length * 0.035);
        }
    }

    private nearestTrunk(rig: LocoRig, rows: Float32Array, offset: number, p: Vector3): number {
        let best = rig.hips >= 0 ? rig.hips : 0;
        let bestD = Infinity;
        const legs = new Set<number>();
        for (const l of rig.legs) for (const b of [l.upper, l.lower, l.foot]) if (b >= 0) legs.add(b);
        for (let i = 0; i < rig.bones.length; i++) {
            if (legs.has(i) || rig.tail.includes(i)) continue;
            restJoint(rig, i, v3).applyMatrix4(rowMatrix(rows, offset, i, m1));
            const d = v3.distanceToSquared(p);
            if (d < bestD) {
                bestD = d;
                best = i;
            }
        }
        return best;
    }

    /** A burst of droplets from a world point along a blow (dx, dz), for a body `lengthM` long; `floor` the ground there. */
    spray(at: Vec3, dx: number, dz: number, lengthM: number, floor: number, now: number, seed: number): void {
        const n = Math.round(36 + 30 * Math.min(lengthM / 2, 1.5));
        const k = Math.sqrt(Math.max(lengthM, 0.2));
        for (let i = 0; i < n && this.drops.length < MAX_DROPS; i++) {
            const s = unitOf(`${seed}:${i}`);
            const a = (unitOf(`${s}a`) - 0.5) * 2.2;
            const sp = (0.8 + 1.8 * unitOf(`${s}s`)) * k;
            const ca = Math.cos(a), sa = Math.sin(a);
            const vx = (dx * ca - dz * sa) * sp;
            const vz = (dx * sa + dz * ca) * sp;
            this.drops.push({p: new Vector3(at.x, at.y, at.z), v: new Vector3(vx, (0.3 + 1.2 * unitOf(`${s}u`)) * k, vz), r: (0.004 + 0.008 * unitOf(`${s}r`)) * k, born: now + 0.02 * unitOf(`${s}t`), floor});
        }
    }

    /** A drop of blood on the ground (a trail's), or a pool beginning. */
    stain(x: number, y: number, z: number, r: number, now: number, pool = false, nx = 0, nz = 0): Stain {
        const k = unitOf(`${x.toFixed(3)}:${z.toFixed(3)}:${now}`);
        // (Never a disc: a splash is longer one way, at its own angle; a pool is a broad uneven oval.)
        const st: Stain = {x, y: y + 0.004, z, r, at: now, grow: pool ? 1 : 0, pool, nx, nz, rot: k * Math.PI * 2, long: pool ? 1.2 + 0.3 * k : 1.3 + 1.2 * unitOf(`${k}l`)};
        this.stains.push(st);
        if (this.stains.length > MAX_STAINS) this.stains.splice(0, this.stains.length - MAX_STAINS);
        return st;
    }

    /** Wounded and moving: a drop on the ground every so often behind it; down: a pool under it, growing. */
    ground(id: string, at: Vec3, floor: number, lengthM: number, moving: boolean, down: boolean, now: number): void {
        const book = this.book(id);
        if (book.wound >= 0.5 && moving && !down) {
            const last = book.trailFrom;
            const step = Math.max(lengthM * 0.22, 0.25);
            if (!last || Math.hypot(at.x - last.x, at.z - last.z) >= step) {
                const s = unitOf(`${id}:${now.toFixed(2)}`);
                // (A drop on the ground is a centimetre or few, whatever the animal's size; more blood, a little bigger.)
                this.stain(at.x + (s - 0.5) * lengthM * 0.12, floor, at.z + (unitOf(`${s}z`) - 0.5) * lengthM * 0.12, (0.012 + 0.022 * s) * Math.min(0.7 + book.wound * 0.3, 1.4), now);
                book.trailFrom = {x: at.x, z: at.z};
            }
        }
        if (down && book.wound > 0.2 && !book.pool) book.pool = this.stain(at.x, floor, at.z, lengthM * 0.34 * Math.min(0.6 + book.wound * 0.3, 1.2), now, true);
    }

    private tint(age: number, fresh: Color): Color {
        const k = Math.min(Math.max(age / DRIES_S, 0), 1);
        return this.color.copy(fresh).lerp(DRIED, k);
    }

    /** After every body: the droplets' flight and the ground's stains, written to the instances. */
    end(now: number, dt: number): void {
        this.blotMesh.count = this.blotCount;
        this.blotMesh.instanceMatrix.needsUpdate = true;
        if (this.blotMesh.instanceColor) this.blotMesh.instanceColor.needsUpdate = true;
        // Droplets.
        let nd = 0;
        const step = Math.min(Math.max(dt, 0), 0.05);
        for (let i = 0; i < this.drops.length; i++) {
            const d = this.drops[i];
            if (now < d.born) {
                this.drops[nd++] = d;
                continue;
            }
            d.v.y -= 9.81 * step;
            d.p.addScaledVector(d.v, step);
            if (d.p.y <= d.floor) {
                this.stain(d.p.x, d.floor, d.p.z, Math.min(d.r * 1.8, 0.05), now);
                continue;
            }
            this.drops[nd++] = d;
        }
        this.drops.length = nd;
        for (let i = 0; i < nd; i++) {
            const d = this.drops[i];
            const stretch = Math.min(1 + d.v.length() * 0.04, 2.2);
            m1.compose(d.p, q1.setFromUnitVectors(up, v1.copy(d.v).normalize()), v2.set(d.r, d.r * stretch, d.r));
            this.dropMesh.setMatrixAt(i, m1);
            this.dropMesh.setColorAt(i, this.color.copy(FRESH).multiplyScalar(1.3));
        }
        this.dropMesh.count = nd;
        this.dropMesh.instanceMatrix.needsUpdate = true;
        if (this.dropMesh.instanceColor) this.dropMesh.instanceColor.needsUpdate = true;
        // Stains (a pool spreads over about half a minute; drops reach full size at once).
        const ns = Math.min(this.stains.length, MAX_STAINS);
        for (let i = 0; i < ns; i++) {
            const st = this.stains[i];
            const age = Math.max(now - st.at, 0);
            const r = st.pool ? st.r * (1 - Math.exp(-age / 9)) + st.r * 0.08 : st.r;
            m1.compose(v1.set(st.x, st.y + (st.pool ? 0.002 : 0.004), st.z), q1.setFromAxisAngle(up, st.rot), v2.set(r * st.long, 1, r / Math.sqrt(st.long)));
            this.stainMesh.setMatrixAt(i, m1);
            this.stainMesh.setColorAt(i, this.tint(age, st.pool ? POOL_FRESH : GROUND_FRESH));
        }
        this.stainMesh.count = ns;
        this.stainMesh.instanceMatrix.needsUpdate = true;
        if (this.stainMesh.instanceColor) this.stainMesh.instanceColor.needsUpdate = true;
        // (Books of animals not drawn for a minute are let go.)
        this.books.forEach((b, id) => {
            if (now - b.lastSeen > 60) this.books.delete(id);
        });
    }

    clear(): void {
        this.books.clear();
        this.stains.length = 0;
        this.drops.length = 0;
        this.blotMesh.count = this.stainMesh.count = this.dropMesh.count = 0;
    }

    /** For tests and QC: how many marks, stains and drops there are. */
    counts(): {blots: number; stains: number; drops: number; pools: number} {
        return {blots: this.blotCount, stains: this.stains.length, drops: this.drops.length, pools: this.stains.filter((s) => s.pool).length};
    }
}

/** The scene's one blood layer (added to the scene by `index.ts`; drawn only with `ark_anim_blood` on). */
export const animBlood = new AnimBlood();
