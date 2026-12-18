/**
 * The server's encounter meals in the live world (lane ark-kills-real, 2026-11-15): each meal acted out on the shared
 * clock from its encounter step (`encounter.t`), the same for every viewer: the chase, the catch, the meal, the
 * predator's drink and rest, the scavengers that come to what is left, and the traces left behind.
 *
 * The scene never decides a kill: a meal comes from the hunting read (`voyage_hunting_v1`'s recent meals with their
 * geometry) and the event log's records of the two animals. The server works the world out on its tick (every 10
 * minutes), so a meal is known up to that long after its step. V1 (the audit's §2.4 "hold the live chase until the
 * record arrives"): the act is HELD until the record is out (`ark-act-hold.ts` `arkActStart`: the row's own time and a
 * page's refresh), so the chase is seen by whoever is watching, not only the feeding after it. Until then the two go
 * on with their day (the eaten one stands in, `replay/cast.ts`); in the last `APPROACH_SECONDS` each walks from where
 * its day has it to where the record's encounter starts the chase, when that is near enough to walk (else it is
 * simply there at the start, as before). A viewer who comes later sees whatever part of it is still going on.
 *
 * The scene (`index.ts`) gives it its entries through `LiveMealsHost`; this layer only says, per frame, which act pose
 * each of them takes (the replay's own `entry.act`), so nothing here touches the renderer.
 */

import {bloodFresh} from "@/ark-scene/blood-setting";
import {lineLift} from "@/ark-scene/air-clear";
import type {ActPose, ChaseKind, MealStage} from "@/ark-scene/acts";
import {mealScript, predatorAt, preyAt, scavengeVisit, scavengerAt, type MealCatch, type MealScript, type ScavengeVisit} from "@/ark-scene/meal-acts";
import {feedBeatAt, feedBouts, mealRandom, pickScavengers, scavengeSeconds, type MealPlan, type ScavengerCandidate, type TraceKind} from "@/ark-scene/meals";
import {carcassLook, carcassStage, carrionApproachAt, carrionVisit, type CarcassStage, type CarrionVisit} from "@/ark-scene/carcass";
import type {ArkAct} from "@/lib/ark-life";
import {arkActStartOf} from "@/lib/ark-act-hold";
import {addFlowKill, flowsOn} from "@/ark-scene/flows/scene-adapter";

export type MealAct = Extract<ArkAct, {kind: "meal"}>;

/** What the layer needs of the scene. `E` is the scene's entry. */
export type LiveMealsHost<E> = {
    /** A living animal's entry (not a stand-in). */
    find: (id: string) => E | null;
    /** A stand-in for the eaten one (from the event's record), made once per meal; `drop` forgets it. */
    ghost: (act: MealAct) => E | null;
    /**
     * PERF 12-18: whether the eaten one's stand-in is not made yet only because its home is being worked out aside (a
     * places worker): a carrion meal asks again at its next step instead of giving up. Absent: never.
     */
    ghostComing?: (act: MealAct) => boolean;
    drop: (ghost: E) => void;
    /** The chase (ending at the catch: `mealStage` with `meal: true`) from the encounter alone, and the catch's ground. */
    stage: (act: MealAct, predator: E, prey: E) => {stage: MealStage; kind: ChaseKind; plan: MealPlan; catch: Omit<MealCatch, "predator" | "prey" | "kind">; predatorHeight: number; preyHeight: number; predatorLength: number; preyLength: number} | null;
    /** Its schedule's place at a time (pure in the time), with its doing; null off the schedule. */
    scheduleAt: (entry: E, epoch: number) => {x: number; z: number; y: number; yaw: number; doing: string; aloft: boolean} | null;
    /** SEE-IT: its own travel pace (m/s: its run, no faster than its run clip's feet cover; or its flight), for a hunter's run in to the chase's start; else 3 walks. */
    travel?: (entry: E) => number;
    /** Its zone now (the roster's row), to tell an animal moved since the act (a wild one rehomed to the zoo). */
    zoneOf?: (entry: E) => string;
    /** The scavengers that might come: carrion eaters (`isScavenger`) round a spot, with their places then. */
    candidates: (spot: {x: number; z: number}, epoch: number) => Array<ScavengerCandidate & {entry: E; height: number; walk: number}>;
    /** Whether the predator hunts that kind (its prey keep clear of it). */
    eats: (predatorSlug: string, slug: string) => boolean;
    ground: (x: number, z: number) => number;
    /** Its walking pace (m/s). */
    walk: (entry: E) => number;
    /** The pose it takes (null: its own again). */
    setAct: (entry: E, pose: ActPose | null) => void;
    /** Held by something else now (a replay's act, a moment): left alone. */
    busy: (entry: E) => boolean;
    /** The stand-in shown or not (held back while a replay acts the same meal). */
    hold: (ghost: E, held: boolean) => void;
    /** CARCASSES: an entry's drawn body (m) and whether it flies, for a carrion meal's scavenger and its carcass. */
    body?: (entry: E) => {length: number; height: number; flies: boolean};
    /** CARCASSES: the Ark day at an epoch (s), for a carcass's decay stage on the engine's clock; null unknown. */
    arkDayAt?: (epoch: number) => number | null;
};

/**
 * Scavengers come only by the record (coordinator 70, 2026-12-02: "who scavenges" is the engine's): a carrion `meal`
 * (`when: 'carrion'`) is each scavenger's own visit. The scene's own picks of nearby carrion eaters (`pickScavengers`,
 * ark-kills-real) were made up, so they stay off; true brings them back (rollback only).
 */
export const SCENE_PICKS_SCAVENGERS = false;

