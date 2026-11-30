/**
 * Who is outside, and who is resting out of sight (runtime lane; the captures-backfill scale, AnimalDex
 * docs/ark/captures-backfill-dry-run.md §5.5). With captures bringing animals aboard the Ark holds ~3,100 animals
 * at launch and ~9,400 in a year; the scene's per-frame work is linear in the animals drawn one by one. So at most a
 * tier's budget of them are outside at once, the rest resting (a den, a burrow, the shade: out of sight), and the
 * counts stay complete (the snapshot, the HUD and the herds are untouched).
 *
 * The rotation is the same for every viewer: it depends only on the shared clock (epoch seconds), the animals' ids
 * and the budget, never on the camera. Pure, so the map and behaviour lanes can drive it later (`arkOutside` is the
 * one place that says who is out).
 *
 * - Every kind keeps at least one outside (when the budget allows), the rest of the budget shared by size: a kind
 *   with 40 aboard has more out than a kind with 2.
 * - Within a kind, its animals stand on a ring ordered by a hash of their ids; a window of the kind's quota is out,
 *   and every `ARK_REST_STEP_SECONDS` (on the shared clock, at the same instant everywhere) the window moves on by
 *   one: one animal goes in to rest, the next comes out. Each is out for quota × step, then rests.
 * - Nested across tiers: what is out on a smaller budget is out on a larger one too (the window starts at the same
 *   place; a larger quota only extends it), so a phone and a desktop agree on everyone the phone shows.
 * - Pinned animals (the reader's own, a selected or followed one, a replay's) are always out, on top of the budget.
 * - Resting first: a kind's quota is filled from its members not resting at their roost (ring order from the step's
 *   start), then from the resting ones; still shared (the resting flag is) and nested (one ordered list, cut longer
 *   for a larger budget).
 */

import type {QualityTier} from "@/ark-scene/post";

/** Animals drawn one by one, at most, per tier (from the scale runs: 60 fps desktop, 30 fps phone). */
export const ARK_LIVE_BUDGET: Record<QualityTier, number> = {high: 1200, medium: 400, low: 200};

/** How often the rotation moves on (s): the same instant for every viewer. */
export const ARK_REST_STEP_SECONDS = 300;

export type ArkLiveCandidate = {
    id: string;
    /** The kind (a herd's key, else the species): quotas are per kind. */
    group: string;
    /**
     * Settled at its roost now (behaviour's `restingAtRoost(...).resting`, shared: time and ids only). A kind's
     * resting members are the first to sit out, so an animal out of sight is plausibly at home.
     */
    resting?: boolean;
};

/** A stable 32-bit hash of a string (FNV-1a), for the ring order. */
export function arkHash(text: string): number {
    let h = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) {
        h ^= text.charCodeAt(i);
        h = Math.imul(h, 0x01000193);
    }
    return h >>> 0;
}

/**
 * Per kind, how many are out: at least one each (budget allowing), the rest in proportion to the kind's size, never
 * more than it has. Monotone in the budget (a larger budget never takes one out of a kind).
 */
export function arkQuotas(sizes: Map<string, number>, budget: number): Map<string, number> {
    const quotas = new Map<string, number>();
    let total = 0;
    sizes.forEach((n) => {
        total += n;
    });
    if (total <= budget) {
        sizes.forEach((n, key) => quotas.set(key, n));
        return quotas;
    }
    // q(k) = min(n, 1 + floor((n − 1) · k)): the largest k whose sum fits (bisection; the sum only grows with k).
    const sum = (k: number) => {
        let s = 0;
        sizes.forEach((n) => {
            s += Math.min(n, 1 + Math.floor((n - 1) * k));
        });
        return s;
    };
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 40; i++) {
        const mid = (lo + hi) / 2;
        if (sum(mid) <= budget) lo = mid;
        else hi = mid;
    }
    sizes.forEach((n, key) => quotas.set(key, Math.min(n, 1 + Math.floor((n - 1) * lo))));
    return quotas;
}

/** The rotation's step number now (the same for everyone). */
export function arkRestStep(epochSeconds: number): number {
    return Math.floor(epochSeconds / ARK_REST_STEP_SECONDS);
}

/**
 * Who is outside at `epochSeconds` within `budget` (plus `pinned`). Candidates are the animals that would be drawn
 * one by one (the herds' representatives included); anyone not returned rests out of sight.
 */
