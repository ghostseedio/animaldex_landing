/**
 * Watching an act as it happens (V1 "hunting and mating you can see"): a tapped line of the live log whose act is
 * under way, or about to begin (`ark-act-hold.ts`), is watched with V2's own camera run live (`replay/shot.ts`, `live`):
 * everyone the record names in the picture (a stand-in for whoever has left the read), a clear view of them (the
 * scene's lines of sight, the cutaway, the leaves dissolved to them), two that share the picture held in it, the night
 * lifted. The clock is the Ark's own: nothing is replayed, moved on or run fast, so every viewer watching sees the
 * same moment.
 *
 * It ends when the act is over and the camera has lingered, when the viewer touches the view (it is theirs again at
 * once), or when another line is tapped. While it runs nothing is selected (the selection's own camera would pull
 * the other way); when it ends on its own, `onEnd("done")` lets the log select the act's first animal as its tap
 * always has.
 */

import type {ArkCast} from "@/ark-scene/replay/cast";
import type {ArkEventReplay} from "@/ark-scene/replay/event-replay";
import {createArkReplayShot, type ArkReplayShot, type ArkReplayShotReport} from "@/ark-scene/replay/shot";
import type {ArkCameraView, ArkSceneHandle} from "@/ark-scene/types";

/** The camera's way in from where the viewer was (s), the linger after the act (s), and the longest a watch runs (s). */
const FLY_SECONDS = 1.4;
const LINGER_SECONDS = 6;
const MOST_SECONDS: Record<string, number> = {mated: 150, birth: 60, death: 40, extinct: 45, meal: 120, escaped: 60};
/** KILLCAM: a replay's linger and its longest (s): its cuts keep the act itself to about 10–15 s. */
const REPLAY_LINGER_SECONDS = 2;
const REPLAY_MOST_SECONDS = 24;
/** MATING ACTS STAGE 2: a mating's replay runs longer: the walk's end, the courtship and the act itself (`MATE_NATURAL_SHOWN` of it). */
const REPLAY_MOST_KIND: Record<string, number> = {mated: 40};

export type ArkWatchEnd = "done" | "touched" | "replaced" | "disposed" | "skipped";

export type ArkWatchOptions = {
    handle: ArkSceneHandle;
    cast: ArkCast;
    replay: ArkEventReplay;
    /** The picture's width over its height. */
    aspect: () => number;
    onEnd?: (why: ArkWatchEnd, report: ArkReplayShotReport) => void;
    /**
     * SEE-IT: the act is over in the live world (tapped late): it is REPLAYED at its own time instead (the recorder's shot,
     * `replay/shot.ts` not live: the Ark's clock pinned to the event, the record fed to the layers again, then let go).
     * The caller says so in its caption: a replay, never passed off as live.
     */
    replayed?: boolean;
    /** KILLCAM: kept on screen at least this long (s): a clip being filmed of the replay. */
    minSeconds?: number;
    /** The frame clock: `performance.now()` in seconds (a test's, the harness's). */
    now?: () => number;
    /** The next frame (`requestAnimationFrame`; the harness steps it itself). */
    frame?: (step: () => void) => void;
};

export type ArkWatch = {
    eventId: string;
    /** One frame (called by the watch's own loop; the harness may call it instead). */
    step: () => void;
    stop: (why: ArkWatchEnd) => void;
    running: () => boolean;
    report: () => ArkReplayShotReport;
    /** Seconds since the watch began, and when the act was over (null while it runs). */
    clock: () => {t: number; doneAt: number | null; keyAt: number | null};
};

const ease = (k: number) => {
    const c = Math.min(Math.max(k, 0), 1);
    return c * c * (3 - 2 * c);
};

