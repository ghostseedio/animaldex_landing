/**
 * RATITE SIT (ANIMATIONS for coordinator 70, 2026-12-05, after feed_lie): an ostrich, emu, rhea or cassowary sitting on
 * its hocks, posed from its skeleton as its rig loads. The rigs' own lying clips for these (rig_v6's flightless_bird
 * `lie`, `lie_down`, `sleep`, `sleep_tuck`) bend the legs like a mammal's knees and leave the body hunched half way down,
 * the belly well off the ground (the materatite strip, 12-05): a ratite never rests like that.
 *
 * A ratite sits by folding at the intertarsal joint (the "backward knee"): the tarsometatarsus (the long bare shank,
 * the rig's `lower`) laid flat along the ground pointing forward, the toes in front of it, the drumstick (`upper`)
 * folded back from the body down to the joint at the rear, the keel and belly down on the ground between the shanks,
 * the neck held up (Bertram 1992, The Ostrich Communal Nesting System, on sitting ostriches; Davies 2002, Ratites and
 * Tinamous, on emus and rheas sitting and sleeping). The female sits to be mated and the male sits for his kantling
 * display (Sauer & Sauer 1966): `mating-acts.ts` ratite plays it. ESTIMATES (flagged): every angle here, from photographs.
 *
 * The pose: each leg's segments turned to their sitting angles in the body's long plane (`SIT_LEGS`, eased from their
 * rest angles), the neck a little forward (`SIT_NECK_DEG`), then the whole dropped until its lowest skinned point is on
 * the rest pose's ground. Asleep (`sleep`) the neck bows forward and down (`SLEEP_NECK_DEG`), the head low in front.
 * Gated on its mesh (`check`): the belly within `SIT_GATE.belly` of its height off the ground, nothing more than
 * `SIT_GATE.sink` under it, the toes not past `SIT_GATE.toes` of its length in front of the chest. A rig that fails keeps
 * its own clips.
 *
 * Space: the rig file's mesh space (+y up, facing +z or -z by its own legs). Pure but for three's maths.
 */

import {Matrix4, Quaternion, Vector3} from "three";
import {matingFamilyOf} from "@/ark-scene/mating-acts";
import {rotateSubtree, skinRow} from "@/ark-scene/locomotion/skeleton";
import type {LocoRig} from "@/ark-scene/locomotion/types";

/** Each leg segment's angle sitting (degrees from straight down, + toward the head): drumstick, shank; the toes keep their standing turn, flat forward. */
export const SIT_LEGS = {upper: -120, lower: 92} as const;
/** The most the body is tipped to sit level on its breast and rump (degrees). */
export const LEVEL_MAX_DEG = 22;
/** The neck's lean forward sitting (degrees, added to its rest heading toward the head). */
export const SIT_NECK_DEG = 8;
/** Asleep: the neck bowed forward and down (degrees from straight down, + toward the head) and the head's own bow. */
export const SLEEP_NECK_DEG = 125;
export const SLEEP_HEAD_DEG = 35;
/** The way down and up (seconds) and its rows. */
export const SIT_SECONDS = 1.4;
export const SIT_FRAMES = 12;
/** Its mesh gate: the belly's gap over the ground and the sink under it (shares of its height); the toes' reach past the chest (of its length). */
export const SIT_GATE = {belly: 0.06, sink: 0.02, toes: 0.25} as const;

const DEG = Math.PI / 180;
const clamp01 = (t: number) => Math.min(Math.max(t, 0), 1);
const ease = (t: number) => 0.5 - 0.5 * Math.cos(Math.PI * clamp01(t));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const at = (m: Matrix4, out: Vector3) => out.set(m.elements[12], m.elements[13], m.elements[14]);
const A = new Vector3();
const B = new Vector3();
const NOW = new Vector3();
const S = new Vector3();
const Q = new Quaternion();
const Q2 = new Quaternion();
const TARGET = new Vector3();

export type RatiteSkin = {positions: ArrayLike<number>; joints: ArrayLike<number>; weights: ArrayLike<number>};
export type RatiteSitCheck = {ok: boolean; reason: string | null; belly: number; sink: number; toes: number};

/** A ratite (the mating table's ratite family: ostrich, emus, rheas, cassowaries) on two legs, each with a shank and toes. */
export function ratiteShaped(slug: string, rig: LocoRig): boolean {
    if (rig.sitting || matingFamilyOf(slug) !== "ratite") return false;
    return rig.legs.length === 2 && rig.legs.every((leg) => leg.upper >= 0 && leg.lower >= 0 && leg.foot >= 0);
}

