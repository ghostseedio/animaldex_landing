/**
 * The server's check of every pose a controller proposes (design §4.5, §4.6). An accepted pose becomes the record and
 * is relayed to everyone; a rejected one gets a correction back to the last accepted pose. Three rejections in 5 s
 * hold the animal for a second (it "stumbles"); twenty in a minute end the session. Only a pose that MOVES wrongly
 * counts toward those (too fast, a teleport, a snap turn, a climb or dive too steep, a jump out of its arc, moving while
 * held: what a cheat sends); one that is somewhere it may not be (a wall, a shore, a pen's fence, the cliff, the paddle
 * limit, the island's edge: an edge the page's mover stops at) is corrected, never counted (lane PC-EDGES). And a pose
 * at most `CLAMP_M` past where the server's own path check stops it is at that edge: the server keeps its own clamp
 * there and corrects nothing.
 *
 * What is checked, in order:
 *  1. order and time: newer sequence numbers only; the client's stamp clamped to [now − 1 s, now + 0.25 s];
 *  2. kinematics: each step ≤ cap × Δt × 1.15 + 0.05 m, the cap its mode's for the faster of this pose's clip and the
 *     last one's (the step began in the last one's gait: M2), or what it carried from its last step fading at its
 *     deceleration; a rolling 1 s window ≤ cap × 1.2 + 0.3 m; any single jump over max(1 m, cap × 0.25 s) rejected
 *     outright (no teleports); the bursts' token bucket (a sprint over its run, a flight over its cruise, a swim over
 *     its pace: `rules.ts` burstBand, each step paying the least time over its base its distance needs); the turn rate;
 *     climb and dive rates;
 *  3. the path: the one check the mover runs too (`rules.ts` pathVerdict): every metre of the step must allow the mode
 *     (no walking through blocked cells or up a ridge; no fish out of water; no non-flyer in the air; pens and
 *     enclosures are walls) and the body swept along it touches none of the island's solids (walls, hedges, rails,
 *     trunks, rocks, buildings: `solids.ts`);
 *  4. the mode graph: switches only where the species has the move and the place allows it, each taking its clip's
 *     time before the animal may go fast;
 *  5. the server sets the height of grounded modes (nothing floats);
 *  6. the meters: a held animal (lying exhausted, a distressed stop) does not move.
 *
 * Pure: the server passes its own clock (ms).
 */

import {onRoomFace, onWallFace} from "@/ark-control/wall-cling";
import {silkHangs, type SilkLine} from "@/ark-control/silk-drop";
import {rangeCrossesFrom, rangeCrossFit, rangeHoldNear, type CanopyRange, type RangeHop} from "@/ark-scene/positions/canopy-range";
import type {Abilities} from "@/ark-control/species";
import {SPRINT_BURST_S, SPRINT_REFILL_PER_S, ACCEL_TIME_S} from "@/ark-control/species";
import {angleDelta, POSE_FLAG, type CorrectionReason, type Mode, type PoseMessage, type WirePose} from "@/ark-control/protocol";
import {CELL_SIZE, FACE_OVER, ROCK_STAND_BELOW, rockFaceAt, standingCell, type Terrain} from "@/ark-control/terrain";
import {ISLANDS} from "@/ark-control/islands";
import {arcVerdict, burstBand, burstCost, capFor, swimClimbRate, canSwitch, ceilingY, paddleLimit, pathVerdict, restingY, surfaceY, topSpeed, waterModeFor, OVER_CEILING_SINK, SWITCH_SECONDS, LEAVE_SECONDS, SWITCH_SPEED_SHARE, type AnimalFacts} from "@/ark-control/rules";
import type {Signals} from "@/ark-control/meters";
import {GRAVITY, exitJumpOf, jumpBounds, jumpOf} from "@/ark-control/jump";
import {leapCooldownOf} from "@/ark-control/ledge-kinds";
import {CLIMB_LEAP_DROP_M} from "@/ark-control/crown-descent";
import {HOP_HOST_M, hopFit, hopHost, hopOf, hopReach, hopTarget, type BranchHop} from "@/ark-control/branch-hop";
import {porpoiseVyMax} from "@/ark-scene/locomotion/wing-swim";
import {momentDue, momentOfBits} from "@/ark-control/moments";
import type {MomentKind} from "@/ark-scene/dung";

/** A jump's bounds' slack: its height (m) and time in the air (× and + s); the next may start at this share of the cooldown. */
export const LEAP_HEIGHT_PAD_M = 0.15;
export const LEAP_TIME_SLACK = 1.3;
export const LEAP_TIME_PAD_S = 0.3;
export const LEAP_COOLDOWN_SHARE = 0.8;

export const STEP_SLACK = 1.15;
export const STEP_PAD_M = 0.05;
export const WINDOW_MS = 1000;
export const WINDOW_SLACK = 1.2;
export const WINDOW_PAD_M = 0.3;
/** The most the time a second's steps cover runs over the second (s): a busy phone's frame. */
export const WINDOW_HITCH_S = 0.25;
export const CLOCK_BEHIND_MS = 1000;
export const CLOCK_AHEAD_MS = 250;
export const MAX_PACKETS_PER_S = 12;
export const STUMBLE_AFTER = 3;
export const STUMBLE_WITHIN_MS = 5000;
export const STUMBLE_MS = 1000;
export const END_AFTER = 20;
export const END_WITHIN_MS = 60_000;
export const HELD_GRACE_MS = 400;
/** A moment's claim is not taken again this long (ms) after it ends: the page's own end may come a frame or two later. */
export const MOMENT_REARM_MS = 1500;
export const RESYNC_MS = 700;
/**
 * The page hears the meters at 2 Hz (`session.ts` METER_HZ) a round trip late: a tiring the server has just begun (no
 * run, the slower walk, a distressed stop) is held to the rested caps for this long (ms) after it starts (lane PC-EDGES).
 */
