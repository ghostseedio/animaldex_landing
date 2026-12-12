/**
 * C34-ANIM: the body layers, played on an animal's finished frame (the locomotion layer's row, `locomotion/layer.ts`),
 * each behind its own switch (`switches.ts`):
 *
 *   breath   the chest (and a little the belly) swells at the species' resting rate; after effort it breathes faster
 *            and deeper, and recovers over half a minute; asleep, slower and deeper; dead, never
 *   settle   starts and stops: the body pitches back as it drives off and forward as it brakes, on a spring that
 *            overshoots once and settles (anticipation and follow-through from its own acceleration)
 *   lookat   the spine's share of an asked-for look (`look.ts`): the chest turns after the head
 *   contact  a pair's attitude (`contact.ts`): lean, rear, head down, rub, a roll for the pinned or carried one
 *   react    each blow's recoil (away from it, by the blow's strength over the body's mass) and the head's flinch;
 *            the dying body: it buckles, its head drops, it falls onto its side with a small bounce, and lies still
 *
 * Visual only: the root never moves; every motion here is about a joint of the frame as posed.
 */

import {Matrix4, Vector3, type BufferGeometry} from "three";
import {animOn, anyAnimOn} from "@/ark-scene/anim/switches";
import {animSpecies, type AnimSpecies} from "@/ark-scene/anim/species";
import {addEvent, addHit, addWound, animCues, hitsNow, setDeath, unitOf, HIT_SECONDS, type CatchCue, type HitCue, type Vec3} from "@/ark-scene/anim/cues";
import {animBlood, spotRest, type BloodLook} from "@/ark-scene/anim/blood";
import {attackerOf, pairPose, pairsOf, partnerOf} from "@/ark-scene/anim/contact";
import {locateAnimal, lookNow} from "@/ark-scene/anim/look";
import {soloForAct, soloPose, soloSeconds} from "@/ark-scene/anim/acts";
import {COLLIDE_KINDS, halfPush, headsDrawn, pushMotion, HEAD_R, MAX_PUSH, MAX_TURN, MUZZLE_DOWN, MUZZLE_FWD, MUZZLE_R, NECK_R, type HeadSphere} from "@/ark-scene/anim/collide";
import {boneSets, jointNow, pivotMotion, pivotScale, transformBones} from "@/ark-scene/anim/rows";
import {crouchFold} from "@/ark-scene/anim/fold";
import {sprintFlex} from "@/ark-scene/anim/sprint";
import {newSpring, stepSpring, type Spring} from "@/ark-scene/locomotion/secondary";
import type {GaitState, LocoInput, LocoRig} from "@/ark-scene/locomotion/types";
import type {LocoAnimal} from "@/ark-scene/locomotion/layer";

/**
 * What the scene tells the layer about the animal (`index.ts` → `rig-player.ts` rigLivePose): who it is, and from the
 * engine's act, its blood (a meal's subdue: `meal-acts.ts`), whether it is dead or lying, and its meal partner.
 */
export type AnimFrame = {
    id: string;
    slug: string;
    lengthM: number;
    clips: ReadonlySet<string>;
    blood?: {amount: number; bite?: string | null; fresh?: number} | null;
    dead?: boolean;
    lying?: boolean;
    meal?: {with: string; role: "hunter" | "quarry"} | null;
    /** The rig's rest geometry (`rig-player.ts` restGeometry): blood sits on the body's own surface. */
    surface?: BufferGeometry | null;
    /** The instance's head look as the shader turns it (`blood.ts` BloodLook; a frame behind), when blood is on. */
    look?: BloodLook | null;
};

/** The species each animal was last drawn as (for `pairSpacing`'s upright grapple). */
export const animSpeciesSeen = new Map<string, AnimSpecies>();

type AnimState = {
    pos: Vector3 | null;
    speed: Spring;
    accel: Spring;
    lastSpeed: number;
    exertion: number;
    breath: number;
    pitch: Spring;
    dip: Spring;
    /** The engine's act state and since when (for a move filled in), and its vertical speed (a stoop's descent). */
    act: string | null;
    actSince: number;
    lastY: number | null;
    vy: Spring;
    /** The engine's bite last mirrored as a wound, and how much blood it had then. */
    engineBite: string | null;
    engineAmount: number;
    /** C34-ANIM round 4: the gallop's spine flex (`sprint.ts`). */
    sprint?: Spring;
};