/** A carrion meal acted (CARCASSES, `carcass.ts`): the scavenger's visit, the carcass where the record says it lies. */
type Carrion = {visit: CarrionVisit; bouts: ReturnType<typeof feedBouts>; spot: {x: number; z: number; base: number}; yaw: number; side: 1 | -1; length: number; height: number; stage: {stage: CarcassStage; k: number} | null; seed: string};

type Built = {
    stage: MealStage;
    kind: ChaseKind;
    catchAt: number;
    script: MealScript;
    catchPrey: ActPose;
    visits: Array<ScavengeVisit & {feedTo: number}>;
    /** u (after the catch) when the carcass is left by everyone: the prey fades then. */
    carcassEnd: number;
    /** u when the predator's walk back to its day ends. */
    predatorBack: number;
    returnFrom: number;
};

type Live<E> = {
    key: string;
    act: MealAct;
    t0: number;
    built: Built | null;
    failed: boolean;
    /** Acted to its end (only its traces left). */
    over: boolean;
    ghost: E | null;
    /** Everyone the layer is acting now (to hand back when it stops). */
    acting: Set<E>;
    /** Where each one's day had it when its walk to the chase's start began (`approachPose`); null: not walked. */
    lead?: {predator: From | null; prey: From | null};
    /** SEE-IT: how long its run in takes (s, `APPROACH_SECONDS` up to `APPROACH_MOST`): its own pace over the way. */
    leadSeconds?: number;
    /** SENSES: a meal found by a trail: its last `seconds` of the run in are the tracking, nose down from `from`. */
    track?: {from: {x: number; z: number}; seconds: number} | null;
    /** V1: added from the event log (`add`), kept whatever the hunting read lists. */
    logged?: boolean;
    /** CARCASSES: a carrion meal's visit (no chase, no kill). */
    carrion?: Carrion | null;
};

export type LiveTrace = {key: string; x: number; y: number; z: number; kind: TraceKind | "bones"; flattened: boolean; size: number; amount: number; alpha: number; seed: string; /** STRUGGLE: blood on the ground where it was fed on (0–1). */ stain?: number; /** Its freshness (1 red … 0 dried, `bloodFresh`). */ bloodFresh?: number; /** SEE-IT: the eaten one's model, whose own coat its tufts and feathers take. */ slug?: string};

export type LiveHunt = {predator: string; prey: string; phase: "hunting" | "eating"; t0: number};

const ease = (u: number) => {
    const c = Math.min(Math.max(u, 0), 1);
    return c * c * (3 - 2 * c);
};

/** Back to its day: from where the meal left it to where its schedule has it now, walking (or flying), over `seconds`. */
function backTo(from: ActPose, to: {x: number; z: number; y: number; yaw: number; aloft: boolean}, k: number, seconds: number, flies: boolean, ground: (x: number, z: number) => number): ActPose {
    const e = ease(k);
    const x = from.x + (to.x - from.x) * e;
    const z = from.z + (to.z - from.z) * e;
    const d = Math.hypot(to.x - from.x, to.z - from.z);
    const yaw = d > 0.05 ? Math.atan2(to.x - from.x, to.z - from.z) : to.yaw;
    const air = flies && d > 2;
    const arc = (k: number) => {
        const f = ease(k);
        return {x: from.x + (to.x - from.x) * f, z: from.z + (to.z - from.z) * f, y: from.base + (to.y - from.base) * f + Math.sin(Math.PI * k) * Math.min(Math.max(d * 0.25, 2), 10)};
    };
    // (Over the roofs and out of the walls on its way back too: `air-clear.ts`.)
    const y = air ? arc(k).y + lineLift(arc, Math.min(Math.max(k, 0), 1), d, APPROACH_RADIUS, ground) : flies ? from.base + (to.y - from.base) * e : ground(x, z);
    return {x, z, base: y, yaw, pitch: 0, roll: 0, scale: 1, dim: 0, hidden: false, state: air ? (k < 0.15 ? "takeoff" : "fly") : "walk", speed: d / Math.max(seconds, 0.5)};
}

const RETURN_MIN = 3;
const RETURN_MAX = 25;
/** The walk to where the chase starts: this long before it (s), only from within this many times its walk over that time. */
export const APPROACH_SECONDS = 14;
/** SEE-IT v6: the body a flyer's way in and back is kept clear with (m across from its middle: a kestrel's half-span folded). */
export const APPROACH_RADIUS = 0.2;
/** SEE-IT: the longest a far hunter's run in may take (s): at its own travel pace, so its feet keep up with the ground. */
export const APPROACH_MOST = 75;
/** A meal the log added is kept this long after its start (s): the hunting read's own window. */
const LOGGED_SECONDS = 7200;
const APPROACH_REACH = 2.5;

type From = {x: number; z: number; y: number; yaw: number};

/**
 * On its way to where the record's chase starts (pure in its day's place when the walk began, the start and `k`): a
 * walk over the ground (or straight through the air or the water for one that is off it), turned to the start's own
 * heading as it gets there. Null when the start is too far to walk in the time.
 */
