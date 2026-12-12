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

import {CircleGeometry, Color, DynamicDrawUsage, Group, IcosahedronGeometry, InstancedMesh, Matrix4, MeshPhysicalMaterial, Quaternion, Vector3} from "three";
import type {LocoRig} from "@/ark-scene/locomotion/types";
import type {Vec3, WoundCue} from "@/ark-scene/anim/cues";
import {unitOf} from "@/ark-scene/anim/cues";

/** Fresh (sRGB) and dried; blood clots in minutes and darkens as it dries (as `blood-setting.ts`). */
const FRESH = new Color(0x7a0b08);
const DRIED = new Color(0x3a0604);
const POOL_FRESH = new Color(0x5c0805);
const DRIES_S = 120;

const MAX_BLOTS = 600;
const MAX_STAINS = 500;
const MAX_DROPS = 400;

/** A mark on a body, in its rest pose (mesh space), carried by one bone. */
type Blot = {bone: number; rest: Vector3; normal: Vector3; size: number; grow: number; at: number; hits: number; seed: number};
type Stain = {x: number; y: number; z: number; r: number; at: number; grow: number; pool: boolean; nx: number; nz: number};
type Drop = {p: Vector3; v: Vector3; r: number; born: number; floor: number};

type Book = {blots: Blot[]; trailFrom: {x: number; z: number} | null; wound: number; pool: Stain | null; lastSeen: number};

const v1 = new Vector3();
const v2 = new Vector3();
const v3 = new Vector3();
const m1 = new Matrix4();
const m2 = new Matrix4();
const q1 = new Quaternion();
const up = new Vector3(0, 1, 0);

