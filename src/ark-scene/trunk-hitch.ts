/**
 * PC-FEEL #9 (coordinator 70, 2026-12-04: "woodpecker/treecreeper hitch up, nuthatch head-first down ... each with its wild
 * version"). On a tree's trunk a woodpecker, a treecreeper or a woodcreeper goes up in hitches: both feet push off at once,
 * a moment off the bark, a landing with its stiff tail braced, a pause; coming down it backs down tail first the same way.
 * A nuthatch hops too, without its tail, and comes down head first.
 *
 * The figures: a treecreeper's stride is 66 mm, its push-off 0.1375 s, and foraging it climbs 0.1 m/s at 1.5 strides a
 * second (Norberg 1986, Ornis Scandinavica 17:191); a Japanese pygmy woodpecker's climbing strides take 0.14 to 0.21 s
 * (Fujita, Kawakami & Higuchi 2007, Comp Biochem Physiol A 148:802). A stride is held at the treecreeper's share of its
 * body (66 of 125 mm), the hop at the shortest measured (`HOP_S`); no nuthatch figure was found, so it hops by the same rule.
 *
 * The wild one's climb legs (`behaviour-schedule.ts`, `tree-climb.ts`) take `hitchAlong`: a pure function of how far along
 * it is, the same for every viewer. A steered one's drawn height follows its mover's in hops (`TrunkHitch`): the server
 * keeps its height, only the drawing steps, and every viewer steps it from the same heights.
 */

/** How a climber goes on a trunk: in tail-braced hitches (never head down), or in hops (head first down). */
export type TrunkGait = "hitch" | "hop";

const HITCHERS = /woodpecker(?!-finch)|flicker|sapsucker|treecreeper|woodcreeper|scythebill/;
const HOPPERS = /nuthatch/;

/** Its gait on a trunk, or null: it climbs as before (smoothly). */
export function trunkGaitOf(slug: string): TrunkGait | null {
    return HITCHERS.test(slug) ? "hitch" : HOPPERS.test(slug) ? "hop" : null;
}

/** One stride, as a share of its body's length: a treecreeper's 66 mm stride over its 125 mm (Norberg 1986). */
export const STRIDE_BODY = 66 / 125;
/** One hop (s): the shortest measured (a treecreeper's push-off 0.1375 s, a pygmy woodpecker's 0.14 to 0.21 s). */
export const HOP_S = 0.14;

/** Its stride (m) for its body's length (m). */
export function strideOf(length: number): number {
    return Math.max(STRIDE_BODY * length, 0.01);
}

/** The share of each stride's time it is hopping, going `speed` m/s on average: the rest it holds still. */
export function hopShare(speed: number, stride: number): number {
    return Math.min(Math.max((HOP_S * speed) / stride, 0.05), 1);
}

const ease = (k: number) => k * k * (3 - 2 * k);

/**
 * Where it is drawn `s` metres along its way at an even pace, in hitches: each stride hopped through in the first `share`
 * of its time, then held. Never past `total`.
 */
export function hitchAlong(s: number, total: number, stride: number, share: number): number {
    if (!(s > 0)) return 0;
    if (s >= total) return total;
    const n = Math.floor(s / stride);
    const frac = s / stride - n;
    return Math.min(stride * (n + ease(Math.min(frac / share, 1))), total);
}

/**
 * A steered climber's drawn height on its trunk: still, then a hop (`HOP_S`) to where its mover is once that is a stride
 * off, or once its mover has stopped short of one. `down`: its last hop was down. With no stride (0: a smooth climber)
 * it is drawn where its mover is, and `down` is the way it last went.
 */
export class TrunkHitch {
    private drawn: number | null = null;
    private hop: {from: number; to: number; t0: number} | null = null;
    private last = {y: 0, t: 0};
    private wentDown = false;

    constructor(private readonly stride: number, private readonly hopS = HOP_S) {}

