/**
 * Interaction priority (PERF-WEB, INPUT-BUDGET; docs/ark/runtime.md §3b): whether the reader has the view in hand now,
 * and how much of a frame the background slices may take meanwhile. One per mounted scene: `createArkRuntime` makes it
 * and the scene reaches it as `runtime.input`. It is the API the player-control lane builds on.
 *
 * - `holdInteraction(reason)`: the view is in the reader's hand until the release it returns is called. Holds are
 *   counted (each is let go by its own release), and a release counts once however often it is called. OrbitControls'
 *   drags and wheel take one through it ("controls", from its `start` to its `end`; a wheel notch is a start and an end
 *   at once, and its glide one of each a frame). Player control holds "control" while the reader steers an animal.
 * - `interacting()`: a hold is open, or under `INTERACTION_GRACE_MS` has passed since the last one was let go or since
 *   a button, a finger, the wheel or a key was last used on the canvas (`saw`). A pointer moved with nothing pressed (a
 *   hover) never counts, nor does a scripted camera flight (the opening, an arrival): those run on every viewer's start
 *   with nobody's hand on the view.
 * - `backgroundBudgetMs()`: the ms this frame's background slices may take. At rest it is `BACKGROUND_REST_MS`, today's
 *   slice (the behaviour world's build, the first steps' `WARM_MS`, the props' slices). While interacting it is what the
 *   last `SLACK_FRAMES` drawn frames left of the main thread (the least of them), less `SLACK_MARGIN_MS`, from
 *   `BACKGROUND_FLOOR_MS` up to the rest value. That is the frames' measured slack (their interval less the main
 *   thread's work seen in it, `frameStart`), never averages of the frame's CPU time: those sit at their floor while the
 *   main thread waits on the GPU (FRAME-2's verifier). So it is as much as at rest while the GPU or a frame cap sets the
 *   pace, and the floor while the main thread does.
 *
 * Nothing uses the budget yet: the background slicers move onto it one at a time later (FRAME-4), each keeping its own
 * floor. A recording (the golden shots, the director's clips) is the director's: no hold counts, `interacting()` is
 * false and the budget is the rest value, whatever the input and the frames' timing.
 *
 * Pure: the clock and the frames' times are passed in, so the tests drive it.
 */

/** How long the view stays in hand after the last hold is let go, or after the last press, wheel or key (ms). */
export const INTERACTION_GRACE_MS = 400;
/** The background budget at rest and in a recording (ms): today's per-frame slice. */
export const BACKGROUND_REST_MS = 6;
/** The least it is while interacting (ms): background work slows down, it never stops. */
export const BACKGROUND_FLOOR_MS = 1;
/** Kept back from the measured slack (ms): the frames' own jitter, and work the page cannot see. */
export const SLACK_MARGIN_MS = 2;
/** The drawn frames whose slack is judged (the least of them counts). */
export const SLACK_FRAMES = 4;

/** The display refresh period assumed until one is measured (ms). */
const REFRESH_DEFAULT_MS = 1000 / 60;

export type InputBudgetOptions = {
    /** A recording: every call is a no-op (no hold counts, never interacting, the rest budget). */
    recording?: boolean;
    /** The clock (ms, performance.now()'s). */
    now: () => number;
    /**
     * The page reports the main thread's idle moments (`idleAt`, from requestIdleCallback): the last frame's work is then
     * taken to go on until the first of them, and a gap with none was busy throughout.
     */
    idleProbe?: boolean;
};

/** Something an input listener sees: the event's type and, for a pointer, its pressed buttons. */
export type InputSeen = {type: string; buttons?: number};

const NO_RELEASE = () => undefined;

export class InputBudget {
    private readonly recording: boolean;
    private readonly now: () => number;
    private readonly idleProbe: boolean;
    /** The open holds (id → reason). */
    private readonly holds = new Map<number, string>();
    private nextHold = 1;
    /** When the view was last in hand (ms): the last release, press, wheel or key. */
    private lastInHand = -Infinity;
    /** The last drawn frame's due time (its animation frame's time, else its start) and the end of its own work (ms). */
    private lastDue = 0;
    private lastEnd = 0;
    /** The first idle moment after the last drawn frame's work (ms; 0: none yet). */
    private idleSince = 0;
    /** The room the last drawn frames left (ms; NaN: not measured), a ring. */
    private readonly rooms = new Float64Array(SLACK_FRAMES).fill(Number.NaN);
    private roomAt = 0;

    constructor(options: InputBudgetOptions) {
        this.recording = Boolean(options.recording);
        this.now = options.now;
        this.idleProbe = Boolean(options.idleProbe);
    }