export function approachPose(from: From, to: ActPose, k: number, walk: number, ground: (x: number, z: number) => number, seconds = APPROACH_SECONDS): ActPose | null {
    const d = Math.hypot(to.x - from.x, to.z - from.z);
    if (d > Math.max(walk, 0.3) * seconds * APPROACH_REACH) return null;
    const e = ease(k);
    const x = from.x + (to.x - from.x) * e;
    const z = from.z + (to.z - from.z) * e;
    const onGround = Math.abs(from.y - ground(from.x, from.z)) < 0.3 && Math.abs(to.base - ground(to.x, to.z)) < 0.3;
    // (SEE-IT: a flyer's way in arcs up over what stands between, a town's roofs: straight across, a kestrel flew
    // through a house wall. Up to 25 m over the straight line, a fifth of the way.)
    const over = !onGround && to.base >= -0.02 && from.y >= -0.02 ? Math.min(d * 0.2, 25) * Math.sin(Math.PI * Math.min(Math.max(e, 0), 1)) : 0;
    const drawn = (k: number) => {
        const f = ease(k);
        const over = !onGround && to.base >= -0.02 && from.y >= -0.02 ? Math.min(d * 0.2, 25) * Math.sin(Math.PI * Math.min(Math.max(f, 0), 1)) : 0;
        return {x: from.x + (to.x - from.x) * f, z: from.z + (to.z - from.z) * f, y: from.y + (to.base - from.y) * f + over};
    };
    // (The owner, 2026-12-03: "the kestrel flies THROUGH a roof": the arc alone cleared a garden wall, not a house. It
    // keeps over the floor the mover's flyers keep to, `air-clear.ts`.)
    const base = onGround ? ground(x, z) : from.y + (to.base - from.y) * e + over + (to.base >= -0.02 && from.y >= -0.02 ? lineLift(drawn, Math.min(Math.max(k, 0), 1), d, APPROACH_RADIUS, ground) : 0);
    const along = d > 0.05 ? Math.atan2(to.x - from.x, to.z - from.z) : to.yaw;
    const turn = ease((k - 0.8) / 0.2);
    const yaw = along + Math.atan2(Math.sin(to.yaw - along), Math.cos(to.yaw - along)) * turn;
    // (Its pace eases in and out with the way: the derivative of the ease.)
    const speed = (d / seconds) * 6 * Math.min(Math.max(k, 0), 1) * (1 - Math.min(Math.max(k, 0), 1));
    return {x, z, base, yaw, pitch: 0, roll: 0, scale: 1, dim: 0, hidden: false, state: onGround ? (d < 0.05 ? "scan" : "walk") : to.base < -0.02 ? "swim" : "fly", speed};
}

/** SENSES (engine `scent_trails`): a tracker's nose down along a trail (rad, nose down positive), its pace (of its walk), and the longest it tracks (s). */
export const TRACK_PITCH = 0.26;
export const TRACK_PACE = 0.8;
export const TRACK_SECONDS: [number, number] = [4, 30];

/** How long a tracker follows the trail from where it picked it up (`from`) to where the chase starts (s): at `TRACK_PACE` of its walk. */
export function trackSeconds(from: {x: number; z: number}, to: {x: number; z: number}, walk: number): number {
    return Math.min(Math.max(Math.hypot(to.x - from.x, to.z - from.z) / Math.max(walk * TRACK_PACE, 0.2), TRACK_SECONDS[0]), TRACK_SECONDS[1]);
}

/**
 * SENSES (engine dc767273b, DECISIONS 602; the notes: "play the tracker nose-down from that point to the prey's disc,
 * then the usual hunt"): following the trail from where it picked it up to the chase's start, at a steady walk, its
 * nose down and weaving a little either side of the line, its head up over the last stretch as it finds its prey,
 * turned to the chase's heading as it gets there. Pure in `k` (0–1).
 */
export function trackPose(from: {x: number; z: number}, to: ActPose, k: number, seconds: number, ground: (x: number, z: number) => number): ActPose {
    const u = Math.min(Math.max(k, 0), 1);
    const dx = to.x - from.x;
    const dz = to.z - from.z;
    const d = Math.hypot(dx, dz);
    const along = d > 0.05 ? Math.atan2(dx, dz) : to.yaw;
    // (The weave: a nose casting either side of the scent, a metre's swing at most, none at either end.)
    const weave = Math.min(d * 0.04, 0.5) * Math.sin(u * Math.max(d / 3, 1) * Math.PI) * Math.sin(Math.PI * u);
    const x = from.x + dx * u + (d > 0.05 ? (dz / d) * weave : 0);
    const z = from.z + dz * u - (d > 0.05 ? (dx / d) * weave : 0);
    const up = ease((u - 0.85) / 0.15);
    const yaw = along + Math.atan2(Math.sin(to.yaw - along), Math.cos(to.yaw - along)) * up;
    return {x, z, base: ground(x, z), yaw, pitch: TRACK_PITCH * (1 - up), roll: 0, scale: 1, dim: 0, hidden: false, state: "walk", speed: d / Math.max(seconds, 0.5)};
}

export class LiveMeals<E> {
    private meals: Live<E>[] = [];

    constructor(private readonly host: LiveMealsHost<E>) {}

    /**
     * V1: meals straight from the event log as it is read (the hunting read comes up to a refresh later, and by then
     * the held chase may have begun): added to the set, never replacing it. One the set already has (the same hunter
     * and prey) is left as it is; one added here stays until it is long over, whatever the hunting read then lists.
     */
    add(acts: MealAct[], epoch: number): void {
        // (Kept while its traces may still show: the hunting read's own window.)
        this.meals = this.meals.filter((m) => !m.logged || epoch - m.t0 < LOGGED_SECONDS || (this.stop(m), false));
        for (const act of acts) {
            const t0 = arkActStartOf(act.at, act.encounter?.t);
            if (!Number.isFinite(t0) || epoch - t0 > LOGGED_SECONDS) continue;
            if (this.meals.some((m) => m.act.predator.id === act.predator.id && m.act.prey.id === act.prey.id && Math.abs(m.t0 - t0) < LOGGED_SECONDS)) continue;
            this.meals.push({key: `${act.predator.id}>${act.prey.id}@${act.encounter?.t ?? act.at}`, act, t0, built: null, failed: false, over: false, ghost: null, acting: new Set(), logged: true});
        }
        this.meals.sort((a, b) => a.t0 - b.t0);
    }

