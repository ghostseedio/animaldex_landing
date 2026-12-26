/**
 * Order replays, lane R2 (the viewer; ~/AnimalDex-work/audits/friendship/D-replays-rendering.md §4a, §7): what a recorded
 * order session's file (lane R1, `src/ark-control/order-recorder.ts`, format 1) plays as. Pure: no DOM, no scene, no
 * clock; the same file gives the same plan, the same poses at the same times, every time (proof (e)).
 *
 * - **Only what the file holds.** The subject's poses are the room's ACCEPTED poses and the straight line between two of
 *   them (`replayPoseAt`); nothing is extrapolated past the last one, nothing invented before the first (proof (a)).
 * - **Only who the file names** (proof (c)): the subject and at most `MAX_DRAWN - 1` of its cast (the live animals within
 *   40 m the room recorded), nearest first. No ambient herd is reconstructed (owner default, 2026-12-18).
 * - **Nothing outside the order's own window** (proof (b)): every beat, marker and event is inside [t0, t1] (t1: the
 *   session's settle); anything else is dropped and reported (`dropped`).
 * - **A refusal is only its refusal** (proof (d)): an order the animal refused or could not do (plan kind `none`) shows its
 *   refusal beats (face, refuse, look_back, cannot, and its settle) and nothing else, and no marker or event.
 * - **A long session** keeps its first 3 s and its last 17 s (`cut`): playback skips the gap (play time ≠ file time).
 *
 * Labels are an icon and a word, never colour alone (FLOWS.md §2.4): the subject (`you` in its owner's view), a friend or
 * a rival when the server says so (`labels`), a predator of the subject when the food chain says so (`eats`), another
 * player's animal when a person steered it. An owner's public name only when the server put it in `labels` (the
 * "Show my name" rule); the file itself never carries a name or a user id.
 */

import {replayPoseAt, type ReplayBeat, type ReplayEnd, type ReplayFile, type ReplayPose} from "@/ark-control/order-recorder";

/** A replay file decoded (`decodeReplay` / `readReplayFile`): the file and its tracks' poses. */
export type DecodedOrderReplay = ReplayFile & {poses: ReplayPose[]; castPoses: Array<ReplayPose[] | null>; hunterPoses?: ReplayPose[] | null};

/** At most this many animals are drawn (each with its rig): the subject and its nearest cast. */
export const MAX_DRAWN = 5;
/** A replay plays at least this long (a refusal's beat is ~3 s; a file shorter than this holds its last pose). */
export const MIN_PLAY_MS = 1500;
/** Beats of a refusal (plan kind `none`): the only ones a refused order shows. */
export const REFUSAL_BEATS: ReadonlySet<string> = new Set(["face", "refuse", "look_back", "cannot", "settle"]);

export type ReplayRelation = "you" | "subject" | "friend" | "rival" | "predator" | "other_player";
/** A drawn animal's label: its relation, and its owner's public name only when the server sent one (Show my name). */
export type ReplayLabel = {rel: ReplayRelation; owner?: string | null};

export type ReplayMarkerKind = "warning" | "escape" | "catch";
/** A key moment on the timeline (play ms), from a beat or an event of this order: always a real one. */
export type ReplayMarker = {kind: ReplayMarkerKind; at: number; source: "beat" | "end" | "event"};

/** An event of this order (`event_ids` resolved by the server: its kind and time, epoch ms). */
export type ReplayEventIn = {id: string | number; kind: string; at: number};

export type ReplayDrawn = {id: string; slug: string; role: "subject" | "cast"; steered: boolean; poses: ReplayPose[]; nearest: number; /** The one that hunts the subject (the file's `hunter`). */ hunts?: true};

export type ReplayPlayBeat = ReplayBeat & {play: number};

