import assert from "node:assert/strict";
import test from "node:test";
import {BACKGROUND_FLOOR_MS, BACKGROUND_REST_MS, INTERACTION_GRACE_MS, InputBudget, SLACK_FRAMES, SLACK_MARGIN_MS} from "@/ark-scene/runtime/input-budget";

const REFRESH = 1000 / 60;

/** A budget on a clock the test moves (ms). */
function budgetAt(options: {recording?: boolean; idleProbe?: boolean} = {}) {
    const clock = {t: 1000};
    const budget = new InputBudget({recording: options.recording, idleProbe: options.idleProbe, now: () => clock.t});
    return {budget, clock};
}

/**
 * Drawn frames, one after another: each due at `due` (its animation frame's time), its callback starting `late` ms after
 * that, its own work `work` ms long, then (with the idle probe) the first idle moment `idle` ms after its end (null: none
 * before the next frame).
 */
type Frame = {due: number; late?: number; work: number; idle?: number | null};
function draw(budget: InputBudget, frames: Frame[], refresh = REFRESH, target = 0) {
    for (const frame of frames) {
        const start = frame.due + (frame.late ?? 0);
        budget.frameStart(start, frame.due, refresh, target);
        budget.frameEnd(start + frame.work);
        if (frame.idle !== undefined && frame.idle !== null) budget.idleAt(start + frame.work + frame.idle);
    }
}

/** `count` frames every `interval` ms from `from`, each with the same work and idle moment. */
function steady(from: number, count: number, interval: number, work: number, idle?: number | null, late = 0): Frame[] {
    return Array.from({length: count}, (_, i) => ({due: from + i * interval, late, work, idle}));
}

test("input budget: holds are counted, each release lets go of its own hold once, and the view stays in hand for the grace", () => {
    const {budget, clock} = budgetAt();
    assert.equal(budget.interacting(), false, "nobody's hand on the view at first");
    const releaseDrag = budget.holdInteraction("controls");
    const releaseControl = budget.holdInteraction("control");
    assert.equal(budget.interacting(), true);
    assert.deepEqual(budget.reasons(), ["controls", "control"]);
    releaseDrag();
    releaseDrag();
    releaseDrag();
    assert.deepEqual(budget.reasons(), ["control"], "a release counts once, however often it is called");
    clock.t += 10_000;
    assert.equal(budget.interacting(), true, "the other hold is still open, however long ago the first was let go");
    releaseControl();
    assert.deepEqual(budget.reasons(), []);
    assert.equal(budget.interacting(), true, "in hand for the grace after the last release");
    clock.t += INTERACTION_GRACE_MS - 1;
    assert.equal(budget.interacting(), true);
    clock.t += 1;
    assert.equal(budget.interacting(), false, "and not after it");
    // A release long after (or twice) never reopens anything, nor restarts the grace.
    releaseControl();
    assert.equal(budget.interacting(), false);
});

test("input budget: a press, a drag, the wheel or a key keeps the view in hand for the grace; a hover does not", () => {
    const {budget, clock} = budgetAt();
    budget.saw({type: "pointermove", buttons: 0});
    assert.equal(budget.interacting(), false, "a hover");
    budget.saw({type: "pointermove"});
    assert.equal(budget.interacting(), false, "a move with no buttons said");
    for (const event of [{type: "pointerdown", buttons: 1}, {type: "pointermove", buttons: 2}, {type: "wheel", buttons: 0}, {type: "keydown"}, {type: "touchstart"}]) {
        clock.t += INTERACTION_GRACE_MS * 2;
        assert.equal(budget.interacting(), false);
        budget.saw(event);
        assert.equal(budget.interacting(), true, event.type);
        clock.t += INTERACTION_GRACE_MS - 1;
        assert.equal(budget.interacting(), true, `${event.type}: within the grace`);
        clock.t += 1;
        assert.equal(budget.interacting(), false, `${event.type}: after the grace`);
    }
});

test("input budget: at rest the background budget is today's slice, whatever the frames", () => {
    const {budget} = budgetAt({idleProbe: true});
    assert.equal(budget.backgroundBudgetMs(), BACKGROUND_REST_MS, "before any frame");
    // Frames held back by the main thread (60 ms of work a frame, never idle): still the rest value with nobody's hand on the view.
    draw(budget, steady(1000, 8, 66.7, 60, null));
    assert.equal(budget.backgroundBudgetMs(), BACKGROUND_REST_MS);
});

test("input budget: while interacting, the floor until a frame is measured", () => {
    const {budget} = budgetAt();
    const release = budget.holdInteraction("controls");
    assert.equal(budget.backgroundBudgetMs(), BACKGROUND_FLOOR_MS);
    release();
});