    /** The meals to act (from the hunting read and the event log); one no longer named stops (its animals let go). */
    set(acts: MealAct[]): void {
        const keyOf = (act: MealAct) => `${act.predator.id}>${act.prey.id}@${act.encounter?.t ?? act.at}`;
        const keep = new Map(this.meals.map((m) => [m.key, m]));
        const next: Live<E>[] = [];
        // (V1: what the log added stays, and is not doubled by the read's row of the same meal.)
        for (const m of this.meals) {
            if (!m.logged) continue;
            next.push(m);
            keep.delete(m.key);
        }
        for (const act of acts) {
            if (next.some((m) => m.logged && m.act.predator.id === act.predator.id && m.act.prey.id === act.prey.id)) continue;
            // (Held until the record is out, `ark-act-hold.ts`; never before the encounter's own step.)
            const t0 = arkActStartOf(act.at, act.encounter?.t);
            if (!Number.isFinite(t0)) continue;
            const key = keyOf(act);
            next.push(keep.get(key) ?? {key, act, t0, built: null, failed: false, over: false, ghost: null, acting: new Set()});
            keep.delete(key);
        }
        keep.forEach((gone) => this.stop(gone));
        this.meals = next.sort((a, b) => a.t0 - b.t0);
    }

    /**
     * BROODS: a meal the scene has no chase for (never built: a hunter that cannot follow its prey where it is) is let
     * go, its stand-in dropped; the brood layer acts the take as a raid instead (`live-broods.ts`). One already built stays.
     */
    forget(predator: string, prey: string): void {
        this.meals = this.meals.filter((m) => {
            if (m.built || m.act.predator.id !== predator || m.act.prey.id !== prey) return true;
            this.stop(m);
            return false;
        });
    }

    private stop(m: Live<E>): void {
        m.acting.forEach((e) => this.host.setAct(e, null));
        m.acting.clear();
        if (m.ghost) this.host.drop(m.ghost);
        m.ghost = null;
    }

    clear(): void {
        for (const m of this.meals) this.stop(m);
        this.meals = [];
    }

    get size(): number {
        return this.meals.length;
    }

    /** Every id a meal under way names now (drawn one by one, never as a herd's figure). */
    pins(): string[] {
        const out: string[] = [];
        for (const m of this.meals) if (!m.over && (m.built || m.acting.size)) out.push(m.act.predator.id, m.act.prey.id, ...(m.built?.visits.map((v) => v.id) ?? []));
        return out;
    }

    /** True while this meal is still being acted in the live world (a replay of it then hands over without a fade). */
    under(predator: string, prey: string, epoch: number): boolean {
        return this.meals.some((m) => m.act.predator.id === predator && m.act.prey.id === prey && m.built && epoch - m.t0 < m.built.catchAt + m.built.carcassEnd);
    }

    private build(m: Live<E>): Built | null {
        const h = this.host;
        const predator = h.find(m.act.predator.id);
        if (!predator) return null;
        m.ghost ??= h.ghost(m.act);
        if (!m.ghost) return null;
        const made = h.stage(m.act, predator, m.ghost);
        if (!made) return null;
        const catchAt = made.stage.catchAt ?? made.stage.seconds;
        const p = made.stage.predator(catchAt);
        const q = made.stage.prey(catchAt);
        if (!p) return null;
        const script = mealScript(made.plan, {...made.catch, kind: made.kind, predator: {x: p.x, z: p.z, base: p.base, yaw: p.yaw, length: made.predatorLength, height: made.predatorHeight}, prey: {x: q.x, z: q.z, base: q.base, yaw: q.yaw, length: made.preyLength, height: made.preyHeight}});
        // (Behaviour flows, behind their switch: the predator's flow tells this catch at the moment it is acted, its eating
        // or its carrying and caching as long as the act's own phases. `flows/scene-adapter.ts`.)
        if (flowsOn()) {
            const catchStep = 4;
            const rest = Math.max(script.ends - script.feedTo, 0);
            const acted = script.cache ? {carry: Math.max(script.cache.walkTo - catchStep, 1), cache: script.cache.coverTo - script.cache.walkTo, rest} : {eat: Math.max(script.feedTo - catchStep, 1), rest};
            addFlowKill(m.act.predator.id, {at: m.t0 + catchAt, prey: m.act.prey.name, acted}, Boolean(script.cache));
        }
        // The scavengers: who is near and awake when the predator leaves what is left (their schedules' places then).
        const leftAt = m.t0 + catchAt + script.leaves;
        const visits: Built["visits"] = [];
        if (SCENE_PICKS_SCAVENGERS && made.plan.scavengers > 0) {
            const spot = script.carcass;
            const list = h.candidates(spot, leftAt);
            const picks = pickScavengers(list, spot, {seed: made.plan.seed, count: made.plan.scavengers, predatorId: m.act.predator.id, preyId: m.act.prey.id, eatenBy: (slug) => h.eats(m.act.predator.model_slug, slug)});
            for (const pick of picks) {
                const c = list.find((row) => row.id === pick.id)!;
                const start = script.leaves + pick.delay;
                const from = h.scheduleAt(c.entry, m.t0 + catchAt + start);
                if (!from) continue;
                const feed = scavengeSeconds(made.plan.seed, c.id);
                const visit = scavengeVisit({id: c.id, seed: made.plan.seed, flies: c.flies, length: c.length, height: c.height, walk: c.walk, from: {x: from.x, z: from.z, base: from.y, yaw: from.yaw}, carcass: spot, carcassLength: made.preyLength, start, feedSeconds: feed, ground: h.ground});
                // Still awake when it would leave: else it does not come.
                const after = h.scheduleAt(c.entry, m.t0 + catchAt + visit.leave);
                if (!after || after.doing === "sleep" || after.doing === "to_roost") continue;
                visits.push({...visit, feedTo: visit.leave});
            }
        }
        const carcassEnd = Math.max(script.leaves, ...visits.map((v) => v.leave));
        return {stage: made.stage, kind: made.kind, catchAt, script, catchPrey: q, visits, carcassEnd, predatorBack: script.ends + RETURN_MAX, returnFrom: script.ends};
    }

