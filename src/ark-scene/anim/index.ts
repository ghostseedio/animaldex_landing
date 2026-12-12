/**
 * C34-ANIM: the animation foundation's public interface (docs/ark/anim-foundation.md).
 *
 * The scene (`index.ts`) passes each rigged animal's `AnimFrame` to the locomotion layer, asks `solveLook` for its
 * head's share of a look, and registers the locator. Narrators (the engine's acts, lane C34-TALES' performance layer,
 * C34-VIRAL's films) put cues in with the functions here, or in development through `__arkDebug.anim`.
 */

import {addHit, animCues, clearAnimCues, setDeath, setLook, type DeathStyle, type PairKind, type SoloKind, type Vec3} from "@/ark-scene/anim/cues";
import {soloSeconds} from "@/ark-scene/anim/acts";
import {makePair, pairSpacing} from "@/ark-scene/anim/contact";
import {locateAnimal} from "@/ark-scene/anim/look";
import {animOn, ANIM_SWITCHES} from "@/ark-scene/anim/switches";

export {animLayer, type AnimFrame} from "@/ark-scene/anim/layers";
export {solveLook, setAnimLocator, headPointOf, lookNow} from "@/ark-scene/anim/look";
export {animOn, anyAnimOn, loadAnimSwitches, ANIM_SWITCHES, animFlagKey} from "@/ark-scene/anim/switches";
export {pairSpacing, makePair} from "@/ark-scene/anim/contact";
export {soloForAct, soloPose, soloSeconds} from "@/ark-scene/anim/acts";
export {animCues, setLook, addHit, setDeath, clearAnimCues} from "@/ark-scene/anim/cues";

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

const nowS = () => Date.now() / 1000;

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
    },
    die: (id: string, style: DeathStyle = "side", opts: {at?: number; side?: 1 | -1} = {}) => setDeath(id, {at: opts.at ?? nowS(), style, side: opts.side ?? 1}),
    revive: (id: string) => setDeath(id, null),
    pair: (a: string, b: string, kind: PairKind, opts: {at?: number; seconds?: number; seed?: number} = {}) => {
        const lenA = locateAnimal(a)?.length ?? 1;
        const cue = makePair(kind, a, b, opts.at ?? nowS(), opts.seconds ?? 8, opts.seed ?? 0, lenA);
        animCues.pairs.push(cue);
        return {contacts: cue.contacts, ends: cue.at + cue.seconds};
    },
    pairSpacing: (a: string, b: string, kind: PairKind) => pairSpacing(locateAnimal(a)?.length ?? 1, locateAnimal(b)?.length ?? 1, kind),
    act: (id: string, kind: SoloKind, opts: {at?: number; seconds?: number} = {}) => {
        animCues.acts.set(id, {kind, at: opts.at ?? nowS(), seconds: opts.seconds ?? soloSeconds(kind, locateAnimal(id)?.length ?? 1)});
    },
    clear: () => clearAnimCues(),
    cues: () => ({looks: Object.fromEntries(animCues.looks), deaths: Object.fromEntries(animCues.deaths), pairs: animCues.pairs.length})
};