/** Between two views (the way in): the target and the angles the short way, the distance by its ratio. */
export function mixArkViews(from: ArkCameraView, to: ArkCameraView, k: number): ArkCameraView {
    const turn = Math.atan2(Math.sin(to.azimuth - from.azimuth), Math.cos(to.azimuth - from.azimuth));
    return {
        target: {x: from.target.x + (to.target.x - from.target.x) * k, y: from.target.y + (to.target.y - from.target.y) * k, z: from.target.z + (to.target.z - from.target.z) * k},
        distance: Math.exp(Math.log(Math.max(from.distance, 1e-3)) + (Math.log(Math.max(to.distance, 1e-3)) - Math.log(Math.max(from.distance, 1e-3))) * k),
        polar: from.polar + (to.polar - from.polar) * k,
        azimuth: from.azimuth + turn * k
    };
}

/** A low tier's scene without its lines of sight (each search is a burst of rays): the shot then uses the cheap clear bearing. */
function forTier(handle: ArkSceneHandle): ArkSceneHandle {
    let low = false;
    try {
        const stats = handle.stats();
        low = stats.tier === "low" || stats.lite;
    } catch {
        low = false;
    }
    return low ? Object.assign(Object.create(handle) as ArkSceneHandle, {sightOf: undefined}) : handle;
}

export function startArkWatch(options: ArkWatchOptions): ArkWatch {
    const {handle, replay} = options;
    const now = options.now ?? (() => performance.now() / 1000);
    const frame = options.frame ?? ((step: () => void) => void requestAnimationFrame(step));
    const replayed = Boolean(options.replayed);
    // (KILLCAM: a replay is the moment clips' cinematic camera, low and close, the subject a third of the picture; a
    // mating's act itself at a natural distance, both whole: MATING ACTS STAGE 2, coordinator 70, 12-06.)
    const shot: ArkReplayShot = createArkReplayShot({handle: forTier(handle), replay, aspect: options.aspect, lead: replayed ? 1.5 : 0.5, live: !replayed, cast: options.cast, ...(replayed ? {look: "cinematic" as const} : {}), ...(replayed && replay.kind === "mated" ? {mount: "natural" as const} : {})});
    const from = handle.view();
    const began = now();
    let last = began;
    let running = true;
    // (Nothing chosen while it runs: the selection's own camera follows its animal.)
    handle.select(null);
    handle.follow(null);
    // (SEE-IT: its card is the act's own animal, the hunter first; the director holds off until it ends.)
    handle.seenWatch?.((replay.cast.find((member) => member.role === "predator") ?? replay.cast[0])?.record.id ?? null);
    shot.begin();
    // (A replay starts at its own moment at once: no unseen settling frames on the live page.)
    if (replayed) shot.settle();
    const stop = (why: ArkWatchEnd) => {
        if (!running) return;
        running = false;
        const report = shot.report();
        shot.end();
        handle.seenWatch?.(null);
        // (KILLCAM: a replay over or skipped gives the view back where it was before it, on the live world.)
        // (Its card let go first: the selection's camera would fly on to where that animal is now.)
        if (replayed && (why === "done" || why === "skipped")) {
            handle.select(null);
            handle.follow(null);
            handle.setView(from);
        }
        options.onEnd?.(why, report);
    };
    const step = () => {
        if (!running) return;
        const at = now();
        const t = at - began;
        const dt = Math.min(Math.max(at - last, 0), 0.25);
        last = at;
        const view = shot.step(t, dt);
        if (view) handle.setView(t < FLY_SECONDS ? mixArkViews(from, view, ease(t / FLY_SECONDS)) : view);
        const done = shot.doneAt();
        if (((done !== null && t > done + (replayed ? REPLAY_LINGER_SECONDS : LINGER_SECONDS)) || t > (replayed ? REPLAY_MOST_KIND[replay.kind] ?? REPLAY_MOST_SECONDS : MOST_SECONDS[replay.kind] ?? 90)) && t >= (options.minSeconds ?? 0)) {
            stop("done");
            return;
        }
        frame(step);
    };
    frame(step);
    return {eventId: replay.eventId, step, stop, running: () => running, report: () => shot.report(), clock: () => ({t: now() - began, doneAt: shot.doneAt(), keyAt: shot.report().keyAt})};
}
