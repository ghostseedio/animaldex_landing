/**
 * C34-ANIM: what the body layers are asked to do, per animal, on the shared clock (epoch seconds). The engine and
 * the scene narrate: a hunt's catch, a contest, a death event, a film's staging (the harness) put cues here; the
 * layers (`layers.ts`) play them on whatever pose the gaits and clips made. Nothing here moves an animal's root.
 *
 * Every cue is a pure function of its inputs and the clock, so every viewer sees the same.
 */

export type Vec3 = {x: number; y: number; z: number};

export type LookCue = {target: string | Vec3; weight: number; since: number};
/** A blow: when, the world direction it travels (unit x, z), how hard (0-1). */
export type HitCue = {at: number; dx: number; dz: number; strength: number};
export type DeathStyle = "side" | "front" | "drop";
export type DeathCue = {at: number; style: DeathStyle; side: 1 | -1};
export type PairKind = "nuzzle" | "spar" | "grapple" | "pin" | "carry";
export type PairCue = {kind: PairKind; a: string; b: string; at: number; seconds: number; seed: number; contacts: number[]};
/** A solo move the rig has no clip for, played procedurally (`acts.ts`). */
export type SoloKind = "strike" | "crouch" | "bow" | "rear" | "stoop";
export type SoloCue = {kind: SoloKind; at: number; seconds: number};

/**
 * A catch decided by contact (`layers.ts`): the predator's jaw or a fore paw reaching the prey's body (within `radius`
 * of its body capsule, metres) is the catch, never a timer. On that frame the prey takes the blow, bleeds and (with
 * `die`) goes down. `done` holds when it happened and where.
 */
export type CatchCue = {predator: string; prey: string; radius: number | null; die: boolean; style: DeathStyle; since: number; done: {at: number; point: Vec3; by: "jaw" | "paw"} | null};
/** What happened, for the film's sound and edit (`events()`): a blow, a catch, a death, a pair's contact. */
export type AnimEvent = {t: number; kind: "contact" | "blow" | "catch" | "death" | "lunge" | "rear" | "spray" | "stoop" | "strike" | "feathers" | "trip" | "dust"; a: string; b: string | null; strength: number; point: Vec3 | null};
/** A wound to put on a body: a world point (taken into the body's rest pose on its next frame), how much, a spray. */
export type WoundCue = {point: Vec3 | null; spot: "neck" | "rump" | "shoulder" | "flank" | null; amount: number; spray: boolean; dx: number; dz: number; at: number; side?: 1 | -1};

export const animCues = {
    looks: new Map<string, LookCue>(),
    hits: new Map<string, HitCue[]>(),
    deaths: new Map<string, DeathCue>(),
    pairs: [] as PairCue[],
    acts: new Map<string, SoloCue>(),
    catches: [] as CatchCue[],
    /** Staged animals the scene must not push apart (`index.ts` keepApart): a film's cast on its marks. */
    holds: new Set<string>(),
    /** Wounds waiting for the body's next frame (blood layer). */
    wounds: new Map<string, WoundCue[]>(),
    /** Blood on a hunter's muzzle (bite) or fore paws (claws), 0-1. */
    muzzles: new Map<string, {amount: number; paws: number}>(),
    events: [] as AnimEvent[]
};

const EVENTS_KEPT = 400;
export function addEvent(e: AnimEvent): void {
    animCues.events.push(e);
    if (animCues.events.length > EVENTS_KEPT) animCues.events.splice(0, animCues.events.length - EVENTS_KEPT);
}

export function addWound(id: string, w: WoundCue): void {
    const list = animCues.wounds.get(id) ?? [];
    list.push(w);
    animCues.wounds.set(id, list);
}

/** Whether a cue holds this animal on its mark this frame (a pair, a catch in play, or the stager's hold). */
export function animHeld(id: string, now: number): boolean {
    if (animCues.holds.has(id)) return true;
    for (const c of animCues.catches) if ((c.predator === id || c.prey === id) && (!c.done || now - c.done.at < 30)) return true;
    for (const p of animCues.pairs) if ((p.a === id || p.b === id) && now >= p.at - 1 && now <= p.at + p.seconds + 1) return true;
    return false;
}

/** How long a hit stays worth reading (its spring has settled well before). */
export const HIT_SECONDS = 2.5;

export function setLook(id: string, target: string | Vec3 | null, weight = 1, now = Date.now() / 1000): void {
    if (target === null || weight <= 0) animCues.looks.delete(id);
    else animCues.looks.set(id, {target, weight: Math.min(weight, 1), since: now});
}

export function addHit(id: string, hit: HitCue): void {
    const list = (animCues.hits.get(id) ?? []).filter((h) => h.at > hit.at - HIT_SECONDS * 4);
    list.push(hit);
    list.sort((p, q) => p.at - q.at);
    animCues.hits.set(id, list);
}

/** The hits that have landed and are still playing out at `now`. */
export function hitsNow(id: string, now: number): HitCue[] {
    const list = animCues.hits.get(id);
    if (!list) return [];
    return list.filter((h) => h.at <= now && now - h.at < HIT_SECONDS);
}

export function setDeath(id: string, death: DeathCue | null): void {
    if (death) animCues.deaths.set(id, death);
    else animCues.deaths.delete(id);
}

/** A seeded unit number (FNV-1a of the key): the same everywhere. */
export function unitOf(key: string): number {
    let h = 2166136261;
    for (let i = 0; i < key.length; i++) {
        h ^= key.charCodeAt(i);
        h = Math.imul(h, 16777619);
    }
    return (h >>> 0) / 4294967296;
}

export function clearAnimCues(): void {
    animCues.looks.clear();
    animCues.hits.clear();
    animCues.deaths.clear();
    animCues.pairs.length = 0;
    animCues.acts.clear();
    animCues.catches.length = 0;
    animCues.holds.clear();
    animCues.wounds.clear();
    animCues.muzzles.clear();
    animCues.events.length = 0;
}