export class RatiteSit {
    readonly fwd: number;
    private readonly inv: Matrix4[];
    private readonly skinM: Matrix4[];
    /** Each leg's segments' rest angles (degrees from straight down, + toward the head). */
    private readonly rest: Array<{upper: number; lower: number}>;
    private readonly neckRest: number | null;
    private readonly ground: number;
    /** The bones of its body (not its legs, neck or head): the belly's skin. */
    private readonly body: Set<number>;

    constructor(readonly rig: LocoRig, readonly skin: RatiteSkin) {
        this.inv = rig.bones.map((bone) => bone.restWorld.clone().invert());
        this.skinM = rig.bones.map(() => new Matrix4());
        // Facing: the head ahead of the hips.
        const head = at(rig.bones[rig.head >= 0 ? rig.head : rig.neck >= 0 ? rig.neck : 0].restWorld, new Vector3());
        const hips = at(rig.bones[rig.hips >= 0 ? rig.hips : 0].restWorld, new Vector3());
        this.fwd = head.z >= hips.z ? 1 : -1;
        const angle = (bone: number, child: number) => {
            if (bone < 0 || child < 0) return 0;
            const d = at(rig.bones[child].restWorld, B).sub(at(rig.bones[bone].restWorld, A));
            return Math.atan2(this.fwd * d.z, -d.y) / DEG;
        };
        this.rest = rig.legs.map((leg) => ({upper: angle(leg.upper, leg.lower), lower: angle(leg.lower, leg.foot)}));
        this.neckRest = rig.neck >= 0 && rig.head >= 0 ? angle(rig.neck, rig.head) : null;
        const restWorld = rig.bones.map((bone) => bone.restWorld.clone());
        this.ground = this.lowest(restWorld, null);
        const legs = new Set<number>();
        for (const leg of rig.legs) for (const b of [leg.upper, ...(rig.below[leg.upper] ?? [])]) legs.add(b);
        const top = new Set<number>();
        const neck = rig.neck >= 0 ? rig.neck : rig.head;
        if (neck >= 0) for (const b of [neck, ...(rig.below[neck] ?? [])]) top.add(b);
        this.body = new Set(rig.bones.map((_, i) => i).filter((i) => !legs.has(i) && !top.has(i)));
    }

    /** The pose `t` of the way down (0: standing at rest, 1: sat); `asleep` bows the neck. */
    pose(t: number, world: Matrix4[], asleep = false): Matrix4[] {
        const rig = this.rig;
        rig.bones.forEach((bone, i) => world[i].copy(bone.restWorld));
        const k = ease(t);
        // Down on its breast and its rump alike: tipped (about its hips) by the angle, found once for its body, that
        // brings the higher of the two lowest (`tipDeg`): an emu's and a cassowary's rest body slopes tail down, and sat
        // untipped the rump was down and the chest up off the ground. First: the legs and the neck are then set in the
        // world, the shanks flat on the ground whatever the body's tip.
        if (k > 0) this.pitchAll(world, this.tipDeg() * k, at(world[rig.hips >= 0 ? rig.hips : 0], new Vector3()));
        rig.legs.forEach((leg, i) => {
            const r = this.rest[i];
            this.aim(world, leg.upper, leg.lower, lerp(r.upper, SIT_LEGS.upper, k));
            this.aim(world, leg.lower, leg.foot, lerp(r.lower, SIT_LEGS.lower, k));
            // The toes flat forward on the ground as standing: the foot (and any toe under it) back to its rest turn. (These
            // rigs have no toe bone: turned with the shank, the toes pointed up and back, and the seat, resting a body on
            // its soles, put the sitting ostrich 25 cm into the ground under them.)
            world[leg.foot].decompose(B, Q, S);
            this.rig.bones[leg.foot].restWorld.decompose(A, Q2, S);
            rotateSubtree(rig, world, leg.foot, Q2.multiply(Q.invert()), B.clone());
        });
        if (this.neckRest !== null) {
            const neck = asleep ? lerp(this.neckRest, SLEEP_NECK_DEG, k) : this.neckRest + SIT_NECK_DEG * k;
            this.aim(world, rig.neck, rig.head, neck);
            if (asleep) {
                const head = at(world[rig.head], new Vector3());
                rotateSubtree(rig, world, rig.head, new Quaternion().setFromAxisAngle(new Vector3(this.fwd, 0, 0), SLEEP_HEAD_DEG * DEG * k), head);
            }
        }
        this.settle(world);
        return world;
    }

    /** Down (or up) until its lowest point is on the ground. */
    private settle(world: Matrix4[]): void {
        const lift = this.ground - this.lowest(world, null);
        if (lift && Number.isFinite(lift)) for (const m of world) m.elements[13] += lift;
    }

