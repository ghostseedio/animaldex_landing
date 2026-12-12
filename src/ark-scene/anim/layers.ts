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

import {Matrix4, Vector3} from "three";
import {animOn, anyAnimOn} from "@/ark-scene/anim/switches";
import {animSpecies, type AnimSpecies} from "@/ark-scene/anim/species";
import {animCues, hitsNow, unitOf, HIT_SECONDS, type HitCue} from "@/ark-scene/anim/cues";
import {attackerOf, pairPose, pairsOf, partnerOf} from "@/ark-scene/anim/contact";
import {locateAnimal, lookNow} from "@/ark-scene/anim/look";
import {soloForAct, soloPose, soloSeconds} from "@/ark-scene/anim/acts";
import {boneSets, jointNow, pivotMotion, pivotScale, transformBones} from "@/ark-scene/anim/rows";
import {newSpring, stepSpring, type Spring} from "@/ark-scene/locomotion/secondary";
import type {GaitState, LocoInput, LocoRig} from "@/ark-scene/locomotion/types";
import type {LocoAnimal} from "@/ark-scene/locomotion/layer";

/** What the scene tells the layer about the animal (`index.ts` → `rig-player.ts` rigLivePose). */
export type AnimFrame = {id: string; slug: string; lengthM: number; clips: ReadonlySet<string>};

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
};

const G = 9.81;
const pv = new Vector3();
const pv2 = new Vector3();
const mT = new Matrix4();

const ease = (k: number) => {
    const c = Math.min(Math.max(k, 0), 1);
    return c * c * (3 - 2 * c);
};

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
        held = {state: {pos: null, speed: newSpring(), accel: newSpring(), lastSpeed: 0, exertion: 0, breath: 0, pitch: newSpring(), dip: newSpring(), act: null, actSince: now, lastY: null, vy: newSpring()} satisfies AnimState, at: now};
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
            if (Math.abs(pose.rear) > 1e-4) {
                jointNow(rig, rows, offset, hips, pv2);
                transformBones(rows, offset, sets.noHind, pivotMotion(mT, pv2, 0, pose.rear, 0));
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
            if (Math.abs(pose.drop) > 1e-4 || Math.abs(pose.fwd) > 1e-4) transformBones(rows, offset, sets.body, mT.makeTranslation(0, -pose.drop * rig.legHeight, pose.fwd * lengthMesh));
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
                    hits.push({at: t, dx, dz, strength: cue.kind === "spar" ? 0.55 : 0.3});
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
            transformBones(rows, offset, sets.body, pivotMotion(mT, pv2, 0, pitchH, rollH, tx, 0, tz));
            if (sets.neckHead.length) {
                jointNow(rig, rows, offset, rig.neck >= 0 ? rig.neck : rig.head, pv2);
                transformBones(rows, offset, sets.neckHead, pivotMotion(mT, pv2, whip, -flinch, 0));
            }
        }
        // The engine's own dying act (`live-deaths.ts` "weaken"): it sags and its head sinks; its fall is the act's.
        if (input.actState === "weaken" && dying === null) {
            jointNow(rig, rows, offset, hips, pv2);
            transformBones(rows, offset, sets.body, mT.makeTranslation(0, -0.12 * rig.legHeight, 0));
            if (sets.neckHead.length) {
                jointNow(rig, rows, offset, rig.neck >= 0 ? rig.neck : rig.head, pv2);
                transformBones(rows, offset, sets.neckHead, pivotMotion(mT, pv2, 0, -0.35 + 0.04 * Math.sin(now * 9), 0));
            }
        }
    }

    // 6. Death (asked for): buckle, head down, the fall onto its side.
    if (dying !== null && death) {
        const d = deathRoll(dying);
        if (death.style !== "side") roll = 0;
        jointNow(rig, rows, offset, hips, pv2);
        transformBones(rows, offset, sets.body, mT.makeTranslation(0, -0.35 * rig.legHeight * d.drop, 0));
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
}

/** Tests: a species' parameters as the layer reads them. */
export const animSpeciesOf = (slug: string, plan: string, lengthM: number, clips: ReadonlySet<string> = new Set()): AnimSpecies => animSpecies(slug, plan, lengthM, clips);