export const SIGNAL_GRACE_MS = 900;
/**
 * A pose this close (m) to the server's own clamp (the furthest point of the straight step its path check allows) is
 * taken as that clamp, uncorrected: the page's mover stops at the same edge from its own frames and its own (sampler-
 * exact) cells, a hair either side of the server's (lane PC-EDGES).
 */
export const CLAMP_M = 0.08;

export type Accepted = WirePose & {seq: number; t: number; received: number};

export type Motion = {
    last: Accepted;
    /** Accepted steps in the last second (server receipt time, distance, and the cap each was allowed). */
    /** The last second's steps: when each came in, how far, its cap, and the time it covered by its poses (s). */
    window: Array<{at: number; d: number; cap: number; dt?: number}>;
    /** Receipt times of packets in the last second (the rate limit). */
    packets: number[];
    /** When a pose that moved wrongly was rejected: the stumble's and the end's count (an edge's never counts). */
    rejections: number[];
    /** Total rejections, edges' too (the audit's count). */
    rejected: number;
    /** Of those, at an edge (somewhere the pose may not be: never toward a stumble or the end). */
    edgeRejected: number;
    /** Poses taken as the server's own clamp at an edge (within `CLAMP_M`), uncorrected. */
    clampedAtEdge: number;
    /**
     * The meters' signals were tiring at the last pose; and until when the rested caps still hold (server ms). A motion
     * starts tired: the grace is for a tiring that begins while the server watches it move, never one already in force.
     */
    tired: boolean;
    restedUntil: number;
    /** The last accepted step's cap (m/s), and the speed its pose said it was going at the end of it (the mover's own). */
    lastCap: number;
    lastClaimed: number;
    heldUntil: number;
    heldSince: number | null;
    sprintTokens: number;
    switchUntil: number;
    paddled: number;
    distance: number;
    maxSpeed: number;
    /** Client stamps clamped (the audit). */
    clamped: number;
    /** Packets dropped for the rate (the audit). */
    dropped: number;
    /**
     * After a correction, poses already in flight (built on the rejected one) are dropped quietly until one comes back
     * near the corrected pose, or this time passes: one bad step is one correction, not a cascade.
     */
    resyncUntil: number;
    /** PC-FEEL #10: a spider on its dragline, where its line is made fast and the floor under it (`silk-drop.ts`). */
    silk?: SilkLine | null;
    /** A jump under way: the ground it left from and when (server ms); null on foot. */
    leapFrom: {y: number; t: number; exit?: boolean} | null;
    /** The next jump may start from (server ms). */
    leapReady: number;
    /** Lane ARBOREAL: a crossing to the next tree under way (its hop, where it set off, when: server ms), or null. */
    cross?: {hops: RangeHop[]; from: number[]; t: number} | null;
    /** PC-FEEL: a hop to a place of the same tree under way (the hops its poses still fit, when it set off: server ms). */
    hop?: {hops: BranchHop[]; t: number} | null;
    /** Where and when (server ms) the last crossing ended: the next pose takes hold there. */
    crossEnd?: {x: number; y: number; z: number; t: number} | null;
    /** Resume14 item 5c: a moment the page claimed and the server accepted (`moments.ts`): from and until (server ms). */
    moment?: {kind: MomentKind; key: string; since: number; until: number} | null;
    /** The time (epoch s) of the last moment it took: the next must have come after it. */
    momentTakenAt?: number;
};

/**
 * `range`: lane ARBOREAL, the animal's canopy range while the switch is on (`canopy-range.ts`): a crossing to the next
 * tree is accepted only on one its kind has, along its arc, no faster than its time.
 */
export type ValidateContext = {a: Abilities; facts: AnimalFacts; terrain: Terrain; sig: Signals | null; range?: CanopyRange | null};

export type Verdict =
    | {kind: "accept"; pose: Accepted}
    | {kind: "drop"}
    | {kind: "reject"; reason: CorrectionReason; stumble: boolean; end: boolean};

export function newMotion(start: WirePose, now: number): Motion {
    return {
        last: {...start, seq: 0, t: now, received: now},
        window: [],
        packets: [],
        rejections: [],
        rejected: 0,
        edgeRejected: 0,
        clampedAtEdge: 0,
        tired: true,
        restedUntil: 0,
        lastCap: 0,
        lastClaimed: 0,
        heldUntil: 0,
        heldSince: null,
        sprintTokens: SPRINT_BURST_S,
        switchUntil: 0,
        paddled: 0,
        distance: 0,
        maxSpeed: 0,
        clamped: 0,
        dropped: 0,
        resyncUntil: 0,
        leapFrom: null,
        leapReady: 0
    };
}

function seqNewer(next: number, last: number): boolean {
    const d = (next - last) & 0xffff;
    return d > 0 && d < 0x8000;
}