    /** The lowest skinned point of its body (not its legs, neck or head) in front of (`end` 1) or behind (-1) its hips: y and z. */
    private lowestEnd(world: Matrix4[], end: 1 | -1): {y: number; z: number} {
        const skin = this.skin;
        const mid = this.rig.legs.reduce((sum, leg) => sum + leg.hip[2], 0) / Math.max(this.rig.legs.length, 1);
        world.forEach((m, i) => this.skinM[i].multiplyMatrices(m, this.inv[i]));
        let low = {y: Infinity, z: 0};
        const n = skin.positions.length / 3;
        for (let i = 0; i < n; i++) {
            let y = 0, z = 0, sum = 0, top = 0, topBone = -1;
            for (let k = 0; k < 4; k++) {
                const w = skin.weights[i * 4 + k];
                if (!w) continue;
                const j = skin.joints[i * 4 + k];
                if (w > top) (top = w), (topBone = j);
                sum += w;
                const e = this.skinM[j].elements;
                const px = skin.positions[i * 3], py = skin.positions[i * 3 + 1], pz = skin.positions[i * 3 + 2];
                y += w * (e[1] * px + e[5] * py + e[9] * pz + e[13]);
                z += w * (e[2] * px + e[6] * py + e[10] * pz + e[14]);
            }
            if (!sum || !this.body.has(topBone)) continue;
            y /= sum;
            z /= sum;
            if (end * this.fwd * (z - mid) < 0) continue;
            if (y < low.y) low = {y, z};
        }
        return low;
    }

    /** Every bone turned about the body's cross axis through `pivot`: + lifts the front. */
    private pitchAll(world: Matrix4[], deg: number, pivot: Vector3): void {
        const q = new Quaternion().setFromAxisAngle(new Vector3(this.fwd, 0, 0), -deg * DEG);
        const turn = new Matrix4().makeRotationFromQuaternion(q);
        const rot = new Matrix4();
        const scale = new Vector3();
        for (const m of world) {
            const p = at(m, B).sub(pivot).applyQuaternion(q).add(pivot);
            rot.extractRotation(m);
            scale.setFromMatrixScale(m);
            m.copy(turn).multiply(rot).scale(scale).setPosition(p);
        }
    }

    private tip: number | null = null;

    /** The tip (degrees, + lifts the front) that sits it lowest on both its breast and its rump, within `LEVEL_MAX_DEG`. */
    tipDeg(): number {
        if (this.tip !== null) return this.tip;
        const rig = this.rig;
        const world = rig.bones.map(() => new Matrix4());
        let best = {deg: 0, gap: Infinity};
        this.tip = 0;
        for (let deg = -LEVEL_MAX_DEG; deg <= LEVEL_MAX_DEG + 1e-9; deg += 2) {
            this.tip = deg;
            this.pose(1, world);
            const gap = Math.max(this.lowestEnd(world, 1).y, this.lowestEnd(world, -1).y) - this.ground;
            // (Ties to the smaller tip.)
            if (gap < best.gap - 1e-6 || (Math.abs(gap - best.gap) <= 1e-6 && Math.abs(deg) < Math.abs(best.deg))) best = {deg, gap};
        }
        this.tip = best.deg;
        return this.tip;
    }

    /** The sat pose's gate. */
    check(world: Matrix4[] = this.rig.bones.map(() => new Matrix4())): RatiteSitCheck {
        const h = this.rig.height > 1e-6 ? this.rig.height : 1;
        const len = this.rig.length > 1e-6 ? this.rig.length : 1;
        let worst = 0;
        let toes = -Infinity;
        for (const asleep of [false, true]) {
            this.pose(1, world, asleep);
            worst = Math.max(worst, this.ground - this.lowest(world, null));
            for (const leg of this.rig.legs) toes = Math.max(toes, this.fwd * (at(world[this.toeOf(leg.foot) >= 0 ? this.toeOf(leg.foot) : leg.foot], A).z - at(world[this.rig.chest >= 0 ? this.rig.chest : this.rig.hips], B).z));
        }
        this.pose(1, world);
        const belly = (this.lowest(world, this.body) - this.ground) / h;
        const sink = worst / h;
        const reach = toes / len;
        const reason = belly > SIT_GATE.belly ? `belly ${belly.toFixed(3)} of its height off the ground` : sink > SIT_GATE.sink ? `sinks ${sink.toFixed(3)}` : reach > SIT_GATE.toes ? `toes ${reach.toFixed(2)} of its length past the chest` : null;
        return {ok: reason === null, reason, belly, sink, toes: reach};
    }

    /** The pose as the bone texture's row (`skinRow`). */
    row(world: Matrix4[], out: Float32Array, offset = 0): Float32Array {
        skinRow(this.rig, world, out, offset);
        return out;
    }

