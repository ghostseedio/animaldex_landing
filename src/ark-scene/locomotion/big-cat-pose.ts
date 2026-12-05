/**
 * ANIMATIONS (PC-FEEL for coordinator 70, 2026-12-05: steered tigers and lions hunt prey perched up trees and on banks;
 * "lions and tigers scramble up leaning or forked trunks to a few metres; tigers leap about 3-4 m up to swipe"): a big
 * cat's `clamber` and `leap_swipe`, posed from its skeleton as its rig loads (no big-cat rig bakes either), for every
 * four-legged rig of the big cats (`cross-reactions.ts` bigCat: Panthera, Acinonyx, Puma, Neofelis).
 *
 * clamber (a loop, played by distance up the trunk as the paddle is by distance swum): the body along the trunk, pitched
 * `CLAMBER_PITCH_DEG` up at the front about its hind feet; the hind legs push together and the fore legs reach up and hook
 * a half cycle later, a half-bound (a cat goes up a trunk bounding: the hind pair drives, the fore paws grip and pull; no
 * measured study read: the gait is an ESTIMATE from film of leopards and tigers climbing). Lions and tigers climb only leaning or forked trunks and not high
 * (Schaller 1972, The Serengeti Lion, on lions in trees; tigers climb poorly: Sunquist & Sunquist 2002, Wild Cats of the
 * World): the climb's height is the scene's (PC-FEEL), the clip only the body's work. The root does not move up in the
 * clip: the scene moves the animal along the trunk and plays the clip by the distance (`stride`, body lengths a cycle).
 *
 * leap_swipe (one shot, `LEAP_SECONDS`): a crouch, the launch on the hind legs with the body rearing to `LEAP_REAR_DEG`,
 * airborne with the fore legs reaching up, one fore paw (the left) striking down across at the top, then the body
 * levelling and the fore legs out to land, all four down, the crouch absorbing it, standing. The rise IS in the clip (the
 * whole body lifted `LEAP_RISE_H` hip heights at the top, an arc): the scene plays it at the spot and does not lift the
 * animal itself. With a tiger's hip height (~0.9-1 m) the hips rise ~1.6 m and the reaching paw tops out ~3.5 m: the
 * coordinator's "3-4 m". ESTIMATES (flagged): every angle, share, rise and timing here.
 *
 * Space: the rig file's mesh space (+y up, facing +z or -z by its own legs). Pure but for three's maths.
 */

import {Matrix4, Quaternion, Vector3} from "three";
import {hasRole} from "@/ark-scene/cross-reactions";
import {rotateSubtree, skinRow} from "@/ark-scene/locomotion/skeleton";
import type {LocoRig} from "@/ark-scene/locomotion/types";

/** The body pitched up along the trunk (degrees; the coordinator's 30-60 for a leaning trunk): an estimate. */
export const CLAMBER_PITCH_DEG = 45;
/** Body lengths up the trunk a clamber cycle carries it: an estimate (a bound of about a third of its length). */
export const CLAMBER_STRIDE_BL = 0.3;
export const CLAMBER_FRAMES = 16;
export const CLAMBER_SECONDS = 1.1;
/** The hind pair's push, the fore pair's reach and hook (degrees from the trunk's normal, + toward the head): estimates. */
export const CLAMBER_HIND: readonly [number, number] = [40, -45];
export const CLAMBER_FORE: readonly [number, number] = [85, -10];
/** The half-bound: the fore pair a half cycle after the hind; the two sides of a pair this far apart. Estimates. */
export const CLAMBER_FORE_LAG = 0.5;
export const CLAMBER_SIDE_LAG = 0.08;

/** leap_swipe: its length (s, PC-FEEL's ~1.2), frames, the body reared at the top (degrees), the rise (hip heights). Estimates. */
export const LEAP_SECONDS = 1.2;
export const LEAP_FRAMES = 30;
export const LEAP_REAR_DEG = 65;
export const LEAP_RISE_H = 1.7;
/** Its phases (shares of the clip): crouch ends, take-off, swipe start and end, body level again (fore legs out first), touch-down, standing. Estimates. */
export const LEAP_AT = {crouch: 0.22, off: 0.32, swipe0: 0.46, swipe1: 0.56, level: 0.68, down: 0.8, stand: 1} as const;
/** The swiping paw's arc (degrees from straight down, + toward the head): overhead, then down across. */
/** The shares at its start and end eased from and back to its standing pose. */
export const LEAP_EASE: readonly [number, number] = [0.08, 0.9];
export const SWIPE_ARC: readonly [number, number] = [170, 70];

