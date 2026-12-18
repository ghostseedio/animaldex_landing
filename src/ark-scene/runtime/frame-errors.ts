/**
 * The frame loop's error alarm (lane perf-ark-frame, 2026-12-18).
 *
 * Live /ark drew 9 frames a second for 13 days while the display ticked 59: the minifier's name collision threw
 * "Cannot access 'moving' before initialization" inside `updateInstances` in most frames, so the rest of each such frame,
 * the render included, never ran, and nothing measured it (the ?perf overlay timed the frames from their start). Now:
 *
 * - The frame loop's sections and the animals' per-animal updates each catch what they throw: the error is counted
 *   here and the rest of the frame goes on (the render always runs). With nothing thrown nothing changes: the same
 *   calls in the same order.
 * - The first of each kind of error is logged once with its stack (`console.error`); the rest are counted, never logged
 *   again (thousands a minute would bury the console).
 * - The page's count (`arkFrameErrorCount`, also `globalThis.__arkFrameErrors` for the page's measure, which imports
 *   nothing of the scene: the page's first JavaScript has a budget) goes out with the session's end
 *   (`ark_session_seconds`' `events_count`, `lib/ark-measure-client.ts`), so /admin/metrics shows the sessions whose
 *   frames threw.
 * - The ?perf overlay (`perf.ts`) shows the frames drawn against the display's ticks and the errors a second.
 */

/** Every frame-loop error on this page so far (every mount): the session's measure reads it. */
let pageErrors = 0;

/** Every error a frame loop on this page has caught so far (`ark_session_seconds` sends a session's share). */
export function arkFrameErrorCount(): number {
    return pageErrors;
}

/** Distinct messages logged with their stack, at most (the rest only counted). */
const LOGGED_KINDS = 12;

export type ArkFrameErrorSummary = {
    /** Errors caught since the mount. */
    total: number;
    /** Frames with at least one. */
    frames: number;
    /** By section (`world`, `animals`, `animal`, `render`, ...), since the mount. */
    sections: Record<string, number>;
    /** The first error's section and message, or null. */
    first: string | null;
};

export class ArkFrameErrors {
    total = 0;
    frames = 0;
    private inFrame = 0;
    private readonly bySection = new Map<string, number>();
    private readonly logged = new Set<string>();
    private first: string | null = null;
    private readonly log: (section: string, error: unknown) => void;

    constructor(log?: (section: string, error: unknown) => void) {
        this.log = log ?? ((section, error) => console.error(`[ark] frame error in "${section}" (counted, the frame drawn on):`, error));
    }

    /** The top of a frame. */
    begin() {
        this.inFrame = 0;
    }

    /** One error thrown in `section` of this frame: counted; the first of its kind logged. */
    note(section: string, error: unknown) {
        this.total++;
        this.inFrame++;
        pageErrors++;
        (globalThis as {__arkFrameErrors?: number}).__arkFrameErrors = pageErrors;
        this.bySection.set(section, (this.bySection.get(section) ?? 0) + 1);
        const message = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
        const kind = `${section}|${message}`.slice(0, 240);
        if (this.first === null) this.first = `${section}: ${message}`.slice(0, 240);
        if (this.logged.size < LOGGED_KINDS && !this.logged.has(kind)) {
            this.logged.add(kind);
            try {
                this.log(section, error);
            } catch {
                // A console that throws is no reason to stop the frame.
            }
        }
    }

    /** The bottom of a frame: how many errors it caught. */
    end(): number {
        if (this.inFrame) this.frames++;
        return this.inFrame;
    }

    summary(): ArkFrameErrorSummary {
        return {total: this.total, frames: this.frames, sections: Object.fromEntries(this.bySection), first: this.first};
    }
}
