/**
 * 3.4 round 3, R10 "Discover is the one feed": the lesson / story videos (lib/lesson-videos.ts, the feed that had its
 * own play button in the Discover header) are cards in the ranked feed now. The first goes after
 * `DISCOVER_VIDEO_FIRST` posts, the next every `DISCOVER_VIDEO_EVERY` posts. A video never lands right beside an item
 * already injected (the poll, an Ark moment): it moves on until it is at least `DISCOVER_VIDEO_GAP` posts away. Like the
 * moments, a video whose slot is beyond the posts loaded is left out until the feed reaches it, so the plan never
 * shifts as pages load.
 */

export const DISCOVER_VIDEO_FIRST = 3;
export const DISCOVER_VIDEO_EVERY = 5;
export const DISCOVER_VIDEO_GAP = 2;

/** After how many posts each of `count` videos goes, clear of the injected items' slots (`taken`). */
export function planDiscoverVideoSlots(count: number, taken: readonly number[]): number[] {
    const slots: number[] = [];
    let next = DISCOVER_VIDEO_FIRST;
    for (let i = 0; i < count; i += 1) {
        let slot = next;
        for (let guard = 0; guard < 32; guard += 1) {
            const near = taken.find((p) => Math.abs(slot - p) < DISCOVER_VIDEO_GAP);
            if (near === undefined) break;
            slot = near + DISCOVER_VIDEO_GAP;
        }
        slots.push(slot);
        next = slot + DISCOVER_VIDEO_EVERY;
    }
    return slots;
}

/** How many videos the posts loaded so far can hold (the feed asks for the next page of videos past this). */
export function discoverVideosReachable(posts: number, taken: readonly number[], loaded: number): number {
    return planDiscoverVideoSlots(loaded + 1, taken).filter((slot) => slot <= posts).length;
}

/**
 * The feed's slots with each video after its planned number of posts. Only `post` slots count; everything else (a
 * debate, the poll, a moment) stays where it is, and a video goes after any of those already sitting after that post.
 */
export function placeDiscoverVideos<T extends {kind: string}, V>(slots: T[], videos: readonly V[], taken: readonly number[], make: (video: V) => T): T[] {
    if (videos.length === 0 || slots.length === 0) return slots;
    const plan = planDiscoverVideoSlots(videos.length, taken);
    const after = new Map<number, V[]>();
    plan.forEach((slot, i) => after.set(slot, [...(after.get(slot) ?? []), videos[i]]));
    const out: T[] = [];
    let posts = 0;
    for (let i = 0; i < slots.length; i += 1) {
        const slot = slots[i];
        out.push(slot);
        if (slot.kind !== "post") continue;
        posts += 1;
        const due = after.get(posts);
        if (!due) continue;
        // After the injected items that already follow this post.
        while (i + 1 < slots.length && slots[i + 1].kind !== "post" && slots[i + 1].kind !== "debate") {
            i += 1;
            out.push(slots[i]);
        }
        for (const video of due) out.push(make(video));
    }
    return out;
}
