/**
 * PERF panning (2026-12-18): an instanced level's list of what it draws, slot by slot, against the list written last
 * time. The trees' levels (`asset-trees.ts`) are re-sorted every 1.5 m the camera moves and twice a second at rest;
 * each re-sort wrote and uploaded every level's whole instance buffer even when no tree had changed level. With the
 * lists kept, only the slots from the first one that changed are written and uploaded, and none when nothing did: the
 * same buffers, slot for slot, as writing them whole (the rocks have done the same since PERF 12-04).
 */

/**
 * The first slot whose contents must be written again: where `next` (its first `count` entries) first differs from
 * `prev` (its first `prevCount`), or where a list grew past the old one; never later than `dirtyFrom` (a slot whose
 * thing is drawn somewhere new this time with the same id: a tree mid-fall). `count` when nothing needs writing.
 * No list before (`prev` null or `prevCount` < 0): 0.
 */
export function firstChangedSlot(prev: Int32Array | null, prevCount: number, next: Int32Array, count: number, dirtyFrom = count): number {
    if (!prev || prevCount < 0) return 0;
    const same = Math.min(count, prevCount, dirtyFrom);
    let first = 0;
    while (first < same && next[first] === prev[first]) first++;
    return first;
}
