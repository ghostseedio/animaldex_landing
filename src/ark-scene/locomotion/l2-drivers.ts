/**
 * Lane L2's drivers for the locomotion layer (L1's `layer.ts`; motion pass decision 32): rigged animals near the
 * camera, posed on the CPU each frame.
 *
 * - `flightDriver` (birds, bats, flying insects in the air): on the flap clip the hand and forearm flex on the
 *   upstroke (the published flap has none: its span is the same both ways); a rig with no flap of its own (71 flying
 *   insects hold an open glide) gets its wings beaten about the body's long axis, a butterfly's slow flutter or an
 *   insect's whir; in a bank the head stays level with the horizon (birds steady their heads); the tail fans and
 *   dips in a flare.
 * - `chainDriver` (legless and whale chain rigs: slither, swim): the chain bent to the swimming mode's or the legless
 *   mode's wave (`swim.ts`, `legless.ts`), by the distance moved: no slip on land, the tail beat following speed in
 *   the water; a sidewinder's lifting wave; a snake's head held along its way.
 *
 * Both start from the baked frame or the rest pose and change the mesh-space bone transforms in place (L1's
 * `rotateSubtree` keeps children with their parents). Their state is per viewer and visual only.
 */

import {Matrix4, Quaternion, Vector3} from "three";
import {rotateSubtree, translateSubtree} from "@/ark-scene/locomotion/skeleton";
import type {GaitState, LocoDriver, LocoInput, LocoRig} from "@/ark-scene/locomotion/types";
import {flightSpecOf, legTuck, strokeToClipPhase, upstrokeFold, type AirStage, type FlightSpec} from "@/ark-scene/locomotion/flight";
import {headWeave, leglessCycles, leglessMode, leglessPoint, leglessShape, newLeglessMemory, newSnakeTrail, pushSnakeTrail, rectilinearShift, seedSnakeTrail, trailAt, type LeglessMemory, type SnakeTrail} from "@/ark-scene/locomotion/legless";
import {locoStyle} from "@/ark-scene/locomotion/styles";
import {newSwimMemory, SWIM, swimCycles, swimEnvelope, swimGain, tailBeatHz, type SwimMemory} from "@/ark-scene/locomotion/swim";

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);
const frac = (v: number) => v - Math.floor(v);

const vA = new Vector3();
const vB = new Vector3();
const vC = new Vector3();
const vD = new Vector3();
const vAxis = new Vector3();
const qTmp = new Quaternion();
const mTmp = new Matrix4();
const FORWARD = new Vector3(0, 0, 1);

/** Where the instance moved since last frame (world metres), tracked in a driver's state. */
type Track = {x: number; y: number; z: number; has: boolean; speed: number; yaw: number; turn: number};
const newTrack = (): Track => ({x: 0, y: 0, z: 0, has: false, speed: 0, yaw: 0, turn: 0});
function stepTrack(track: Track, input: LocoInput): number {
    const e = input.instance.elements;
    const x = e[12], y = e[13], z = e[14];
    let moved = 0;
    if (track.has) {
        moved = Math.hypot(x - track.x, y - track.y, z - track.z);
        if (moved > 5) moved = 0;
        const dt = Math.max(input.dt, 1e-4);
        track.speed += (moved / dt - track.speed) * Math.min(input.dt * 4, 1);
        let dyaw = input.yaw - track.yaw;
        while (dyaw > Math.PI) dyaw -= Math.PI * 2;
        while (dyaw < -Math.PI) dyaw += Math.PI * 2;
        track.turn += (dyaw / dt - track.turn) * Math.min(input.dt * 4, 1);
    }
    track.x = x;
    track.y = y;
    track.z = z;
    track.yaw = input.yaw;
    track.has = true;
    return moved;
}

const pos = (m: Matrix4, out: Vector3) => out.setFromMatrixPosition(m);

// MARK: Flight

/**
 * Species whose rig has no flap of its own (`flight_fallback_open`: it holds an open glide), noted by the scene's
 * flight frame (`l2-scene.ts` l2FlightFrame) when it flies: the driver beats their wings itself.
 */
export const OPEN_WING_RIGS = new Set<string>();

export const FLIGHT_DRIVER_CLIPS: ReadonlySet<string> = new Set(["flap", "glide", "soar", "bank_l", "bank_r", "hover", "takeoff", "land", "plunge"]);

type FlightState = {spec: FlightSpec | null; length: number; track: Track; stroke: number};

/** The hand's and the forearm's flex at full fold (radians). */
export const WRIST_FOLD = 1.2;
export const ELBOW_FOLD = 0.45;
/** A synthesized beat's stroke (radians each way about the long axis): a butterfly's, a whirring insect's. */
export const FLUTTER_STROKE = 0.75;
export const WHIR_STROKE = 0.45;

/**
 * Flex one wing (shoulder, forearm, hand) back in its own plane by `fold` (0-1): the hand about the wrist, the
 * forearm about the elbow, each swinging its tip toward the tail.
 */
export function foldWing(rig: LocoRig, world: Matrix4[], wing: readonly number[], fold: number): void {
    if (wing.length < 3 || fold <= 1e-4) return;
    const [shoulder, forearm, hand] = wing;
    for (const [bone, from, angle] of [[forearm, shoulder, ELBOW_FOLD], [hand, forearm, WRIST_FOLD]] as const) {
        const pivot = pos(world[bone], vA);
        const span = vB.subVectors(pivot, pos(world[from], vC));
        // A bone pivot on top of its parent's (cards hinged at one point): use the wing's reach from the shoulder.
        if (span.lengthSq() < 1e-10) span.subVectors(pivot, pos(world[shoulder], vC));
        if (span.lengthSq() < 1e-10) continue;
        vAxis.crossVectors(FORWARD, span.normalize());
        if (vAxis.lengthSq() < 1e-8) continue;
        qTmp.setFromAxisAngle(vAxis.normalize(), angle * fold);
        rotateSubtree(rig, world, bone, qTmp, pivot);
    }
}

/**
 * How far the legs swing back under the tail in level flight (radians at the hip), on top of the clip's own tuck. (MA1:
 * 0.6 left a coot's legs hanging down behind it in the flap; trailed along the body, as rails, waterfowl and herons fly.)
 */
export const LEG_TUCK = 1.1;
const LATERAL = new Vector3(1, 0, 0);

/**
 * Legs drawn back under the tail in level flight (birds trail their feet; the clips' tuck leaves a duck's feet hanging
 * under its belly): each leg swung back about its hip.
 */
export function tuckLegs(rig: LocoRig, world: Matrix4[], amount: number): void {
    if (amount <= 1e-4) return;
    qTmp.setFromAxisAngle(LATERAL, LEG_TUCK * amount);
    for (const leg of rig.legs) rotateSubtree(rig, world, leg.upper, qTmp, pos(world[leg.upper], vA));
}

/** Beat one wing about the body's long axis at its shoulder (+ up), for a rig with no flap of its own. */
export function beatWing(rig: LocoRig, world: Matrix4[], wing: readonly number[], side: 1 | -1, angle: number): void {
    if (!wing.length || Math.abs(angle) < 1e-5) return;
    qTmp.setFromAxisAngle(FORWARD, side * angle);
    rotateSubtree(rig, world, wing[0], qTmp, pos(world[wing[0]], vA));
}