    /**
     * One frame at `epoch` (s, the shared clock): every meal under way poses its animals. `replaying(id)`: a replay acts
     * that animal now (left to it; its stand-in hidden).
     */
    step(epoch: number, replaying: (id: string) => boolean): void {
        const h = this.host;
        for (const m of this.meals) {
            const s = epoch - m.t0;
            if (m.failed) continue;
            // CARCASSES: a scavenger at a carcass (no chase: the record's carrion meal).
            if (m.act.when === "carrion") {
                this.stepCarrion(m, s, epoch, replaying);
                continue;
            }
            if (s < 0) {
                if (s >= -(m.leadSeconds ?? APPROACH_MOST) && !replaying(m.act.predator.id) && !replaying(m.act.prey.id)) this.approach(m, s, epoch);
                continue;
            }
            if (!m.built) {
                m.built = this.build(m);
                if (!m.built) {
                    // (Its predator is not in the scene, or the stand-in could not be placed: nothing to act.)
                    m.failed = !h.find(m.act.predator.id);
                    continue;
                }
            }
            const b = m.built;
            const u = s - b.catchAt;
            if (u > Math.max(b.carcassEnd + 3, b.predatorBack, ...b.visits.map((v) => v.leave + RETURN_MAX))) {
                // Over: everyone is its own again (its traces stay, `traces`).
                if (m.acting.size || m.ghost) this.stop(m);
                m.over = true;
                continue;
            }
            const acting = new Set<E>();
            const pose = (entry: E | null, act: ActPose | null) => {
                if (!entry) return;
                if (h.busy(entry)) return;
                h.setAct(entry, act);
                if (act) acting.add(entry);
            };
            const predator = h.find(m.act.predator.id);
            const replayed = replaying(m.act.predator.id) || replaying(m.act.prey.id);
            if (m.ghost) h.hold(m.ghost, replayed);
            if (replayed) {
                m.acting = acting;
                continue;
            }
            // The prey (the stand-in): the chase, then lying where it fell until the carcass is left, then gone.
            if (m.ghost) {
                const gone = u >= b.carcassEnd + 2.6 || (b.script.plan.style === "swallow" && u >= b.script.feedTo);
                pose(m.ghost, gone ? {...b.catchPrey, hidden: true} : u < 0 ? {...b.stage.prey(s), with: m.act.predator.id, role: "quarry"} : {...preyAt(b.script, u, b.catchPrey, b.carcassEnd), with: m.act.predator.id});
            }
            // The predator: the chase, the meal, its drink and rest, then back to its day.
            if (predator) {
                if (u < 0) {
                    const p = b.stage.predator(s);
                    pose(predator, p ? {...p, with: m.act.prey.id, role: "hunter", meal: "hunting"} : null);
                } else if (u < b.returnFrom) {
                    const p = predatorAt(b.script, u);
                    pose(predator, {...p, with: m.act.prey.id, meal: p.doing});
                } else {
                    const back = this.back(predator, predatorAt(b.script, b.returnFrom - 1e-3), m.t0 + b.catchAt + b.returnFrom, epoch, false);
                    pose(predator, back);
                }
            }
            // The scavengers: on their way, feeding, then back to their day.
            for (const v of b.visits) {
                const entry = h.find(v.id);
                if (!entry || u < v.start) continue;
                if (u < v.leave) {
                    pose(entry, {...scavengerAt(v, u), meal: "scavenging", with: m.act.prey.id});
                    continue;
                }
                pose(entry, this.back(entry, scavengerAt(v, v.leave - 1e-3), m.t0 + b.catchAt + v.leave, epoch, v.flies));
            }
            // Whoever it acted last frame and not now: its own again.
            m.acting.forEach((e) => {
                if (!acting.has(e)) h.setAct(e, null);
            });
            m.acting = acting;
        }
    }

    /** CARCASSES: the carrion meal's visit, built once from the record (null: nothing to act here). */
    private buildCarrion(m: Live<E>): Carrion | null | undefined {
        const h = this.host;
        const enc = m.act.encounter;
        const scav = h.find(m.act.predator.id);
        if (!enc || !scav) return null;
        m.ghost ??= h.ghost(m.act);
        // (PERF 12-18: its stand-in's home still being worked out aside: asked again at the next step.)
        if (!m.ghost) return h.ghostComing?.(m.act) ? undefined : null;
        const me = h.body?.(scav) ?? {length: 1, height: 0.5, flies: false};
        const dead = h.body?.(m.ghost) ?? {length: 1, height: 0.5, flies: false};
        const seed = `${m.act.prey.id}#${m.act.at}`;
        const spot = {x: enc.prey.x, z: enc.prey.z, base: h.ground(enc.prey.x, enc.prey.z)};
        const was = h.scheduleAt(scav, m.t0);
        const from = {x: enc.predator.x, z: enc.predator.z, base: was && me.flies ? Math.max(was.y, h.ground(enc.predator.x, enc.predator.z)) : h.ground(enc.predator.x, enc.predator.z)};
        const visit = carrionVisit({id: m.act.predator.id, flies: me.flies, length: me.length, walk: h.walk(scav), from, spot, carcassLength: dead.length, feedSeconds: scavengeSeconds(seed, m.act.predator.id), ground: h.ground, place: enc.crowd});
        const random = mealRandom(`${seed}#carcass`);
        const day = h.arkDayAt?.(m.t0) ?? null;
        return {visit, bouts: feedBouts(`${seed}:${m.act.predator.id}`, visit.leave - visit.arrive), spot, yaw: random() * Math.PI * 2 - Math.PI, side: random() < 0.5 ? -1 : 1, length: dead.length, height: dead.height, stage: day === null ? null : carcassStage(enc.carcass, day), seed};
    }