const G = 9.81;
const pv = new Vector3();
const pv2 = new Vector3();
const mT = new Matrix4();

const ease = (k: number) => {
    const c = Math.min(Math.max(k, 0), 1);
    return c * c * (3 - 2 * c);
};

const cHead = new Vector3();
const cMuzzle = new Vector3();
const cNeck = new Vector3();
const cMid = new Vector3();
const cPush = new Vector3();
const cShift = new Vector3();
const cTurn = new Matrix4();
const cInv = new Matrix4();
const cW = new Vector3();

/**
 * Publishes this animal's head (world metres, unpushed), then turns its neck and head out of its grapple partner's by
 * half the overlap (`collide.ts`). No-op outside a grapple or spar, or before the partner has drawn.
 */
function collideHeads(rig: LocoRig, rows: Float32Array, offset: number, input: LocoInput, frame: AnimFrame, sets: ReturnType<typeof boneSets>, lengthMesh: number, unit: number, now: number): void {
    const cues = pairsOf(animCues.pairs, frame.id, now).filter((c) => COLLIDE_KINDS.has(c.kind));
    if (!cues.length) return;
    const L = frame.lengthM;
    jointNow(rig, rows, offset, rig.head, cHead);
    jointNow(rig, rows, offset, rig.neck >= 0 ? rig.neck : rig.head, cNeck);
    // (The muzzle: a rest point in front of the head joint, carried by the head bone as drawn.)
    const r = rig.bones[rig.head].restWorld.elements;
    const mx = r[12], my = r[13] - rig.length * MUZZLE_DOWN, mz = r[14] + rig.length * MUZZLE_FWD;
    const o = offset + rig.head * 12;
    cMuzzle.set(rows[o] * mx + rows[o + 1] * my + rows[o + 2] * mz + rows[o + 3], rows[o + 4] * mx + rows[o + 5] * my + rows[o + 6] * mz + rows[o + 7], rows[o + 8] * mx + rows[o + 9] * my + rows[o + 10] * mz + rows[o + 11]);
    const inst = input.instance;
    const world = (p: Vector3, rm: number): HeadSphere => {
        cW.copy(p).applyMatrix4(inst);
        return {x: cW.x, y: cW.y, z: cW.z, r: rm};
    };
    cMid.addVectors(cNeck, cHead).multiplyScalar(0.5);
    headsDrawn.set(frame.id, {at: now, spheres: [world(cHead, HEAD_R * L), world(cMuzzle, MUZZLE_R * L), world(cMid, NECK_R * L)]});
    // The partners' heads in this body's mesh space.
    cInv.copy(inst).invert();
    const theirs: HeadSphere[] = [];
    for (const cue of cues) {
        const got = headsDrawn.get(partnerOf(cue, frame.id));
        if (!got || Math.abs(now - got.at) > 0.25) continue;
        for (const s of got.spheres) {
            cW.set(s.x, s.y, s.z).applyMatrix4(cInv);
            theirs.push({x: cW.x, y: cW.y, z: cW.z, r: s.r * unit});
        }
    }
    if (!theirs.length) return;
    const mine: HeadSphere[] = [
        {x: cHead.x, y: cHead.y, z: cHead.z, r: HEAD_R * L * unit},
        {x: cMuzzle.x, y: cMuzzle.y, z: cMuzzle.z, r: MUZZLE_R * L * unit}
    ];
    halfPush(mine, theirs, MAX_PUSH * lengthMesh, cPush);
    if (cPush.lengthSq() < 1e-12) return;
    pushMotion(cNeck, cMuzzle, cPush, MAX_TURN, cTurn, cShift);
    if (sets.neckHead.length) transformBones(rows, offset, sets.neckHead, cTurn);
    if (cShift.lengthSq() > 1e-12) transformBones(rows, offset, sets.body, mT.makeTranslation(cShift.x, cShift.y, cShift.z));
}

/** A blow's response over time: a damped swing that peaks in a tenth of a second and settles by about one. */
export function recoilCurve(t: number, hz: number): number {
    if (t < 0 || t > HIT_SECONDS) return 0;
    const f = Math.max(hz * 1.2, 1.2);
    return Math.exp(-3.4 * t) * Math.sin(2 * Math.PI * f * t) * 1.35;
}