export const flightDriver: LocoDriver = {
    name: "l2-flight",
    takes(rig, input) {
        return (globalThis as {__arkL2Motion?: boolean}).__arkL2Motion !== false && !input.grounded && rig.wings.left.length >= 1 && rig.wings.right.length >= 1 && FLIGHT_DRIVER_CLIPS.has(input.clipNow);
    },
    init(): FlightState {
        return {spec: null, length: 0, track: newTrack(), stroke: 0};
    },
    pose(rig, input, world, raw): GaitState | null {
        const state = raw as FlightState;
        stepTrack(state.track, input);
        const length = rig.length * input.scale;
        if (!state.spec || Math.abs(state.length - length) > 1e-4) {
            state.spec = flightSpecOf(locoStyle(rig.slug, rig.plan).flight, length);
            state.length = length;
        }
        const spec = state.spec;
        if (!spec) return null;
        const clip = input.clipNow;
        let beat = 0;
        let mode = clip;
        if (clip === "flap") {
            // The clip's phase is the stroke (0 top, 0.5 bottom): the upstroke is its second half.
            const q = frac(input.clipPhase);
            beat = q;
            // (A v7 flap, MA2's v3 birds, bakes its own upstroke fold: not a second one. v2 files and bats as before.)
            if (!input.clipBake) {
                const fold = q < 0.5 ? 0 : upstrokeFold(0.5 + (q - 0.5), 0.5);
                const gain = spec.fold;
                foldWing(rig, world, rig.wings.left, fold * gain);
                foldWing(rig, world, rig.wings.right, fold * gain);
            }
        } else if ((clip === "glide" || clip === "bank_l" || clip === "bank_r" || clip === "soar") && spec.kind === "insect" && OPEN_WING_RIGS.has(rig.slug)) {
            // An insect holding open wings (no flap of its own): its wings beat on the shared clock (the same beat the
            // scene's heave uses: `flightRigFrame` for an open-winged flyer), a butterfly's slow flutter, the rest a whir.
            beat = frac(input.clock * spec.hz + input.seed * 7);
            const amp = (spec.style === "flutter" ? FLUTTER_STROKE : WHIR_STROKE) * spec.stroke;
            const q = strokeToClipPhase(beat, spec.downstroke);
            const angle = amp * Math.cos(2 * Math.PI * q);
            beatWing(rig, world, rig.wings.left, 1, angle);
            beatWing(rig, world, rig.wings.right, -1, angle);
            mode = spec.style === "flutter" ? "flutter" : "whir";
        }
        // Feet back under the tail in the air (not in a dive: they stay in). MA1: up through the take-off once the push-off
        // is done and down through the landing's first half to reach for the ground (`legTuck`); hanging on a run across
        // the water or a ski onto it (the feet patter and plane).
        // (A v7 clip tucks its own: only what it leaves, none through its take-off and landing: `legTuck`.)
        if (spec.kind !== "insect") tuckLegs(rig, world, legTuck(clip, input.clipPhase, (input.airStage ?? null) as AirStage | null, input.clipBake ?? null));
        // The head level with the horizon in a bank (birds and bats), up to 70% of the roll.
        if (spec.kind !== "insect") {
            const steady = rig.neck >= 0 ? rig.neck : rig.head;
            if (steady >= 0) {
                // World up in mesh space (the instance's rotation undone).
                mTmp.copy(input.instance).invert();
                const up = vD.set(0, 1, 0).transformDirection(mTmp);
                const roll = Math.atan2(-up.x, up.y);
                if (Math.abs(roll) > 0.02) {
                    qTmp.setFromAxisAngle(FORWARD, 0.7 * clamp(roll, -1.2, 1.2));
                    rotateSubtree(rig, world, steady, qTmp, pos(world[steady], vA));
                }
            }
        }
        return {gait: mode, phase: beat, cadence: spec.hz, stride: spec.hz > 0 ? state.track.speed / spec.hz : 0, duty: spec.downstroke, speed: state.track.speed, accel: 0, turn: state.track.turn, froude: 0, feet: []};
    }
};

// MARK: Chains

export const CHAIN_DRIVER_CLIPS: ReadonlySet<string> = new Set(["slither", "swim"]);

type ChainState = {
    track: Track;
    swim: SwimMemory | null;
    legless: LeglessMemory | null;
    rest: Vector3[];
    targets: Vector3[];
    front: number;
    run: number;
    /** PETS-RIG stage 9: the head's way on the ground (world), metres it has come, the clock when last laid on it. */
    trail: SnakeTrail | null;
    travelled: number;
    trailClock: number;
    /** The head's own point (world): it chases the drawn head no faster than the body travels, so a turn on the spot is no swing. */
    leadX: number;
    leadZ: number;
    /** The way it travels (world unit vector, from where its middle went: not the drawn heading, which looks about). */
    wayX: number;
    wayZ: number;
    lastX: number;
    lastZ: number;
    weave: number;
    /** The head's own heading on the ground (world unit vector): it turns toward the way no tighter than 0.15 L. */
    hdX: number;
    hdZ: number;
    /** How far it is wound into its resting coil (0-1, eased in over 2 s, out over 1.5 s), and the coil's targets. */
    coilW: number;
    coil: Vector3[];
    /** PETS-RIG stage 10: seconds it has stood still (idle), and whether the coil it lies in now is an awake one (neck up). */
    still: number;
    /** PETS-RIG stage 11: where (world x, z) the stillness was first counted from (NaN: not counting). */
    stillX: number;
    stillZ: number;
    coilAwake: boolean;
    /** PETS-RIG stage 11: the snout (the head bone's tail, `rig_ark.py`) and the world's up at rest, in the head bone's frame; the snout as posed. */
    snoutLocal: Vector3 | null;
    upLocal: Vector3 | null;
    snout: Float32Array | null;
    /** The chain as posed (mesh x, z per point), handed back with the gait (`GaitState.chain`). */
    posed: Float32Array | null;
    /** Each chain point's rest distance from the front along the chain (mesh units), and the chain's mean x. */
    arc: number[];
    cx: number;
    /** Scratch (no allocation while posing). */
    xs: number[];
    zs: number[];
};

/**
 * Bend a chain to targets (mesh space, one per chain bone): from the front, each segment turned to point at its
 * next target, everything behind riding along (lengths kept).
 */
export function bendChain(rig: LocoRig, world: Matrix4[], chain: readonly number[], targets: readonly Vector3[]): void {
    if (chain.length < 2) return;
    // The front of the chain to its own target first.
    const first = pos(world[chain[0]], vA);
    translateSubtree(rig, world, chain[0], targets[0].x - first.x, targets[0].y - first.y, targets[0].z - first.z);
    for (let k = 0; k < chain.length - 1; k++) {
        const here = pos(world[chain[k]], vA);
        const now = vB.subVectors(pos(world[chain[k + 1]], vC), here);
        const want = vD.subVectors(targets[k + 1], here);
        if (now.lengthSq() < 1e-12 || want.lengthSq() < 1e-12) continue;
        qTmp.setFromUnitVectors(now.normalize(), want.normalize());
        rotateSubtree(rig, world, chain[k], qTmp, here);
    }
}

/**
 * Bend a chain onto targets exactly (mesh space): as `bendChain`, then each next point moved onto its target, so a
 * part can stretch or squeeze (the rectilinear wave) and a chord shorter than its bone lies where it should.
 */