/** Check one proposed pose. `p.t` is already unwrapped to server ms. Mutates `m` (the session's motion record). */
export function validatePose(m: Motion, p: PoseMessage, now: number, ctx: ValidateContext): Verdict {
    const {a, facts, terrain, sig} = ctx;
    // 1. Order, rate and time.
    m.packets = m.packets.filter((at) => now - at < 1000);
    if (m.packets.length >= MAX_PACKETS_PER_S) {
        m.dropped++;
        return {kind: "drop"};
    }
    m.packets.push(now);
    if (!seqNewer(p.seq, m.last.seq) && m.last.seq !== 0) return {kind: "drop"};
    let t = p.t;
    if (t < now - CLOCK_BEHIND_MS || t > now + CLOCK_AHEAD_MS) {
        t = Math.min(Math.max(t, now - CLOCK_BEHIND_MS), now + CLOCK_AHEAD_MS);
        m.clamped++;
    }
    if (t <= m.last.t) t = m.last.t + 1;
    const dt = Math.min((t - m.last.t) / 1000, 0.5);
    const last = m.last;

    // (`edge`: the pose is somewhere it may not be, not moving wrongly: corrected, never counted toward a stumble or the
    // session's end. Lane PC-EDGES: a player who keeps steering into a shore never loses control.)
    const reject = (reason: CorrectionReason, edge = false): Verdict => {
        if (now < m.resyncUntil) {
            m.last = {...m.last, seq: p.seq};
            return {kind: "drop"};
        }
        m.resyncUntil = now + RESYNC_MS;
        m.rejections = m.rejections.filter((at) => now - at < END_WITHIN_MS);
        m.rejected++;
        // A rejected step still advances the sequence: the client's later poses build on the correction.
        m.last = {...m.last, seq: p.seq};
        if (edge) {
            m.edgeRejected++;
            return {kind: "reject", reason, stumble: false, end: false};
        }
        m.rejections.push(now);
        const recent = m.rejections.filter((at) => now - at < STUMBLE_WITHIN_MS).length;
        const stumble = recent >= STUMBLE_AFTER && m.heldUntil < now;
        if (stumble) m.heldUntil = now + STUMBLE_MS;
        return {kind: "reject", reason, stumble, end: m.rejections.length >= END_AFTER};
    };

    // The meters tiring it (no run, a slower walk, a distressed stop): the page hears of it at 2 Hz, a round trip late,
    // so for `SIGNAL_GRACE_MS` after it starts the rested caps hold (lane PC-EDGES).
    const tired = Boolean(sig && (sig.noRun || sig.walkFactor < 1 || sig.held));
    if (tired && !m.tired) m.restedUntil = now + SIGNAL_GRACE_MS;
    m.tired = tired;
    const capSig = sig && now < m.restedUntil ? {...sig, noRun: false, walkFactor: 1, held: false} : sig;
    // Resume14 item 5c: a moment claimed on the pose (`moments.ts`), taken only when one of that kind is really due for it
    // now and it was on the ground; it is then held still for the moment's time, after the grace the page takes to stop.
    const claimed = momentOfBits((p.flags & POSE_FLAG.MOMENT_DUNG) !== 0, (p.flags & POSE_FLAG.MOMENT_URINE) !== 0);
    if (claimed && !(m.moment && m.moment.kind === claimed && now < m.moment.until + MOMENT_REARM_MS) && last.mode === "ground") {
        const due = momentDue(facts.id, facts.slug, a.D, claimed, now / 1000, m.momentTakenAt ?? -Infinity);
        if (due) {
            m.moment = {kind: claimed, key: due.key, since: now, until: now + due.seconds * 1000};
            m.momentTakenAt = due.at;
        }
    }
    const inMoment = m.moment && now < m.moment.until ? m.moment : null;
    if (inMoment && now - inMoment.since > HELD_GRACE_MS && Math.hypot(p.x - last.x, p.z - last.z) > 0.15) return reject("held");
    // Held: stumbling (the page hears that at once, in a notice), lying exhausted, a distressed stop (a grace for the
    // page to hear of it: the meters' when the meters hold it).
    const held = m.heldUntil > now || Boolean(sig?.held);
    if (held) m.heldSince ??= now;
    else m.heldSince = null;
    let flatD = Math.hypot(p.x - last.x, p.z - last.z);
    const heldGrace = m.heldUntil > now ? HELD_GRACE_MS : Math.max(HELD_GRACE_MS, SIGNAL_GRACE_MS);
    if (held && flatD > 0.15 && m.heldSince !== null && now - m.heldSince > heldGrace) return reject(m.heldUntil > now ? "held" : "exhausted");

    // Lane ARBOREAL: a crossing to the next tree (a swing, a leap, a glide, a bound) is checked against its kind's own
    // crossings from the hold it set off from: on the arc, no faster than the crossing's time; then the usual checks.
    // (PC-FEEL tree descent stage 2: or a hop to another place of the tree it is in, `branch-hop.ts`. Near where it set
    // off a pose fits both a crossing's arc and a hop's: each is followed, and a pose on either is accepted.)
    const crossed = crossVerdict(m, p, t, now, ctx);
    const hopped = hopVerdict(m, p, t, now, ctx);
    if (crossed === "ok" || hopped === "ok") return accepted(m, p, t, now);
    if (crossed === "reject" || hopped === "reject") return reject("mode");

    // 2. The mode graph (on a deck, a body on its feet stands on it; on a town roof, a flyer on its feet at the roof's
    // height, never in a jump's arc: `standingCell`).
    const onFeetY = p.mode === "ground" && p.clip !== "leap" ? p.y : undefined;
    // (In a tank's water at its height: `water-tanks.ts`; on its feet, on what it stands on.)
    const atY = onFeetY ?? (p.mode === "swim" || p.mode === "paddle" ? p.y : undefined);
    let {cell, ground} = standingCell(terrain, p.x, p.z, p.mode, atY);
    if (!cell) return reject("bounds", true);
    // (A climber held on a drawn rock's face at its height, up or down it a pace at a time: `terrain.ts` rockFaceAt.)
    if (onFeetY !== undefined && a.canClimb && onFeetY > ground + FACE_OVER && rockFaceAt(terrain, p.x, p.z, onFeetY)) {
        ground = onFeetY;
        cell = {...cell, height: onFeetY, surface: onFeetY, floor: Math.max(cell.floor ?? onFeetY, onFeetY), onRock: true};
    } else if (onFeetY !== undefined && a.clings && onFeetY > ground + FACE_OVER && (onWallFace(terrain, a, p.x, p.z, onFeetY) || onRoomFace(terrain, a, p.x, p.z, onFeetY))) {
        // (PC-FEEL #10: a clinger held on a house's wall at its height, or indoors on its room's wall or ceiling, `wall-cling.ts`.)
        ground = onFeetY;
        cell = {...cell, height: onFeetY, surface: onFeetY, floor: Math.max(cell.floor ?? onFeetY, onFeetY)};
    }
    // (PC-FEEL #10: a spider on its dragline, straight under where it let go, at its height: `silk-drop.ts`.)
    const silk = onFeetY !== undefined && p.clip === "hang" && a.silk ? silkHangs(terrain, a, last, p, dt, m.silk ?? null) : null;
    if (silk && onFeetY !== undefined) {
        ground = onFeetY;
        cell = {...cell, height: onFeetY, surface: onFeetY, floor: Math.max(cell.floor ?? onFeetY, onFeetY)};
    }
    const switching = p.mode !== last.mode;
    if (switching) {
        if (!canSwitch(a, last.mode, p.mode, cell, p.y, ground)) return reject("mode", true);
        const into = SWITCH_SECONDS[p.mode] ?? 0;
        const outOf = LEAVE_SECONDS[last.mode] ?? 0;
        m.switchUntil = Math.max(m.switchUntil, t + Math.max(into, outOf) * 1000);
    }

    // A jump (`jump.ts`): only a kind that jumps, from the ground, after its cooldown; never higher or longer in the air
    // than its arc; forward no faster than its arc goes.
    // (Lane SURFACES water: a swimmer or a paddler leaps out of the water onto a bank, a rock or an ice edge, its exit
    // leap's arc from the water's surface: `jump.ts` exitJumpOf.)
    const leap = p.mode === "ground" && p.clip === "leap";
    const arc = leap || last.clip === "leap";
    // (And from wading: the mover's `hopOut` leaps out of the shallows from its feet, under the water's surface, where the
    // server's arc is from; refused here, a duck wading by the millpond's shore was put back at every hop. Lane SURFACES,
    // 12-05.)
    const exit = leap && (m.leapFrom ? Boolean(m.leapFrom.exit) : last.mode === "swim" || last.mode === "paddle" || last.mode === "wade");
    const jump = leap ? (exit ? exitJumpOf(a) : jumpOf(a)) : null;
    const bounds = jump ? jumpBounds(jump) : null;
    let leapFrom = m.leapFrom;
    let leapReady = m.leapReady;
    if (leap) {
        if (!bounds) return reject("mode");
        if (!leapFrom) {
            // (PC-FEEL, the owner 12-05: a climber coming down a trunk jumps the last of it, from its hold on the bark no
            // more than `CLIMB_LEAP_DROP_M` over what it lands on: its arc from there, `crown-descent.ts`.)
            const offTrunk = last.mode === "climb" && !exit && last.y - standingCell(terrain, last.x, last.z, "ground", last.y).ground <= CLIMB_LEAP_DROP_M + 0.05;
            if ((last.mode !== "ground" && !exit && !offTrunk) || t < m.leapReady) return reject("mode");
            if (exit) {
                const water = standingCell(terrain, last.x, last.z, "swim", last.y).cell;
                if (!water || water.depth <= 0) return reject("mode");
                leapFrom = {y: surfaceY(water), t: last.t, exit: true};
            } else leapFrom = {y: offTrunk ? last.y : standingCell(terrain, last.x, last.z, "ground", last.y).ground, t: last.t};
        }
        if (p.y > leapFrom.y + bounds.height + LEAP_HEIGHT_PAD_M) return reject("altitude");
        // Past its arc's time it is only coming down, as a body falls: off a bank to the water, a rock's edge, a drop it hopped
        // over (PC-FEEL, the owner 12-05: a steered common frog "hops but then flashes back a step": its hop off a bank was
        // still falling past its flat ground's arc time, refused, and put back where it left from). Never held up there: no
        // higher than a fall from the arc's top since then, and lower each pose.
        const over = (t - leapFrom.t) / 1000 - (bounds.time * LEAP_TIME_SLACK + LEAP_TIME_PAD_S);
        if (over > 0 && (p.y > leapFrom.y + bounds.height + LEAP_HEIGHT_PAD_M - 0.5 * GRAVITY * over * over || p.y >= last.y)) return reject("altitude");
    } else if (leapFrom) {
        leapFrom = null;
        leapReady = t + leapCooldownOf(a.slug) * LEAP_COOLDOWN_SHARE * 1000;
    }

    // 3. Kinematics.
    const inSwitch = t < m.switchUntil;
    // (The step began in the last pose's gait: its cap counts too, so a pose at a dead stop after a run is a run's: M2.)
    let cap = Math.max(capFor(a, p.mode, p.clip, capSig), capFor(a, last.mode, last.clip, capSig));
    // A walker's step across a shore (on its feet, wading, paddling): every way of going its path crosses counts, at the
    // gait it claims (it broke into a run as it reached the water, and covered the step on its feet; a sliver of sand
    // between two pools: lane PC-EDGES).
    if (a.land && SURFACE_MODES.has(p.mode) && SURFACE_MODES.has(last.mode)) {
        for (const mode of Array.from(surfaceModesAlong(a, terrain, last, p))) cap = Math.max(cap, capFor(a, mode, p.clip, capSig), capFor(a, mode, last.clip, capSig));
    }
    if (bounds) cap = Math.max(cap, bounds.vh);
    // (The step a leap lands in began in the leap: its arc's speed counts, as a last pose's gait's does. Its braking
    // allowance used to cover it; with the gallop covers a cat's sprint (10.5 m/s) brakes it to a walk's cap in that step,
    // and a hurdle's landing was corrected. Lane SURFACES 12-05.)
    else if (last.clip === "leap" && m.leapFrom) {
        const was = m.leapFrom.exit ? exitJumpOf(a) : jumpOf(a);
        if (was) cap = Math.max(cap, jumpBounds(was).vh);
    }
    // (Out of the water in a leap: its arc's own speed, `bounds`, not a switch's crawl.)
    // (The pose that makes the switch: its step began in the last mode's gait, most of it on its feet, and may gain
    // what that gait gains in a step (`movement.ts` accelerates at its cap over ACCEL_TIME_S). Lane SURFACES for PC-FEEL,
    // 12-06: a fox sprinting onto the wet line at high tide sped up from 8.9 to 11.2 m/s in the step it reached the
    // shallows, and was corrected three times at 1.1x its last speed.)
    const gained = switching ? last.speed + (Math.max(capFor(a, last.mode, "sprint", capSig), capFor(a, last.mode, "run", capSig), 0.3) / ACCEL_TIME_S) * dt : 0;
    if (inSwitch && !(leap && leapFrom?.exit)) cap = Math.min(cap, Math.max(a.walk * SWITCH_SPEED_SHARE, 0.4, last.speed * 1.1, gained, p.mode === "air" ? a.fly * 0.5 : 0));
    // Slowing down takes time: what it carried from its last step may fade at its deceleration (a run eased to a walk,
    // a landing's glide, an exhausted animal coming to its new cap) without counting as speeding. The last speed is
    // its last step's mean, half a step behind: a step braking all the way averages half a step's deceleration less (M1).
    // (The mover's braking: a walker in the shallows or paddling brakes as hard as on its feet; across a change of mode,
    // the softer of the two. Lane PC-EDGES.)
    const brakeOf = (mode: typeof p.mode): number => {
        const own = Math.max(capFor(a, mode, "sprint", null), capFor(a, mode, "run", null), 0.3) / ACCEL_TIME_S;
        return a.land && (mode === "wade" || mode === "paddle") ? Math.max(own, brakeOf("ground")) : own;
    };
    const decel = Math.min(brakeOf(last.mode), brakeOf(p.mode));
    // What it carried: its last step's mean speed, or the speed its last pose said it ended at when that was faster and
    // within that step's cap (a page's frame is at most 0.1 s: after a hitch its pose's time covers more than it moved,
    // and the mean undercounts. Lane PC-EDGES).
    const carried = Math.max(last.speed, Math.min(m.lastClaimed, m.lastCap));
    cap = Math.max(cap, carried - (decel * dt) / 2);
    // Held, it crawls at most: at once in a stumble (the page hears that at once); when the meters hold it, once the
    // tiring's grace is over (the page hears them at 2 Hz: until then it moves at its rested caps, never a counted "speed").
    const crawling = m.heldUntil > now || Boolean(capSig?.held);
    if (crawling) cap = Math.min(cap, 0.15);
    // (The speed cap is over the ground; climbing and diving are checked by their own rates below.)
    const vertical = p.mode === "air" || p.mode === "swim" || last.mode === "air" || last.mode === "swim";
    const d = vertical ? Math.hypot(flatD, p.y - last.y) : flatD;
    const jumpLimit = Math.max(1, topSpeed(a) * 0.25);
    if (flatD > jumpLimit) return reject("teleport");
    const stepD = flatD;
    if (stepD > cap * dt * STEP_SLACK + STEP_PAD_M) return reject("speed");
    m.window = m.window.filter((w) => now - w.at < WINDOW_MS);
    const windowD = m.window.reduce((sum, w) => sum + w.d, 0) + flatD;
    // (Each step's own cap counts: a second that began at a run and ends at a walk may cover a run's worth.)
    const windowCap = m.window.reduce((most, w) => Math.max(most, w.cap), Math.max(cap, capFor(a, last.mode, last.clip, capSig)));
    // (Over the time its steps cover: the second's first step began before the second did, by up to a busy phone's quarter
    // second hitch. At a run's cap over 6 m/s that quarter second's distance was over the pad: the gallop covers' fox
    // running round a trunk was corrected. Lane SURFACES 12-05.)
    const spanS = Math.min(Math.max(m.window.reduce((sum, w) => sum + (w.dt ?? 0), 0) + dt, WINDOW_MS / 1000), WINDOW_MS / 1000 + WINDOW_HITCH_S);
    if (windowD > windowCap * spanS * WINDOW_SLACK + WINDOW_PAD_M) return reject("speed");
    // The bucket: a burst over its mode's base (a sprint over its run, a flight over its cruise, a swim over its pace) is
    // paid for from a 3 s bucket that refills a second every five, each step the least time over its base its distance
    // needs at its top (review finding 2; the mover pays every moment over its base, never less).
    let tokens = Math.min(SPRINT_BURST_S, m.sprintTokens + SPRINT_REFILL_PER_S * dt);
    // (A porpoiser's leap out of the water spends none of its burst, as the mover: `finishSwim`.)
    const porpoising = a.porpoise !== null && p.mode === "swim" && p.clip === "leap" && last.clip === "leap";
    const cost = dt > 0 && !arc && !porpoising ? burstCost(burstBand(a, p.mode, p.clip), flatD / dt, dt) : 0;
    if (cost > 0) {
        tokens -= cost;
        if (tokens < 0) return reject("speed");
    }
    // Turning.
    // (In the air its air rate: a fly's saccade snaps round far faster than its body turns on foot, `insect-paths.ts`.)
    const turnCap = (p.mode === "air" ? a.airTurnRate ?? a.turnRate * 0.8 : a.turnRate) * Math.max(dt, 0.05) * 1.3 + 0.15;
    // (PC-FEEL #10: over the edge between a room's wall and its ceiling a clinger's body turns over with it, its heading
    // a half turn round at once: `movement.ts` flipStick.)
    const overEdge = a.ceilings && p.mode === "ground" && last.mode === "ground" && ceilingCrossed(terrain, a, last, p);
    if (p.mode === last.mode && p.mode !== "climb" && !overEdge && Math.abs(angleDelta(last.yaw, p.yaw)) > turnCap) return reject("turn");
    // Vertical rates.
    const dy = p.y - last.y;
    if (p.mode === "air") {
        const up = Math.max(a.fly * 0.5, a.fly * 0.35, 0.8) * 1.25 + 1.2;
        const down = (a.diver ? 22 : a.fly * 0.7 + 1) * 1.15;
        // (Taking off from the water lifts it from under the surface to the flight floor in one step.)
        if (dy > up * dt + 0.1 + (switching ? 1 : 0) || -dy > down * dt + 0.15) return reject("altitude");
        // Over its ceiling (it flew off a roof or a rock it was flying over): only coming down, at least at its sink.
        if (p.y > ceilingY(a, cell, ground) && dy > -OVER_CEILING_SINK * dt) return reject("altitude", true);
    }
    // (A porpoiser in its leap climbs out and falls back faster than it swims up or down: its arc's own, `porpoiseVyMax`.)
    const swimVy = a.porpoise && (p.clip === "leap" || last.clip === "leap") ? Math.max(a.swim * 0.5, porpoiseVyMax(a.porpoise, a.D)) : swimClimbRate(a);
    if (p.mode === "swim" && !switching && Math.abs(dy) > swimVy * 1.3 * dt + 0.15) return reject("depth");
    if (p.mode === "climb" && Math.abs(dy) > Math.max(a.climb, 0.2) * 1.3 * dt + 0.1) return reject("speed");

    // 4. The path, every metre of it, and the body against the solids: the mover's own check (`rules.ts` pathVerdict;
    // in a jump's arc, `arcVerdict`: over anything its arc clears, never through a wall or under the ground).
    // (Out of the water in a leap: up a lip within its exit leap, `rules.ts` arcVerdict's `scramble`.)
    const out = leapFrom ?? m.leapFrom;
    const scramble = arc && out?.exit ? out.y + (exitJumpOf(a)?.height ?? 0) : null;
    // (A landing, the leap's end on its feet: the arc came down onto where it stands, checked to a point over it by what a
    // body stands on a rock's top from (`ROCK_STAND_BELOW`). The straight line from the last leap pose dipped into a drawn
    // rock's rising top it landed on, a wall to it: a frog hopping on a boulder put back each hop, PC-FEEL 12-05.)
    const landing = (to: PoseMessage): PoseMessage => (to.clip !== "leap" && to.mode === "ground" ? {...to, y: to.y + ROCK_STAND_BELOW} : to);
    // (And on from where it came down on its feet, a walk: the mover's own split, its arc then its steps, `movement.ts`
    // finishLeap then finishSurface: a frog landing at a boulder's foot walks along its face as any small body does.)
    const pathTo = (to: PoseMessage, minRun?: number) => {
        if (!arc) return pathVerdict(a, facts, terrain, last, to, 0, minRun);
        const air = arcVerdict(a, facts, terrain, last, landing(to), 0, scramble);
        return air && to.clip !== "leap" && to.mode === "ground" && !pathVerdict(a, facts, terrain, last, to, 0, minRun) ? null : air;
    };
    const pathFail = pathTo(p);
    let x = p.x;
    let z = p.z;
    let yIn = p.y;
    if (pathFail) {
        // At an edge: the server's own clamp (the furthest point of the straight step its check allows). A pose within
        // `CLAMP_M` of it is the edge the page stopped at: kept as the clamp, uncorrected (lane PC-EDGES).
        // (Its rise checked over every run, however short: a clamp is never a step up a cliff by a few centimetres.)
        // (On the wire's grid: the pose it keeps is the one a correction sends back, never rounded into the cell it stopped
        // short of.)
        const clamp = clampAlong(last, p, (to) => pathTo(to, 0), ISLANDS[terrain.island]?.unit ?? 0.01);
        if (!clamp || Math.hypot(p.x - clamp.x, p.z - clamp.z) > CLAMP_M) return reject(pathFail, true);
        const at = standingCell(terrain, clamp.x, clamp.z, p.mode, atY === undefined ? undefined : clamp.y);
        if (!at.cell) return reject("bounds", true);
        ({x, z} = clamp);
        yIn = clamp.y;
        cell = at.cell;
        ground = at.ground;
        flatD = Math.hypot(x - last.x, z - last.z);
        m.clampedAtEdge++;
    }

    // A non-swimmer's paddle: so far across deep water, then only back toward the shallows. Its count starts again
    // wherever the step touches water it can stand in (the page's mover starts again at every frame there: lane PC-EDGES).
    let paddled = m.paddled;
    if (p.mode === "paddle" && !a.canSwim) {
        const shallow = lastShallow(a, terrain, last, {x, z});
        paddled = shallow === null ? paddled + flatD : flatD * (1 - shallow);
        const before = standingCell(terrain, last.x, last.z, "paddle").cell;
        if (paddled > paddleLimit(a) + 2 && before && cell.depth > before.depth + 0.05) return reject("depth", true);
    } else if (p.mode === "ground" || p.mode === "wade") {
        paddled = 0;
    }

    // 5. Accepted: the server sets the height of grounded modes.
    let y = yIn;
    if (leap) y = Math.max(yIn, ground);
    else if (p.mode === "ground" || p.mode === "wade" || p.mode === "paddle") y = restingY(a, p.mode, cell, ground, p.y);
    if (p.mode === "air") y = Math.max(y, ground - 0.05);
    const pose: Accepted = {x, y, z, yaw: p.yaw, pitch: p.pitch, roll: p.roll, mode: p.mode, clip: p.clip, speed: dt > 0 ? Math.min(d / dt, 25) : 0, seq: p.seq, t, received: now};
    m.window.push({at: now, d: flatD, cap, dt});
    m.lastCap = cap;
    m.lastClaimed = Number.isFinite(p.speed) ? p.speed : 0;
    m.resyncUntil = 0;
    m.last = pose;
    m.sprintTokens = tokens;
    m.paddled = paddled;
    m.leapFrom = leapFrom;
    m.leapReady = leapReady;
    m.silk = silk;
    m.distance += flatD;
    m.maxSpeed = Math.max(m.maxSpeed, pose.speed);
    return {kind: "accept", pose};
}