export type OrderReplayPlan = {
    order: string;
    island: string;
    layer: "engine" | "scene";
    kind: ReplayFile["plan"]["kind"];
    act: string;
    t0: number;
    t1: number;
    /** Playback length (ms): the file's span less the cut. */
    duration: number;
    cut: {from: number; to: number} | null;
    subject: ReplayDrawn;
    /** Who is drawn: the subject first, then its hunter, then its nearest cast (`MAX_DRAWN` at most). */
    drawn: ReplayDrawn[];
    /** Who hunted it (one of `drawn`), in an order given in an open danger; absent: no danger. */
    hunter?: ReplayDrawn;
    /** It hides from its hunter in this film: where it ends is its cover. */
    hides?: true;
    /** The beats kept (in the window; a refusal's only), with their play time. */
    beats: ReplayPlayBeat[];
    markers: ReplayMarker[];
    refusal: boolean;
    end: ReplayEnd;
    env: ReplayFile["env"];
    /** What was dropped and why (beats or events outside the window, a refusal's other beats, cast past `MAX_DRAWN`). */
    dropped: string[];
};

const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** File ms (from t0) at a play time: the cut's gap skipped. */
export function fileMsAt(plan: Pick<OrderReplayPlan, "cut">, play: number): number {
    const cut = plan.cut;
    return cut && play > cut.from ? play + (cut.to - cut.from) : play;
}

/** Play ms at a file time: inside the cut's gap, the cut's start. */
export function playMsAt(plan: Pick<OrderReplayPlan, "cut">, file: number): number {
    const cut = plan.cut;
    if (!cut || file <= cut.from) return file;
    return file < cut.to ? cut.from : file - (cut.to - cut.from);
}

/** The closest a track ever comes to the subject's track (sampled at the cast's own poses), in metres. */
function nearestTo(subject: readonly ReplayPose[], poses: readonly ReplayPose[]): number {
    let best = Infinity;
    for (const p of poses) {
        const s = replayPoseAt(subject, p.t);
        if (s) best = Math.min(best, Math.hypot(p.x - s.x, p.z - s.z));
    }
    return best;
}

/** (lane ORDER-DISTANCE) The file's aimed-at animal as a drawn one: its id, kind and one still pose where it was (null: none, or no place). */
function targetDrawn(r: DecodedOrderReplay, subject: readonly ReplayPose[]): ReplayDrawn | null {
    const t = r.target;
    if (!t || typeof t.animal !== "string" || t.animal === r.animal) return null;
    if (!finite(t.x) || !finite(t.z) || typeof t.slug !== "string" || !t.slug) return null;
    const s0 = subject[0];
    const yaw = s0 ? Math.atan2(s0.x - t.x, s0.z - t.z) : 0;
    // (y far under any ground: the scene stands a grounded animal on its terrain, scene-watch.ts remoteAt)
    const pose: ReplayPose = {t: 0, x: t.x, y: -1000, z: t.z, yaw, pitch: 0, roll: 0, speed: 0, mode: "ground", clip: "idle"};
    return {id: t.animal, slug: t.slug, role: "cast", steered: false, poses: [pose], nearest: s0 ? Math.hypot(s0.x - t.x, s0.z - t.z) : 0};
}

/** (Owner 2026-12-26) The file's hunter on its way through the film; one that was live itself is its own cast member. Null: no danger in this file. */
function hunterDrawn(r: DecodedOrderReplay, cast: ReplayDrawn[], subject: readonly ReplayPose[], inWindow: (t: number) => boolean): ReplayDrawn | null {
    const h = r.hunter;
    if (!h || typeof h.animal !== "string" || typeof h.slug !== "string" || !h.slug || h.animal === r.animal) return null;
    const at = cast.findIndex((c) => c.id === h.animal);
    const live = at >= 0 ? cast.splice(at, 1)[0] : null;
    const poses = (r.hunterPoses ?? []).filter((p) => inWindow(p.t));
    if (!poses.length) return live && {...live, hunts: true};
    return {id: h.animal, slug: h.slug, role: "cast", steered: false, poses, nearest: nearestTo(subject, poses), hunts: true};
}

/**
 * The plan of a decoded replay. `events`: this order's events as the server resolved them (optional; each kept only
 * inside [t0, t1]). Pure and deterministic.
 */
