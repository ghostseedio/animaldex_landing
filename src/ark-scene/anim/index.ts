/**
 * C34-ANIM: the animation foundation's public interface (docs/ark/anim-foundation.md).
 *
 * The scene (`index.ts`) passes each rigged animal's `AnimFrame` to the locomotion layer, asks `solveLook` for its
 * head's share of a look, and registers the locator. Narrators (the engine's acts, lane C34-TALES' performance layer,
 * C34-VIRAL's films) put cues in with the functions here, or in development through `__arkDebug.anim`.
 */

import {addEvent, addHit, addWound, animCues, clearAnimCues, setDeath, setLook, type AnimEvent, type DeathStyle, type PairKind, type SoloKind, type Vec3} from "@/ark-scene/anim/cues";
import {animBlood} from "@/ark-scene/anim/blood";
import {animBurst, type BurstKind} from "@/ark-scene/anim/burst";
import {animSpeciesSeen} from "@/ark-scene/anim/layers";
import {attackerOf} from "@/ark-scene/anim/contact";
import {soloSeconds} from "@/ark-scene/anim/acts";
import {makePair, pairSpacing} from "@/ark-scene/anim/contact";
import {locateAnimal} from "@/ark-scene/anim/look";
import {animOn, ANIM_SWITCHES} from "@/ark-scene/anim/switches";

export {animLayer, type AnimFrame} from "@/ark-scene/anim/layers";
export {solveLook, setAnimLocator, headPointOf, lookNow} from "@/ark-scene/anim/look";
export {animOn, anyAnimOn, loadAnimSwitches, ANIM_SWITCHES, animFlagKey} from "@/ark-scene/anim/switches";
export {pairSpacing, makePair} from "@/ark-scene/anim/contact";
export {soloForAct, soloPose, soloSeconds} from "@/ark-scene/anim/acts";
export {animCues, setLook, addHit, setDeath, clearAnimCues, animHeld, addWound, addEvent} from "@/ark-scene/anim/cues";
export {animBlood} from "@/ark-scene/anim/blood";
export {animBurst} from "@/ark-scene/anim/burst";

const CLIPS = new WeakMap<object, ReadonlySet<string>>();
/** A rig model's clip names as a set (cached per model). */
export function clipSetOf(model: {clips: Record<string, unknown>}): ReadonlySet<string> {
    let s = CLIPS.get(model);
    if (!s) {
        s = new Set(Object.keys(model.clips));
        CLIPS.set(model, s);
    }
    return s;
}

/** The shared clock the layers play on (epoch seconds): the scene's world clock (`index.ts` sets it; a replay's own). */
let clock: () => number = () => Date.now() / 1000;
export function setAnimClock(fn: () => number): void {
    clock = fn;
}
const nowS = () => clock();

/** Every event so far, a pair's scheduled contacts included (for a film's sound and edit), in time order. */
export function animEvents(since = -Infinity): AnimEvent[] {
    const out: AnimEvent[] = animCues.events.filter((e) => e.t >= since);
    for (const p of animCues.pairs) {
        p.contacts.forEach((t, k) => {
            if (t < since) return;
            const a = attackerOf(p, k);
            out.push({t, kind: "contact", a, b: a === p.a ? p.b : p.a, strength: p.kind === "spar" ? 0.55 : p.kind === "grapple" ? 0.45 : 0.3, point: null});
        });
        if (p.kind === "grapple" && p.at >= since) out.push({t: p.at, kind: "rear", a: p.a, b: p.b, strength: 0.6, point: null});
    }
    return out.sort((x, y) => x.t - y.t);
}

/** A blow from a world point or along a world yaw, as a unit direction it travels at the receiver. */
function blowDirection(id: string, from: {x: number; z: number} | number): {dx: number; dz: number} {
    if (typeof from === "number") return {dx: Math.sin(from), dz: Math.cos(from)};
    const at = locateAnimal(id);
    if (!at) return {dx: 0, dz: -1};
    const l = Math.hypot(at.x - from.x, at.z - from.z) || 1;
    return {dx: (at.x - from.x) / l, dz: (at.z - from.z) / l};
}