/** The collapse's roll at `u` seconds after death (radians, 0..about 1.45): buckle, fall under gravity, a small bounce. */
export function deathRoll(u: number): {drop: number; roll: number; head: number} {
    const buckle = ease(u / 0.45);
    const k = Math.min(Math.max((u - 0.35) / 0.55, 0), 1);
    let roll = k * k * 1.45;
    if (u > 0.9) roll = 1.45 - 0.07 * Math.exp(-5 * (u - 0.9)) * Math.abs(Math.sin(9 * (u - 0.9)));
    return {drop: buckle, roll, head: buckle * 0.5 + ease((u - 0.9) / 0.6) * 0.35};
}

/** Breath shape over one cycle (0..1 → 0..1): a quicker in-breath, a longer out-breath, a short pause. */
export function breathShape(p: number): number {
    const x = p - Math.floor(p);
    if (x < 0.38) return ease(x / 0.38);
    if (x < 0.9) return 1 - ease((x - 0.38) / 0.52);
    return 0;
}

function stateOf(animal: LocoAnimal, now: number): AnimState {
    let held = animal.states.get("anim") as {state: unknown; at: number} | undefined;
    if (!held || now - held.at > 2 || now < held.at) {
        held = {state: {pos: null, speed: newSpring(), accel: newSpring(), lastSpeed: 0, exertion: 0, breath: 0, pitch: newSpring(), dip: newSpring(), act: null, actSince: now, lastY: null, vy: newSpring(), engineBite: null, engineAmount: 0} satisfies AnimState, at: now};
        animal.states.set("anim", held);
    }
    held.at = now;
    return held.state as AnimState;
}

/**
 * Plays the layers on one animal's row (`rows` at `offset`, the finished frame). `gait` is the locomotion layer's
 * state this frame (null on a clip). No-op unless a switch is on and the scene passed the animal's frame.
 */