/**
 * feed_lie (a loop, `FEED_LIE_SECONDS`, two tugs a loop): lying on its chest over the carcass in front of it, the hind
 * legs folded under, the fore legs out forward pinning it, the head down at it; each tug the head bites in, then pulls
 * up and back with a twist of the head (to the left on the first, the right on the second), the fore legs bracing.
 * The jaw's work is the chew's (`chew.ts`, a carnivore's shear while it eats). ESTIMATES (flagged): every angle and timing
 * (from film of lions and tigers feeding; no measured study read).
 */
export const FEED_LIE_SECONDS = 3.2;
export const FEED_LIE_FRAMES = 32;
/** The neck's aim (degrees from straight down, + toward the head) biting in and at the top of a tug; the head's twist. */
export const FEED_NECK: readonly [number, number] = [62, 92];
export const FEED_TWIST_DEG = 28;
/** The chest down: the body pitched this far nose-down about its hind feet (degrees). */
export const FEED_CHEST_DEG = 6;
/** The carcass the gate keeps it out of: across in front of its chest, its middle `FEED_CARCASS.ahead` of its body length past the mesh's middle, a lying body `radius` lengths thick. */
export const FEED_CARCASS = {ahead: 0.42, radius: 0.09, halfWidth: 0.35} as const;

/** Does this rig take the big-cat clips: a big cat (by slug), four legs, standing. */
export function bigCatShaped(slug: string, rig: LocoRig): boolean {
    if (rig.sitting || !hasRole(slug, "bigCat")) return false;
    const fore = rig.legs.filter((leg) => leg.end === "fore").length;
    const hind = rig.legs.filter((leg) => leg.end === "hind").length;
    return rig.legs.length === 4 && fore === 2 && hind === 2;
}

const clamp01 = (t: number) => Math.min(Math.max(t, 0), 1);
const ease = (t: number) => 0.5 - 0.5 * Math.cos(Math.PI * clamp01(t));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const span = (t: number, a: number, b: number) => clamp01((t - a) / (b - a));
const DEG = Math.PI / 180;

const at = (m: Matrix4, out: Vector3) => out.set(m.elements[12], m.elements[13], m.elements[14]);
const A = new Vector3();
const B = new Vector3();
const NOW = new Vector3();
const TARGET = new Vector3();
const AXIS = new Vector3();
const Q = new Quaternion();
const Q2 = new Quaternion();
const TURN = new Matrix4();
const INV = new Matrix4();
const ROT = new Matrix4();
const SCALE = new Vector3();

type LegAngles = {upper: number; lower: number; foot: number};
/** A rig's rest mesh as skinned: xyz a vertex, four texture bones and four weights a vertex. */
export type BigCatSkin = {positions: ArrayLike<number>; joints: ArrayLike<number>; weights: ArrayLike<number>};

/** The big cat's two posed moves: a pose (bone world matrices, mesh space) at any phase, and texture rows. */
export class BigCatPose {
    readonly fwd: number;

    private readonly inv: Matrix4[];
    private readonly skinM: Matrix4[];

    /** `skin`: the rest mesh (positions, four texture bones and weights a vertex): no vertex of it is posed under the ground. */
    constructor(readonly rig: LocoRig, readonly skin: BigCatSkin | null = null) {
        this.inv = rig.bones.map((bone) => bone.restWorld.clone().invert());
        this.skinM = rig.bones.map(() => new Matrix4());
        const z = (end: string) => {
            const legs = rig.legs.filter((leg) => leg.end === end);
            return legs.reduce((sum, leg) => sum + leg.hip[2], 0) / Math.max(legs.length, 1);
        };
        this.fwd = z("fore") >= z("hind") ? 1 : -1;
    }