export function placeChain(rig: LocoRig, world: Matrix4[], chain: readonly number[], targets: readonly Vector3[]): void {
    if (chain.length < 2) return;
    const first = pos(world[chain[0]], vA);
    translateSubtree(rig, world, chain[0], targets[0].x - first.x, targets[0].y - first.y, targets[0].z - first.z);
    for (let k = 0; k < chain.length - 1; k++) {
        const here = pos(world[chain[k]], vA);
        const now = vB.subVectors(pos(world[chain[k + 1]], vC), here);
        const want = vD.subVectors(targets[k + 1], here);
        if (now.lengthSq() > 1e-12 && want.lengthSq() > 1e-12) {
            qTmp.setFromUnitVectors(now.normalize(), want.normalize());
            rotateSubtree(rig, world, chain[k], qTmp, here);
        }
        const next = pos(world[chain[k + 1]], vC);
        translateSubtree(rig, world, chain[k + 1], targets[k + 1].x - next.x, targets[k + 1].y - next.y, targets[k + 1].z - next.z);
    }
    // The last bone (the tail's tip, no target of its own) on along the line of the last two, not left pointing wherever
    // the turns before it left it (a tail tip in the air).
    const n = chain.length;
    const last = chain[n - 1];
    const restDir = vB.subVectors(pos(rig.bones[last].restWorld, vA), pos(rig.bones[chain[n - 2]].restWorld, vC));
    if (restDir.lengthSq() > 1e-12) {
        // Its rotation from rest now, applied to its rest direction.
        qTmp.setFromRotationMatrix(mTmp.extractRotation(world[last]));
        qRest.setFromRotationMatrix(mTmp.extractRotation(rig.bones[last].restWorld)).invert();
        const now = restDir.normalize().applyQuaternion(qRest).applyQuaternion(qTmp);
        const want = vD.subVectors(targets[n - 1], targets[n - 2]);
        if (want.lengthSq() > 1e-12) {
            qTmp.setFromUnitVectors(now.normalize(), want.normalize());
            rotateSubtree(rig, world, last, qTmp, pos(world[last], vA));
        }
    }
}
const qRest = new Quaternion();

const trailPt = {x: 0, z: 0};
const mInv = new Matrix4();

/**
 * PETS-RIG stage 9 (the owner, 2026-12-01: "improve blender animations for snakes"): a snake on the ground laid on its
 * head's own trail. The head (the chain's front, on the body's axis) goes where the scene puts it, weaving to its side
 * by `headWeave` (lateral undulation: 0.1 L at a 0.4 L wavelength, Hu et al. 2009; none creeping rectilinearly); each
 * chain point lies where the head was its rest distance along the chain ago (shifted by the rectilinear stretch wave),
 * on the ground under it at its own height. No point slips sideways, a turn is traced by the whole body, and the
 * body lies on the ground along its length. The trail starts from the body as it lies (a coil, a rest pose).
 */
function laidOnTrail(state: ChainState, rig: LocoRig, input: LocoInput, world: Matrix4[], moved: number, shape: ReturnType<typeof leglessShape>, cycles: number, out: Vector3[]): void {
    const S = Math.max(input.scale, 1e-6);
    const n = state.rest.length;
    const arcEnd = Math.max(state.arc[n - 1], 1e-6);
    const lengthM = Math.max(rig.length * S, 0.01);
    const trail = (state.trail ??= newSnakeTrail());
    // The way it travels: where its middle went (the drawn heading turns to look about, which moves no body).
    const e = input.instance.elements;
    const first = Number.isNaN(state.lastX);
    const ddx = first ? 0 : e[12] - state.lastX;
    const ddz = first ? 0 : e[14] - state.lastZ;
    const dd = Math.hypot(ddx, ddz);
    if (first || (state.wayX === 0 && state.wayZ === 0)) {
        state.wayX = Math.sin(input.yaw);
        state.wayZ = Math.cos(input.yaw);
    } else if (dd > 1e-5 && dd < lengthM) {
        const k = Math.min(dd / (0.05 * lengthM), 1);
        const wx = state.wayX + (ddx / dd - state.wayX) * k;
        const wz = state.wayZ + (ddz / dd - state.wayZ) * k;
        const wl = Math.hypot(wx, wz) || 1;
        state.wayX = wx / wl;
        state.wayZ = wz / wl;
    }
    state.lastX = e[12];
    state.lastZ = e[14];
    const fx = state.wayX;
    const fz = state.wayZ;
    // Where the head belongs (world): its middle plus the chain's front distance along that way, weaving to its side.
    vA.set(state.cx, state.rest[0].y, state.front).applyMatrix4(input.instance);
    vB.set(state.cx, state.rest[0].y, 0).applyMatrix4(input.instance);
    const frontM = Math.hypot(vA.x - vB.x, vA.z - vB.z);
    state.travelled += moved;
    // PETS-RIG stage 11 (the ball python in the open): the weave held while it has not moved. Stopped, a rectilinear
    // snake's eased speed still passes through the rectilinear-lateral blend, so the weave's size and wavelength kept
    // changing with the head still: each frame pushed the head sideways on the spot, laying a zig-zag trail over itself
    // that heaped the body up.
    const want = headWeave(state.travelled, shape.side * lengthM, lengthM / Math.max(shape.waves, 0.1));
    const weave = first || dd > 1e-5 ? want : state.weave;
    const idealX = vB.x + fx * frontM + fz * weave;
    const idealZ = vB.z + fz * frontM - fx * weave;
    // (A real jump, a new spot or a cut: a length at once.)
    const fresh = !trail.has || dd >= lengthM || input.clock - state.trailClock > 0.25;
    let hx = idealX;
    let hz = idealZ;
    if (!fresh) {
        // The head goes as its middle went (dead reckoning, so a turn of the drawn heading on the spot moves no body and
        // a turn on the way is traced), plus the weave's change, pulled back toward where it belongs by at most 0.3 of
        // the step (the body never drifts off its place, and never chases round it).
        // Its heading turned toward the way it travels, no tighter than a radius of 0.15 lengths (chosen, no measured
        // value: the weave rides on top as a sideways offset), so it sets off from a rest S along its own neck and a
        // turn about on the spot is a loop round, never a fold.
        if (dd > 1e-6) {
            const have = Math.atan2(state.hdX, state.hdZ);
            let turn = Math.atan2(ddx, ddz) - have;
            while (turn > Math.PI) turn -= 2 * Math.PI;
            while (turn < -Math.PI) turn += 2 * Math.PI;
            const most = dd / (0.15 * lengthM);
            const go = have + clamp(turn, -most, most);
            state.hdX = Math.sin(go);
            state.hdZ = Math.cos(go);
        }
        hx = state.leadX + state.hdX * dd + fz * (weave - state.weave);
        hz = state.leadZ + state.hdZ * dd - fx * (weave - state.weave);
        const cx = idealX - hx;
        const cz = idealZ - hz;
        const cd = Math.hypot(cx, cz);
        const pull = Math.min(cd, 0.3 * dd);
        if (cd > 1e-9) {
            hx += (cx / cd) * pull;
            hz += (cz / cd) * pull;
        }
    }
    state.weave = weave;
    if (fresh) {
        // From the body as it lies now (the baked frame: its coil, its rest S), head first; the head from there on.
        pos(world[rig.chain[0]], vB).applyMatrix4(input.instance);
        hx = vB.x;
        hz = vB.z;
        pos(world[rig.chain[1]], vC).applyMatrix4(input.instance);
        const hl = Math.hypot(hx - vC.x, hz - vC.z);
        state.hdX = hl > 1e-6 ? (hx - vC.x) / hl : fx;
        state.hdZ = hl > 1e-6 ? (hz - vC.z) / hl : fz;
    }
    state.leadX = hx;
    state.leadZ = hz;
    if (fresh) {
        state.xs.length = 0;
        state.zs.length = 0;
        state.xs.push(hx);
        state.zs.push(hz);
        for (let k = 1; k < n; k++) {
            pos(world[rig.chain[k]], vB).applyMatrix4(input.instance);
            state.xs.push(vB.x);
            state.zs.push(vB.z);
        }
        seedSnakeTrail(trail, state.xs, state.zs, arcEnd * S);
    } else pushSnakeTrail(trail, hx, hz);
    state.trailClock = input.clock;
    // (Development: a recording's camera can follow the body as drawn, `?snakecam=1`.)
    const cam = globalThis as {__arkSnakeCam?: {x: number; y: number; z: number} | null};
    if (cam.__arkSnakeCam !== undefined) {
        trailAt(trail, 0.4 * arcEnd * S, trailPt);
        cam.__arkSnakeCam = {x: trailPt.x, y: input.ground(trailPt.x, trailPt.z).height, z: trailPt.z};
    }
    mInv.copy(input.instance).invert();
    const shift0 = shape.stretch > 0 ? rectilinearShift(shape, 0, cycles) : 0;
    for (let k = 0; k < n; k++) {
        const s = state.arc[k] / arcEnd;
        // The rectilinear wave: a part ahead of its rest place (shift > 0) lies less far back along the trail.
        const shift = shape.stretch > 0 ? (rectilinearShift(shape, s, cycles) - shift0) * lengthM : 0;
        trailAt(trail, Math.max(state.arc[k] * S - shift, 0), trailPt);
        const g = input.ground(trailPt.x, trailPt.z);
        vB.set(trailPt.x, g.height + (state.rest[k].y - rig.minY) * S, trailPt.z).applyMatrix4(mInv);
        out[k].copy(vB);
    }
}