test("input budget: frames waiting on the GPU leave the main thread idle, so the budget stays at the rest value", () => {
    // High tier at DPR 2 on a desktop: a frame every 50 ms, 23 ms of the main thread's (its render waiting in the GPU's
    // queue included), idle from 1 ms after its end until the next (the brief's 44 % idle). CPU averages against the
    // 16.7 ms pace target would put this at the floor.
    for (const idleProbe of [true, false]) {
        const {budget} = budgetAt({idleProbe});
        const release = budget.holdInteraction("controls");
        draw(budget, steady(1000, 6, 50, 23, 1));
        assert.equal(budget.backgroundBudgetMs(), BACKGROUND_REST_MS, `idle probe ${idleProbe}`);
        release();
    }
});

test("input budget: frames the main thread holds back give the floor, also when the next frame is due a refresh later", () => {
    const {budget} = budgetAt({idleProbe: true});
    const release = budget.holdInteraction("controls");
    // 60 ms of cold trips a frame: every fourth refresh, idle only for the rest of the last one.
    draw(budget, steady(1000, 6, 66.7, 60, 0.5));
    assert.equal(budget.backgroundBudgetMs(), BACKGROUND_FLOOR_MS);
    // 20 ms a frame: every other refresh, with 13 ms idle before the next. That idle time is no room: 5 ms less work
    // brings the frames back to every refresh.
    draw(budget, steady(2000, 6, 33.3, 20, 0.5));
    assert.equal(budget.backgroundBudgetMs(), BACKGROUND_FLOOR_MS);
    release();
});

test("input budget: on time, the room the frames leave less the margin, never past the rest value", () => {
    const {budget} = budgetAt({idleProbe: true});
    const release = budget.holdInteraction("controls");
    // 60 fps with 12 ms of work and 0.5 ms of drawing after it: 4.2 ms left, 2.2 ms to spend.
    draw(budget, steady(1000, 6, REFRESH, 12, 0.5));
    assert.ok(Math.abs(budget.backgroundBudgetMs() - (REFRESH - 12.5 - SLACK_MARGIN_MS)) < 1e-6);
    // 6 ms of work: 10.2 ms left, the rest value at most.
    draw(budget, steady(2000, 6, REFRESH, 6, 0.5));
    assert.equal(budget.backgroundBudgetMs(), BACKGROUND_REST_MS);
    release();
});

test("input budget: a frame cap's wait is room (a phone held at 30, a fast display drawn every other refresh)", () => {
    const {budget} = budgetAt({idleProbe: true});
    const release = budget.holdInteraction("controls");
    // The pacing's steady 30 on a 60 Hz phone: 20 ms of work, a frame every 33.3 ms: not held back by the main thread.
    draw(budget, steady(1000, 6, 1000 / 30, 20, 0.5), REFRESH, 1000 / 30);
    assert.equal(budget.backgroundBudgetMs(), BACKGROUND_REST_MS);
    // A 120 Hz laptop drawn every other refresh (16.7 ms asked for): 9 ms of work leaves 7.7 ms.
    draw(budget, steady(2000, 6, REFRESH, 9, 0), 1000 / 120, REFRESH);
    assert.ok(Math.abs(budget.backgroundBudgetMs() - (REFRESH - 9 - SLACK_MARGIN_MS)) < 1e-6);
    // ... and 20 ms of work there is held back by the main thread (a frame every 33.3 ms, 13.3 ms idle: no room).
    draw(budget, steady(3000, 6, 33.3, 20, 0), 1000 / 120, REFRESH);
    assert.equal(budget.backgroundBudgetMs(), BACKGROUND_FLOOR_MS);
    release();
});

test("input budget: work after the frame's own callback (other animation-frame callbacks, tasks) is not room where idle moments are reported", () => {
    // The props' homes slices run in their own animation-frame callbacks after the frame loop's (props/kit.ts runSliced):
    // here 20 ms of the frame loop, then 60 ms of a slice, then the next frame 1.3 ms after that.
    const frames = steady(1000, 6, 83.3, 20, 62);
    const probed = budgetAt({idleProbe: true});
    const releaseProbed = probed.budget.holdInteraction("controls");
    draw(probed.budget, frames);
    assert.equal(probed.budget.backgroundBudgetMs(), BACKGROUND_FLOOR_MS, "seen to the first idle moment");
    releaseProbed();
    // Where the browser reports no idle moments (WebKit), that slice is invisible: counted as room (docs/ark/runtime.md §3b).
    const blind = budgetAt({idleProbe: false});
    const releaseBlind = blind.budget.holdInteraction("controls");
    draw(blind.budget, frames);
    assert.equal(blind.budget.backgroundBudgetMs(), BACKGROUND_REST_MS);
    releaseBlind();
});

