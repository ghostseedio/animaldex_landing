/**
 * Re-layouts kept out of drags (PERF-WEB DRAG-2, 2026-11-30; the owner: "currently i can barely drag the view").
 *
 * Laying the roster out again (`setSnapshot` in index.ts: a new read, the resting rotation, a zoo enclosure brought out
 * as the view comes near it, a dog's walk, the lighter view, the live log's cast) re-wires every schedule: its wiring
 * ends in `forgetSchedules()`, so the task itself (28 to 439 ms on the live page) is followed by 20 to 40 s of
 * schedules worked out from cold. Each began the moment its trigger fired, in the middle of a drag too, and on the live
 * page that cold work was 93% of the main thread while the view was dragged.
 *
 * So while the reader is moving the view (a pointer down, their last pointer, wheel or key less than
 * `ARK_RELAYOUT_REST_MS` ago, the camera on a flight) a re-layout waits, and whatever asks for one meanwhile is merged
 * into it. It is laid out once the view is at rest, or `ARK_RELAYOUT_MOST_MS` after it was first asked for whatever
 * happens. Asked for at rest, it is laid out at once, as before. A recording (the golden shots, the director's clips)
 * never waits: it is laid out at once and the queue is not touched.
 *
 * Merging: a read replaces an older read waiting (each read is the whole Ark); the roster laid out again as it is
 * never drops a read waiting; the entrances (a read's arrivals, the rotation's animals coming out) are kept if any of
 * the merged asked for them; the wait counts from the first ask. One waits at a time, and it is laid out once, by
 * whoever takes it. Pure: the clock, the pointers and the lay-out itself are the caller's.
 */

/** The view is at rest this long after the reader's last input (ms): a drag's damped glide has ended by then. */
export const ARK_RELAYOUT_REST_MS = 1000;
/** A re-layout waits at most this long (ms) from its first ask, the view at rest or not. */
export const ARK_RELAYOUT_MOST_MS = 20_000;

/** What a re-layout lays out: a read (the whole Ark), or null for the roster as it is now; and with entrances or not. */
export type ArkRelayout<S> = {whole: S | null; entrances: boolean};

/** The view at rest: no pointer down, no flight, and the reader's last input `restMs` ago or more. */
export function arkViewAtRest(pointers: number, flying: boolean, sinceInputMs: number, restMs = ARK_RELAYOUT_REST_MS): boolean {
    return pointers <= 0 && !flying && sinceInputMs >= restMs;
}

/** The one re-layout waiting, and how what is asked for meanwhile merges into it. */
export class ArkRelayoutQueue<S> {
    private waiting: {whole: S | null; entrances: boolean; since: number} | null = null;

    constructor(private readonly mostMs = ARK_RELAYOUT_MOST_MS) {}

    /** A re-layout asked for at `now` (ms): merged into the one waiting, if one is. */
    ask(whole: S | null, entrances: boolean, now: number): void {
        const was = this.waiting;
        this.waiting = {whole: whole ?? was?.whole ?? null, entrances: entrances || Boolean(was?.entrances), since: was ? was.since : now};
    }

    /** One is waiting. */
    get pending(): boolean {
        return this.waiting !== null;
    }

    /** The read waiting to be laid out (null: none waits, or only the roster as it is). */
    get read(): S | null {
        return this.waiting?.whole ?? null;
    }

    /** Due at `now` (ms): one is waiting, and the view is at rest or it has waited `mostMs`. */
    due(now: number, atRest: boolean): boolean {
        return this.waiting !== null && (atRest || now - this.waiting.since >= this.mostMs);
    }

    /** What waits, taken to be laid out now (null: nothing waits). Taken, it is the taker's to lay out, once. */
    take(): ArkRelayout<S> | null {
        const taken = this.waiting;
        this.waiting = null;
        return taken ? {whole: taken.whole, entrances: taken.entrances} : null;
    }

    /**
     * The roster was laid out another way, at once (the town's join, a selection's or a replay's pins): every pin as it
     * is now is in that layout, so a re-layout waiting for the roster as it is has nothing left to do. A read waiting
     * still has (that layout was not of it).
     */
    laidOut(): void {
        if (this.waiting && this.waiting.whole === null) this.waiting = null;
    }
}

/**
 * The scene's side of it: every lay-out goes through `lay` (index.ts: a read with its entrances' full frame rate and
 * the calls that waited for it; or the roster as it is), and every lay-out of the roster, whichever way it came, through
 * `laying` (so a re-layout asked for in the middle of one waits for the next frame instead of starting inside it).
 */
export class ArkRelayouts<S> {
    readonly queue: ArkRelayoutQueue<S>;
    private depth = 0;

    constructor(private readonly lay: (whole: S | null, entrances: boolean) => void, mostMs = ARK_RELAYOUT_MOST_MS) {
        this.queue = new ArkRelayoutQueue<S>(mostMs);
    }

    /**
     * A re-layout asked for at `now`. `immediate` (a recording, or the animals not laid out yet): laid out now and the
     * queue left alone, exactly as before. Otherwise it waits, merged into what waits, and is laid out now if the view
     * is at rest (and no lay-out is under way).
     */
    ask(whole: S | null, entrances: boolean, now: number, atRest: boolean, immediate: boolean): void {
        if (immediate) {
            this.lay(whole, entrances);
            return;
        }
        this.queue.ask(whole, entrances, now);
        if (atRest && this.depth === 0) this.apply();
    }

    /** A frame: what waits, laid out if it is due (the view at rest, or waited long enough). Whether it was. */
    frame(now: number, atRest: boolean): boolean {
        if (this.depth > 0 || !this.queue.due(now, atRest)) return false;
        this.apply();
        return true;
    }

    /** One lay-out of the roster (`layOut`), whichever way it came: a wait for the roster as it is is met by it. */
    laying(layOut: () => void): void {
        this.queue.laidOut();
        this.depth++;
        try {
            layOut();
        } finally {
            this.depth--;
        }
    }

    private apply() {
        const taken = this.queue.take();
        if (taken) this.lay(taken.whole, taken.entrances);
    }
}
