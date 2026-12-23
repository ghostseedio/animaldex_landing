/**
 * PERF-WEB FRAME-1 (2026-11-30): a new live budget's relayout waits for its resting answers.
 *
 * The resting rotation lays the snapshot out again when the live budget changes (a tier drop, the lighter view), and
 * that relayout asks, for each crowded kind's members in ring order, whether each is resting at its roost at the step's
 * own instant (`live-budget.ts`, behaviour's `restingAtRoost`): a trip worked out for a moment minutes back, cold. The
 * warm-up (`prewarmResting`) works the next step's answers out ahead, for the budget it has; a budget that changes within
 * a step found none of its own known and asked them all in that one frame: the first desktop tier drop was one frame of
 * 1.6 to 3.2 s (high to medium, measured). Desktops start on medium now (PERF-WEB step 1), so it is medium to low: 94 to
 * 445 asks, 0.3 to 1.2 s in one frame on the real Ark's snapshot (headless, 8 moments of the island's day).
 *
 * So, live and once the start is over, that relayout waits: this step's answers for the new budget are asked a few
 * milliseconds a frame while the reader is not steering, and the snapshot is laid out once none it needs is missing,
 * or after `RELAYOUT_REST_S` at rest (whatever is left asked then, as before; 30 s, not 8: that last frame is a freeze). The same answers (each is the step's own,
 * remembered per animal and step) and the same animals outside, a few seconds later. Anything else that lays the
 * snapshot out meanwhile lays it out at the new budget, as before, and ends the wait (`clear`).
 *
 * PERF 12-18 (perf audit 12-17, B4): a new rotation step's relayout waits the same way when the warm-up
 * (`prewarmResting`) has not asked all its answers ahead (a page opened late in a step, a world built late): it asked the
 * rest in its one frame (346 ms measured on an M3 Max). A step whose answers are all known lays out at once, as before.
 */

/** The wait's asks a frame (ms): the warm-up's own share. */
export const RELAYOUT_ASK_MS = 6;
/** The longest wait at rest (s): then the relayout asks whatever is left, as before. */
export const RELAYOUT_REST_S = 30;
/** Input this recent (s) is the reader still steering: a wheel's next step, a key held, a drag just let go. */
export const RELAYOUT_INPUT_GRACE_S = 0.4;
/** The tier checks judge frames again this long (ms) after the last frame drawn while a relayout waited. */
export const RELAYOUT_JUDGE_AFTER_MS = 600;

export type RelayoutQuestion = {
    /**
     * What the relayout at the new budget would ask about now, every answer known so far given (`runtime.restingAsks`).
     * `tried`: asked already and still not known (an animal with no place: the relayout's answer for it is "not resting").
     */
    asks: (tried: ReadonlySet<string>) => string[];
    /** Works out one answer (remembered for the step). False: not done yet, ask it again (a long search in slices). */
    ask: (id: string) => boolean | void;
};

export class ArkRelayoutWait {
    private held: {key: string; queue: string[]; tried: Set<string>} | null = null;
    /** Time at rest spent waiting (s), kept when what is waited for changes. */
    private restS = 0;

    /** A new budget's relayout is waiting for its answers. */
    get waiting(): boolean {
        return this.held !== null;
    }

    /** The snapshot was laid out (at the budget now): nothing waits any more. */
    clear(): void {
        this.held = null;
        this.restS = 0;
    }

    /**
     * A frame with a new budget's relayout due within the same rotation step: true while it waits, false to lay out now.
     * `key` names what is waited for (the step and the budget's tier): another starts its list again. `steering`: the
     * reader's input; nothing is asked and the time does not count. `frameS`: this frame's time (s). `clock` (ms) and
     * `budgetMs`: how long this frame may ask.
     */
    step(key: string, steering: boolean, frameS: number, question: RelayoutQuestion, clock: () => number, budgetMs = RELAYOUT_ASK_MS): boolean {
        if (!this.held || this.held.key !== key) this.held = {key, queue: [], tried: new Set()};
        const held = this.held;
        if (steering) return true;
        this.restS += Math.max(frameS, 0);
        if (this.restS > RELAYOUT_REST_S) {
            this.clear();
            return false;
        }
        const started = clock();
        for (;;) {
            if (!held.queue.length) {
                // (An id asked once and still not known, one with no place, is not asked again: the relayout answers it.)
                const next = question.asks(held.tried).filter((id) => !held.tried.has(id));
                // Nothing the relayout needs is missing: it lays out now, as warm as a new step's.
                if (!next.length) {
                    this.clear();
                    return false;
                }
                held.queue = next;
            }
            if (clock() - started >= budgetMs) return true;
            const id = held.queue[held.queue.length - 1];
            if (question.ask(id) === false) continue;
            held.queue.pop();
            held.tried.add(id);
        }
    }
}