    /** CARCASSES: one frame of a carrion meal: the carcass lying where the record says, the scavenger coming, feeding, going. */
    private stepCarrion(m: Live<E>, s: number, epoch: number, replaying: (id: string) => boolean): void {
        const h = this.host;
        if (s < 0 || m.over) return;
        if (m.carrion === undefined) m.carrion = this.buildCarrion(m);
        const c = m.carrion;
        if (!c) {
            m.failed = !h.find(m.act.predator.id);
            return;
        }
        const v = c.visit;
        if (s > v.leave + RETURN_MAX + 3) {
            if (m.acting.size || m.ghost) this.stop(m);
            m.over = true;
            return;
        }
        const acting = new Set<E>();
        const pose = (entry: E | null, act: ActPose | null) => {
            if (!entry || h.busy(entry)) return;
            h.setAct(entry, act);
            if (act) acting.add(entry);
        };
        if (replaying(m.act.predator.id) || replaying(m.act.prey.id)) {
            if (m.ghost) h.hold(m.ghost, true);
            m.acting = acting;
            return;
        }
        if (m.ghost) {
            h.hold(m.ghost, false);
            // The carcass: on its side where the record says, at its stage on the engine's clock (none on the record: as it lies).
            const look = carcassLook(c.stage);
            const gone = s >= v.leave + 3;
            pose(m.ghost, {x: c.spot.x, z: c.spot.z, base: c.spot.base - c.height * look.sink, yaw: c.yaw, pitch: 0, roll: 0, scale: look.scale * (look.flatten < 1 ? 0.6 + 0.4 * look.flatten : 1), dim: look.dim, hidden: gone || look.bones, state: "lie", speed: 0, lying: c.side, with: m.act.predator.id});
        }
        const scav = h.find(m.act.predator.id);
        if (scav) {
            if (s < v.arrive) {
                const a = carrionApproachAt(v, s);
                pose(scav, {x: a.x, z: a.z, base: a.base, yaw: a.yaw, pitch: a.pitch, roll: 0, scale: 1, dim: 0, hidden: false, state: a.state, speed: a.speed, meal: "scavenging", with: m.act.prey.id});
            } else if (s < v.leave) {
                const beat = feedBeatAt(c.bouts, s - v.arrive);
                pose(scav, {x: v.at.x, z: v.at.z, base: v.at.base, yaw: v.at.yaw + beat.look, pitch: beat.pitch, roll: 0, scale: 1, dim: 0, hidden: false, state: beat.state, speed: 0, meal: "scavenging", with: m.act.prey.id});
            } else {
                pose(scav, this.back(scav, {x: v.at.x, z: v.at.z, base: v.at.base, yaw: v.at.yaw, pitch: 0, roll: 0, scale: 1, dim: 0, hidden: false, state: "eat", speed: 0}, m.t0 + v.leave, epoch, v.flies));
            }
        }
        m.acting.forEach((e) => {
            if (!acting.has(e)) h.setAct(e, null);
        });
        m.acting = acting;
    }