    /** One clamber cycle's pose at `phase` (0…1, a loop). */
    /** (`onTrunk`: false leaves it unpitched, the trunk as its floor: for the gate that nothing goes into the bark.) */
    clamber(phase: number, world: Matrix4[], onTrunk = true): Matrix4[] {
        const rig = this.rig;
        rig.bones.forEach((bone, i) => world[i].copy(bone.restWorld));
        for (const leg of rig.legs) {
            const hind = leg.end === "hind";
            const u = phase + (hind ? 0 : CLAMBER_FORE_LAG) + (leg.side === 1 ? 0 : CLAMBER_SIDE_LAG);
            this.aimLeg(world, leg, hind ? push(u) : hook(u));
        }
        // The tail hangs back down the trunk for balance (out behind, then the pitch turns it down).
        this.tailBack(world, 100);
        // The whole body pitched up about its hind feet.
        // Its lowest foot on the bark, then the whole body pitched up about its hind feet.
        const lift = Math.max(this.groundY - this.lowestFoot(world), this.groundY - this.lowestVertex(world));
        for (const m of world) m.elements[13] += lift;
        if (onTrunk) this.pitchAll(world, CLAMBER_PITCH_DEG, this.hindFeet());
        return world;
    }

    /** The leap's pose at `t` (0…1, one shot). */
    leap(t: number, world: Matrix4[]): Matrix4[] {
        const rig = this.rig;
        rig.bones.forEach((bone, i) => world[i].copy(bone.restWorld));
        const h = rig.legHeight > 1e-6 ? rig.legHeight : rig.height * 0.6;
        // Crouch going down, then the spring; the rear up through the flight and level again for the landing.
        const crouch = t < LEAP_AT.off ? ease(span(t, 0, LEAP_AT.crouch)) * (1 - span(t, LEAP_AT.crouch + 0.04, LEAP_AT.off)) : t > LEAP_AT.down ? Math.sin(Math.PI * span(t, LEAP_AT.down, LEAP_AT.stand)) * 0.6 : 0;
        const rear = t < LEAP_AT.off ? ease(span(t, LEAP_AT.crouch, LEAP_AT.off)) * 0.6 : t < LEAP_AT.swipe1 ? lerp(0.6, 1, ease(span(t, LEAP_AT.off, LEAP_AT.swipe0))) : 1 - ease(span(t, LEAP_AT.swipe1, LEAP_AT.level));
        const flight = span(t, LEAP_AT.off, LEAP_AT.down);
        const rise = t > LEAP_AT.off && t < LEAP_AT.down ? Math.sin(Math.PI * flight) : 0;
        // Legs: folded in the crouch; the hind driving straight back at take-off and trailing; the fore reaching up, the
        // left striking down across at the top; all four out under it to land.
        const swipe = ease(span(t, LEAP_AT.swipe0, LEAP_AT.swipe1));
        for (const leg of rig.legs) {
            const hind = leg.end === "hind";
            let a: LegAngles;
            if (t < LEAP_AT.crouch + 0.04) a = this.flat(leg, folded(hind, crouch));
            else if (t < LEAP_AT.off) {
                const k = span(t, LEAP_AT.crouch + 0.04, LEAP_AT.off);
                a = hind ? straight(lerp(20, -35, ease(k))) : straight(lerp(10, 110, ease(k)));
            } else if (t < LEAP_AT.down) {
                const land = span(t, LEAP_AT.swipe1, LEAP_AT.down);
                if (hind) a = straight(lerp(-35, 10, ease(land)));
                else if (leg.side === 1 && t >= LEAP_AT.swipe0 && t < LEAP_AT.swipe1 + 0.06) a = paw(lerp(SWIPE_ARC[0], SWIPE_ARC[1], swipe));
                else if (leg.side === 1 && t < LEAP_AT.swipe0) a = paw(lerp(110, SWIPE_ARC[0], ease(span(t, LEAP_AT.off, LEAP_AT.swipe0))));
                else a = straight(lerp(leg.side === 1 ? SWIPE_ARC[1] : 130, 25, ease(land)));
            } else a = this.flat(leg, folded(hind, crouch));
            this.aimLeg(world, leg, a);
        }
        // (The tail held out level behind as the body rears: turned up by the rear, so it doesn't swing into the ground.)
        this.tailBack(world, lerp(95, 140, rise) + LEAP_REAR_DEG * rear);
        // The body: reared about its hind feet (the hips as it flies), lowered in the crouch, lifted on the arc.
        this.pitchAll(world, LEAP_REAR_DEG * rear, t < LEAP_AT.off ? this.hindFeet() : this.hips());
        const dy = LEAP_RISE_H * h * rise;
        if (dy) for (const m of world) m.elements[13] += dy;
        // (Out of its standing pose and back into it: the clip starts and ends on the rest stance the idle plays from.)
        const home = t < LEAP_EASE[0] ? 1 - ease(t / LEAP_EASE[0]) : t > LEAP_EASE[1] ? ease((t - LEAP_EASE[1]) / (1 - LEAP_EASE[1])) : 0;
        if (home > 0) this.towardRest(world, home);
        // Its feet on the ground (coordinator 70: the crouch sank it into the ground): on the ground, crouching, springing
        // and landing, the body stands on its lowest foot (the crouch is its bent legs, never the body let down through
        // them); in the air, no foot below the ground.
        // (And nothing of it under the ground: its rump and tail as it rears, its chest as it lands.)
        const grounded = t <= LEAP_AT.off || t >= LEAP_AT.down;
        const foot = this.groundY - this.lowestFoot(world);
        const lift = Math.max(grounded ? foot : Math.max(foot, 0), this.groundY - this.lowestVertex(world));
        if (lift) for (const m of world) m.elements[13] += lift;
        return world;
    }