export function planOrderReplay(r: DecodedOrderReplay, o: {events?: readonly ReplayEventIn[]; maxDrawn?: number} = {}): OrderReplayPlan {
    const dropped: string[] = [];
    const span = Math.max(0, r.t1 - r.t0);
    const cut = r.cut && finite(r.cut.from) && finite(r.cut.to) && r.cut.to > r.cut.from && r.cut.from >= 0 && r.cut.to <= span ? {from: r.cut.from, to: r.cut.to} : null;
    const refusal = r.plan.kind === "none";
    // The subject's poses: only those inside the window (a pose dated after the settle is not shown: no look-ahead).
    const inWindow = (t: number) => t >= 0 && t <= span;
    const poses = r.poses.filter((p) => inWindow(p.t));
    if (poses.length !== r.poses.length) dropped.push(`subject: ${r.poses.length - poses.length} pose(s) outside [t0, t1]`);
    const subject: ReplayDrawn = {id: r.animal, slug: r.slug, role: "subject", steered: false, poses, nearest: 0};
    // The cast: nearest first (ties by id), only who has a pose; a refusal draws its cast too (they were there), still.
    const cast: ReplayDrawn[] = [];
    r.cast.forEach((c, i) => {
        const cp = (r.castPoses[i] ?? []).filter((p) => inWindow(p.t));
        if (!c || typeof c.animal !== "string" || !cp.length || c.animal === r.animal) return;
        cast.push({id: c.animal, slug: c.slug, role: "cast", steered: Boolean(c.steered), poses: cp, nearest: nearestTo(poses, cp)});
    });
    cast.sort((a, b) => a.nearest - b.nearest || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    // (lane ORDER-DISTANCE) The animal the order was aimed at is always in the roster: a live one is in the cast (moved first); one with no
    // live session (an NPC) stands still where the room found it (`target.x/z`, grounded by the scene), so the walk ends at someone.
    const live = r.target ? cast.findIndex((c) => c.id === r.target!.animal) : -1;
    if (live >= 0) cast.unshift(...cast.splice(live, 1));
    else {
        const aimed = targetDrawn(r, poses);
        if (aimed) cast.unshift(aimed);
    }
    const hunter = refusal ? null : hunterDrawn(r, cast, poses, inWindow);
    if (hunter) cast.unshift(hunter);
    const room = Math.max(0, (o.maxDrawn ?? MAX_DRAWN) - 1);
    if (cast.length > room) dropped.push(`cast: ${cast.length - room} not drawn (more than ${MAX_DRAWN} animals)`);
    const drawn = [subject, ...cast.slice(0, room)];
    // The beats: inside the window; a refusal's only its refusal beats.
    const beats: ReplayPlayBeat[] = [];
    for (const b of r.beats) {
        if (!b || !finite(b.at) || !inWindow(b.at)) {
            dropped.push(`beat ${String(b?.beat)} at ${String(b?.at)}: outside [t0, t1]`);
            continue;
        }
        if (refusal && !REFUSAL_BEATS.has(b.beat)) {
            dropped.push(`beat ${b.beat}: not a refusal's`);
            continue;
        }
        if (cut && b.at > cut.from && b.at < cut.to) {
            dropped.push(`beat ${b.beat} at ${b.at}: inside the cut`);
            continue;
        }
        beats.push({...b, play: playMsAt({cut}, b.at)});
    }
    beats.sort((a, b) => a.play - b.play);
    const lastPose = poses.length ? poses[poses.length - 1].t : 0;
    // (A refusal plays only as long as its own poses; anything else its whole window.)
    const duration = Math.max(MIN_PLAY_MS, playMsAt({cut}, refusal ? Math.min(span, Math.max(lastPose, beats.length ? beats[beats.length - 1].at : 0)) : span));
    const markers: ReplayMarker[] = [];
    if (refusal) for (const e of o.events ?? []) dropped.push(`event ${String(e.id)} (${e.kind}): a refusal shows no events`);
    if (!refusal) {
        const call = beats.find((b) => b.beat === "alarm_call");
        if (call) markers.push({kind: "warning", at: call.play, source: "beat"});
        // (After a warning or an alert, the first run is its escape.)
        const alarmAt = beats.find((b) => b.beat === "alarm_call" || b.beat === "alert")?.play;
        // (With its hunter in the film, by its wings or at its walk too.)
        const ran = alarmAt !== undefined ? beats.find((b) => (b.beat === "run" || (hunter && b.beat === "walk")) && b.play >= alarmAt) : undefined;
        // (With its hunter in the film: never an escape where it was caught.)
        if (ran && !(hunter && r.end.reason === "caught")) markers.push({kind: "escape", at: ran.play, source: "beat"});
        const end = playMsAt({cut}, span);
        if (r.end.reason === "caught") markers.push({kind: "catch", at: end, source: "end"});
        else if (r.end.by === "predator" && !ran && r.end.reason !== "died") markers.push({kind: "escape", at: end, source: "end"});
        for (const e of o.events ?? []) {
            const kind: ReplayMarkerKind | null = e.kind === "escaped" ? "escape" : e.kind === "meal" ? "catch" : e.kind === "alarm_checked" || e.kind === "alarm_raised" ? "warning" : null;
            if (!kind || !finite(e.at)) continue;
            const at = e.at - r.t0;
            if (!inWindow(at)) {
                dropped.push(`event ${String(e.id)} (${e.kind}): outside [t0, t1]`);
                continue;
            }
            if (!markers.some((m) => m.kind === kind && Math.abs(m.at - playMsAt({cut}, at)) < 1500)) markers.push({kind, at: playMsAt({cut}, at), source: "event"});
        }
    }
    markers.sort((a, b) => a.at - b.at || a.kind.localeCompare(b.kind));
    return {order: r.order, island: r.island, layer: r.layer, kind: r.plan.kind, act: r.plan.act, t0: r.t0, t1: r.t1, duration, cut, subject, drawn, ...(hunter && drawn.includes(hunter) ? {hunter, ...(r.hunter?.how === "search" ? {hides: true as const} : {})} : {}), beats, markers, refusal, end: r.end, env: r.env, dropped};
}

/** A drawn animal's pose at a play time (the file's accepted poses, interpolated; null: none). */
export function drawnPoseAt(plan: Pick<OrderReplayPlan, "cut">, d: Pick<ReplayDrawn, "poses">, play: number): ReplayPose | null {
    return replayPoseAt(d.poses, fileMsAt(plan, play));
}

/** The beat under way at a play time (null before the first). */
export function beatAt(plan: Pick<OrderReplayPlan, "beats">, play: number): ReplayPlayBeat | null {
    let at: ReplayPlayBeat | null = null;
    for (const b of plan.beats) {
        if (b.play > play) break;
        at = b;
    }
    return at;
}

/**
 * Each drawn animal's label (pure). `labels`: the server's (friend / rival, an owner's public name under Show my name);
 * `eats(hunter, prey)`: the food chain; `mine`: the reader owns the subject (its label says "you").
 */
export function labelsOf(plan: Pick<OrderReplayPlan, "drawn">, o: {labels?: Readonly<Record<string, ReplayLabel | undefined>>; eats?: (hunter: string, prey: string) => boolean; mine?: boolean} = {}): Map<string, ReplayLabel> {
    const out = new Map<string, ReplayLabel>();
    const subject = plan.drawn[0];
    for (const d of plan.drawn) {
        const given = o.labels?.[d.id];
        const owner = given && typeof given.owner === "string" && given.owner.trim() ? given.owner.trim().slice(0, 40) : null;
        if (d.role === "subject") {
            out.set(d.id, {rel: o.mine ? "you" : "subject", ...(owner ? {owner} : {})});
            continue;
        }
        if (d.hunts) out.set(d.id, {rel: "predator", ...(owner ? {owner} : {})});
        else if (given && (given.rel === "friend" || given.rel === "rival")) out.set(d.id, {rel: given.rel, ...(owner ? {owner} : {})});
        else if (subject && o.eats?.(d.slug, subject.slug)) out.set(d.id, {rel: "predator", ...(owner ? {owner} : {})});
        else if (d.steered) out.set(d.id, {rel: "other_player", ...(owner ? {owner} : {})});
    }
    return out;
}

/** "0:06" from ms. */
export function clockText(ms: number): string {
    const s = Math.max(0, Math.floor(ms / 1000));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