    /**
     * The view is in the reader's hand until the returned release is called (`reason` names the hold: "controls" for
     * OrbitControls' drags and wheel, "control" for player control). Each hold is let go by its own release; calling a
     * release again does nothing. In a recording nothing is held.
     */
    readonly holdInteraction = (reason: string): (() => void) => {
        if (this.recording) return NO_RELEASE;
        const id = this.nextHold++;
        this.holds.set(id, reason);
        return () => {
            if (!this.holds.delete(id)) return;
            this.lastInHand = this.now();
        };
    };

    /** A hold is open, or the view was in hand under `INTERACTION_GRACE_MS` ago. Never in a recording. */
    readonly interacting = (): boolean => {
        if (this.recording) return false;
        return this.holds.size > 0 || this.now() - this.lastInHand < INTERACTION_GRACE_MS;
    };

    /**
     * The ms this frame's background slices may take: `BACKGROUND_REST_MS` at rest and in a recording; while interacting,
     * the least room the last `SLACK_FRAMES` drawn frames left, less `SLACK_MARGIN_MS`, between `BACKGROUND_FLOOR_MS` and
     * the rest value (the floor until a frame has been measured).
     */
    readonly backgroundBudgetMs = (): number => {
        if (!this.interacting()) return BACKGROUND_REST_MS;
        let least = Infinity;
        // (NaN, a frame not measured yet, is never less.)
        for (let i = 0; i < this.rooms.length; i++) if (this.rooms[i] < least) least = this.rooms[i];
        if (least === Infinity) return BACKGROUND_FLOOR_MS;
        return Math.min(Math.max(least - SLACK_MARGIN_MS, BACKGROUND_FLOOR_MS), BACKGROUND_REST_MS);
    };

    /** The open holds' reasons (for the runtime's numbers). */
    reasons(): string[] {
        return Array.from(this.holds.values());
    }

    /**
     * An input event on the canvas. A press or a drag (a button or a finger down), the wheel or a key keeps the view in
     * hand for `INTERACTION_GRACE_MS`; a pointer moved with nothing pressed does not.
     */
    saw(event: InputSeen) {
        if (this.recording) return;
        if ((event.type === "pointermove" || event.type === "pointerdown") && !event.buttons) return;
        this.lastInHand = this.now();
    }

    /**
     * A drawn frame begins: its start (`startMs`, performance.now() as the frame loop read it), its animation frame's own
     * time (`stampMs`, the time it was due: a busy main thread runs it later; 0 when there is none), the display's
     * refresh period (`refreshMs`, 0 while unknown) and the ms between drawn frames the governor asks for now
     * (`targetMs`, 0: every refresh).
     *
     * The gap since the last drawn frame is measured: its interval (from due time to due time); the main thread's work
     * seen in it (the last frame's from its due time to the end of its work, `frameEnd`, or to the first idle moment
     * after it, `idleAt`, where the page reports those; and this frame's lateness after its due time); and the slack,
     * the interval less that work. A frame whose work took longer than the interval asked for, and which left less than
     * another such interval idle, is held back by the main thread: it left no room (less work would bring the next frame
     * on time). Otherwise its slack is the room it left: a frame waiting on the GPU, or on a frame cap, leaves the main
     * thread idle meanwhile.
     */
    frameStart(startMs: number, stampMs: number, refreshMs: number, targetMs: number) {
        if (this.recording) return;
        // (An animation frame's time later than its own callback's start is no due time.)
        const due = stampMs > 0 && stampMs <= startMs ? stampMs : startMs;
        if (this.lastDue > 0 && this.lastEnd >= this.lastDue && due > this.lastDue) {
            const asked = Math.max(targetMs, refreshMs > 0 ? refreshMs : REFRESH_DEFAULT_MS);
            // Where the page reports idle moments, the last frame's work went on until the first one after it (the
            // page's own drawing, other animation-frame callbacks, tasks); none at all: the main thread never stopped.
            const busyUntil = !this.idleProbe ? this.lastEnd : this.idleSince > 0 ? Math.min(Math.max(this.idleSince, this.lastEnd), due) : due;
            const interval = due - this.lastDue;
            const busy = busyUntil - this.lastDue + Math.max(startMs - due, 0);
            const slack = Math.max(interval - busy, 0);
            this.rooms[this.roomAt] = busy > asked && slack < asked ? 0 : slack;
            this.roomAt = (this.roomAt + 1) % SLACK_FRAMES;
        }
        this.lastDue = due;
    }

    /** The drawn frame's own work is over (a microtask after its callback, so whatever ran after the runtime's hook counts). */
    frameEnd(endMs: number) {
        if (this.recording) return;
        this.lastEnd = endMs;
        this.idleSince = 0;
    }

    /** The main thread was idle at `atMs` (an idle callback the runtime asks for after each drawn frame). */
    idleAt(atMs: number) {
        if (this.recording || this.idleSince > 0 || atMs < this.lastEnd) return;
        this.idleSince = atMs;
    }
}