    /**
     * The last seconds before the chase: each of the two on its way from where its day had it to where the record's
     * encounter starts them (the eaten one's stand-in takes over from the one in the roster here, where that one stood).
     */
    private approach(m: Live<E>, s: number, epoch: number): void {
        const h = this.host;
        const predator = h.find(m.act.predator.id);
        if (!predator || h.busy(predator)) return;
        // (SEE-IT, the owner on WOLF v2 "the wolf slides": its run in at its own travel pace, no faster than its run
        // clip's feet cover, taking as long as that takes (up to `APPROACH_MOST`): a wolf 130 m off crossed it in 14 s
        // at up to 26 m/s on a run clip whose feet cover 6.3, sliding; a kestrel 220 m off was put at the chase's start.)
        const pace = Math.max(h.travel?.(predator) ?? h.walk(predator) * 3, 0.3);
        if (!m.lead) {
            // (Where the prey's day has it, asked before its stand-in hides the one in the roster.)
            const living = h.find(m.act.prey.id);
            // (SEE-IT, the engine lane on 30092: a past act's animals are where the event had them, never where their row
            // has them now: a roe deer caught in the wild and rehomed to the zoo since walked in from its pen. Moved since
            // (its zone now not the event's), it walks in from nowhere: at the chase's start, as one too far to walk.)
            const stayed = (entry: E, zone: string) => !h.zoneOf || h.zoneOf(entry) === zone;
            m.built ??= this.build(m);
            if (!m.built) return;
            const p0 = m.built.stage.predator(0);
            const from = (seconds: number) => (stayed(predator, m.act.predator.zone) ? h.scheduleAt(predator, m.t0 - seconds) : null);
            let predatorFrom = from(APPROACH_SECONDS);
            // (SENSES: found by a trail, on the ground: its run in ends at the trail, then it tracks to the start.)
            const trail = m.act.encounter?.trail;
            const onGround = p0 ? Math.abs(p0.base - h.ground(p0.x, p0.z)) < 0.3 : false;
            const tracked = trail && p0 && onGround ? trackSeconds(trail, p0, h.walk(predator)) : 0;
            m.track = trail && tracked > 0 ? {from: {x: trail.x, z: trail.z}, seconds: tracked} : null;
            const end = m.track ? m.track.from : p0;
            // (The way at its pace, its eased run's top 1.5 times its mean: no faster than it goes.)
            const way = predatorFrom && end ? Math.hypot(end.x - predatorFrom.x, end.z - predatorFrom.z) : 0;
            const run = Math.min(Math.max((1.5 * way) / pace, APPROACH_SECONDS - tracked), APPROACH_MOST - tracked);
            const seconds = run + tracked;
            if (seconds !== APPROACH_SECONDS) predatorFrom = from(seconds);
            m.leadSeconds = seconds;
            const preyFrom = living && stayed(living, m.act.prey.zone) ? h.scheduleAt(living, m.t0 - APPROACH_SECONDS) : null;
            m.lead = {predator: predatorFrom, prey: preyFrom};
        }
        const b = m.built;
        if (!b) return;
        const T = m.leadSeconds ?? APPROACH_SECONDS;
        if (s < -T) return;
        const k = (s + T) / T;
        const acting = new Set<E>();
        const p0 = b.stage.predator(0);
        const track = m.track;
        let walked: ActPose | null;
        if (track && p0 && s >= -track.seconds) walked = trackPose(track.from, p0, (s + track.seconds) / track.seconds, track.seconds, h.ground);
        else if (track && p0) {
            // (The run in to where it picks the trail up, facing along it.)
            const into = T - track.seconds;
            const at = {...p0, x: track.from.x, z: track.from.z, base: h.ground(track.from.x, track.from.z), yaw: Math.atan2(p0.x - track.from.x, p0.z - track.from.z)};
            walked = m.lead.predator ? approachPose(m.lead.predator, at, (s + T) / into, pace, h.ground, into) : null;
        } else walked = p0 && m.lead.predator ? approachPose(m.lead.predator, p0, k, pace, h.ground, T) : null;
        if (walked) {
            // (Faster than its walk it runs; and it is on its hunt already: drawn where the act has it, `mealActed`.)
            // (Tracking it never runs: its nose is on the ground, at the trail's own pace.)
            const ran = !(track && s >= -track.seconds) && walked.state === "walk" && (walked.speed ?? 0) > h.walk(predator) * 1.3;
            h.setAct(predator, {...walked, state: ran ? "run" : walked.state, with: m.act.prey.id, meal: "hunting"});
            acting.add(predator);
        }
        if (m.ghost) {
            h.hold(m.ghost, false);
            const q0 = b.stage.prey(0);
            // (Its own walk in over the last `APPROACH_SECONDS`, as before: only the hunter's run in is longer.)
            const own = m.lead.prey && s >= -APPROACH_SECONDS ? approachPose(m.lead.prey, q0, (s + APPROACH_SECONDS) / APPROACH_SECONDS, h.walk(m.ghost), h.ground) : null;
            // (Too far to walk, or its day unknown: it is at the start, as it always was.)
            h.setAct(m.ghost, own ?? {...q0, with: m.act.predator.id});
            acting.add(m.ghost);
        }
        m.acting.forEach((e) => {
            if (!acting.has(e)) h.setAct(e, null);
        });
        m.acting = acting;
    }

    /** Walking (or flying) back to where its schedule has it, from `since`; null once there (its schedule's again). */
    private back(entry: E, from: ActPose, since: number, epoch: number, flies: boolean): ActPose | null {
        const h = this.host;
        const at0 = h.scheduleAt(entry, since);
        const now = h.scheduleAt(entry, epoch);
        if (!at0 || !now) return null;
        const seconds = Math.min(Math.max(Math.hypot(at0.x - from.x, at0.z - from.z) / Math.max(h.walk(entry) * (flies ? 6 : 1), 0.3), RETURN_MIN), RETURN_MAX);
        const k = (epoch - since) / seconds;
        if (k >= 1) return null;
        return backTo(from, now, k, seconds, flies, h.ground);
    }

    /** Development (the kills harness): each meal's times (s after its step) and who comes to it. */
    debug(): Array<{key: string; t0: number; catchAt: number; hunt: string | null; style: string; feedTo: number; drink: [number, number] | null; rest: [number, number]; carcassEnd: number; visits: Array<{id: string; start: number; arrive: number; leave: number}>; carcass: {x: number; z: number} | null; plan: MealPlan | null; cache: [number, number, number, number] | null; subdue: {method: string; to: number; blood: boolean} | null; stage?: {stage: CarcassStage; k: number} | null}> {
        return this.meals.map((m) => {
            const b = m.built;
            const cv = m.carrion?.visit;
            if (cv) return {key: m.key, t0: m.t0, catchAt: 0, hunt: "carrion", style: "carrion", feedTo: cv.leave, drink: null, rest: [cv.leave, cv.leave] as [number, number], carcassEnd: cv.leave + 3, visits: [{id: cv.id, start: 0, arrive: cv.arrive, leave: cv.leave}], carcass: {x: cv.spot.x, z: cv.spot.z}, plan: null, cache: null, subdue: null, stage: m.carrion?.stage ?? null};
            const at = b?.catchAt ?? 0;
            return {
                key: m.key,
                t0: m.t0,
                catchAt: at,
                hunt: b?.stage.hunt ?? null,
                style: b?.script.plan.style ?? "-",
                feedTo: at + (b?.script.feedTo ?? 0),
                drink: b?.script.drink ? [at + b.script.drink.from, at + b.script.drink.to] : null,
                rest: [at + (b?.script.rest.from ?? 0), at + (b?.script.rest.to ?? 0)],
                carcassEnd: at + (b?.carcassEnd ?? 0),
                visits: b?.visits.map((v) => ({id: v.id, start: at + v.start, arrive: at + v.arrive, leave: at + v.leave})) ?? [],
                carcass: b ? {x: b.script.carcass.x, z: b.script.carcass.z} : null,
                plan: b?.script.plan ?? null,
                cache: b?.script.cache ? [at + b.script.cache.pickTo, at + b.script.cache.walkTo, at + b.script.cache.digTo, at + b.script.cache.coverTo] : null,
                subdue: b ? {method: b.script.subdue.method, to: at + b.script.subdue.to, blood: b.script.subdue.blood} : null
            };
        });
    }