/**
 * Chain targets laid along a sinusoidal track x(z) = amp · sin 2π(cycles − (front − z) / wavelength) (mesh space,
 * the front at `front`), each chain point at its own rest distance behind the front measured along the curve (so
 * the body keeps its length and every point follows the same track).
 */
export function laidOnTrack(rest: readonly Vector3[], front: number, amp: number, wavelength: number, cycles: number, out: Vector3[]): void {
    const lam = Math.max(wavelength, 1e-4);
    const trackX = (z: number) => amp * Math.sin(2 * Math.PI * (cycles - (front - z) / lam));
    const step = lam / 48;
    let z = front;
    let x = trackX(z);
    let walked = 0;
    for (let k = 0; k < rest.length; k++) {
        const want = front - rest[k].z;
        while (walked < want - 1e-9) {
            const nz = z - step;
            const nx = trackX(nz);
            const seg = Math.hypot(nz - z, nx - x);
            if (walked + seg >= want) {
                const t = (want - walked) / seg;
                z += (nz - z) * t;
                x += (nx - x) * t;
                walked = want;
                break;
            }
            walked += seg;
            z = nz;
            x = nx;
        }
        out[k].set(x + rest[k].x, rest[k].y, z);
    }
}

/** A body's thickness as a share of its length, for how tight its coils lie (a python about 1/25). */
export const COIL_THICKNESS = 0.04;

/** Asleep on land: its act's state (`behaviour-recipes.ts` postureOf, `sleep_curl`...), not swimming, not travelling. */
function coiledNow(input: LocoInput): boolean {
    return (Boolean(input.actState?.startsWith("sleep")) || input.clipNow === "sleep") && input.clipNow !== "slither" && input.clipNow !== "swim";
}

/** PETS-RIG stage 10: up on a canopy limb, not climbing, swimming or striking: it may rest there, coiled over it. */
function onLimbAtRest(input: LocoInput): boolean {
    // (`limb` is handed in only while it is up off the terrain: a perch is also its home while it is down on the ground.)
    return Boolean(input.limb) && input.clipNow !== "climb" && input.clipNow !== "swim" && input.clipNow !== "strike";
}

/**
 * PETS-RIG stage 10: how long a snake stands still (s) before it settles into an awake coil. Chosen (no measurement):
 * long enough that a pause in a crawl keeps the shape it stopped in.
 */
export const SNAKE_REST_AFTER = 6;

/**
 * PETS-RIG stage 10: an awake snake resting coiled holds its head and neck up off its coils, looking about (`laidOnCoil`
 * targets, in place): the front 16% of the body lifted to 7% of a length at the head, the lifted part turned slowly about
 * the neck's root (+-0.45 rad, a 7 s sweep) and now and then lifted half as high again (a 23 s clock, the top 15% of it).
 * Chosen numbers (no measurement found; pets REFERENCE section 10 says so): a resting, alert pose, not a gait.
 */
export function raisedFront(targets: Vector3[], arc: readonly number[], L: number, clock: number, seed: number): void {
    const reach = 0.16 * L;
    let root = 0;
    while (root < arc.length - 1 && arc[root] < reach) root++;
    const bump = Math.max(0, (Math.sin((2 * Math.PI * clock) / 23 + seed * 6.28) - 0.85) / 0.15);
    const lift = 0.07 * L * (1 + 0.5 * smooth01(bump));
    const yaw = 0.45 * Math.sin((2 * Math.PI * clock) / 7 + seed * 9.1);
    const c = Math.cos(yaw);
    const sn = Math.sin(yaw);
    const ox = targets[root].x;
    const oz = targets[root].z;
    for (let k = 0; k < root; k++) {
        const u = 1 - arc[k] / reach;
        targets[k].y += lift * u * Math.sqrt(u);
        const dx = targets[k].x - ox;
        const dz = targets[k].z - oz;
        targets[k].x = ox + dx * c + dz * sn;
        targets[k].z = oz - dx * sn + dz * c;
    }
}

/**
 * PETS-RIG stage 10: the resting coil draped over the limb it lies on (an emerald tree boa's saddle of coils, a vine snake
 * looped over a twig). The limb runs along the body's axis (z) under its middle, its top where the body's underside was;
 * each point's sideways distance from the limb's top line is wrapped round the limb (radius + its height over the top),
 * so the coil keeps its length: over the top, down the side, and what is left hangs straight down.
 */
export function drapedOverLimb(targets: Vector3[], rest: readonly Vector3[], radius: number): void {
    const cx = rest[0].x;
    const rb = Math.max(radius, 1e-4);
    for (let k = 0; k < targets.length; k++) {
        const d = targets[k].x - cx;
        const R = rb + Math.max(targets[k].y, 0);
        const side = Math.sign(d) || 1;
        const quarter = (R * Math.PI) / 2;
        if (Math.abs(d) <= quarter) {
            const phi = Math.abs(d) / R;
            targets[k].x = cx + side * R * Math.sin(phi);
            targets[k].y = -rb + R * Math.cos(phi);
        } else {
            targets[k].x = cx + side * R;
            targets[k].y = -rb - (Math.abs(d) - quarter);
        }
    }
}

/** PETS-RIG stage 9: the trail on (a still snake keeps its shape, coils from it, strikes from it). */
const snakeTrailOn = () => (globalThis as {__arkSnakeTrail?: boolean}).__arkSnakeTrail !== false;