const SURFACE_MODES = new Set<string>(["ground", "wade", "paddle"]);

/**
 * Every cell a straight step crosses, in order, however little of it (a corner clipped by a centimetre too): `visit`
 * gets a point inside that part of the step and the share of the step (0–1) where it leaves the cell. The cells' lines
 * are at `origin` + whole cells (an island's: its −half, `terrain.ts` Atlas.index).
 */
export function crossedCells(from: {x: number; z: number}, to: {x: number; z: number}, visit: (x: number, z: number, leaves: number) => void, origin = 0): void {
    const dx = to.x - from.x;
    const dz = to.z - from.z;
    // Where the step crosses each cell line (x or z a whole number of cells), in order.
    const cuts: number[] = [0, 1];
    const lines = (a: number, d: number) => {
        if (Math.abs(d) < 1e-12) return;
        const lo = Math.min(a, a + d) - origin;
        const hi = Math.max(a, a + d) - origin;
        for (let k = Math.floor(lo / CELL_SIZE) + 1; k * CELL_SIZE < hi; k++) cuts.push((origin + k * CELL_SIZE - a) / d);
    };
    lines(from.x, dx);
    lines(from.z, dz);
    cuts.sort((p, q) => p - q);
    for (let i = 0; i + 1 < cuts.length; i++) {
        if (cuts[i + 1] - cuts[i] < 1e-9) continue;
        const f = (cuts[i] + cuts[i + 1]) / 2;
        visit(from.x + dx * f, from.z + dz * f, cuts[i + 1]);
    }
}