    /** The traces where meals were: from the catch (the grass pressed, feathers plucked as it feeds), fading by rule. */
    traces(epoch: number): LiveTrace[] {
        const out: LiveTrace[] = [];
        for (const m of this.meals) {
            const cr = m.carrion;
            if (cr) {
                // CARCASSES: a small stain where it is fed on (none once only bones are left), the bones at that stage.
                const u = epoch - m.t0;
                if (u < cr.visit.arrive || u > cr.visit.leave + 600) continue;
                const fade = u <= cr.visit.leave ? 1 : 1 - (u - cr.visit.leave) / 600;
                const bones = cr.stage?.stage === "bones";
                out.push({key: m.key, x: cr.spot.x, y: cr.spot.base, z: cr.spot.z, kind: bones ? "bones" : "none", flattened: false, size: Math.max(cr.length * 0.9, 0.25), amount: 1, alpha: Math.max(fade, 0), seed: cr.seed, ...(bones || cr.length < 0.12 ? {} : {stain: Math.min((u - cr.visit.arrive) / 20, 1)})});
                continue;
            }
            const b = m.built;
            if (!b) continue;
            const u = epoch - m.t0 - b.catchAt;
            const t = b.script.plan.trace;
            // (STRUGGLE: a fed-on carcass that bled leaves a stain, from the bite on, built up as it is fed on.)
            const bled = b.script.subdue.blood && b.script.plan.style === "feed" && !b.script.plan.cache;
            if (u < 0 || (t.kind === "none" && !t.flattened && !bled)) continue;
            const left = b.carcassEnd;
            const life = u - left;
            const seconds = Math.max(t.seconds, bled ? 600 : 0);
            if (life > seconds) continue;
            // Builds up while it feeds (plucking, tearing), then stays; fades over its last third.
            const amount = Math.min(u / Math.max(b.script.plan.feedSeconds, 1), 1);
            const alpha = life <= seconds * (2 / 3) ? 1 : 1 - (life - seconds * (2 / 3)) / (seconds / 3);
            const stain = bled ? Math.min(u / Math.max(b.script.subdue.to + b.script.plan.feedSeconds * 0.5, 1), 1) : 0;
            out.push({key: m.key, x: b.script.carcass.x, y: b.script.carcass.base, z: b.script.carcass.z, kind: t.kind, flattened: t.flattened, size: t.size, amount: t.kind === "none" && !t.flattened ? 0 : amount, alpha: Math.max(alpha, 0), seed: b.script.plan.seed, slug: m.act.prey.model_slug, ...(stain > 0 ? {stain, bloodFresh: bloodFresh(u)} : {})});
        }
        return out;
    }

    /** Where a catch lies being eaten now (the grass round it pressed down by the struggle, so it is seen). */
    pressed(epoch: number): Array<{x: number; z: number; radius: number}> {
        const out: Array<{x: number; z: number; radius: number}> = [];
        for (const m of this.meals) {
            const b = m.built;
            if (!b || m.over) continue;
            const u = epoch - m.t0 - b.catchAt;
            if (u < 0 || u > b.carcassEnd + 3) continue;
            out.push({x: b.script.carcass.x, z: b.script.carcass.z, radius: Math.max(b.script.c.prey.length * 1.6, 0.45)});
        }
        return out;
    }

    /** WATCH (the camera director): every hunt under way now, from the hunter's walk to the catch (the record's own). */
    hunts(epoch: number): Array<{predator: string; prey: string; t0: number}> {
        const out: Array<{predator: string; prey: string; t0: number}> = [];
        for (const m of this.meals) {
            const s = epoch - m.t0;
            if (m.built && s >= -APPROACH_SECONDS && s < m.built.catchAt + 3) out.push({predator: m.act.predator.id, prey: m.act.prey.id, t0: m.t0});
        }
        return out;
    }

    /** Cross reactions: the meals being eaten now (after the catch, before the predator's rest): who eats. */
    feeding(epoch: number): string[] {
        const out: string[] = [];
        for (const m of this.meals) {
            const b = m.built;
            if (!b) continue;
            const s = epoch - m.t0;
            if (s >= b.catchAt && s < b.catchAt + b.script.feedTo) out.push(m.act.predator.id);
        }
        return out;
    }

    /** The newest hunt or meal under way (the marker): its chase or its feeding, not its rest. */
    newest(epoch: number): LiveHunt | null {
        let best: LiveHunt | null = null;
        for (const m of this.meals) {
            const b = m.built;
            if (!b) continue;
            const s = epoch - m.t0;
            // (V1: from the hunter's walk to where the chase starts: the marker is up before the first stride.)
            if (s < -APPROACH_SECONDS) continue;
            const phase = s < b.catchAt ? "hunting" : s < b.catchAt + b.script.feedTo ? "eating" : null;
            if (phase && (!best || m.t0 > best.t0)) best = {predator: m.act.predator.id, prey: m.act.prey.id, phase, t0: m.t0};
        }
        return best;
    }

    /** Whether a meal still needs the layer at `epoch` (acting, or a trace showing). */
    live(epoch: number, traceSeconds = 0): boolean {
        return this.meals.some((m) => epoch >= m.t0 && (m.carrion ? epoch - m.t0 < m.carrion.visit.leave + 600 : m.carrion === null ? false : !m.built || epoch - m.t0 < m.built.catchAt + Math.max(m.built.carcassEnd + Math.max(m.built.script.plan.trace.seconds, traceSeconds), m.built.predatorBack, ...m.built.visits.map((v) => v.leave + RETURN_MAX))));
    }
}