const smooth01 = (v: number) => {
    const c = clamp(v, 0, 1);
    return c * c * (3 - 2 * c);
};

const STRIKE_N = 64;
const strikeX = new Float64Array(STRIKE_N + 1);
const strikeY = new Float64Array(STRIKE_N + 1);
const strikeZ = new Float64Array(STRIKE_N + 1);
const strikeS = new Float64Array(STRIKE_N + 1);

/**
 * PETS-RIG stage 9: the strike (pets REFERENCE section 10), the front 45% of the body from where it lies: drawn back
 * into a raised S (the ready coil), a lunge nearly straight forward (a third of a length from the S to full reach),
 * held at full reach, recoiled into the S and let down. Over the clip's phase: S by 0.3, lunge 0.35-0.5, held to
 * 0.6, recoiled by 0.85, down by 1. On a 0.6 s clip the lunge takes 90 ms (Penning et al. 2016, rat snakes, vipers:
 * extension in about 50-90 ms; from memory, flagged). The rear half stays where it lies.
 */
export function strikeFront(targets: Vector3[], arc: readonly number[], phase: number): void {
    const n = targets.length;
    const total = Math.max(arc[n - 1], 1e-6);
    let ka = 1;
    while (ka < n - 1 && arc[ka] < 0.45 * total) ka++;
    const a = Math.max(arc[ka], 1e-6);
    const A = vA.copy(targets[ka]);
    const t = vB.subVectors(targets[ka - 1], targets[ka]);
    t.y = 0;
    if (t.lengthSq() < 1e-12) t.set(0, 0, 1);
    t.normalize();
    const side = vC.set(t.z, 0, -t.x);
    const p = clamp(phase, 0, 1);
    // Weights of the three shapes: as it lies, the ready S, the lunge.
    let ready = 0;
    let lunge = 0;
    if (p < 0.3) ready = smooth01(p / 0.3);
    else if (p < 0.35) ready = 1;
    else if (p < 0.5) {
        lunge = smooth01((p - 0.35) / 0.15);
        ready = 1 - lunge;
    } else if (p < 0.6) lunge = 1;
    else if (p < 0.85) {
        ready = smooth01((p - 0.6) / 0.25);
        lunge = 1 - ready;
    } else ready = 1 - smooth01((p - 0.85) / 0.15);
    const lying = 1 - ready - lunge;
    if (lying >= 0.999) return;
    // The blended front as a curve from the anchor (u 0) to the snout (u 1), sampled; then each joint laid on it at its
    // own share of the curve's length, so the shape keeps the body's length and the rear half stays where it lies.
    let j = 0;
    for (let i = 0; i <= STRIKE_N; i++) {
        const u = i / STRIKE_N;
        // As it lies: the joints' own targets, between the two either side of this point.
        const along = a * (1 - u);
        while (j < ka - 1 && arc[j + 1] > along) j++;
        const k0 = Math.min(j + 1, ka);
        const k1 = j;
        const span = Math.max(arc[k0] - arc[k1], 1e-9);
        const f = clamp((arc[k0] - along) / span, 0, 1);
        const lx = targets[k0].x + (targets[k1].x - targets[k0].x) * f;
        const ly = targets[k0].y + (targets[k1].y - targets[k0].y) * f;
        const lz = targets[k0].z + (targets[k1].z - targets[k0].z) * f;
        // The ready S: drawn back to 40% of its length ahead of the anchor, one full sideways wave (0.23 of its length,
        // which keeps the S as long as the part of the body it is), the head raised; the lunge: nearly straight out.
        const x = ready * 0.4 * a * u + lunge * 0.97 * a * u;
        const y = ready * 0.23 * a * Math.sin(2 * Math.PI * u) * (1 - 0.35 * u);
        const h = ready * 0.07 * total * u * u + lunge * 0.03 * total * Math.sin(Math.PI * Math.min(u * 1.2, 1));
        const px = A.x + t.x * x + side.x * y;
        const py = A.y + h;
        const pz = A.z + t.z * x + side.z * y;
        strikeX[i] = lx * lying + px * (1 - lying);
        strikeY[i] = ly * lying + py * (1 - lying);
        strikeZ[i] = lz * lying + pz * (1 - lying);
        strikeS[i] = i === 0 ? 0 : strikeS[i - 1] + Math.hypot(strikeX[i] - strikeX[i - 1], strikeY[i] - strikeY[i - 1], strikeZ[i] - strikeZ[i - 1]);
    }
    let i = 0;
    for (let k = ka - 1; k >= 0; k--) {
        // (Its share of the curve: a curve a little shorter or longer than the part squeezes or stretches it evenly.)
        const want = ((a - arc[k]) / a) * strikeS[STRIKE_N];
        while (i < STRIKE_N - 1 && strikeS[i + 1] < want) i++;
        const seg = Math.max(strikeS[i + 1] - strikeS[i], 1e-9);
        const f = clamp((want - strikeS[i]) / seg, 0, 1);
        targets[k].set(strikeX[i] + (strikeX[i + 1] - strikeX[i]) * f, strikeY[i] + (strikeY[i + 1] - strikeY[i]) * f, strikeZ[i] + (strikeZ[i + 1] - strikeZ[i]) * f);
    }
}

/**
 * Chain targets laid on a flat spiral on the ground (mesh space): the head at the middle, raised a little on the
 * coils, the body wound outwards round it, each point at its own rest distance from the front along the curve (the
 * body keeps its length), the coils a body's thickness apart. A sleeping python, boa or viper rests so.
 */
export function laidOnCoil(rest: readonly Vector3[], front: number, thickness: number, out: Vector3[]): void {
    const w = Math.max(thickness, 1e-4);
    // r = r0 + b θ: one body's thickness further out each turn.
    const b = w / (2 * Math.PI);
    const r0 = 1.2 * w;
    // The middle of the coil where the front lay, so it rests about its own spot.
    const cx = rest[0].x;
    const cz = front - 2.5 * w;
    let th = 0;
    let walked = 0;
    const step = 0.02;
    for (let k = 0; k < rest.length; k++) {
        const want = front - rest[k].z;
        while (walked < want - 1e-9) {
            const r = r0 + b * th;
            const ds = Math.hypot(r, b) * step;
            if (walked + ds >= want) {
                th += step * ((want - walked) / ds);
                walked = want;
                break;
            }
            walked += ds;
            th += step;
        }
        const r = r0 + b * th;
        // The head and neck (the first body's-thickness of turn) raised onto the coil beside them.
        const up = th < Math.PI ? w * 0.9 * (1 - th / Math.PI) : 0;
        out[k].set(cx + r * Math.sin(th), rest[k].y + up, cz + r * Math.cos(th));
    }
}

/**
 * PETS-RIG stage 11: a terrestrial snake swimming at the surface, from Fosseries et al. 2025 (Zool. Res. 46:1339, Table 2,
 * 287 snakes of 7 species filmed from above on 4-6 m tracks): the rat snake Zamenis longissimus (semi-arboreal, the
 * nearest measured to the Ark's rat and corn snakes) at its best speed swam 0.67 SVL/s at 1.09 Hz, wavelength 0.82 SVL,
 * lateral amplitude 0.108 SVL at the head, 0.120 at the centre of gravity, 0.204 at the tail. As shares of the whole
 * length (SVL about 0.84 L for a rat snake, taken): wavelength 0.69 L, amplitude 0.091 / 0.10 / 0.17 L, a beat carrying it
 * 0.52 L (0.67 / 1.09 SVL), so the wave runs back faster than the body goes forward (Jayne 2020: in swimming snakes "the
 * speed of mechanical wave propagation exceeds the forward speed"; amplitude and wavelength grow toward the tail).
 * Chosen: the head and front 8% held up out of the water (3.5% L at the snout), a slow 0.25 Hz drift wave when still.
 */