    /** feed_lie's pose at `phase` (0…1, a loop of two tugs). */
    feedLie(phase: number, world: Matrix4[]): Matrix4[] {
        const rig = this.rig;
        rig.bones.forEach((bone, i) => world[i].copy(bone.restWorld));
        const u = ((phase % 1) + 1) % 1;
        const half = u < 0.5 ? u / 0.5 : (u - 0.5) / 0.5;
        const side = u < 0.5 ? 1 : -1;
        // A tug: biting in (to 0.45), the pull up and back with the twist (to 0.62), easing back down.
        const tug = half < 0.45 ? 0 : half < 0.62 ? ease((half - 0.45) / 0.17) : 1 - ease((half - 0.62) / 0.38);
        const press = half < 0.45 ? Math.sin((Math.PI * half) / 0.45) : 0;
        for (const leg of rig.legs) {
            // Hind: folded flat under the body, the thigh forward, the hock back, the foot along the ground.
            if (leg.end === "hind") this.aimLeg(world, leg, {upper: 78, lower: -96, foot: 88});
            // Fore: the elbows back under the chest, the forearms out forward on the carcass, the paws curled down on it.
            else this.aimLeg(world, leg, {upper: -78, lower: 88 - 6 * tug, foot: 84 - 10 * tug});
        }
        this.tailBack(world, 98);
        // The neck down to the carcass (bitten in, then pulled up), the head twisted on the pull.
        if (rig.neck >= 0 && rig.head >= 0) {
            this.aim(world, rig.neck, rig.head, lerp(FEED_NECK[0], FEED_NECK[1], tug) - 4 * press);
            const neckAt = at(world[rig.neck], new Vector3());
            const headAt = at(world[rig.head], new Vector3());
            const axis = headAt.clone().sub(neckAt);
            if (axis.lengthSq() > 1e-12) rotateSubtree(rig, world, rig.head, new Quaternion().setFromAxisAngle(axis.normalize(), side * FEED_TWIST_DEG * DEG * tug), headAt);
        }
        // Chest down, nose a little lower, the pull rocking it back a touch.
        this.pitchAll(world, -FEED_CHEST_DEG + 2 * tug, this.hindFeet());
        // Down until its lowest point lies on the ground: the chest and belly on it, nothing under it.
        this.settle(world);
        // Lying on both ends: tipped about its front's contact until its rear (behind its middle) is down on the ground too.
        if (this.skin) {
            for (let pass = 0; pass < 3; pass++) {
                const rear = this.lowestPart(world, -1);
                const front = this.lowestPart(world, 1);
                const up = rear.y - this.groundY;
                const run = Math.abs(front.z - rear.z);
                if (up <= 1e-4 * this.rig.height || run < 1e-6) break;
                this.pitchAll(world, Math.atan2(up, run) / DEG, new Vector3(0, front.y, front.z));
                this.settle(world);
            }
        }
        return world;
    }

