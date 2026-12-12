/**
 * C34-ANIM: paired moves between two animals (switch `ark_anim_contact`): a timeline both bodies read from the same
 * clock, so a lunge and the blow it lands are one moment for both, on every screen.
 *
 *   nuzzle   heads together, a slow rub (pairs, a mother and her young, grooming partners)
 *   spar     alternating lunges, each landing a blow on the other (play fights, contests); the style is the species'
 *            own (`species.ts` fightStyleOf: butt, rear, bite, peck, wrestle)
 *   grapple  both rear and lock, shoving in turns (bears, big cats, primates, horses, kangaroos rear; others lean in)
 *   pin      the first holds the second down, which struggles under it
 *   carry    the first carries the second (prey, a pup) in its mouth; the second hangs limp
 *
 * Positions are the schedule's (or a film's pins): `pairSpacing` says where to stand them. The pair poses bodies,
 * aims heads at each other and fires the receiver's hit reactions at each contact. It never moves a root.
 */

import {unitOf, type PairCue, type PairKind} from "@/ark-scene/anim/cues";
import type {AnimSpecies, FightStyle} from "@/ark-scene/anim/species";

/** Where the two stand for a move: the distance between their roots (m) and the second's heading against the first's. */
export function pairSpacing(lenA: number, lenB: number, kind: PairKind): {distance: number; facing: "toward" | "same" | "across"} {
    switch (kind) {
        case "nuzzle":
            return {distance: (lenA + lenB) * 0.36, facing: "toward"};
        case "spar":
            return {distance: (lenA + lenB) * 0.5, facing: "toward"};
        case "grapple":
            return {distance: (lenA + lenB) * 0.34, facing: "toward"};
        case "pin":
            return {distance: lenA * 0.25, facing: "across"};
        case "carry":
            return {distance: lenA * 0.55, facing: "across"};
    }
}

/** A spar's period (s) for a body length: small animals spar fast. */
export const sparPeriod = (len: number, seed: number) => (0.9 + 0.5 * seed) * Math.min(Math.max(len, 0.1), 3) ** 0.3;

/** Builds a pair's timeline (its contacts: blows for spar, grapple and pin; none for nuzzle or carry). */
export function makePair(kind: PairKind, a: string, b: string, at: number, seconds: number, seed: number, lenA = 1): PairCue {
    const contacts: number[] = [];
    const s = unitOf(`${a}|${b}|${kind}|${seed}`);
    if (kind === "spar") {
        const period = sparPeriod(lenA, s);
        for (let k = 0, t = at + 0.6; t + period < at + seconds; k++, t += period * (0.9 + 0.2 * unitOf(`${s}:${k}`))) contacts.push(t + period * 0.55);
    } else if (kind === "grapple") {
        for (let t = at + 1.1; t < at + seconds - 0.5; t += 0.85 + 0.25 * unitOf(`${s}:${Math.round(t * 10)}`)) contacts.push(t);
    } else if (kind === "pin") {
        for (let t = at + 0.5; t < at + seconds - 0.3; t += 0.6 + 0.4 * unitOf(`${s}:${Math.round(t * 10)}`)) contacts.push(t);
    }
    return {kind, a, b, at, seconds, seed, contacts};
}

/** Who strikes at contact `k`: in a spar they take turns (the first leads); in a grapple both shove; in a pin the one beneath kicks. */
export function attackerOf(cue: PairCue, k: number): string {
    if (cue.kind === "spar" || cue.kind === "grapple") return k % 2 === 0 ? cue.a : cue.b;
    return cue.b;
}

/** A body attitude, on top of the frame (all angles radians, distances in body lengths). */
export type PairPose = {
    /** The chest pitched down toward the partner (+ down) and the whole body slid toward it. */
    lean: number;
    fwd: number;
    /** The chest reared up (+ up), the fore legs with it. */
    rear: number;
    /** The head pitched down (a butt, a bite at the throat, a nuzzle), and a sideways rub. */
    headDown: number;
    headYaw: number;
    /** The whole body rolled over (+ onto its left side): one pinned, one carried. */
    roll: number;
    /** It looks at the partner (0-1). */
    look: number;
};

const ZERO: PairPose = {lean: 0, fwd: 0, rear: 0, headDown: 0, headYaw: 0, roll: 0, look: 0};
const ease = (k: number) => {
    const c = Math.min(Math.max(k, 0), 1);
    return c * c * (3 - 2 * c);
};