test("input budget: a gap with no idle moment at all left no room; a frame run late after its due time counts that wait as work", () => {
    const {budget} = budgetAt({idleProbe: true});
    const release = budget.holdInteraction("controls");
    // Roomy frames, but none idle in between (the main thread never stopped): no room.
    draw(budget, steady(1000, 6, 50, 10, null));
    assert.equal(budget.backgroundBudgetMs(), BACKGROUND_FLOOR_MS);
    // Without the probe: a task after a frame (a host push's re-layout) that runs past the next frame's due time shows as
    // that frame's lateness: each frame run 40 ms after its due time, with 10 ms of work, the next due 6.7 ms after it.
    const blind = budgetAt({idleProbe: false});
    const releaseBlind = blind.budget.holdInteraction("controls");
    draw(blind.budget, steady(1000, 6, 56.7, 10, undefined, 40));
    assert.equal(blind.budget.backgroundBudgetMs(), BACKGROUND_FLOOR_MS);
    releaseBlind();
    release();
});

test("input budget: the least room of the last few frames counts, so one tight frame keeps the floor a few frames", () => {
    const {budget} = budgetAt({idleProbe: true});
    const release = budget.holdInteraction("controls");
    draw(budget, steady(1000, 6, 50, 10, 0.5));
    assert.equal(budget.backgroundBudgetMs(), BACKGROUND_REST_MS);
    // One 60 ms frame of cold trips (its next frame due at the first refresh after it).
    draw(budget, [{due: 1300, work: 60, idle: 0.5}, {due: 1366.7, work: 10, idle: 0.5}]);
    assert.equal(budget.backgroundBudgetMs(), BACKGROUND_FLOOR_MS);
    // It is judged with the next SLACK_FRAMES gaps; then it has passed.
    for (let i = 1; i < SLACK_FRAMES; i++) {
        draw(budget, [{due: 1366.7 + i * 50, work: 10, idle: 0.5}]);
        assert.equal(budget.backgroundBudgetMs(), BACKGROUND_FLOOR_MS, `${i} frames on`);
    }
    draw(budget, [{due: 1366.7 + SLACK_FRAMES * 50, work: 10, idle: 0.5}]);
    assert.equal(budget.backgroundBudgetMs(), BACKGROUND_REST_MS);
    release();
});

test("input budget: a frame begun but never drawn (no end) leaves its gap unmeasured; a frame time after its callback's start is not used", () => {
    const {budget} = budgetAt({idleProbe: false});
    const release = budget.holdInteraction("controls");
    draw(budget, steady(1000, 6, 50, 10));
    assert.equal(budget.backgroundBudgetMs(), BACKGROUND_REST_MS);
    // Begun (the runtime said "draw"), but the scene did not draw it: no end. The gap after it is not measured (the only
    // end there is to measure from is the frame's before it).
    budget.frameStart(1300, 1300, REFRESH, 0);
    budget.frameStart(1400, 1400, REFRESH, 0);
    assert.equal(budget.backgroundBudgetMs(), BACKGROUND_REST_MS);
    budget.frameEnd(1460);
    // A frame time later than its callback's start (60 ms of work, then due "at 1470" but started at 1466.7): the start
    // is its due time, and the gap after 60 ms of work is held back by the main thread.
    budget.frameStart(1466.7, 1470, REFRESH, 0);
    assert.equal(budget.backgroundBudgetMs(), BACKGROUND_FLOOR_MS);
    release();
});

test("input budget: the budget follows the hand: the rest value again once the grace is over", () => {
    const {budget, clock} = budgetAt({idleProbe: true});
    draw(budget, steady(1000, 6, 66.7, 60, 0.5));
    const release = budget.holdInteraction("controls");
    assert.equal(budget.backgroundBudgetMs(), BACKGROUND_FLOOR_MS);
    release();
    assert.equal(budget.backgroundBudgetMs(), BACKGROUND_FLOOR_MS, "within the grace");
    clock.t += INTERACTION_GRACE_MS;
    assert.equal(budget.backgroundBudgetMs(), BACKGROUND_REST_MS);
});

test("input budget: a recording is the director's: no hold counts, never interacting, the rest budget", () => {
    const {budget, clock} = budgetAt({recording: true, idleProbe: true});
    const release = budget.holdInteraction("controls");
    budget.saw({type: "pointerdown", buttons: 1});
    budget.saw({type: "keydown"});
    assert.equal(budget.interacting(), false);
    assert.deepEqual(budget.reasons(), []);
    draw(budget, steady(1000, 8, 66.7, 60, null));
    assert.equal(budget.backgroundBudgetMs(), BACKGROUND_REST_MS);
    release();
    release();
    clock.t += 1;
    assert.equal(budget.interacting(), false);
    assert.equal(budget.backgroundBudgetMs(), BACKGROUND_REST_MS);
});

test("input budget: the API works detached (holdInteraction, interacting and backgroundBudgetMs passed on as functions)", () => {
    const {budget} = budgetAt();
    const {holdInteraction, interacting, backgroundBudgetMs} = budget;
    const release = holdInteraction("control");
    assert.equal(interacting(), true);
    assert.equal(backgroundBudgetMs(), BACKGROUND_FLOOR_MS);
    release();
    assert.deepEqual(budget.reasons(), []);
});