    /** Its whole pose dropped (or lifted) until its lowest point is on the ground (its feet's, without a skin). */
    private settle(world: Matrix4[]): void {
        const drop = this.groundY - this.lowestVertex(world);
        const foot = this.groundY - this.lowestFoot(world);
        const lift = Number.isFinite(drop) ? drop : foot;
        if (lift) for (const m of world) m.elements[13] += lift;
    }

    /** The lowest vertex of its front (`end` 1) or rear (-1) half, about its legs' middle: where it is (y, z). */
    private lowestPart(world: Matrix4[], end: 1 | -1): {y: number; z: number} {
        const skin = this.skin!;
        const mid = this.rig.legs.reduce((sum, leg) => sum + leg.hip[2], 0) / Math.max(this.rig.legs.length, 1);
        world.forEach((m, i) => this.skinM[i].multiplyMatrices(m, this.inv[i]));
        let low = {y: Infinity, z: 0};
        const n = skin.positions.length / 3;
        for (let i = 0; i < n; i++) {
            let y = 0, z = 0;
            for (let k = 0; k < 4; k++) {
                const w = skin.weights[i * 4 + k];
                if (!w) continue;
                const e = this.skinM[skin.joints[i * 4 + k]].elements;
                const px = skin.positions[i * 3], py = skin.positions[i * 3 + 1], pz = skin.positions[i * 3 + 2];
                y += w * (e[1] * px + e[5] * py + e[9] * pz + e[13]);
                z += w * (e[2] * px + e[6] * py + e[10] * pz + e[14]);
            }
            if (end * this.fwd * (z - mid) < 0) continue;
            if (y < low.y) low = {y, z};
        }
        return low;
    }

    /**
     * feed_lie's carcass gate (`FEED_CARCASS`): the carcass a lying cylinder across in front of its chest on the ground;
     * `inside`, how many of its body's vertices (those not mostly on its head, neck or fore legs) are in it; `reach`, how
     * far its head is from the carcass's surface (body lengths). Null without a skin.
     */
    carcassCheck(world: Matrix4[]): {inside: number; body: number; reach: number} | null {
        const skin = this.skin;
        if (!skin) return null;
        const rig = this.rig;
        const length = rig.length > 1e-6 ? rig.length : 1;
        const r = FEED_CARCASS.radius * length;
        const half = FEED_CARCASS.halfWidth * length;
        const mid = (rig.legs.reduce((sum, leg) => sum + leg.hip[2], 0) / Math.max(rig.legs.length, 1));
        const cz = mid + this.fwd * FEED_CARCASS.ahead * length;
        const cy = this.groundY + r;
        // (Head, neck and fore legs may touch it: the bones under the neck and the fore legs' upper bones.)
        const free = new Set<number>();
        const mark = (b: number) => {
            if (b < 0 || free.has(b)) return;
            free.add(b);
            for (const c of rig.below[b] ?? []) mark(c);
        };
        mark(rig.neck >= 0 ? rig.neck : rig.head);
        for (const leg of rig.legs) if (leg.end === "fore") mark(leg.upper);
        world.forEach((m, i) => this.skinM[i].multiplyMatrices(m, this.inv[i]));
        let inside = 0, body = 0;
        const n = skin.positions.length / 3;
        for (let i = 0; i < n; i++) {
            let x = 0, y = 0, z = 0, top = 0, topBone = -1;
            for (let k = 0; k < 4; k++) {
                const w = skin.weights[i * 4 + k];
                if (!w) continue;
                const j = skin.joints[i * 4 + k];
                if (w > top) (top = w), (topBone = j);
                const e = this.skinM[j].elements;
                const px = skin.positions[i * 3], py = skin.positions[i * 3 + 1], pz = skin.positions[i * 3 + 2];
                x += w * (e[0] * px + e[4] * py + e[8] * pz + e[12]);
                y += w * (e[1] * px + e[5] * py + e[9] * pz + e[13]);
                z += w * (e[2] * px + e[6] * py + e[10] * pz + e[14]);
            }
            if (free.has(topBone)) continue;
            body++;
            if (Math.abs(x) <= half && Math.hypot(y - cy, z - cz) < r * 0.9) inside++;
        }
        const head = at(world[rig.head >= 0 ? rig.head : rig.neck], B);
        const reach = (Math.hypot(head.y - cy, head.z - cz) - r) / length;
        return {inside, body, reach};
    }