/** The style's lunge: how it leads with its body. */
function lunge(style: FightStyle, sp: AnimSpecies, k: number): Partial<PairPose> {
    // k: 0 wind-up start, 0.45 the lunge, 0.55 the contact, 1 recovered.
    const wind = ease(k / 0.45) * (1 - ease((k - 0.45) / 0.1));
    const strike = ease((k - 0.42) / 0.13) * (1 - ease((k - 0.62) / 0.38));
    switch (style) {
        case "butt":
            return {fwd: -0.08 * wind + 0.18 * strike, headDown: 0.35 * wind + 0.7 * strike, lean: 0.14 * strike};
        case "rear":
            return {rear: sp.rear * (0.8 * wind + 0.5 * strike), fwd: -0.04 * wind + 0.12 * strike, lean: -0.05 * wind + 0.12 * strike};
        case "bite":
            return {fwd: -0.05 * wind + 0.16 * strike, headDown: 0.1 * wind + 0.2 * strike, lean: 0.12 * strike};
        case "peck":
            return {rear: 0.25 * wind, fwd: 0.18 * strike, headDown: 0.5 * strike, lean: 0.2 * strike};
        case "wrestle":
            return {rear: sp.rear * wind, fwd: 0.1 * strike, lean: 0.1 * strike, headYaw: 0.3 * strike};
        default:
            return {};
    }
}

/** One animal's attitude in a pair at `now` (zero outside it, eased in and out over half a second). */
export function pairPose(cue: PairCue, id: string, now: number, sp: AnimSpecies): PairPose {
    const u = now - cue.at;
    if (u < 0 || u > cue.seconds) return ZERO;
    const env = ease(u / 0.5) * ease((cue.seconds - u) / 0.5);
    const first = id === cue.a;
    const s = unitOf(`${cue.a}|${cue.b}|${cue.kind}|${cue.seed}`);
    const out: PairPose = {...ZERO, look: env};
    switch (cue.kind) {
        case "nuzzle": {
            out.lean = 0.1 * env;
            out.fwd = 0.03 * env;
            out.headDown = 0.12 * env;
            out.headYaw = 0.16 * Math.sin((u * 0.55 + (first ? 0 : 0.5)) * Math.PI * 2) * env;
            break;
        }
        case "spar": {
            // The nearest contact: its striker lunges; the other braces (its recoil is the hit layer's).
            let best = -1;
            for (let k = 0; k < cue.contacts.length; k++) if (Math.abs(cue.contacts[k] - now) < Math.abs((cue.contacts[best] ?? Infinity) - now)) best = k;
            if (best >= 0) {
                const period = cue.contacts.length > 1 ? (cue.contacts[cue.contacts.length - 1] - cue.contacts[0]) / (cue.contacts.length - 1) : sparPeriod(1, s);
                const k = (now - cue.contacts[best]) / period + 0.55;
                if (attackerOf(cue, best) === id) Object.assign(out, scale(lunge(sp.fight, sp, k), env));
                else {
                    out.lean = 0.06 * env;
                    out.headDown = (sp.fight === "butt" ? 0.35 : 0.1) * env;
                    if (sp.fight === "rear" || sp.fight === "wrestle") out.rear = sp.rear * 0.35 * env;
                }
                out.look = env;
            }
            break;
        }
        case "grapple": {
            const up = ease(u / 0.8) * ease((cue.seconds - u) / 0.6);
            const shove = Math.sin((u * 1.15 + (first ? 0 : 0.5)) * Math.PI * 2);
            out.rear = sp.rear * (0.85 + 0.1 * shove) * up;
            out.fwd = (0.07 + 0.03 * shove) * up;
            out.lean = (sp.fight === "rear" ? 0.05 : 0.12) * up;
            out.headDown = 0.15 * up;
            out.headYaw = 0.2 * Math.sin(u * 2.1 + s * 6.28) * up;
            break;
        }
        case "pin": {
            if (first) {
                out.lean = 0.32 * env;
                out.fwd = 0.12 * env;
                out.headDown = 0.35 * env;
            } else {
                const kick = Math.max(Math.sin(u * 7.5 + s * 6.28), 0) * 0.12;
                out.roll = (1.25 + kick) * env * (s < 0.5 ? 1 : -1);
                out.headDown = -0.25 * env;
            }
            break;
        }
        case "carry": {
            if (first) {
                out.headDown = -0.12 * env;
                out.lean = -0.04 * env;
            } else {
                out.roll = 1.45 * env * (s < 0.5 ? 1 : -1);
                out.headDown = 0.6 * env;
                out.look = 0;
            }
            break;
        }
    }
    return out;
}

function scale(p: Partial<PairPose>, k: number): Partial<PairPose> {
    const out: Partial<PairPose> = {};
    for (const [key, v] of Object.entries(p)) (out as Record<string, number>)[key] = (v as number) * k;
    return out;
}

/** The pair cues an animal is in at `now`. */
export function pairsOf(pairs: readonly PairCue[], id: string, now: number): PairCue[] {
    return pairs.filter((p) => (p.a === id || p.b === id) && now >= p.at - 0.1 && now <= p.at + p.seconds + 0.1);
}

/** The partner's id in a pair. */
export const partnerOf = (cue: PairCue, id: string) => (cue.a === id ? cue.b : cue.a);