/** The ways a walker of its kind goes along a step (on its feet, wading, paddling: `rules.ts` waterModeFor), in every cell it crosses. */
export function surfaceModesAlong(a: Abilities, terrain: Terrain, from: {x: number; z: number}, to: {x: number; z: number}): Set<Mode> {
    const out = new Set<Mode>();
    crossedCells(from, to, (x, z) => {
        const c = terrain.cell(x, z);
        const mode = c ? waterModeFor(a, c) : null;
        if (mode) out.add(mode);
    }, -terrain.half);
    return out;
}

/**
 * Where along a step (0–1) it last left water a walker of its kind stands or wades in (`rules.ts` waterModeFor: ground
 * or wade), of every cell it crosses; null if none.
 */
export function lastShallow(a: Abilities, terrain: Terrain, from: {x: number; z: number}, to: {x: number; z: number}): number | null {
    let found: number | null = null;
    crossedCells(from, to, (x, z, leaves) => {
        const c = terrain.cell(x, z);
        const mode = c ? waterModeFor(a, c) : null;
        if (mode === "ground" || mode === "wade") found = leaves;
    }, -terrain.half);
    return found;
}

/**
 * The furthest point of the straight step from `from` to `to` that the path check passes (`fails`: its reason, or
 * null), to half a centimetre; null when not even that much of it does. Along a straight step from an allowed pose the
 * check is monotone (a shorter step crosses a part of the same line), so halving finds it. With a wire `unit`, the clamp
 * is the grid point around that one, the check passes, nearest `to` (null when none does): the pose a correction sends
 * is the clamp itself.
 */