    /** The lowest point of its mesh as posed (its rest mesh skinned to `world`); +Infinity without a skin. */
    lowestVertex(world: Matrix4[]): number {
        const skin = this.skin;
        if (!skin) return Infinity;
        world.forEach((m, i) => this.skinM[i].multiplyMatrices(m, this.inv[i]));
        let low = Infinity;
        const n = skin.positions.length / 3;
        for (let i = 0; i < n; i++) {
            let y = 0;
            for (let k = 0; k < 4; k++) {
                const w = skin.weights[i * 4 + k];
                if (!w) continue;
                const e = this.skinM[skin.joints[i * 4 + k]].elements;
                y += w * (e[1] * skin.positions[i * 3] + e[5] * skin.positions[i * 3 + 1] + e[9] * skin.positions[i * 3 + 2] + e[13]);
            }
            if (y < low) low = y;
        }
        return low;
    }

    /** A paw on the ground lies as it does standing (its toe's rest angle), not up on its toe tips. */
    private flat(leg: LocoRig["legs"][number], a: LegAngles): LegAngles {
        const toe = this.rig.below[leg.foot]?.find((b) => this.rig.bones[b].parent === leg.foot);
        if (toe === undefined || leg.foot < 0) return a;
        const d = at(this.rig.bones[toe].restWorld, B).sub(at(this.rig.bones[leg.foot].restWorld, A));
        return {...a, foot: Math.atan2(this.fwd * d.z, -d.y) / DEG};
    }

    /** The ground under it at rest: its lowest foot's sole (mesh space y). */
    get groundY(): number {
        if (this.ground === null) this.ground = Math.min(...this.rig.legs.map((leg) => leg.contact[1]), this.lowestVertex(this.rig.bones.map((bone) => bone.restWorld.clone())));
        return this.ground;
    }
    private ground: number | null = null;

    /** Its lowest foot's sole as posed (each leg's rest contact carried by its foot bone). */
    lowestFoot(world: Matrix4[]): number {
        let low = Infinity;
        for (const leg of this.rig.legs) {
            const bone = leg.foot >= 0 ? leg.foot : leg.lower;
            if (bone < 0) continue;
            INV.copy(this.rig.bones[bone].restWorld).invert();
            B.set(...leg.contact).applyMatrix4(INV).applyMatrix4(world[bone]);
            low = Math.min(low, B.y);
        }
        return low;
    }

    /** Each bone `k` of the way back to its rest (0: as posed, 1: at rest): its place and its turn. */
    private towardRest(world: Matrix4[], k: number): void {
        this.rig.bones.forEach((bone, i) => {
            const m = world[i];
            m.decompose(B, Q, SCALE);
            bone.restWorld.decompose(NOW, Q2, TARGET);
            B.lerp(NOW, k);
            Q.slerp(Q2, k);
            m.compose(B, Q, SCALE);
        });
    }

    /** The pose as the bone texture's row (`skinRow`). */
    row(world: Matrix4[], out: Float32Array, offset = 0): Float32Array {
        skinRow(this.rig, world, out, offset);
        return out;
    }

    private hindFeet(): Vector3 {
        const feet = this.rig.legs.filter((leg) => leg.end === "hind");
        const p = new Vector3();
        for (const leg of feet) p.add(A.set(...leg.contact));
        return p.multiplyScalar(1 / Math.max(feet.length, 1));
    }

    private hips(): Vector3 {
        const i = this.rig.hips >= 0 ? this.rig.hips : 0;
        return at(this.rig.bones[i].restWorld, new Vector3());
    }

    /** Every bone turned about the body's cross axis through `pivot`: + lifts the front. */
    private pitchAll(world: Matrix4[], deg: number, pivot: Vector3): void {
        if (!deg) return;
        Q.setFromAxisAngle(AXIS.set(this.fwd, 0, 0), -deg * DEG);
        TURN.makeRotationFromQuaternion(Q);
        for (const m of world) {
            const p = at(m, B).sub(pivot).applyQuaternion(Q).add(pivot);
            ROT.extractRotation(m);
            SCALE.setFromMatrixScale(m);
            m.copy(TURN).multiply(ROT).scale(SCALE).setPosition(p);
        }
    }