export const SNAKE_SWIM = {wavelength: 0.69, head: 0.091, mid: 0.1, tail: 0.17, stride: 0.52, speed: 0.56, hold: 0.25, lift: 0.035, liftLength: 0.08} as const;

/** PETS-RIG stage 11: the swimming snake's side-to-side amplitude (share of its length) at `s` (0 head ... 1 tail). */
export function snakeSwimAmplitude(s: number): number {
    const c = clamp(s, 0, 1);
    return c < 0.45 ? SNAKE_SWIM.head + (SNAKE_SWIM.mid - SNAKE_SWIM.head) * (c / 0.45) : SNAKE_SWIM.mid + (SNAKE_SWIM.tail - SNAKE_SWIM.mid) * ((c - 0.45) / 0.55);
}

/** PETS-RIG stage 11: chain targets (mesh space) for a surface swim at `cycles` beats, the wave's size `gain` (0-1). */
export function surfaceSwim(targets: Vector3[], rest: readonly Vector3[], front: number, L: number, cycles: number, gain: number): void {
    for (let k = 0; k < rest.length; k++) {
        const s = clamp((front - rest[k].z) / L, 0, 1);
        targets[k].x += gain * snakeSwimAmplitude(s) * L * Math.sin(2 * Math.PI * (cycles - s / SNAKE_SWIM.wavelength));
        if (s < SNAKE_SWIM.liftLength) {
            const u = 1 - s / SNAKE_SWIM.liftLength;
            targets[k].y += SNAKE_SWIM.lift * L * u * Math.sqrt(u);
        }
    }
}

/**
 * PETS-RIG stage 11: a legless rig off the ground over water deeper than a body's thickness, its instance at the surface or
 * below it (the eastern rat snake's `pond_surface` band, `sea-depth.ts`).
 */
function snakeAfloat(input: LocoInput, rig: LocoRig): boolean {
    if (input.grounded) return false;
    const e = input.instance.elements;
    const under = input.ground(e[12], e[14]);
    // (As the swimmers' branch reads it: a lake's surface, else the sea's at 0 over ground below it.)
    const surface = under.water ?? (under.height < 0 ? 0 : null);
    if (surface === null) return false;
    const thick = COIL_THICKNESS * Math.max(rig.length * input.scale, 0.01);
    return under.height < surface - thick && e[13] < surface + thick;
}

/**
 * PETS-RIG stage 11: a snake climbing a trunk lies on the bark, its sideways S wrapped round the trunk (mesh space: y out
 * of the bark, the trunk's axis along z under the body's middle line `cx`, radius `r`): a point `d` to the side at height
 * `h` over the bark goes `d / (r + h)` round, so the S keeps its length along the bark and no part stands off it.
 * Lateral undulation on the bark, not concertina: on surfaces with protrusions of 1-10 mm (bark) corn snakes and brown
 * tree snakes, which form ventrolateral keels, use lateral undulation even up a vertical cylinder (Jayne & Byrnes 2015;
 * Astley & Jayne 2009); the gripping concertina is for smooth steep cylinders, where on wide ones corn snakes could not
 * climb at all (Astley & Jayne 2007). The Ark's climbing snakes (corn, common and eastern rat, Asian vine snake) are such
 * colubrids.
 */
export function wrappedOnTrunk(targets: Vector3[], cx: number, r: number): void {
    const R0 = Math.max(r, 1e-4);
    for (const t of targets) {
        const h = Math.max(t.y, 0);
        const R = R0 + h;
        const phi = (t.x - cx) / R;
        t.x = cx + R * Math.sin(phi);
        t.y = -R0 + R * Math.cos(phi);
    }
}

/**
 * PETS-RIG stage 11: where along the body (share of the length from the snout) a swallowed catch's middle is, and how much
 * of its girth shows, `u` through the meal. In `meal-acts.ts` the catch is held at the jaws to 0.35, then slides head first
 * into them to 0.95 (k 0-1), its middle passing the jaws at k = 0.625. Nothing while it is held; the jaws spreading over
 * it from k 0.3 (`show` rising, at the head: capped there); its middle then down the neck, 0.05 L behind the snout at
 * k 0.6 to 0.35 L at the end, toward the stomach (in about the middle of a snake's body: anatomy, taken, not measured);
 * fading over the last 5% (the scene does not keep it through the rest after the meal).
 */
export function swallowAt(u: number): {s: number; show: number} {
    const k = clamp((u - 0.35) / 0.6, 0, 1);
    const down = clamp((k - 0.6) / 0.4, 0, 1);
    return {s: 0.05 + 0.3 * down * down * (3 - 2 * down), show: clamp((k - 0.3) / 0.3, 0, 1) * (1 - clamp((u - 0.95) / 0.05, 0, 1))};
}

/**
 * PETS-RIG stage 11: the catch's bulge: the chain bones about its middle swollen across the body (not along it) up to the
 * catch's girth over the body's there (a Gaussian a catch's length about 0.07 L wide), lifted so the belly stays on the ground.
 */
function swallowBulge(rig: LocoRig, world: Matrix4[], state: ChainState, swallow: {u: number; girth: number}): void {
    const at = swallowAt(swallow.u);
    if (at.show <= 0) return;
    const n = rig.chain.length;
    const L = Math.max(state.run, 1e-6);
    for (let k = 0; k < n; k++) {
        const s = (state.front - state.rest[k].z) / L;
        const w = Math.exp(-(((s - at.s) / 0.07) ** 2)) * at.show;
        if (w < 0.02) continue;
        // (Against the body's own girth there: the front 30% thinner, 0.6 of the middle's behind the head (chosen), so a
        // catch as thick as the body shows as it goes down the neck and fades into the body's thickness by its middle.)
        const neck = 0.6 + 0.4 * smooth01((s - 0.05) / 0.3);
        const girth = (globalThis as {__arkSwallowGirth?: number}).__arkSwallowGirth ?? swallow.girth;
        // (The head itself only so far: its jaws spread round the catch, 1.35 at most; the body 1.8 at most, chosen.)
        const f = Math.min(1 + Math.max(girth / neck - 1, 0) * w, s < 0.07 ? 1.35 : 1.8);
        const a = pos(world[rig.chain[k]], vA);
        const b = pos(world[rig.chain[Math.min(k + 1, n - 1)]], vB);
        if (k === n - 1) pos(world[rig.chain[k - 1]], vB).sub(a).negate().add(a);
        const d = vC.subVectors(b, a).normalize();
        // S = I + (f - 1)(I - d dᵀ) on the bone's linear part; its origin raised by the swelling of its height over the belly.
        const e = world[rig.chain[k]].elements;
        for (let c = 0; c < 3; c++) {
            const x = e[4 * c], y = e[4 * c + 1], z = e[4 * c + 2];
            const along = d.x * x + d.y * y + d.z * z;
            e[4 * c] = f * x - (f - 1) * d.x * along;
            e[4 * c + 1] = f * y - (f - 1) * d.y * along;
            e[4 * c + 2] = f * z - (f - 1) * d.z * along;
        }
        e[13] += (f - 1) * Math.max(state.rest[k].y, 0);
    }
}