export function arkOutside(candidates: readonly ArkLiveCandidate[], budget: number, epochSeconds: number, pinned: ReadonlySet<string> = new Set(), isResting?: (candidate: ArkLiveCandidate) => boolean): Set<string> {
    const out = new Set<string>();
    if (candidates.length <= budget) {
        for (const candidate of candidates) out.add(candidate.id);
        pinned.forEach((id) => out.add(id));
        return out;
    }
    const groups = new Map<string, ArkLiveCandidate[]>();
    for (const candidate of candidates) {
        const list = groups.get(candidate.group);
        if (list) list.push(candidate);
        else groups.set(candidate.group, [candidate]);
    }
    const step = arkRestStep(epochSeconds);
    // More kinds than the budget: the kinds themselves take turns (one each out), on their own ring.
    let kinds = Array.from(groups.keys());
    if (kinds.length > budget) {
        const ring = kinds.map((key) => ({key, h: arkHash(`kind:${key}`)})).sort((a, b) => a.h - b.h || (a.key < b.key ? -1 : 1));
        const start = step % ring.length;
        kinds = [];
        for (let i = 0; i < Math.max(budget, 0); i++) kinds.push(ring[(start + i) % ring.length].key);
    }
    const sizes = new Map<string, number>();
    for (const key of kinds) sizes.set(key, groups.get(key)!.length);
    const quotas = arkQuotas(sizes, Math.max(budget, 0));
    for (const key of kinds) {
        const members = groups.get(key)!;
        const quota = quotas.get(key) ?? 0;
        if (quota >= members.length) {
            for (const member of members) out.add(member.id);
            continue;
        }
        const ring = members.map((member) => ({member, h: arkHash(member.id)})).sort((a, b) => a.h - b.h || (a.member.id < b.member.id ? -1 : 1));
        // The window's start: the step, offset per kind so kinds don't share a phase.
        const start = (step + (arkHash(`phase:${key}`) % ring.length)) % ring.length;
        // From the start round the ring: those not resting at their roost first, then the resting ones (asked lazily:
        // only a crowded kind's members are looked at).
        // (Asked in ring order and only until the quota of awake ones is found: the same answer as asking everyone.)
        const awake: string[] = [];
        const settled: string[] = [];
        for (let i = 0; i < ring.length && awake.length < quota; i++) {
            const member = ring[(start + i) % ring.length].member;
            const resting = member.resting ?? (isResting ? isResting(member) : false);
            (resting ? settled : awake).push(member.id);
        }
        for (let i = 0; i < quota; i++) out.add(i < awake.length ? awake[i] : settled[i - awake.length]);
    }
    pinned.forEach((id) => out.add(id));
    return out;
}

// MARK: Rule E (the captures dry run): a zone's visible capacity

/**
 * The map lane's per-zone visible capacity (how many animals a zone's own land shows without crowding; null: no
 * limit). Set once by the map (`setArkZoneCapacity`); the scene applies it before the tier's budget, so it is the same
 * on every device (and the budget's tiers stay nested).
 */
let zoneCapacity: ((zone: string) => number | null) | null = null;
export function setArkZoneCapacity(capacity: ((zone: string) => number | null) | null): void {
    zoneCapacity = capacity;
}
export function arkZoneCapacity(): ((zone: string) => number | null) | null {
    return zoneCapacity;
}

/**
 * Rule E: in a zone holding more than its capacity, the rest rest out of sight, by the same shared rotation (a ring by
 * id hash, moving one on each step; resting members sit out first; pinned ones always stay). Tier-independent.
 */
export function arkWithinCapacity<T extends ArkLiveCandidate & {zone: string}>(candidates: readonly T[], capacity: (zone: string) => number | null, epochSeconds: number, pinned: ReadonlySet<string> = new Set(), isResting?: (candidate: T) => boolean): T[] {
    const byZone = new Map<string, T[]>();
    for (const candidate of candidates) {
        const list = byZone.get(candidate.zone);
        if (list) list.push(candidate);
        else byZone.set(candidate.zone, [candidate]);
    }
    const step = arkRestStep(epochSeconds);
    const kept: T[] = [];
    byZone.forEach((members, zone) => {
        const cap = capacity(zone);
        if (cap === null || members.length <= cap) {
            kept.push(...members);
            return;
        }
        const ring = members.map((member) => ({member, h: arkHash(`zone:${member.id}`)})).sort((a, b) => a.h - b.h || (a.member.id < b.member.id ? -1 : 1));
        const start = (step + (arkHash(`zone:${zone}`) % ring.length)) % ring.length;
        const awake: T[] = [];
        const settled: T[] = [];
        const room = Math.max(cap - members.filter((member) => pinned.has(member.id)).length, 0);
        for (let i = 0; i < ring.length && awake.length < room; i++) {
            const member = ring[(start + i) % ring.length].member;
            if (pinned.has(member.id)) continue;
            const resting = member.resting ?? (isResting ? isResting(member) : false);
            (resting ? settled : awake).push(member);
        }
        kept.push(...members.filter((member) => pinned.has(member.id)), ...[...awake, ...settled].slice(0, room));
    });
    return kept;
}

/**
 * The ids the rotation at `epochSeconds` asks about first, as `arkWithinCapacity` then `arkOutside` would, with every
 * answer not `known` yet taken as "not resting" (mobile performance lane: the scene's warm-up asks these ahead of the
 * step, a few hundred, instead of every animal aboard). Should some turn out resting, the step asks the next ones then.
 *
 * `zonesFirst` (PERF-WEB FRAME-1, a relayout's answers asked in rounds until none is missing): while rule E's own
 * questions are not all answered, only those. Who a crowded zone keeps is known only then, and the budget's questions
 * asked over a zone's guess were not all the rotation's own. So the rounds ask exactly what the rotation asks.
 */
export function arkRestingAsks<T extends ArkLiveCandidate & {zone: string}>(candidates: readonly T[], budget: number, epochSeconds: number, pinned: ReadonlySet<string>, capacity: ((zone: string) => number | null) | null, known: (id: string) => boolean | undefined, zonesFirst = false): string[] {
    const asked: string[] = [];
    const seen = new Set<string>();
    const oracle = (candidate: ArkLiveCandidate) => {
        const answer = known(candidate.id);
        if (answer !== undefined) return answer;
        if (!seen.has(candidate.id)) {
            seen.add(candidate.id);
            asked.push(candidate.id);
        }
        return false;
    };
    const within = capacity ? arkWithinCapacity(candidates, capacity, epochSeconds, pinned, oracle) : candidates;
    if (zonesFirst && asked.length) return asked;
    arkOutside(within, budget, epochSeconds, pinned, oracle);
    return asked;
}