export function clampAlong<T extends {x: number; y: number; z: number}>(from: {x: number; y: number; z: number}, to: T, fails: (p: T) => unknown, unit = 0): T | null {
    const d = Math.hypot(to.x - from.x, to.z - from.z);
    if (d < 0.005) return null;
    const at = (f: number): T => ({...to, x: from.x + (to.x - from.x) * f, y: from.y + (to.y - from.y) * f, z: from.z + (to.z - from.z) * f});
    let lo = 0;
    let hi = 1;
    while ((hi - lo) * d > 0.005) {
        const mid = (lo + hi) / 2;
        if (fails(at(mid))) hi = mid;
        else lo = mid;
    }
    if (!(lo > 0)) return null;
    const c = at(lo);
    if (!(unit > 0)) return c;
    const xs = [Math.floor(c.x / unit) * unit, Math.ceil(c.x / unit) * unit];
    const zs = [Math.floor(c.z / unit) * unit, Math.ceil(c.z / unit) * unit];
    const grid = xs.flatMap((x) => zs.map((z) => ({...c, x, z})));
    grid.sort((u, v) => Math.hypot(u.x - to.x, u.z - to.z) - Math.hypot(v.x - to.x, v.z - to.z));
    return grid.find((g) => !fails(g)) ?? null;
}