export const chainDriver: LocoDriver = {
    name: "l2-chain",
    takes(rig, input) {
        if ((globalThis as {__arkL2Motion?: boolean}).__arkL2Motion === false || rig.chain.length < 3) return false;
        const style = locoStyle(rig.slug, rig.plan);
        // ARK-ANIM (decision 447): a snake asleep on land lies coiled (`laidOnCoil`), whatever clip it holds.
        if (style.legless && coiledNow(input)) return true;
        // PETS-RIG stage 10: at rest on a canopy limb, its coils draped over it.
        if (style.legless && onLimbAtRest(input)) return true;
        // PETS-RIG stage 11: a snake afloat swims at the surface (or lies on it, still), whatever clip it holds.
        if (style.legless && !style.swim && snakeAfloat(input, rig)) return true;
        // PETS-RIG stage 9: a snake still on the ground keeps the shape it stopped in (its trail), not the idle's own.
        if (style.legless && (input.clipNow === "idle" || input.clipNow === "strike") && input.grounded && snakeTrailOn()) return true;
        if (!CHAIN_DRIVER_CLIPS.has(input.clipNow)) return false;
        return Boolean(style.swim || style.legless);
    },
    base() {
        return "rest";
    },
    init(rig): ChainState {
        const rest = rig.chain.map((b) => new Vector3().setFromMatrixPosition(rig.bones[b].restWorld));
        const front = rest[0].z;
        const run = Math.max(front - rest[rest.length - 1].z, 1e-3) / 0.9;
        const arc = [0];
        for (let k = 1; k < rest.length; k++) arc.push(arc[k - 1] + rest[k].distanceTo(rest[k - 1]));
        const cx = rest.reduce((sum, p) => sum + p.x, 0) / rest.length;
        // (The head bone runs from 7% of the length behind the snout to the snout, the chain's first joint: `rig_ark.py`.)
        let snoutLocal: Vector3 | null = null;
        let upLocal: Vector3 | null = null;
        if (rig.head >= 0 && rig.chain.length > 0) {
            const inv = new Matrix4().copy(rig.bones[rig.head].restWorld).invert();
            snoutLocal = new Vector3().setFromMatrixPosition(rig.bones[rig.chain[0]].restWorld).applyMatrix4(inv);
            upLocal = new Vector3(0, 1, 0).transformDirection(inv);
        }
        return {snoutLocal, upLocal, snout: null, track: newTrack(), swim: null, legless: null, rest, targets: rest.map((p) => p.clone()), front, run, trail: null, travelled: 0, trailClock: -1, leadX: 0, leadZ: 0, wayX: 0, wayZ: 0, lastX: Number.NaN, lastZ: 0, weave: 0, hdX: 0, hdZ: 1, coilW: 0, coil: rest.map((p) => p.clone()), still: 0, stillX: Number.NaN, stillZ: 0, coilAwake: false, posed: null, arc, cx, xs: [], zs: []};
    },
    pose(rig, input, world, raw): GaitState | null {
        const state = raw as ChainState;
        const moved = stepTrack(state.track, input);
        const style = locoStyle(rig.slug, rig.plan);
        const length = Math.max(rig.length * input.scale, 0.01);
        const L = state.run;
        // (Reused each frame: no allocation while posing.)
        const targets = state.targets;
        state.rest.forEach((p, k) => targets[k].copy(p));
        let gait = "undulate";
        let exact = false;
        let phase = 0;
        let cadence = 0;
        let stride = 0;
        // PETS-RIG stage 10: still a while on the ground, awake, it settles into a coil with its neck up (`raisedFront`).
        // PETS-RIG stage 11: still is "has not gone anywhere": within 3% of a length (on the ground) of where it stopped.
        // (Stage 10 reset the count on any frame its eased speed passed 0.01 L/s: a pinned corn snake's one-frame
        // millimetre nudge at 5.3 s reset it, so it never coiled; the tree boa's recording had no such nudge.) A creep at
        // Marvi's 0.0275 L/s leaves that circle within about a second, so a creeping snake never counts as resting.
        const ie = input.instance.elements;
        const away = Number.isNaN(state.stillX) ? Infinity : Math.hypot(ie[12] - state.stillX, ie[14] - state.stillZ);
        if (input.clipNow !== "idle" && input.clipNow !== "slither") {
            state.still = 0;
            state.stillX = Number.NaN;
        } else if (away > 0.03 * length) {
            state.still = 0;
            state.stillX = ie[12];
            state.stillZ = ie[14];
        } else state.still += input.dt;
        // (A crawl clip still playing where it has stopped is a rest too; crawling along the limb is not.)
        const onLimb = Boolean(style.legless && onLimbAtRest(input) && (input.clipNow !== "slither" || state.still > 0.5));
        const resting = Boolean(style.legless && !onLimb && !input.swallow && (input.clipNow === "idle" || input.clipNow === "slither") && input.grounded && snakeTrailOn() && state.still > SNAKE_REST_AFTER);
        if (style.legless && (coiledNow(input) || onLimb || resting)) {
            // Its body's own thickness, a share of its length, sets how tight the coils lie.
            laidOnCoil(state.rest, state.front, COIL_THICKNESS * L, targets);
            state.coilAwake = !coiledNow(input);
            if (state.coilAwake) raisedFront(targets, state.arc, L, input.clock, input.seed);
            if (onLimb) drapedOverLimb(targets, state.rest, input.limb!.radius / Math.max(input.scale, 1e-6));
            if (input.grounded && snakeTrailOn() || onLimb) {
                // PETS-RIG stage 9: wound in from where it lies over 2 s, not snapped (on a limb, from its rest).
                for (let k = 0; k < targets.length; k++) state.coil[k].copy(targets[k]);
                if (!onLimb) {
                    const crawl = (state.legless ??= newLeglessMemory(input.seed));
                    laidOnTrail(state, rig, input, world, moved, leglessShape(style.legless, 1, length), crawl.cycles, targets);
                } else state.rest.forEach((p, k) => targets[k].copy(p));
                state.coilW = Math.min(state.coilW + input.dt / 2, 1);
                const w = smooth01(state.coilW);
                for (let k = 0; k < targets.length; k++) targets[k].lerp(state.coil[k], w);
            }
            bendChain(rig, world, rig.chain, targets);
            // (Its tongue: none asleep; in the awake coil a bout every 3 s, every 9 s once a minute still.)
            const every = coiledNow(input) ? 0 : state.still > 60 ? 9 : 3;
            return {gait: "coil", phase: 0, cadence: 0, stride: 0, duty: 1, speed: 0, accel: 0, turn: 0, froude: 0, feet: [], chain: posedChain(state, rig, world), snout: posedSnout(state, rig, world, every)};
        }
        // In the water (below the surface over it): an eel or a sea snake playing its slither swims its eel's wave.
        const e = input.instance.elements;
        const under = input.ground(e[12], e[14]);
        const surface = under.water ?? (under.height < 0 ? 0 : null);
        const wet = surface !== null && e[13] < surface - 0.02;
        if (style.legless && !style.swim && snakeAfloat(input, rig)) {
            // PETS-RIG stage 11: swimming at the surface (`surfaceSwim`), head up.
            const swim = (state.swim ??= newSwimMemory(input.seed));
            const L1 = Math.max(length, 0.01);
            const step = SNAKE_SWIM.stride * L1;
            swim.cycles = (swim.cycles + Math.min(moved / step + SNAKE_SWIM.hold * input.dt, 8 * input.dt)) % 4096;
            if (input.dt > 0) swim.speed += (moved / L1 / input.dt - swim.speed) * Math.min(input.dt * 3, 1);
            const gain = 0.45 + 0.55 * clamp(swim.speed / SNAKE_SWIM.speed, 0, 1);
            surfaceSwim(targets, state.rest, state.front, L, swim.cycles, gain);
            state.coilW = 0;
            gait = "swim";
            phase = swim.cycles;
            cadence = swim.speed / SNAKE_SWIM.stride;
            stride = step;
        } else if ((input.clipNow === "swim" || wet) && style.swim) {
            const swim = (state.swim ??= newSwimMemory(input.seed));
            swimCycles(swim, style.swim, moved, input.dt, length);
            const p = SWIM[style.swim];
            const gain = swimGain(swim.speed, style.swim, length);
            state.rest.forEach((r, k) => {
                const s = clamp((state.front - r.z) / L, 0, 1);
                const bend = p.tip * gain * swimEnvelope(style.swim!, s) * Math.sin(2 * Math.PI * (swim.cycles - s * p.waves)) * L;
                if (p.axis === "y") targets[k].y += bend;
                else targets[k].x += bend;
            });
            gait = style.swim;
            phase = swim.cycles;
            cadence = tailBeatHz(swim.speed, style.swim);
            stride = p.stride * length;
        } else if (style.legless) {
            const crawl = (state.legless ??= newLeglessMemory(input.seed));
            // (Lane SURFACES: hurrying on sand, an undulating snake sidewinds: `sidewind.ts`.)
            const mode = input.sidewind && (style.legless === "lateral" || style.legless === "rectilinear") ? "sidewind" : style.legless;
            leglessCycles(crawl, mode, moved, input.dt, length);
            const now = leglessMode(mode, crawl.speed);
            const shape = leglessShape(mode, now.blend, length);
            const still = clamp(crawl.speed / 0.05, 0, 1);
            if (shape.across === 0 && input.grounded && (globalThis as {__arkSnakeTrail?: boolean}).__arkSnakeTrail !== false) {
                // PETS-RIG stage 9: on the head's own trail, on the ground (lateral and rectilinear alike).
                laidOnTrail(state, rig, input, world, moved, shape, crawl.cycles, targets);
                exact = true;
                if (state.coilW > 0) {
                    // Unwound over 1.5 s into the shape it lay in before.
                    laidOnCoil(state.rest, state.front, COIL_THICKNESS * L, state.coil);
                    if (state.coilAwake) raisedFront(state.coil, state.arc, L, input.clock, input.seed);
                    state.coilW = Math.max(state.coilW - input.dt / 1.5, 0);
                    const w = smooth01(state.coilW);
                    for (let k = 0; k < targets.length; k++) targets[k].lerp(state.coil[k], w);
                    exact = false;
                }
                if (input.clipNow === "strike") {
                    strikeFront(targets, state.arc, input.clipPhase);
                    gait = "strike";
                }
            } else if (shape.across === 0 && shape.side > 0) {
                // Lateral undulation: the body laid along its own track (an S-curve fixed on the ground), each point at
                // its own distance along the body behind the front: no slip.
                laidOnTrack(state.rest, state.front, shape.side * L * (0.55 + 0.45 * still), L / shape.waves, crawl.cycles, targets);
                if (shape.lift > 0) {
                    for (let k = 0; k < state.rest.length; k++) {
                        const s = clamp((state.front - state.rest[k].z) / L, 0, 1);
                        targets[k].y += leglessPoint(shape, s, crawl.cycles).lift * L * still;
                    }
                }
            } else {
                state.rest.forEach((r, k) => {
                    const s = clamp((state.front - r.z) / L, 0, 1);
                    const at = leglessPoint(shape, s, crawl.cycles);
                    targets[k].x += at.side * L * (0.55 + 0.45 * still);
                    targets[k].y += at.lift * L * still;
                    targets[k].z += at.stretch * L * 0.15;
                });
            }
            if (gait !== "strike") gait = now.mode;
            phase = crawl.cycles;
            cadence = (crawl.speed / Math.max(shape.advance, 1e-3));
            stride = shape.advance * length;
        } else return null;
        // PETS-RIG stage 11: up a trunk, the body's sideways S wrapped round the bark (`wrappedOnTrunk`).
        if (style.legless && input.trunk && !input.grounded) wrappedOnTrunk(targets, state.cx, input.trunk.radius / Math.max(input.scale, 1e-6));
        if (exact) placeChain(rig, world, rig.chain, targets);
        else bendChain(rig, world, rig.chain, targets);
        // PETS-RIG stage 11: a catch going down, a bulge along the body (`swallowBulge`).
        if (style.legless && input.swallow) swallowBulge(rig, world, state, input.swallow);
        // The head held along the way (a snake's head swings less than its neck), back toward the body's axis.
        if (rig.head >= 0 && rig.chain.length >= 2) {
            const a = pos(world[rig.chain[0]], vA);
            const b = pos(world[rig.chain[1]], vB);
            const dir = vC.subVectors(a, b);
            const off = Math.atan2(dir.x, dir.z);
            if (Math.abs(off) > 1e-3) {
                qTmp.setFromAxisAngle(vD.set(0, 1, 0), -0.6 * off);
                rotateSubtree(rig, world, rig.head, qTmp, pos(world[rig.head], vA));
            }
        }
        // (Its tongue: a bout every 1.5 s on the move, 2 s just stopped, none in a strike.)
        const every = gait === "strike" ? 0 : state.track.speed > 0.05 * length ? 1.5 : 2;
        return {gait, phase, cadence, stride, duty: 1, speed: state.track.speed, accel: 0, turn: state.track.turn, froude: 0, feet: [], chain: style.legless ? posedChain(state, rig, world) : null, snout: style.legless ? posedSnout(state, rig, world, every) : null};
    }
};