    /** The lowest skinned point (of the vertices mostly on `only`'s bones, or all), mesh space y. */
    lowest(world: Matrix4[], only: Set<number> | null): number {
        const skin = this.skin;
        world.forEach((m, i) => this.skinM[i].multiplyMatrices(m, this.inv[i]));
        let low = Infinity;
        const n = skin.positions.length / 3;
        for (let i = 0; i < n; i++) {
            let y = 0, sum = 0, top = 0, topBone = -1;
            for (let k = 0; k < 4; k++) {
                const w = skin.weights[i * 4 + k];
                if (!w) continue;
                const j = skin.joints[i * 4 + k];
                if (w > top) (top = w), (topBone = j);
                sum += w;
                const e = this.skinM[j].elements;
                y += w * (e[1] * skin.positions[i * 3] + e[5] * skin.positions[i * 3 + 1] + e[9] * skin.positions[i * 3 + 2] + e[13]);
            }
            if (!sum || (only && !only.has(topBone))) continue;
            // (By its weights' sum: a stored mesh's rounded weights moved it a little less than its bones.)
            y /= sum;
            if (y < low) low = y;
        }
        return low;
    }

    private toeOf(foot: number): number {
        if (foot < 0) return -1;
        return this.rig.below[foot]?.find((b) => this.rig.bones[b].parent === foot) ?? -1;
    }

    /** Turn `bone` (with all it carries) so the line to `child` points `deg` from straight down in the body's long plane. */
    private aim(world: Matrix4[], bone: number, child: number, deg: number): void {
        if (bone < 0 || child < 0) return;
        at(world[bone], A);
        NOW.subVectors(at(world[child], B), A);
        if (NOW.lengthSq() < 1e-12) return;
        NOW.normalize();
        // (Its sideways share kept, the rest turned in the long plane: an angle it already has is no turn at all.)
        const r = Math.sqrt(Math.max(1 - NOW.x * NOW.x, 0));
        TARGET.set(NOW.x, -r * Math.cos(deg * DEG), r * this.fwd * Math.sin(deg * DEG));
        rotateSubtree(this.rig, world, bone, new Quaternion().setFromUnitVectors(NOW, TARGET), A.clone());
    }
}

export type RatiteSitClip = {name: "lie_down" | "get_up" | "lie" | "sleep"; row: number; rows: number; frames: number; loop: boolean; seconds: number; pass: true; base?: "lying"; /** Set down on the ground row by row: the seat leaves its soles be (`RigClipData.grounded`). */ grounded: true};

/**
 * The sit's rows appended to a ratite rig's bone rows: the way down (`lie_down`), up (`get_up`), sitting (`lie`) and
 * asleep sitting (`sleep`); null when it is not a ratite or the gate refuses (`check` says why).
 */
export function posedRatiteRows(slug: string, rig: LocoRig, data: Uint16Array, bones: number, toHalf: (value: number) => number, skin: RatiteSkin | null): {data: Uint16Array; clips: RatiteSitClip[]; check: RatiteSitCheck} | {data: null; clips: []; check: RatiteSitCheck | null} {
    if (!skin || !ratiteShaped(slug, rig)) return {data: null, clips: [], check: null};
    const sit = new RatiteSit(rig, skin);
    const world = rig.bones.map(() => new Matrix4());
    const check = sit.check(world);
    if (!check.ok) return {data: null, clips: [], check};
    const per = bones * 12;
    const own = data.length / per;
    const n = SIT_FRAMES + 1;
    // Down, up, sat, asleep sat (two rows each: a held loop).
    const frames: Array<[number, boolean]> = [];
    for (let k = 0; k < n; k++) frames.push([k / SIT_FRAMES, false]);
    for (let k = 0; k < n; k++) frames.push([1 - k / SIT_FRAMES, false]);
    frames.push([1, false], [1, false], [1, true], [1, true]);
    const out = new Uint16Array(data.length + frames.length * per);
    out.set(data, 0);
    const row = new Float32Array(per);
    frames.forEach(([t, asleep], k) => {
        sit.pose(t, world, asleep);
        sit.row(world, row);
        const o = data.length + k * per;
        for (let i = 0; i < per; i++) out[o + i] = toHalf(row[i]);
    });
    const clip = (name: RatiteSitClip["name"], at: number, rows: number, loop: boolean, seconds: number, lying = false): RatiteSitClip => ({name, row: own + at, rows, frames: rows - 1, loop, seconds, pass: true, grounded: true, ...(lying ? {base: "lying" as const} : {})});
    return {data: out, clips: [clip("lie_down", 0, n, false, SIT_SECONDS), clip("get_up", n, n, false, SIT_SECONDS), clip("lie", 2 * n, 2, true, 4, true), clip("sleep", 2 * n + 2, 2, true, 4, true)], check};
}
