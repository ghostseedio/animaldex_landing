/**
 * How many of the town's animals join the one world at a time after its attach (decision 153: a few hundred at a time,
 * each batch in an idle moment of its own; `index.ts` attachIsland).
 *
 * PERF 12-18 (perf audit 12-17, B2): each batch is one lay-out of the roster, and its cost is mostly the newcomers': once
 * the town's behaviour world is in, each joiner's day is worked out as it joins (its trip, `newEntry`, and whether it
 * rests at its roost this step, `runtime.outside`), a few milliseconds each and cold. Joined 450 at a time those were
 * single tasks of 0.6-1.3 s on an M3 Max (the live Ark's 1,360 town animals: 814, 587 and 1,339 ms; 0.54 and 0.83 s
 * in the audit). A batch is now as many as fit a time budget at the last batch's pace (fewer from the start when the
 * town's world is in: 573 ms for the first, cold batch, then 50-273 ms each), and the most stays 450 while joining is
 * cheap (the town's world not in yet: the joiners stand at their places until it is). The lay-out itself is unchanged,
 * and the last one is of the whole read, as before: every place, schedule and pin is the same once the town has joined.
 */

/** The most that join at once (the batch before PERF 12-18). */
export const TOWN_JOIN_MOST = 450;
/** The fewest that join at once (each lay-out also costs a little for the whole roster: not too many of them). */
export const TOWN_JOIN_LEAST = 120;
/** About this long a batch's lay-out (ms, at the last batch's pace). */
export const TOWN_JOIN_BUDGET_MS = 150;

/** The first batch: the most, or the fewest when the town's behaviour world is in (each joiner's day worked out as it joins). */
export function firstTownJoin(townScheduled: boolean): number {
    return townScheduled ? TOWN_JOIN_LEAST : TOWN_JOIN_MOST;
}

/**
 * The next batch after one of `size` animals whose lay-out took `ms`: as many as the budget holds at that pace, within
 * the bounds. `nowScheduled`: the town's behaviour world came in since that batch (its pace says nothing of the next's).
 */
export function nextTownJoin(size: number, ms: number, nowScheduled = false): number {
    if (nowScheduled) return TOWN_JOIN_LEAST;
    if (!(size > 0) || !(ms > 0) || !Number.isFinite(ms)) return TOWN_JOIN_MOST;
    return Math.min(TOWN_JOIN_MOST, Math.max(TOWN_JOIN_LEAST, Math.floor((size * TOWN_JOIN_BUDGET_MS) / ms)));
}