/** PETS-RIG stage 11: the snout as posed (mesh space: tip, forward, up) and the tongue's bout interval (`GaitState.snout`). */
function posedSnout(state: ChainState, rig: LocoRig, world: Matrix4[], every: number): Float32Array | null {
    if (!state.snoutLocal || !state.upLocal || rig.head < 0) return null;
    const out = (state.snout ??= new Float32Array(10));
    const m = world[rig.head];
    const tip = vA.copy(state.snoutLocal).applyMatrix4(m);
    const fwd = vB.copy(state.snoutLocal).transformDirection(m);
    const up = vC.copy(state.upLocal).transformDirection(m);
    out[0] = tip.x;
    out[1] = tip.y;
    out[2] = tip.z;
    out[3] = fwd.x;
    out[4] = fwd.y;
    out[5] = fwd.z;
    out[6] = up.x;
    out[7] = up.y;
    out[8] = up.z;
    out[9] = every;
    return out;
}

/** PETS-RIG stage 10: the chain's points as posed (mesh x, z), into the state's own array (no allocation per frame). */
function posedChain(state: ChainState, rig: LocoRig, world: Matrix4[]): Float32Array {
    const out = (state.posed ??= new Float32Array(rig.chain.length * 2));
    for (let k = 0; k < rig.chain.length; k++) {
        const e = world[rig.chain[k]].elements;
        out[2 * k] = e[12];
        out[2 * k + 1] = e[14];
    }
    return out;
}