export function animLayer(rig: LocoRig, rows: Float32Array, offset: number, input: LocoInput, animal: LocoAnimal, gait: GaitState | null): void {
    const frame = input.anim;
    if (!frame || !anyAnimOn()) return;
    const now = input.clock;
    const dt = Math.min(Math.max(input.dt, 0), 0.1);
    const sp = animSpecies(frame.slug, rig.plan, frame.lengthM, frame.clips);
    if (animSpeciesSeen.get(frame.id) !== sp) animSpeciesSeen.set(frame.id, sp);
    const st = stateOf(animal, now);
    const sets = boneSets(rig);
    const unit = 1 / Math.max(input.scale, 1e-6);
    const lengthMesh = frame.lengthM * unit;

    // Its own speed along its heading, from where the frame is drawn (works on clips and gaits alike).
    const e = input.instance.elements;
    pv.set(e[12], e[13], e[14]);
    let fwdSpeed = gait?.speed ?? 0;
    if (!gait && st.pos && dt > 1e-4) fwdSpeed = ((pv.x - st.pos.x) * Math.sin(input.yaw) + (pv.z - st.pos.z) * Math.cos(input.yaw)) / dt;
    const vyRaw = st.pos && dt > 1e-4 ? (pv.y - st.pos.y) / dt : 0;
    const vy = stepSpring(st.vy, Math.max(Math.min(vyRaw, 80), -80), dt, 3, 1);
    (st.pos ??= new Vector3()).copy(pv);
    if ((input.actState ?? null) !== st.act) {
        st.act = input.actState ?? null;
        st.actSince = now;
    }
    const speed = stepSpring(st.speed, Math.max(Math.min(fwdSpeed, 60), -20), dt, 4, 1);
    const rawAccel = dt > 1e-4 ? (speed - st.lastSpeed) / dt : 0;
    st.lastSpeed = speed;
    const accel = stepSpring(st.accel, Math.max(Math.min(rawAccel, 3 * G), -3 * G), dt, 6, 1);
    // Effort: body lengths a second past a brisk walk build it over a few seconds; it falls away over about 25.
    const bls = Math.abs(speed) / Math.max(frame.lengthM, 0.02);
    const effortWant = Math.min(Math.max((bls - 1.5) / 4, 0), 1);
    st.exertion += (effortWant - st.exertion) * Math.min(dt / (effortWant > st.exertion ? 3 : 25), 1);

    const death = animOn("react") ? animCues.deaths.get(frame.id) ?? null : null;
    const dying = death && now >= death.at ? now - death.at : null;
    const hips = rig.hips >= 0 ? rig.hips : 0;

    // 0. A gallop's spine (`sprint.ts`, `ark_anim_sprint`): arched with the feet gathered, stretched with them apart.
    if (animOn("sprint") && dying === null) sprintFlex(rig, rows, offset, sets, (st.sprint ??= newSpring()), bls, input.grounded, dt);

    // 1. Breath (not dead): the chest bone alone swells, the belly a little.
    if (animOn("breath") && dying === null && rig.chest >= 0) {
        const asleep = input.actState === "sleep";
        const rate = sp.breathHz * (1 + 1.8 * st.exertion) * (asleep ? 0.75 : 1);
        st.breath += rate * dt;
        const depth = sp.breathDepth * (1 + 1.5 * st.exertion) * (asleep ? 1.25 : 1);
        const b = breathShape(st.breath + unitOf(frame.id)) * depth;
        jointNow(rig, rows, offset, rig.chest, pv2);
        transformBones(rows, offset, [rig.chest], pivotScale(mT, pv2, 1 + b, 1 + 0.7 * b, 1 + 0.15 * b));
        if (hips !== rig.chest) {
            jointNow(rig, rows, offset, hips, pv2);
            transformBones(rows, offset, [hips], pivotScale(mT, pv2, 1 + 0.45 * b, 1 + 0.35 * b, 1));
        }
    }

    // 2. The spine's share of a look.
    const look = animOn("lookat") ? lookNow(frame.id, now) : null;
    if (look && (Math.abs(look.spineYaw) > 1e-4 || Math.abs(look.spinePitch) > 1e-4) && sets.chestUp.length) {
        jointNow(rig, rows, offset, rig.chest >= 0 ? rig.chest : hips, pv2);
        transformBones(rows, offset, sets.chestUp, pivotMotion(mT, pv2, look.spineYaw, look.spinePitch, 0));
    }

    // 3. A pair's attitude.
    let roll = 0;
    let rollSide: 1 | -1 = 1;
    if (animOn("contact")) {
        for (const cue of pairsOf(animCues.pairs, frame.id, now)) {
            const pose = pairPose(cue, frame.id, now, sp);
            // Its head to its partner, unless the narrator has its own look on it.
            const own = animCues.looks.get(frame.id);
            if (pose.look > 0.01 && (!own || own.since === -1)) animCues.looks.set(frame.id, {target: partnerOf(cue, frame.id), weight: pose.look, since: -1});
            else if (pose.look <= 0.01 && own?.since === -1) animCues.looks.delete(frame.id);
            if (Math.abs(pose.headDown) > 1e-4 || Math.abs(pose.headYaw) > 1e-4) {
                if (sets.neckHead.length) {
                    jointNow(rig, rows, offset, rig.neck >= 0 ? rig.neck : rig.head, pv2);
                    transformBones(rows, offset, sets.neckHead, pivotMotion(mT, pv2, pose.headYaw, -pose.headDown, 0));
                }
            }
            if (Math.abs(pose.lean) > 1e-4 && sets.chestUp.length) {
                jointNow(rig, rows, offset, rig.chest >= 0 ? rig.chest : hips, pv2);
                transformBones(rows, offset, sets.chestUp, pivotMotion(mT, pv2, 0, -pose.lean, 0));
            }
            // Upright: each fore limb raised about its shoulder before the stand (so up and out to the partner after it).
            if (pose.stand > 1e-3) {
                for (const [bones, shoulder, raise, side] of [[sets.foreL, sets.shoulderL, pose.armL, 1], [sets.foreR, sets.shoulderR, pose.armR, -1]] as const) {
                    if (shoulder < 0 || !bones.length || Math.abs(raise) < 1e-4) continue;
                    jointNow(rig, rows, offset, shoulder, pv2);
                    transformBones(rows, offset, bones, pivotMotion(mT, pv2, side * pose.armYaw, raise, side * 0.12 * pose.stand));
                }
            }
            if (Math.abs(pose.rear) > 1e-4) {
                jointNow(rig, rows, offset, hips, pv2);
                const hipsZ = pv2.z;
                transformBones(rows, offset, pose.stand > 1e-3 ? sets.upper : sets.noHind, pivotMotion(mT, pv2, 0, pose.rear, 0));
                // (Stood up, the body comes forward over its hind feet: its hips over the root, not a body's third behind it.)
                if (pose.stand > 1e-3) transformBones(rows, offset, sets.all, mT.makeTranslation(0, 0, -hipsZ * pose.stand));
            }
            if (Math.abs(pose.sway) > 1e-4) {
                pv2.set(0, rig.minY, 0);
                transformBones(rows, offset, sets.body, pivotMotion(mT, pv2, 0, 0, pose.sway));
            }
            if (Math.abs(pose.fwd) > 1e-4) transformBones(rows, offset, sets.body, mT.makeTranslation(0, 0, pose.fwd * lengthMesh));
            if (Math.abs(pose.roll) > Math.abs(roll)) {
                roll = Math.abs(pose.roll);
                rollSide = pose.roll >= 0 ? 1 : -1;
            }
        }
    }

    // 3b. A solo move (asked for, or filled in for the engine's act when the rig has no clip for it), or a stoop.
    if (animOn("acts") && dying === null) {
        const asked = animCues.acts.get(frame.id);
        const filled = soloForAct(input.actState, frame.clips);
        const horizontal = Math.max(Math.abs(speed), 0.05);
        const descent = Math.atan2(-vy, horizontal);
        const stooping = !input.grounded && descent > 0.5 && rig.wings.left.length > 0;
        let pose = null;
        if (asked && now >= asked.at && now <= asked.at + asked.seconds) pose = soloPose(asked.kind, now - asked.at, asked.seconds, sp, descent);
        else if (filled) pose = soloPose(filled, now - st.actSince, soloSeconds(filled, frame.lengthM), sp);
        else if (stooping) pose = soloPose("stoop", 1, 1e9, sp, descent);
        if (pose) {
            if (Math.abs(pose.headDown) > 1e-4 && sets.neckHead.length) {
                jointNow(rig, rows, offset, rig.neck >= 0 ? rig.neck : rig.head, pv2);
                transformBones(rows, offset, sets.neckHead, pivotMotion(mT, pv2, 0, -pose.headDown, 0));
            }
            if (Math.abs(pose.lean) > 1e-4 && sets.chestUp.length) {
                jointNow(rig, rows, offset, rig.chest >= 0 ? rig.chest : hips, pv2);
                transformBones(rows, offset, sets.chestUp, pivotMotion(mT, pv2, 0, -pose.lean, 0));
            }
            if (Math.abs(pose.rear) > 1e-4) {
                jointNow(rig, rows, offset, hips, pv2);
                transformBones(rows, offset, sets.noHind, pivotMotion(mT, pv2, 0, pose.rear, 0));
            }
            if (Math.abs(pose.drop) > 1e-4) crouchFold(rig, rows, offset, sets, pose.drop * rig.legHeight);
            if (Math.abs(pose.fwd) > 1e-4) transformBones(rows, offset, sets.body, mT.makeTranslation(0, 0, pose.fwd * lengthMesh));
            if (Math.abs(pose.pitch) > 1e-4) {
                jointNow(rig, rows, offset, hips, pv2);
                transformBones(rows, offset, sets.all, pivotMotion(mT, pv2, 0, pose.pitch, 0));
            }
        }
    }

    // 4. Settle: pitch and dip on its acceleration (grounded only).
    if (animOn("settle") && input.grounded && dying === null) {
        const pitchWant = Math.max(Math.min((accel / G) * 0.9, 0.14), -0.14);
        const dipWant = -Math.min(Math.abs(accel) / G, 1) * 0.025 * lengthMesh;
        const p = stepSpring(st.pitch, pitchWant, dt, sp.bodyHz, 0.38);
        const d = stepSpring(st.dip, dipWant, dt, sp.bodyHz * 1.3, 0.5);
        if (Math.abs(p) > 1e-4 || Math.abs(d) > 1e-5) {
            jointNow(rig, rows, offset, hips, pv2);
            transformBones(rows, offset, sets.body, pivotMotion(mT, pv2, 0, p, 0, 0, d, 0));
        }
    }

    // 5. Blows: its own hits and those its pairs land on it.
    if (animOn("react")) {
        const hits: HitCue[] = [...hitsNow(frame.id, now)];
        if (animOn("contact")) {
            for (const cue of pairsOf(animCues.pairs, frame.id, now)) {
                cue.contacts.forEach((t, k) => {
                    if (t > now || now - t > HIT_SECONDS || attackerOf(cue, k) === frame.id) return;
                    const from = locateAnimal(attackerOf(cue, k));
                    let dx = -Math.sin(input.yaw), dz = -Math.cos(input.yaw);
                    if (from) {
                        const l = Math.hypot(pv.x - from.x, pv.z - from.z) || 1;
                        dx = (pv.x - from.x) / l;
                        dz = (pv.z - from.z) / l;
                    }
                    hits.push({at: t, dx, dz, strength: cue.kind === "spar" ? 0.55 : sp.upright && cue.kind === "grapple" ? 0.45 : 0.3});
                });
            }
        }
        let rollH = 0, pitchH = 0, tx = 0, tz = 0, flinch = 0, whip = 0;
        const cy = Math.cos(input.yaw), sy = Math.sin(input.yaw);
        for (const h of hits) {
            const lx = h.dx * cy - h.dz * sy;
            const lz = h.dx * sy + h.dz * cy;
            const r = recoilCurve(now - h.at, sp.bodyHz) * h.strength;
            const rf = recoilCurve(now - h.at - 0.04, sp.bodyHz * 1.6) * h.strength;
            rollH += r * lx * 0.45 * (sp.recoil / 0.12);
            pitchH += -r * lz * 0.3 * (sp.recoil / 0.12);
            tx += r * lx * sp.recoil * 1.4 * lengthMesh;
            tz += r * lz * sp.recoil * 1.4 * lengthMesh;
            flinch += Math.abs(rf) * 0.45;
            whip += -rf * lx * 0.5;
        }
        if (hits.length) {
            jointNow(rig, rows, offset, hips, pv2);
            // (A quadruped is knocked whole, legs and all: the body knocked about its hips with the legs left standing tore
            // the skin at the withers and hips on a hard blow, and its feet planted by IK swung the thighs through the
            // rump (round 4). A knocked animal's feet slide.)
            transformBones(rows, offset, rig.plan === "quadruped" ? sets.all : sets.body, pivotMotion(mT, pv2, 0, pitchH, rollH, tx, 0, tz));
            if (sets.neckHead.length) {
                jointNow(rig, rows, offset, rig.neck >= 0 ? rig.neck : rig.head, pv2);
                transformBones(rows, offset, sets.neckHead, pivotMotion(mT, pv2, whip, -flinch, 0));
            }
        }
        // The engine's own dying act (`live-deaths.ts` "weaken"): it sags and its head sinks; its fall is the act's.
        if (input.actState === "weaken" && dying === null) {
            crouchFold(rig, rows, offset, sets, 0.12 * rig.legHeight);
            if (sets.neckHead.length) {
                jointNow(rig, rows, offset, rig.neck >= 0 ? rig.neck : rig.head, pv2);
                transformBones(rows, offset, sets.neckHead, pivotMotion(mT, pv2, 0, -0.35 + 0.04 * Math.sin(now * 9), 0));
            }
        }
    }

    // 5b. Heads kept apart in a grapple or spar (`collide.ts`, with `ark_anim_collide`).
    if (animOn("collide") && animOn("contact") && dying === null && rig.head >= 0) collideHeads(rig, rows, offset, input, frame, sets, lengthMesh, unit, now);

    // 6. Death (asked for): buckle, head down, the fall onto its side.
    if (dying !== null && death) {
        const d = deathRoll(dying);
        if (death.style !== "side") roll = 0;
        // (The body goes down with its legs folded under it (`fold.ts`); down on its side the legs fold further as it goes
        // over: the forelegs back, the hind legs forward, each knee bent. Stiff legs sticking straight out went through the
        // hunter's head at the throat hold (owner QC, round 3); a body moved down past still legs tore the skin at the
        // shoulder (round 4).)
        const fold = death.style === "side" ? Math.min(d.roll / 1.45, 1) : 0;
        crouchFold(rig, rows, offset, sets, 0.35 * rig.legHeight * d.drop, fold);
        if (sets.neckHead.length) {
            jointNow(rig, rows, offset, rig.neck >= 0 ? rig.neck : rig.head, pv2);
            transformBones(rows, offset, sets.neckHead, pivotMotion(mT, pv2, 0, -d.head, 0));
        }
        if (death.style === "side") {
            roll = d.roll;
            rollSide = death.side;
        } else if (death.style === "front") {
            pv2.set(0, rig.minY, rig.length * 0.35);
            transformBones(rows, offset, sets.all, pivotMotion(mT, pv2, 0, -0.35 * ease((dying - 0.3) / 0.5), 0, 0, -0.25 * rig.legHeight * d.drop, 0));
        }
    }

    // 7. A roll onto its side (a death, the pinned, the carried): about the ground under that side.
    if (roll > 1e-4) {
        pv2.set(rollSide * rig.width * 0.45, rig.minY, 0);
        transformBones(rows, offset, sets.all, pivotMotion(mT, pv2, 0, 0, rollSide * roll, 0, 0, 0));
    }

    // 8. A catch by contact: its jaw or a fore paw, as drawn this frame, reaching the prey's body.
    if (animOn("contact") && animCues.catches.length) {
        for (const c of animCues.catches) if (c.predator === frame.id && !c.done) catchCheck(c, rig, rows, offset, input, frame, now);
    }

    // 9. Blood (`blood.ts`): the engine's meal mirrored, wounds onto the coat, the hunter's muzzle, a trail, a pool.
    if (animOn("blood")) bloodFrame(rig, rows, offset, input, frame, st, speed, dying !== null, now, dt);
}