/** A skin row (3×4, row-major) as a Matrix4. */
function rowMatrix(rows: Float32Array, offset: number, bone: number, out: Matrix4): Matrix4 {
    const o = offset + bone * 12;
    return out.set(rows[o], rows[o + 1], rows[o + 2], rows[o + 3], rows[o + 4], rows[o + 5], rows[o + 6], rows[o + 7], rows[o + 8], rows[o + 9], rows[o + 10], rows[o + 11], 0, 0, 0, 1);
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
        const wet = new MeshPhysicalMaterial({color: 0xffffff, roughness: 0.32, metalness: 0, clearcoat: 0.7, clearcoatRoughness: 0.18, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2});
        this.blotMesh = new InstancedMesh(new IcosahedronGeometry(1, 1), wet, MAX_BLOTS);
        const flat = new CircleGeometry(1, 14);
        flat.rotateX(-Math.PI / 2);
        this.stainMesh = new InstancedMesh(flat, wet.clone(), MAX_STAINS);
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
            b = {blots: [], trailFrom: null, wound: 0, pool: null, lastSeen: 0};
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
     * Takes an animal's waiting wounds into its rest pose (the nearest trunk bone's row; a paw's or muzzle's own), and
     * draws every mark on it this frame. `instance`: mesh to world; `scale`: metres per mesh unit.
     */
    body(id: string, rig: LocoRig, rows: Float32Array, offset: number, instance: Matrix4, scale: number, wounds: WoundCue[] | undefined, muzzle: {amount: number; paws: number} | undefined, now: number): Array<Vec3 & {dx: number; dz: number}> {
        const book = this.book(id);
        book.lastSeen = now;
        const sprays: Array<Vec3 & {dx: number; dz: number}> = [];
        const base = rig.length * 0.05;
        if (wounds?.length) {
            const inv = m2.copy(instance).invert();
            for (const w of wounds) {
                const seed = unitOf(`${id}:${w.at}:${book.blots.length}`);
                let bone: number;
                const rest = new Vector3();
                if (w.point) {
                    // The world point into mesh space, then into the rest pose through the nearest trunk bone.
                    v1.set(w.point.x, w.point.y, w.point.z).applyMatrix4(inv);
                    bone = this.nearestTrunk(rig, rows, offset, v1);
                    rest.copy(v1).applyMatrix4(rowMatrix(rows, offset, bone, m1).invert());
                    // (Onto the coat: out along its normal to the trunk's half width.)
                    const n = restNormal(rig, rest, v2);
                    const y0 = axisY(rig);
                    const rad = Math.max(Math.min(rig.width * 0.45, (rig.minY + rig.height - y0) * 0.95), 1e-3);
                    rest.set(n.x * rad * 0.98, y0 + n.y * rad * 0.98, rest.z);
                } else {
                    const side: 1 | -1 = seed < 0.5 ? 1 : -1;
                    bone = spotRest(rig, w.spot ?? "neck", side, rest);
                }
                const normal = restNormal(rig, rest, new Vector3());
                // Repeated hits near an old mark make it bigger rather than a new one.
                const near = book.blots.find((b) => b.bone >= 0 && b.rest.distanceTo(rest) < base * 1.3 && b.grow === 0);
                if (near) {
                    near.hits += 1;
                    near.size = Math.min(near.size * 1.3, base * 2.6);
                    near.at = Math.min(near.at, w.at);
                } else {
                    const size = base * (0.7 + 0.5 * Math.min(w.amount, 1));
                    book.blots.push({bone, rest, normal, size, grow: 0, at: w.at, hits: 1, seed});
                    // (Satellites: a mark is a cluster, not a disc.)
                    for (let k = 0; k < 3; k++) {
                        const s = unitOf(`${seed}:${k}`);
                        const t = new Vector3((s - 0.5) * base * 1.6, (unitOf(`${s}y`) - 0.5) * base * 1.2, (unitOf(`${s}z`) - 0.5) * base * 1.8);
                        t.addScaledVector(normal, -t.dot(normal));
                        book.blots.push({bone, rest: rest.clone().add(t), normal, size: size * (0.35 + 0.3 * s), grow: 0, at: w.at + 0.15 + 0.3 * s, hits: 1, seed: s});
                    }
                }
                book.wound += Math.min(w.amount, 1);
                if (w.spray) {
                    v3.copy(rest).applyMatrix4(rowMatrix(rows, offset, bone, m1)).applyMatrix4(instance);
                    sprays.push({x: v3.x, y: v3.y, z: v3.z, dx: w.dx, dz: w.dz});
                }
                if (book.blots.length > 48) book.blots.splice(0, book.blots.length - 48);
            }
        }
        // The hunter's muzzle and claws (kept as their own marks, grown to the amount asked).
        if (muzzle && (muzzle.amount > 0.01 || muzzle.paws > 0.01)) this.hunterMarks(book, rig, muzzle, now);
        // Draw.
        for (const b of book.blots) {
            if (now < b.at || this.blotCount >= MAX_BLOTS) continue;
            const grow = 1 - Math.exp(-(now - b.at) / 0.6);
            const r = b.size * (0.35 + 0.65 * grow);
            v1.copy(b.rest).applyMatrix4(rowMatrix(rows, offset, b.bone, m1));
            // (The normal through the bone's rotation only.)
            v2.copy(b.normal).transformDirection(m1);
            m2.compose(v1, q1.setFromUnitVectors(up, v2), v3.set(r, r * 0.22, r));
            m2.premultiply(instance);
            this.blotMesh.setMatrixAt(this.blotCount, m2);
            this.blotMesh.setColorAt(this.blotCount, this.tint(now - b.at, FRESH));
            this.blotCount++;
        }
        void scale;
        return sprays;
    }

    private hunterMarks(book: Book, rig: LocoRig, muzzle: {amount: number; paws: number}, now: number): void {
        const ensure = (key: number, spot: "muzzle" | "paws", side: 1 | -1, amount: number) => {
            let b = book.blots.find((x) => x.grow === key);
            if (!b) {
                const rest = new Vector3();
                const bone = spotRest(rig, spot, side, rest);
                if (bone < 0) return;
                const normal = spot === "muzzle" ? new Vector3(0, -0.35, 1).normalize() : new Vector3(0, 0.2, 1).normalize();
                b = {bone, rest, normal, size: 0, grow: key, at: now, hits: 1, seed: key};
                book.blots.push(b);
            }
            b.size = rig.length * (spot === "muzzle" ? 0.045 : 0.03) * Math.min(Math.max(amount, 0), 1.5);
        };
        if (muzzle.amount > 0.01) {
            ensure(1, "muzzle", 1, muzzle.amount);
            ensure(2, "muzzle", -1, muzzle.amount * 0.7);
            const second = book.blots.find((x) => x.grow === 2);
            if (second && second.rest.x === book.blots.find((x) => x.grow === 1)?.rest.x) second.rest.y -= rig.length * 0.02;
        }
        if (muzzle.paws > 0.01) {
            ensure(3, "paws", 1, muzzle.paws);
            ensure(4, "paws", -1, muzzle.paws);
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
            const sp = (1.2 + 2.6 * unitOf(`${s}s`)) * k;
            const ca = Math.cos(a), sa = Math.sin(a);
            const vx = (dx * ca - dz * sa) * sp;
            const vz = (dx * sa + dz * ca) * sp;
            this.drops.push({p: new Vector3(at.x, at.y, at.z), v: new Vector3(vx, (0.6 + 2.2 * unitOf(`${s}u`)) * k, vz), r: (0.006 + 0.014 * unitOf(`${s}r`)) * k, born: now + 0.02 * unitOf(`${s}t`), floor});
        }
    }

    /** A drop of blood on the ground (a trail's), or a pool beginning. */
    stain(x: number, y: number, z: number, r: number, now: number, pool = false, nx = 0, nz = 0): Stain {
        const st: Stain = {x, y: y + 0.004, z, r, at: now, grow: pool ? 1 : 0, pool, nx, nz};
        this.stains.push(st);
        if (this.stains.length > MAX_STAINS) this.stains.splice(0, this.stains.length - MAX_STAINS);
        return st;
    }

    /** Wounded and moving: a drop on the ground every so often behind it; down: a pool under it, growing. */
    ground(id: string, at: Vec3, floor: number, lengthM: number, moving: boolean, down: boolean, now: number): void {
        const book = this.book(id);
        if (book.wound >= 0.5 && moving && !down) {
            const last = book.trailFrom;
            const step = Math.max(lengthM * 0.18, 0.12);
            if (!last || Math.hypot(at.x - last.x, at.z - last.z) >= step) {
                const s = unitOf(`${id}:${now.toFixed(2)}`);
                this.stain(at.x + (s - 0.5) * lengthM * 0.12, floor, at.z + (unitOf(`${s}z`) - 0.5) * lengthM * 0.12, lengthM * (0.012 + 0.02 * s) * Math.min(book.wound, 2), now);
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
                this.stain(d.p.x, d.floor, d.p.z, d.r * 2.4, now);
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
            this.dropMesh.setColorAt(i, this.color.copy(FRESH).multiplyScalar(1.15));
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
            m1.compose(v1.set(st.x, st.y + (st.pool ? 0.002 : 0.004), st.z), q1.identity(), v2.set(r * (st.pool ? 1.25 : 1), 1, r));
            this.stainMesh.setMatrixAt(i, m1);
            this.stainMesh.setColorAt(i, this.tint(age, st.pool ? POOL_FRESH : FRESH));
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