    private tailBack(world: Matrix4[], deg: number): void {
        const tail = this.rig.tail.filter((b) => b >= 0);
        for (let k = 0; k + 1 < tail.length; k++) this.aim(world, tail[k], tail[k + 1], -deg);
    }

    private aimLeg(world: Matrix4[], leg: LocoRig["legs"][number], a: LegAngles): void {
        this.aim(world, leg.upper, leg.lower, a.upper);
        this.aim(world, leg.lower, leg.foot, a.lower);
        const toe = this.rig.below[leg.foot]?.find((b) => this.rig.bones[b].parent === leg.foot);
        if (toe !== undefined) this.aim(world, leg.foot, toe, a.foot);
    }

    /** Turn `bone` (with all it carries) so the line to `child` points `deg` from straight down in the body's long plane. */
    private aim(world: Matrix4[], bone: number, child: number, deg: number): void {
        if (bone < 0 || child < 0) return;
        at(world[bone], A);
        NOW.subVectors(at(world[child], B), A);
        if (NOW.lengthSq() < 1e-12) return;
        NOW.normalize();
        TARGET.set(0, -Math.cos(deg * DEG), this.fwd * Math.sin(deg * DEG));
        TARGET.x = NOW.x;
        TARGET.normalize();
        rotateSubtree(this.rig, world, bone, new Quaternion().setFromUnitVectors(NOW, TARGET), A.clone());
    }
}

const straight = (deg: number): LegAngles => ({upper: deg, lower: deg, foot: deg});
/** A fore paw struck out: the leg straight, the paw curled down (claws out). */
const paw = (deg: number): LegAngles => ({upper: deg, lower: deg, foot: deg - 60});
/** A leg folded under the body by `k` (0 standing, 1 deep crouch): the hind's hock back, the fore's elbow back. */
function folded(hind: boolean, k: number): LegAngles {
    const upper = hind ? 60 * k : -45 * k;
    const lower = hind ? -85 * k : 65 * k;
    return {upper, lower, foot: hind ? 20 * k : 0};
}

/** A hind leg's push up the trunk at its phase `u`: planted and driving back, then drawn up under the body. */
function push(u: number): LegAngles {
    const [reach, back] = CLAMBER_HIND;
    const p = ((u % 1) + 1) % 1;
    if (p < 0.5) {
        const upper = lerp(reach, back, ease(p / 0.5));
        return {upper, lower: upper - 15 * (1 - p / 0.5), foot: upper - 30};
    }
    const r = (p - 0.5) / 0.5;
    const upper = lerp(back, reach, ease(r));
    const bend = Math.sin(Math.PI * r);
    return {upper, lower: upper - 70 * bend, foot: upper - 70 * bend + 50 * bend};
}

/** A fore leg's reach up the trunk and hook: thrown up straight, the paw curled in to grip, then pulling down under the chest. */
function hook(u: number): LegAngles {
    const [reach, back] = CLAMBER_FORE;
    const p = ((u % 1) + 1) % 1;
    if (p < 0.55) {
        // Gripping and pulling the body up past it.
        const upper = lerp(reach, back, ease(p / 0.55));
        return {upper, lower: upper + 20, foot: upper - 50};
    }
    const r = (p - 0.55) / 0.45;
    const upper = lerp(back, reach, ease(r));
    const bend = Math.sin(Math.PI * r);
    return {upper, lower: upper + 60 * bend, foot: upper - 50 + 30 * bend};
}

/** The posed clips' metadata (played as any rig clip; `rise`: the leap's top in mesh units, carried in the clip). */
export type PosedBigCatClip =
    | {name: "feed_lie"; row: number; rows: number; frames: number; loop: true; seconds: number; ground_speed: 0; pass: true; posed: true}
    | {name: "clamber"; row: number; rows: number; frames: number; loop: true; seconds: number; ground_speed: number; stride: number; pass: true; posed: true; pitch: number}
    | {name: "leap_swipe"; row: number; rows: number; frames: number; loop: false; seconds: number; ground_speed: 0; pass: true; posed: true; rise: number; swipe: [number, number]};