const wj = new Vector3();
const wm = new Matrix4();

/** A point at rest (mesh) carried by `bone`, as drawn now in the world. */
function drawnPoint(rows: Float32Array, offset: number, bone: number, rest: Vector3, instance: Matrix4, out: Vector3): Vector3 {
    const o = offset + bone * 12;
    wm.set(rows[o], rows[o + 1], rows[o + 2], rows[o + 3], rows[o + 4], rows[o + 5], rows[o + 6], rows[o + 7], rows[o + 8], rows[o + 9], rows[o + 10], rows[o + 11], 0, 0, 0, 1);
    return out.copy(rest).applyMatrix4(wm).applyMatrix4(instance);
}

/** The distance from a world point to an animal's body (a capsule along its heading: about its trunk), metres. */
export function bodyDistance(p: Vec3, at: {x: number; y: number; z: number; length: number; yaw: number; height?: number}): {d: number; nearest: Vec3} {
    const half = at.length * 0.36;
    const radius = Math.min(at.length * 0.16, (at.height ?? at.length * 0.6) * 0.3);
    const ux = Math.sin(at.yaw), uz = Math.cos(at.yaw);
    const t = Math.max(Math.min((p.x - at.x) * ux + (p.z - at.z) * uz, half), -half);
    const cx = at.x + ux * t, cy = at.y, cz = at.z + uz * t;
    const dx = p.x - cx, dy = p.y - cy, dz = p.z - cz;
    const raw = Math.hypot(dx, dy, dz);
    const l = raw || 1;
    return {d: Math.max(raw - radius, 0), nearest: {x: cx + (dx / l) * radius, y: cy + (dy / l) * radius, z: cz + (dz / l) * radius}};
}

