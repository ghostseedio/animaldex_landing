/**
 * The area of interest (docs/ark/player-control-contract.md §6.5): which controlled animals a socket is told about
 * (`joined` on entering, `left` on leaving), gets poses for (SNAPSHOT entities, nearest first, at most its tier's cap)
 * and hears the acts of (outcomes, voids, narration, presence changes). Nothing about a controlled animal reaches a socket
 * whose area does not hold it, so live presence (decision 531) is published only near the animal.
 *
 * - A socket's own animal is always in its area, first.
 * - A controller's area is centred on its own animal; a watcher's on its `view` (`r` default 200 m, clamped 10–1000).
 * - A socket with neither (a page that has not said where it looks yet) sees the whole island, nearest the middle first.
 * - An animal the socket already knows stays until `KEEP_MARGIN_M` beyond the circle, and keeps its place against a
 *   newcomer that is less than `KEEP_PREFER_M` nearer, so `joined`/`left` do not flicker at an edge.
 *
 * Pure: no Node, no DOM.
 */

export const VIEW_R_DEFAULT = 200;
export const VIEW_R_MIN = 10;
export const VIEW_R_MAX = 1000;
/** A known animal leaves the area only this far (m) beyond the view circle. */
export const KEEP_MARGIN_M = 20;
/** A known animal keeps its place in a full area against a newcomer less than this much (m) nearer. */
export const KEEP_PREFER_M = 1;

export type View = {x: number; z: number; r: number};
/** A controlled animal where the room last accepted it. */
export type Spot = {idx: number; x: number; z: number};

export function clampRadius(r: number | null | undefined): number {
    if (typeof r !== "number" || !Number.isFinite(r)) return VIEW_R_DEFAULT;
    return Math.min(Math.max(r, VIEW_R_MIN), VIEW_R_MAX);
}

/**
 * The animals a socket's area holds, as idx, its own first and then nearest first, at most `cap` in all.
 * `own` is the socket's own animal (a controller), `view` its last view (a watcher's camera; a controller's radius).
 */
export function chooseArea(own: Spot | null, view: View | null, spots: readonly Spot[], known: ReadonlySet<number>, cap: number): number[] {
    const out: number[] = [];
    if (own) out.push(own.idx);
    if (cap <= out.length) return out.slice(0, Math.max(cap, own ? 1 : 0));
    const centre = own ?? view;
    const r = own ? clampRadius(view?.r) : view ? clampRadius(view.r) : Infinity;
    const cx = centre ? centre.x : 0;
    const cz = centre ? centre.z : 0;
    const near: Array<{idx: number; d: number}> = [];
    for (const s of spots) {
        if (own && s.idx === own.idx) continue;
        const d = Math.hypot(s.x - cx, s.z - cz);
        const knownHere = known.has(s.idx);
        if (d > r + (knownHere ? KEEP_MARGIN_M : 0)) continue;
        near.push({idx: s.idx, d: knownHere ? d - KEEP_PREFER_M : d});
    }
    near.sort((a, b) => a.d - b.d || a.idx - b.idx);
    for (let i = 0; i < near.length && out.length < cap; i++) out.push(near[i].idx);
    return out;
}

/** Each socket's area: what it was last told about (`joined` sent, `left` not yet). */
export class AreaTracker {
    private readonly areas = new Map<number, Set<number>>();

    open(client: number): void {
        if (!this.areas.has(client)) this.areas.set(client, new Set());
    }

    close(client: number): void {
        this.areas.delete(client);
    }

    known(client: number): ReadonlySet<number> {
        return this.areas.get(client) ?? EMPTY;
    }

    knows(client: number, idx: number): boolean {
        return this.areas.get(client)?.has(idx) ?? false;
    }

    /** Set a socket's area to `chosen`: what entered (to be told `joined`) and what left (`left`). */
    set(client: number, chosen: readonly number[]): {entered: number[]; left: number[]} {
        let area = this.areas.get(client);
        if (!area) this.areas.set(client, (area = new Set()));
        const next = new Set(chosen);
        const left = Array.from(area).filter((idx) => !next.has(idx));
        const entered = chosen.filter((idx) => !area!.has(idx));
        for (const idx of left) area.delete(idx);
        for (const idx of entered) area.add(idx);
        return {entered, left};
    }

    /** An animal gone (released): the sockets that knew it, from which it is removed. */
    drop(idx: number): number[] {
        const out: number[] = [];
        for (const [client, area] of Array.from(this.areas)) {
            if (area.delete(idx)) out.push(client);
        }
        return out;
    }

    /** The sockets whose area holds any of these animals. */
    audience(idxs: ReadonlyArray<number | null | undefined>): number[] {
        const wanted = idxs.filter((i): i is number => typeof i === "number");
        if (!wanted.length) return [];
        const out: number[] = [];
        for (const [client, area] of Array.from(this.areas)) {
            if (wanted.some((idx) => area.has(idx))) out.push(client);
        }
        return out;
    }
}

const EMPTY: ReadonlySet<number> = new Set<number>();