    step(y: number, nowS: number): {y: number; down: boolean; hopping: boolean} {
        // (No stride: a smooth climber, drawn where it is, heading the way it last went.)
        if (!(this.stride > 0)) {
            if (this.drawn !== null && Math.abs(y - this.drawn) > 1e-3) this.wentDown = y < this.drawn;
            if (this.drawn === null || Math.abs(y - this.drawn) > 1e-3) this.drawn = y;
            return {y, down: this.wentDown, hopping: false};
        }
        if (this.drawn === null || Math.abs(y - this.drawn) > this.stride * 4) {
            // (Onto a trunk, or set somewhere else: drawn where it is.)
            this.drawn = y;
            this.hop = null;
            this.last = {y, t: nowS};
            return {y, down: this.wentDown, hopping: false};
        }
        if (Math.abs(y - this.last.y) > 1e-4) this.last = {y, t: nowS};
        if (this.hop) {
            const u = (nowS - this.hop.t0) / this.hopS;
            if (u < 1) {
                this.drawn = this.hop.from + (this.hop.to - this.hop.from) * ease(Math.max(u, 0));
                return {y: this.drawn, down: this.wentDown, hopping: true};
            }
            this.drawn = this.hop.to;
            this.hop = null;
        }
        const off = y - this.drawn;
        const stopped = nowS - this.last.t > this.hopS;
        if (Math.abs(off) >= this.stride || (stopped && Math.abs(off) > 0.002)) {
            this.wentDown = off < 0;
            this.hop = {from: this.drawn, to: y, t0: nowS};
        }
        return {y: this.drawn, down: this.wentDown, hopping: this.hop !== null};
    }
}

// MARK: The wild one at its bark

/** Feeding on a trunk, a treecreeper climbs 0.1 m/s (Norberg 1986): 0.8 of its 12.5 cm body a second, held for any size. */
export const FORAGE_BODY_S = 0.1 / 0.125;
/** A bout's slot (s): at most one bout of work on its trunk in each. */
export const WORK_SLOT_S = 45;
/** The longest stretch it works up (a woodpecker) or down (a nuthatch) from its spot (m), and the shortest worth going. */
const WORK_MOST_M = 1;
const WORK_LEAST_M = 0.25;
/** Held at the far end, pecking or probing the bark (s); turning round there (a nuthatch: s). */
const WORK_HOLD_S = 3;
const TURN_S = 0.4;

/** A seeded share (0..1) for (id, k, salt): the same on every machine. */
function shareOf(id: string, k: number, salt: number): number {
    let h = 2166136261 ^ salt;
    for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
    h = Math.imul(h ^ (k | 0), 16777619);
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h ^= h >>> 13;
    return (h >>> 0) / 4294967296;
}

/**
 * A wild woodpecker or nuthatch perched on bark, feeding, works its trunk now and then, on the island's clock: a
 * woodpecker hitches up a stretch at its feeding pace, pecks a while there and backs down to its spot tail first in
 * hitches; a nuthatch hops down head first, probes a while, turns and hops back up. Where it is (m above its spot, its
 * heading: 0 up the trunk, pi head down) or null: at its spot. `up`, `down`: the trunk there is (m above and below it).
 */
export function trunkWorkAt(id: string, epoch: number, gait: TrunkGait, length: number, room: {up: number; down: number}): {dy: number; heading: number; moving: boolean} | null {
    const k = Math.floor(epoch / WORK_SLOT_S);
    const want = WORK_LEAST_M + (WORK_MOST_M - WORK_LEAST_M) * shareOf(id, k, 1);
    const span = Math.min(want, gait === "hitch" ? room.up : room.down);
    if (span < WORK_LEAST_M) return null;
    const v = FORAGE_BODY_S * Math.max(length, 0.05);
    const stride = strideOf(length);
    const share = hopShare(v, stride);
    const leg = span / v;
    const bout = 2 * leg + WORK_HOLD_S;
    if (bout >= WORK_SLOT_S) return null;
    const t = epoch - k * WORK_SLOT_S - (WORK_SLOT_S - bout) * shareOf(id, k, 2);
    if (t < 0 || t >= bout) return null;
    const out = (s: number) => hitchAlong(s, span, stride, share);
    const sign = gait === "hitch" ? 1 : -1;
    if (t < leg) return {dy: sign * out(v * t), heading: gait === "hitch" ? 0 : Math.PI, moving: true};
    if (t < leg + WORK_HOLD_S) {
        // (A nuthatch turns round at the end of its hold, to come back up head first.)
        const turn = gait === "hop" ? Math.min(Math.max((t - leg - (WORK_HOLD_S - TURN_S)) / TURN_S, 0), 1) : 0;
        return {dy: sign * span, heading: gait === "hitch" ? 0 : Math.PI * (1 - ease(turn)), moving: false};
    }
    // (Back to its spot: a woodpecker backing down tail first, a nuthatch up head first.)
    return {dy: sign * (span - out(v * (t - leg - WORK_HOLD_S))), heading: 0, moving: true};
}