function catchCheck(c: CatchCue, rig: LocoRig, rows: Float32Array, offset: number, input: LocoInput, frame: AnimFrame, now: number): void {
    const prey = locateAnimal(c.prey);
    if (!prey) return;
    const reach = c.radius ?? Math.max(0.05, frame.lengthM * 0.05);
    const tips: Array<{p: Vector3; by: "jaw" | "paw"}> = [];
    const rest = new Vector3();
    if (rig.head >= 0) {
        const bone = spotRest(rig, "muzzle", 1, rest);
        tips.push({p: drawnPoint(rows, offset, bone, rest, input.instance, new Vector3()), by: "jaw"});
    }
    for (const leg of rig.legs) {
        if (leg.end !== "fore" || leg.foot < 0) continue;
        rest.set(leg.contact[0], leg.contact[1] + rig.length * 0.02, leg.contact[2]);
        tips.push({p: drawnPoint(rows, offset, leg.foot, rest, input.instance, new Vector3()), by: "paw"});
    }
    let best: {d: number; nearest: Vec3; by: "jaw" | "paw"} | null = null;
    for (const t of tips) {
        const r = bodyDistance(t.p, prey);
        if (!best || r.d < best.d) best = {...r, by: t.by};
    }
    if (!best || best.d > reach) return;
    // Contact: the catch is now.
    const e = input.instance.elements;
    const l = Math.hypot(prey.x - e[12], prey.z - e[14]) || 1;
    const dx = (prey.x - e[12]) / l, dz = (prey.z - e[14]) / l;
    c.done = {at: now, point: best.nearest, by: best.by};
    addHit(c.prey, {at: now, dx, dz, strength: 0.95});
    addWound(c.prey, {point: best.nearest, spot: null, amount: 1, spray: true, dx, dz, at: now});
    animCues.muzzles.set(c.predator, {amount: best.by === "jaw" ? 1 : 0.45, paws: best.by === "paw" ? 1 : 0.35});
    addEvent({t: now, kind: "catch", a: c.predator, b: c.prey, strength: 1, point: best.nearest});
    addEvent({t: now, kind: "blow", a: c.predator, b: c.prey, strength: 0.95, point: best.nearest});
    if (c.die) {
        // (Which side it falls to: away from the hunter.)
        const side: 1 | -1 = dx * Math.cos(prey.yaw) - dz * Math.sin(prey.yaw) >= 0 ? 1 : -1;
        setDeath(c.prey, {at: now + 0.25, style: c.style, side});
        addEvent({t: now + 0.25, kind: "death", a: c.prey, b: c.predator, strength: 1, point: null});
    }
}