/** Lane ARBOREAL: how near (m) its range's hold a crossing must set off from (the room's `CROSS_START_M`). */
export const CROSS_START_M = 1.5;
/** Off the crossing's arc by at most this (m), and ahead of its time by at most this share (+ a pad). */
export const CROSS_SLACK_M = 0.5;
/** Holding on where a crossing ended (no drawn place there): still within this of where it ended (m). */
export const CROSS_REST_M = 0.05;
export const CROSS_TIME_SLACK = 1.3;
export const CROSS_TIME_PAD = 0.12;
const CROSS_CLIPS = new Set(["hang", "glide", "leap"]);

/**
 * A crossing pose's verdict (a climb pose with a crossing's clip, with a range): accepted, "reject", or null (not a
 * crossing: the usual checks). A crossing starts from a climb pose within `CROSS_START_M` of one of its holds.
 */
function crossVerdict(m: Motion, p: PoseMessage, t: number, now: number, ctx: ValidateContext): "ok" | "reject" | null {
    const range = ctx.range;
    const last = m.last;
    if (!range || p.mode !== "climb" || !CROSS_CLIPS.has(p.clip)) {
        // (Landed: the first pose after a crossing takes hold of the tree's drawn place there, as near its hold as a
        // crossing may set off from. With no drawn place in reach it holds on at the range's hold (`crossing.ts` rest),
        // still, for as long as it likes: each still pose there keeps the landing open, so the step onto the wood or the
        // next crossing later is judged from it. PC-FEEL, found on the page 2026-12-03: after 1 s the usual climb checks
        // took the still one for an ordinary climb pose and dropped it to the ground.)
        const end = m.crossEnd ?? (range && p.mode === "climb" ? crossLanding(range, m.cross ?? null, p, t) : null);
        m.cross = null;
        m.crossEnd = null;
        if (range && end && p.mode === "climb") {
            const off = Math.hypot(p.x - end.x, p.y - end.y, p.z - end.z);
            if (off <= CROSS_REST_M) {
                m.crossEnd = {...end, t};
                return "ok";
            }
            if (t - end.t < 1000 && off <= CROSS_START_M) return "ok";
        }
        return null;
    }
    // (Every crossing from the hold it set off from that its poses still fit: near the start they all do, so the set
    // narrows as it goes, down to the one it is taking.)
    let cross = m.cross ?? null;
    if (!cross) {
        if (last.mode !== "climb") return null;
        const a = rangeHoldNear(range, last.x, last.y, last.z, CROSS_START_M);
        cross = {hops: rangeCrossesFrom(range, a), from: [last.x, last.y, last.z], t: last.t};
    }
    const elapsed = (t - cross.t) / 1000;
    const hops: RangeHop[] = [];
    let u = -1;
    for (const hop of cross.hops) {
        const fit = rangeCrossFit(range, hop, p.x, p.y, p.z, CROSS_SLACK_M, cross.from);
        if (fit < 0 || fit > (elapsed / Math.max(hop.seconds, 0.2)) * CROSS_TIME_SLACK + CROSS_TIME_PAD) continue;
        hops.push(hop);
        u = Math.max(u, fit);
    }
    // (PC-FEEL item 6: none started and none fits: not a crossing at all (a climber still on the wood plays "hang"),
    // the usual climb checks, as with no range. Off a crossing's arc once it has started: refused.)
    if (!hops.length) return m.cross ? "reject" : null;
    cross = {...cross, hops};
    m.cross = u >= 1 ? null : cross;
    m.crossEnd = u >= 1 ? {x: p.x, y: p.y, z: p.z, t} : null;
    return "ok";
}