/** feed_lie's gate: at most this share of its body's vertices in the carcass, and its head within this of it (body lengths) biting in. ESTIMATES. */
export const FEED_GATE = {inside: 0.005, reach: 0.12} as const;

/** Does feed_lie pass its gate on this rig (no frame with its body in the carcass, its head at it when it bites in)? True without a skin to check. */
export function feedLieFits(pose: BigCatPose, world: Matrix4[]): boolean {
    for (let k = 0; k < FEED_LIE_FRAMES; k++) {
        const check = pose.carcassCheck(pose.feedLie(k / FEED_LIE_FRAMES, world));
        if (!check) return true;
        if (check.inside > FEED_GATE.inside * check.body) return false;
        // (Biting in: the first frame of each tug.)
        if ((k === 0 || k === FEED_LIE_FRAMES / 2) && check.reach > FEED_GATE.reach) return false;
    }
    return true;
}

/**
 * A big cat's posed rows appended after its own, and their clips; null for a rig that can't take them. `want`: clamber
 * and leap_swipe (`climb`), feed_lie (`feed`), each only where its rig bakes none. `skin` (its rest mesh): no vertex
 * under the ground in a leap or a lie frame, none into the bark in a clamber frame, none of its body in the carcass.
 */
export function posedBigCatRows(slug: string, rig: LocoRig, data: Uint16Array, bones: number, toHalf: (value: number) => number, skin: BigCatSkin | null = null, want: {climb: boolean; feed: boolean} = {climb: true, feed: false}): {data: Uint16Array; clips: PosedBigCatClip[]} | null {
    if (!bigCatShaped(slug, rig)) return null;
    const pose = new BigCatPose(rig, skin);
    const per = bones * 12;
    const own = data.length / per;
    const world = rig.bones.map(() => new Matrix4());
    const feeds = want.feed && feedLieFits(pose, world);
    const climbRows = want.climb ? CLAMBER_FRAMES + 1 : 0;
    const leapRows = want.climb ? LEAP_FRAMES + 1 : 0;
    const feedRows = feeds ? FEED_LIE_FRAMES + 1 : 0;
    if (!climbRows && !feedRows) return null;
    const out = new Uint16Array(data.length + (climbRows + leapRows + feedRows) * per);
    out.set(data, 0);
    const row = new Float32Array(per);
    const put = (k: number) => {
        pose.row(world, row);
        const o = data.length + k * per;
        for (let i = 0; i < per; i++) out[o + i] = toHalf(row[i]);
    };
    for (let k = 0; k < climbRows; k++) {
        pose.clamber((k % CLAMBER_FRAMES) / CLAMBER_FRAMES, world);
        put(k);
    }
    for (let k = 0; k < leapRows; k++) {
        pose.leap(k / LEAP_FRAMES, world);
        put(climbRows + k);
    }
    for (let k = 0; k < feedRows; k++) {
        pose.feedLie((k % FEED_LIE_FRAMES) / FEED_LIE_FRAMES, world);
        put(climbRows + leapRows + k);
    }
    const length = rig.length > 1e-6 ? rig.length : 1;
    const h = rig.legHeight > 1e-6 ? rig.legHeight : rig.height * 0.6;
    const stride = CLAMBER_STRIDE_BL * length;
    return {
        data: out,
        clips: [
            ...(feeds ? [{name: "feed_lie" as const, row: own + climbRows + leapRows, rows: feedRows, frames: FEED_LIE_FRAMES, loop: true as const, seconds: FEED_LIE_SECONDS, ground_speed: 0 as const, pass: true as const, posed: true as const}] : []),
            ...(!climbRows ? [] : [{name: "clamber", row: own, rows: climbRows, frames: CLAMBER_FRAMES, loop: true, seconds: CLAMBER_SECONDS, ground_speed: stride / CLAMBER_SECONDS, stride, pass: true, posed: true, pitch: CLAMBER_PITCH_DEG},
            {name: "leap_swipe", row: own + climbRows, rows: leapRows, frames: LEAP_FRAMES, loop: false, seconds: LEAP_SECONDS, ground_speed: 0, pass: true, posed: true, rise: LEAP_RISE_H * h, swipe: [LEAP_AT.swipe0, LEAP_AT.swipe1]}] as PosedBigCatClip[])
        ]
    };
}