/** The development hooks (`__arkDebug.anim`); the same calls a narrator makes. */
export const animDebug = {
    switches: () => Object.fromEntries(ANIM_SWITCHES.map((k) => [k, animOn(k)])),
    lookAt: (id: string, target: string | Vec3 | null, weight = 1) => setLook(id, target, weight, nowS()),
    hitReact: (id: string, from: {x: number; z: number} | number, strength = 0.6, at = nowS()) => {
        const {dx, dz} = blowDirection(id, from);
        addHit(id, {at, dx, dz, strength: Math.min(Math.max(strength, 0), 1)});
        addEvent({t: at, kind: "blow", a: "", b: id, strength, point: null});
    },
    die: (id: string, style: DeathStyle = "side", opts: {at?: number; side?: 1 | -1} = {}) => setDeath(id, {at: opts.at ?? nowS(), style, side: opts.side ?? 1}),
    revive: (id: string) => setDeath(id, null),
    pair: (a: string, b: string, kind: PairKind, opts: {at?: number; seconds?: number; seed?: number} = {}) => {
        const lenA = locateAnimal(a)?.length ?? 1;
        const cue = makePair(kind, a, b, opts.at ?? nowS(), opts.seconds ?? 8, opts.seed ?? 0, lenA);
        animCues.pairs.push(cue);
        return {contacts: cue.contacts, ends: cue.at + cue.seconds};
    },
    pairSpacing: (a: string, b: string, kind: PairKind) => pairSpacing(locateAnimal(a)?.length ?? 1, locateAnimal(b)?.length ?? 1, kind, Boolean(animSpeciesSeen.get(a)?.upright && animSpeciesSeen.get(b)?.upright)),
    /**
     * A catch decided by contact: from now, the first frame the predator's jaw or a fore paw reaches the prey's body
     * (within `radius` m) it takes the blow, bleeds (with `ark_anim_blood`) and, with `die`, goes down. The pair are held
     * on their own paths (never pushed apart) until 30 s after it.
     */
    catchOnContact: (predator: string, prey: string, opts: {radius?: number; die?: boolean; style?: DeathStyle} = {}) => {
        animCues.catches = animCues.catches.filter((c) => !(c.predator === predator && c.prey === prey));
        animCues.catches.push({predator, prey, radius: opts.radius ?? null, die: opts.die ?? true, style: opts.style ?? "side", since: nowS(), done: null});
    },
    /** When (and where, and with what) a contact catch happened, or null while it has not. */
    caught: (predator: string, prey: string) => animCues.catches.find((c) => c.predator === predator && c.prey === prey)?.done ?? null,
    /** Holds an animal on its mark (the scene never pushes it off a neighbour), or lets it go. */
    hold: (id: string, on = true) => {
        if (on) animCues.holds.add(id);
        else animCues.holds.delete(id);
    },
    /** A wound: at a named spot or a world point, how much (0-1), with a burst of droplets along the blow. */
    blood: (id: string, opts: {spot?: "neck" | "rump" | "shoulder" | "flank"; point?: Vec3; amount?: number; spray?: boolean; from?: {x: number; z: number} | number; side?: 1 | -1} = {}) => {
        const {dx, dz} = opts.from !== undefined ? blowDirection(id, opts.from) : {dx: 0, dz: -1};
        addWound(id, {point: opts.point ?? null, spot: opts.point ? null : opts.spot ?? "neck", amount: opts.amount ?? 0.8, spray: opts.spray ?? false, dx, dz, at: nowS(), ...(opts.side ? {side: opts.side} : {})});
    },
    /** Blood on a hunter's muzzle (and its fore paws), 0-1. */
    muzzle: (id: string, amount = 1, paws = amount * 0.5) => animCues.muzzles.set(id, {amount, paws}),
    events: (since?: number) => animEvents(since),
    bloodCounts: () => animBlood.counts(),
    act: (id: string, kind: SoloKind, opts: {at?: number; seconds?: number} = {}) => {
        animCues.acts.set(id, {kind, at: opts.at ?? nowS(), seconds: opts.seconds ?? soloSeconds(kind, locateAnimal(id)?.length ?? 1)});
    },
    /**
     * A burst (`ark_anim_burst`): dust where a runner kicks off or goes down, feathers where talons strike a bird. At a
     * world point, `size` m across (or the struck bird's length), along a blow (`from` a point, or a yaw), seeded. It
     * also goes in the events (for the sound): "dust" or "feathers", by `a` on `b`.
     */
    burst: (kind: BurstKind, point: Vec3, opts: {size?: number; amount?: number; from?: {x: number; z: number} | number; colors?: number[]; seed?: number; at?: number; a?: string; b?: string | null} = {}) => {
        let dx = 0, dz = 0;
        if (typeof opts.from === "number") {
            dx = Math.sin(opts.from);
            dz = Math.cos(opts.from);
        } else if (opts.from) {
            const l = Math.hypot(point.x - opts.from.x, point.z - opts.from.z) || 1;
            dx = (point.x - opts.from.x) / l;
            dz = (point.z - opts.from.z) / l;
        }
        const at = opts.at ?? nowS();
        animBurst.add({kind, x: point.x, y: point.y, z: point.z, size: opts.size ?? 1, amount: opts.amount ?? 1, dx, dz, colors: opts.colors, seed: opts.seed ?? 1, at});
        addEvent({t: at, kind, a: opts.a ?? "", b: opts.b ?? null, strength: opts.amount ?? 1, point});
    },
    /** A story's own event for the film's sound and edit (a stoop begun, a strike, a trip), by `a` on `b`. */
    event: (kind: "stoop" | "strike" | "trip" | "dust" | "feathers", a: string, b: string | null = null, opts: {at?: number; strength?: number; point?: Vec3 | null} = {}) =>
        addEvent({t: opts.at ?? nowS(), kind, a, b, strength: opts.strength ?? 1, point: opts.point ?? null}),
    clear: () => {
        clearAnimCues();
        animBlood.clear();
        animBurst.clear();
    },
    cues: () => ({looks: Object.fromEntries(animCues.looks), deaths: Object.fromEntries(animCues.deaths), pairs: animCues.pairs.length})
};