/**
 * A hop's pose's verdict (PC-FEEL tree descent stage 2, `branch-hop.ts`): a climb pose with the leap clip, with a range,
 * on the arc of a hop from where it set off (a climb pose by a drawn place of its tree) to another place of that tree in
 * its kind's reach, no sooner than the hop's time: accepted. Off every arc once started: "reject". Its landing (the
 * next pose with another clip, at the place it hopped to, once the hop's time is up) is a crossing's landing: it holds
 * on there (`crossEnd`). Null: not a hop, the usual checks.
 */
function hopVerdict(m: Motion, p: PoseMessage, t: number, now: number, ctx: ValidateContext): "ok" | "reject" | null {
    const range = ctx.range;
    const trees = ctx.terrain.trees;
    const last = m.last;
    if (!range || !trees || p.mode !== "climb" || p.clip !== "leap") {
        const hop = m.hop ?? null;
        m.hop = null;
        if (!hop || p.mode !== "climb") return null;
        const elapsed = (t - hop.t) / 1000;
        for (const h of hop.hops) {
            if ((elapsed / h.seconds) * CROSS_TIME_SLACK + CROSS_TIME_PAD < 1) continue;
            if (Math.hypot(p.x - h.to[0], p.y - h.to[1], p.z - h.to[2]) <= CROSS_START_M) {
                m.crossEnd = {x: p.x, y: p.y, z: p.z, t};
                return "ok";
            }
        }
        return null;
    }
    let hop = m.hop ?? null;
    if (!hop) {
        if (last.mode !== "climb") return null;
        const reach = hopReach(range);
        if (reach <= 0) return null;
        const near = trees.near(last.x, last.z, reach + HOP_HOST_M);
        const host = hopHost(near, last.x, last.y, last.z);
        if (!host) return null;
        const from = [last.x, last.y, last.z];
        const hops = near.filter((q) => hopTarget(q, host, last.x, last.y, last.z, reach)).map((q) => hopOf(range, host, from, q));
        if (!hops.length) return null;
        hop = {hops, t: last.t};
    }
    const elapsed = (t - hop.t) / 1000;
    const fit = hop.hops.filter((h) => {
        const u = hopFit(h, p.x, p.y, p.z, CROSS_SLACK_M);
        return u >= 0 && u <= (elapsed / h.seconds) * CROSS_TIME_SLACK + CROSS_TIME_PAD;
    });
    if (!fit.length) return m.hop ? "reject" : null;
    m.hop = {hops: fit, t: hop.t};
    return "ok";
}

/**
 * The landing of the crossing under way, or null: its last pose comes with the clip it lands with ("idle", not a
 * crossing's), at the hold it crossed to (as the range draws it: a swinger hangs its reach under it) or on the drawn
 * wood within `CROSS_START_M` of it, and no sooner than the crossing takes.
 */
function crossLanding(range: CanopyRange, cross: Motion["cross"], p: PoseMessage, t: number): {x: number; y: number; z: number; t: number} | null {
    if (!cross) return null;
    const elapsed = (t - cross.t) / 1000;
    const dip = range.style === "swing" ? range.reach : 0;
    for (const hop of cross.hops) {
        if ((elapsed / Math.max(hop.seconds, 0.2)) * CROSS_TIME_SLACK + CROSS_TIME_PAD < 1) continue;
        if (Math.hypot(p.x - range.x[hop.b], p.y - (range.y[hop.b] - dip), p.z - range.z[hop.b]) <= CROSS_START_M) return {x: p.x, y: p.y, z: p.z, t};
    }
    return null;
}

/** Take a pose as it came (a crossing's, checked against its arc). */
function accepted(m: Motion, p: PoseMessage, t: number, now: number): Verdict {
    const last = m.last;
    const d = Math.hypot(p.x - last.x, p.z - last.z);
    const dt = Math.max((t - last.t) / 1000, 1e-3);
    const pose: Accepted = {x: p.x, y: p.y, z: p.z, yaw: p.yaw, pitch: p.pitch, roll: p.roll, mode: p.mode, clip: p.clip, speed: Math.min(d / dt, 25), seq: p.seq, t, received: now};
    m.resyncUntil = 0;
    m.last = pose;
    m.distance += d;
    m.maxSpeed = Math.max(m.maxSpeed, pose.speed);
    return {kind: "accept", pose};
}

/** Whether a clinger went between a room's wall and its ceiling from one pose to the next (`wall-cling.ts` onRoomFace). */
function ceilingCrossed(terrain: Terrain, a: Abilities, from: {x: number; y: number; z: number}, to: {x: number; y: number; z: number}): boolean {
    const f = onRoomFace(terrain, a, from.x, from.z, from.y);
    const t = onRoomFace(terrain, a, to.x, to.z, to.y);
    return Boolean(f && t && f.room === t.room && f.ceiling !== t.ceiling);
}