function bloodFrame(rig: LocoRig, rows: Float32Array, offset: number, input: LocoInput, frame: AnimFrame, st: AnimState, speed: number, dying: boolean, now: number, dt: number): void {
    // The engine's meal: a subdued quarry's bite as a wound (sprayed when fresh), deeper as its blood grows.
    const eb = frame.blood;
    if (eb && eb.amount > 0.05) {
        const bite = eb.bite === "rump" ? "rump" : "neck";
        if (st.engineBite !== bite || eb.amount - st.engineAmount > 0.3) {
            const fresh = st.engineBite !== bite;
            addWound(frame.id, {point: null, spot: bite, amount: Math.min(eb.amount, 1), spray: fresh && (eb.fresh ?? 1) > 0.5, dx: -Math.sin(input.yaw), dz: -Math.cos(input.yaw), at: now});
            st.engineBite = bite;
            st.engineAmount = eb.amount;
        }
    }
    // A hunter at its meal: its muzzle (and fore paws) bloodied once its quarry bleeds.
    if (frame.meal?.role === "hunter" && animBlood.woundOf(frame.meal.with) > 0.05) {
        const m = animCues.muzzles.get(frame.id) ?? {amount: 0, paws: 0};
        animCues.muzzles.set(frame.id, {amount: Math.min(m.amount + dt * 0.4, 1), paws: Math.min(m.paws + dt * 0.2, 0.6)});
    }
    const wounds = animCues.wounds.get(frame.id);
    if (wounds) animCues.wounds.delete(frame.id);
    // (A body down on its side shows its other side: a wound asked for at a spot goes there, where it can be seen.)
    const death = animCues.deaths.get(frame.id);
    const upSide: 1 | -1 | 0 = death && death.style === "side" ? (death.side === 1 ? -1 : 1) : 0;
    const sprays = animBlood.body(frame.id, rig, rows, offset, input.instance, input.scale, wounds, animCues.muzzles.get(frame.id), now, frame.surface ?? null, upSide, frame.look ?? null);
    const e = input.instance.elements;
    const floorAt = (x: number, z: number) => {
        try {
            return input.ground(x, z).height;
        } catch {
            return e[13];
        }
    };
    for (const s of sprays) {
        animBlood.spray(s, s.dx, s.dz, frame.lengthM, floorAt(s.x, s.z), now, unitOf(`${frame.id}:${now.toFixed(3)}`) * 1e6);
        addEvent({t: now, kind: "spray", a: frame.id, b: null, strength: 1, point: {x: s.x, y: s.y, z: s.z}});
    }
    const x = e[12], z = e[14];
    animBlood.ground(frame.id, {x, y: e[13], z}, floorAt(x, z), frame.lengthM, Math.abs(speed) > 0.5, dying || Boolean(frame.dead), now);
}

/** Tests: a species' parameters as the layer reads them. */
export const animSpeciesOf = (slug: string, plan: string, lengthM: number, clips: ReadonlySet<string> = new Set()): AnimSpecies => animSpecies(slug, plan, lengthM, clips);
