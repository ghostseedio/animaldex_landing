/**
 * COURTSHIP and CONTESTS acted in the live world (lane STRUGGLE, coordinator 70 2026-12-03), from the record's rows
 * (`live/court-lines.ts`): who and what the engine decided; how it looks is the species' own recipe
 * (`recipe-templates.ts`, its `recipes.json` row):
 *
 * - a courtship: the male comes to her and displays in his kind's way (`court_dance` both dancing, `court_display`
 *   his display and dance as she watches, `strut_display` his strut; else a plain display), then she either comes to
 *   him and they stay together (`accepted`: the mating is its own record later) or walks away from him;
 * - a contest: the winner and a rival meet and play their kind's contest (`antler_clash`, `horn_clash`, `jaw_spar`,
 *   `box_spar`, `wrestle`, `lizard_contest`; a lek: both strut side by side), then the rival leaves (role "b" flees,
 *   as the recipes have it) and the winner calls. Further rivals stand by and leave too.
 *
 * Pure in the record and the time (seeded by the row): the same for every viewer. The two start where their days have
 * them at the record's step and are handed back to their days at the end, walked to where those have them.
 *
 * A courtship's window (`court.until`, an Ark day): while it is open his display is played again every few minutes
 * (`COURT_REPEAT`) while both are in view, with no outcome; her answer (`accepted`) is played once, when it closes.
 * A window that closes within `COURT_SHORT` of the record, or none given: all in one, at the record.
 */

import {courtshipOf, signatureIds} from "@/ark-control/behaviours";
import type {ActPose} from "@/ark-scene/acts";
import {TEMPLATES, type TemplateStep} from "@/ark-scene/recipe-templates";
import {BLOCKS} from "@/ark-scene/behaviour-blocks";
import type {ContestRecord, ContestSystem, CourtRecord} from "@/ark-scene/live/court-lines";
import {hash32} from "@/lib/ark-clock";

export type CourtBody = {x: number; z: number; base: number; yaw: number; length: number; aloft?: boolean};
type Pt = {x: number; z: number};
type Move = {from: Pt; to: Pt; state: string; face: "other" | "move" | "away" | "keep"};
export type CourtPhase = {start: number; end: number; a: Move; b: Move};
export type CourtPlan = {kind: "court" | "contest" | "play"; recipe: string | null; phases: CourtPhase[]; seconds: number};

/**
 * PLAY (ARK-FOOD 12-04, docs/ark/play.md): a steered animal pressed Play near a wild one of its kind. The actor plays its
 * own invite and tussle where it stands (its button's clips); the partner joins by its kind's bout (`template`): it comes
 * in, watches the actor's bow (role a), tussles, breaks off and comes in again, bows in its turn (role b: the roles swap).
 * `at`: where the actor was drawn at the press. The same on every screen: the relay's press, the partner the nearest by
 * the same rule (`livePlaymate`).
 */
export type PlayRecord = {
    key: string;
    t0: number;
    actor: string;
    partner: string;
    template: string;
    at: {x: number; z: number; length: number};
    /**
     * CHALLENGE (ARK-FOOD, app DECISIONS 614): the partner is a steered male's rival and the template its kind's contest
     * (`contestPlan`): whether the rival won (it stands and calls) or lost (it flees). Absent: a play bout.
     */
    rivalWon?: boolean;
};

export const COURT_RECIPES = ["court_dance", "court_display", "strut_display", "court_headbob"] as const;
/** Contests fought head to head: the centres' distance at the meeting, in body lengths (ANIMATIONS 12-04). */
export const HEAD_ON: Readonly<Record<string, number>> = {antler_clash: 1, horn_clash: 1};
export const CONTEST_RECIPES = ["antler_clash", "horn_clash", "jaw_spar", "box_spar", "wrestle", "lizard_contest"] as const;
/** The walk back to its day after the act (s, at most). */
export const COURT_RETURN = 12;
/** An open courtship's display again, this long (s) after the last one ended, while both are in view. */
export const COURT_REPEAT = 240;
/** A window closing sooner than this after the record (s): the display and her answer in one, at the record. */
export const COURT_SHORT = 180;
/** At most this long (s) a window is held open (four Ark days): a bad `until` never holds one for ever. */
export const COURT_LONGEST = 4 * ((14 * 86_400) / 365);
/** Not in view when a repeat is due: looked at again this much later (s). */
const COURT_LOOK = 20;

/**
 * The kind's own recipe for it (its row's, the heaviest first; a courtship its family's cited courtship gives it,
 * `behaviours.ts` courtshipOf), or null (then a plain display, a plain spar).
 */
export function courtRecipeOf(slug: string, kind: "court" | "contest", system?: ContestSystem): string | null {
    const own = signatureIds(slug);
    const pick = (ids: readonly string[]) => own.filter((r) => ids.includes(r.id)).sort((a, b) => b.weight - a.weight)[0]?.id ?? null;
    if (kind === "court") return courtshipOf(slug);
    // (A lek: the males display side by side; a strutting kind struts.)
    if (system === "lek") return pick(["strut_display", ...CONTEST_RECIPES]);
    return pick(CONTEST_RECIPES);
}

function seeded(seed: string) {
    let n = 0;
    return () => (hash32(`${seed}#${n++}`) >>> 0) / 4294967296;
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (t: number) => {
    const c = Math.min(Math.max(t, 0), 1);
    return c * c * (3 - 2 * c);
};
const SOLO_STATES = new Set(["display", "dance", "call", "scan", "rest", "groom", "fight", "rear", "butt", "box", "pushup", "shake_off", "groom_other"]);

/** Fallback steps when its kind has no recipe for it. */
const PLAIN: Record<"court" | "contest", TemplateStep[]> = {
    court: [{b: "walk", to: "meet_far", face: "other"}, {b: "display", s: [8, 14], face: "other", role: "a"}, {b: "call", s: [1, 2], role: "a"}],
    contest: [{b: "walk", to: "meet_far", face: "other"}, {b: "display", s: [2, 4], face: "other"}, {b: "walk", to: "meet", face: "other"}, {b: "fight", s: [4, 8], face: "other"}, {b: "flee", to: "away", role: "b"}]
};

/**
 * The plan (pure): the recipe's steps on the two, from where they are (`a` the male or the winner, `b` the female or
 * the rival), then the courtship's outcome as the record says (`accepted` absent: none, his display only). `walkA`, `walkB`: their walks (m/s); `runB`: the rival's run.
 */
/** When a plan's first walk in is over (s from its start): its first phase in which neither of the two walks. */
export function walkedIn(plan: CourtPlan): number {
    const still = plan.phases.find((phase) => phase.a.state !== "walk" && phase.b.state !== "walk");
    return still ? still.start : 0;
}

export function courtPlan(input: {kind: "court" | "contest"; recipe: string | null; accepted?: boolean; system?: ContestSystem; a: CourtBody; b: CourtBody; walkA: number; walkB: number; runB: number; seed: string}): CourtPlan {
    const {a, b} = input;
    const random = seeded(input.seed);
    const template = input.recipe ? TEMPLATES[input.recipe] : undefined;
    let steps: TemplateStep[] = template?.steps?.length ? [...template.steps] : PLAIN[input.kind];
    // (A solo display (a strut) is the male's alone: he first comes to her.)
    if (template && template.kind !== "pair") steps = [{b: "walk", to: "meet_far", face: "other"}, ...steps.filter((s) => s.b !== "walk").map((s) => ({...s, role: "a" as const, face: "other" as const}))];
    // A lek: the two side by side, displaying.
    if (input.system === "lek" && input.kind === "contest") steps = [{b: "walk", to: "meet_side"}, ...steps.filter((s) => s.b !== "walk" && s.b !== "flee").map((s) => ({...s, role: undefined, face: undefined})), {b: "flee", to: "away", role: "b"}];
    const half = (a.length + b.length) / 2;
    const far = Math.max(half * 2.4, 1.2);
    const touch = Math.max(half * 0.55, 0.25);
    // Where they meet: her place for a courtship (he comes to her), the middle for a contest.
    const d0 = Math.hypot(b.x - a.x, b.z - a.z);
    const ux = d0 > 1e-6 ? (b.x - a.x) / d0 : Math.sin(a.yaw);
    const uz = d0 > 1e-6 ? (b.z - a.z) / d0 : Math.cos(a.yaw);
    const centre: Pt = input.kind === "court" ? {x: b.x - ux * far * 0.5, z: b.z - uz * far * 0.5} : {x: (a.x + b.x) / 2, z: (a.z + b.z) / 2};
    const at = (sep: number, side = false): {a: Pt; b: Pt} =>
        side ? {a: {x: centre.x - uz * half * 0.45, z: centre.z + ux * half * 0.45}, b: {x: centre.x + uz * half * 0.45, z: centre.z - ux * half * 0.45}} : {a: {x: centre.x - (ux * sep) / 2, z: centre.z - (uz * sep) / 2}, b: {x: centre.x + (ux * sep) / 2, z: centre.z + (uz * sep) / 2}};
    let pa: Pt = {x: a.x, z: a.z};
    let pb: Pt = {x: b.x, z: b.z};
    let t = 0;
    const phases: CourtPhase[] = [];
    const hold = (p: Pt, state: string): Move => ({from: p, to: p, state, face: "other"});
    const push = (seconds: number, ma: Move, mb: Move) => {
        phases.push({start: t, end: t + seconds, a: ma, b: mb});
        t += seconds;
        pa = ma.to;
        pb = mb.to;
    };
    for (const step of steps) {
        const actsA = step.role !== "b";
        const actsB = step.role !== "a";
        if (step.b === "walk" || step.b === "clash") {
            const target = step.to === "meet" ? at(touch) : step.to === "meet_side" ? at(0, true) : at(far);
            // (A courting female waits where she is: he comes to her.)
            const moveB = actsB && !(input.kind === "court" && step.to === "meet_far");
            const da = actsA ? Math.hypot(target.a.x - pa.x, target.a.z - pa.z) : 0;
            const db = moveB ? Math.hypot(target.b.x - pb.x, target.b.z - pb.z) : 0;
            const fast = step.b === "clash";
            const pace = (w: number) => (fast ? w * 3 : w);
            // (A long way in at most 25 s: it hurries.)
            const seconds = Math.min(Math.max(da / pace(input.walkA), db / pace(input.walkB), fast ? 0.6 : 1), 25);
            const state = fast ? "clash" : "walk";
            push(seconds, actsA && da > 0.05 ? {from: pa, to: target.a, state, face: "move"} : hold(pa, "scan"), moveB && db > 0.05 ? {from: pb, to: target.b, state, face: "move"} : hold(pb, "scan"));
            continue;
        }
        if (step.b === "flee") {
            // The loser (role b) leaves, away from the winner.
            const away = Math.max(half * 6, 6);
            const dx = pb.x - pa.x;
            const dz = pb.z - pa.z;
            const d = Math.hypot(dx, dz) || 1;
            const to = {x: pb.x + (dx / d) * away, z: pb.z + (dz / d) * away};
            push(Math.max(away / Math.max(input.runB, 0.5), 2), hold(pa, "call"), {from: pb, to, state: "run", face: "away"});
            continue;
        }
        const [lo, hi] = step.s ?? [2, 4];
        const seconds = lo + (hi - lo) * random();
        const state = SOLO_STATES.has(step.b) ? step.b : "scan";
        push(seconds, actsA ? hold(pa, state) : hold(pa, "scan"), actsB ? hold(pb, state) : hold(pb, "scan"));
    }
    if (input.kind === "court" && input.accepted !== undefined) {
        if (input.accepted) {
            // She comes to him; they stay together a while (the mating is its own record).
            const to = {x: pa.x + (pb.x - pa.x) * (touch / Math.max(Math.hypot(pb.x - pa.x, pb.z - pa.z), 1e-6)), z: pa.z + (pb.z - pa.z) * (touch / Math.max(Math.hypot(pb.x - pa.x, pb.z - pa.z), 1e-6))};
            push(Math.max(Math.hypot(to.x - pb.x, to.z - pb.z) / input.walkB, 1), hold(pa, "scan"), {from: pb, to, state: "walk", face: "move"});
            push(8 + 4 * random(), hold(pa, "scan"), hold(pb, "scan"));
        } else {
            // She turns and walks away from him.
            const away = Math.max(half * 8, 5);
            const dx = pb.x - pa.x;
            const dz = pb.z - pa.z;
            const d = Math.hypot(dx, dz) || 1;
            push(Math.max(away / input.walkB, 2), hold(pa, "scan"), {from: pb, to: {x: pb.x + (dx / d) * away, z: pb.z + (dz / d) * away}, state: "walk", face: "away"});
            push(3, hold(pa, "scan"), {...hold(phases[phases.length - 1].b.to, "scan"), face: "keep"});
        }
    }
    return {kind: input.kind, recipe: input.recipe, phases, seconds: t};
}

/** The partner's side of a play bout (pure): `a` the steered actor where it stands (never moved here), `b` the partner. */
export function playPlan(input: {template: string; a: CourtBody; b: CourtBody; walkB: number; runB: number; seed: string}): CourtPlan {
    const {a, b} = input;
    const random = seeded(input.seed);
    const template = TEMPLATES[input.template];
    const half = (a.length + b.length) / 2;
    const d0 = Math.hypot(b.x - a.x, b.z - a.z);
    const ux = d0 > 1e-6 ? (b.x - a.x) / d0 : Math.sin(a.yaw);
    const uz = d0 > 1e-6 ? (b.z - a.z) / d0 : Math.cos(a.yaw);
    // (ANIMATIONS 12-04: face to face one body length apart, as the wild pairs: the play clips reach 0.51-0.57 L ahead of
    // the centre, skinned, so the noses meet in the spar; at 0.55 L one ran into the other's shoulders.)
    const meet: Pt = {x: a.x + ux * Math.max(half, 0.25), z: a.z + uz * Math.max(half, 0.25)};
    const far: Pt = {x: a.x + ux * Math.max(half * 2.4, 1.2), z: a.z + uz * Math.max(half * 2.4, 1.2)};
    const still: Move = {from: {x: a.x, z: a.z}, to: {x: a.x, z: a.z}, state: "scan", face: "other"};
    let pb: Pt = {x: b.x, z: b.z};
    let t = 0;
    const phases: CourtPhase[] = [];
    for (const step of template?.steps ?? []) {
        const block = BLOCKS[step.b];
        if (!block) continue;
        if (block.motion !== "hold") {
            const to = step.to === "meet" ? meet : far;
            const d = Math.hypot(to.x - pb.x, to.z - pb.z);
            const pace = step.b === "walk" ? input.walkB : input.runB;
            const seconds = Math.min(Math.max(d / Math.max(pace, 0.25), 0.6), 25);
            const state = step.b === "walk" ? "walk" : step.b === "leap" ? "leap" : "run";
            phases.push({start: t, end: t + seconds, a: still, b: d > 0.05 ? {from: pb, to, state, face: "move"} : {from: pb, to: pb, state: "scan", face: "other"}});
            t += seconds;
            pb = to;
            continue;
        }
        const [lo, hi] = step.s ?? [1.5, 3];
        const seconds = lo + (hi - lo) * random();
        // (Role a's holds are the actor's (its bow): the partner faces it, watching; role b's are the partner's.)
        const state = step.role === "a" ? "scan" : block.states[0];
        phases.push({start: t, end: t + seconds, a: still, b: {from: pb, to: pb, state, face: "other"}});
        t += seconds;
    }
    return {kind: "play", recipe: input.template, phases, seconds: t};
}

/**
 * CHALLENGE (ARK-FOOD, app DECISIONS 614): a steered male's rival in his kind's contest (`antler_clash`, `horn_clash`...;
 * the plain contest where it has none). The steered one is its player's (it plays the same holds on its own puppet,
 * `contestDisplayOf`); here the rival comes in, faces it, plays the shared holds (the roars, the clash), then the
 * engine's result: lost, it flees (the template's flight, farther); won, it stays and plays the winner's holds.
 */
export function contestPlan(input: {template: string | null; a: CourtBody; b: CourtBody; walkB: number; runB: number; seed: string; rivalWon: boolean}): CourtPlan {
    const {a, b} = input;
    const random = seeded(input.seed);
    const steps = (input.template ? TEMPLATES[input.template]?.steps : undefined) ?? PLAIN.contest;
    const half = (a.length + b.length) / 2;
    const d0 = Math.hypot(b.x - a.x, b.z - a.z);
    const ux = d0 > 1e-6 ? (b.x - a.x) / d0 : Math.sin(a.yaw);
    const uz = d0 > 1e-6 ? (b.z - a.z) / d0 : Math.cos(a.yaw);
    // (ANIMATIONS 12-04: antlers and horns meet with the centres one body length apart: the rigs' fight and clash reach
    // 0.58-0.71 L ahead of the centre, measured skinned; at 0.7 L the bodies ran into each other. The others chest to chest.)
    const gap = Math.max(half * (input.template && HEAD_ON[input.template] ? HEAD_ON[input.template] : 0.7), 0.3);
    const meet: Pt = {x: a.x + ux * gap, z: a.z + uz * gap};
    const far: Pt = {x: a.x + ux * Math.max(half * 2.4, 1.2), z: a.z + uz * Math.max(half * 2.4, 1.2)};
    const away: Pt = {x: a.x + ux * Math.max(half * 10, 8), z: a.z + uz * Math.max(half * 10, 8)};
    const still: Move = {from: {x: a.x, z: a.z}, to: {x: a.x, z: a.z}, state: "scan", face: "other"};
    // (Its roles by the result: the winner is role a, the loser role b.)
    const role = input.rivalWon ? "a" : "b";
    let pb: Pt = {x: b.x, z: b.z};
    let t = 0;
    const phases: CourtPhase[] = [];
    for (const step of steps) {
        if (step.role && step.role !== role) continue;
        const block = BLOCKS[step.b];
        if (!block) continue;
        if (block.motion !== "hold") {
            const to = step.b === "flee" || step.to === "away" ? away : step.to === "meet" ? meet : far;
            const d = Math.hypot(to.x - pb.x, to.z - pb.z);
            const pace = step.b === "walk" ? input.walkB : input.runB;
            const seconds = Math.min(Math.max(d / Math.max(pace, 0.25), 0.6), 25);
            const state = step.b === "walk" ? "walk" : "run";
            phases.push({start: t, end: t + seconds, a: still, b: d > 0.05 ? {from: pb, to, state, face: "move"} : {from: pb, to: pb, state: "scan", face: "other"}});
            t += seconds;
            pb = to;
            continue;
        }
        const [lo, hi] = step.s ?? [1.5, 3];
        const seconds = lo + (hi - lo) * random();
        phases.push({start: t, end: t + seconds, a: still, b: {from: pb, to: pb, state: block.states[0], face: "other"}});
        t += seconds;
    }
    return {kind: "play", recipe: input.template ?? "contest_plain", phases, seconds: t};
}

export type CourtPose = {x: number; z: number; yaw: number; state: string; speed: number};

/** The two at `t` (s after the act's start): on their way, displaying, clashing, leaving. Null outside the plan. */
export function courtPoseAt(plan: CourtPlan, t: number, start: {a: CourtBody; b: CourtBody}): {a: CourtPose; b: CourtPose} | null {
    if (t < 0 || t > plan.seconds || !plan.phases.length) return null;
    const p = plan.phases.find((x) => t <= x.end) ?? plan.phases[plan.phases.length - 1];
    const k = p.end > p.start ? (t - p.start) / (p.end - p.start) : 1;
    const one = (m: Move, other: Move, own: CourtBody): CourtPose => {
        const e = m.state === "walk" || m.state === "run" || m.state === "clash" ? Math.min(Math.max(k, 0), 1) : ease(k);
        const x = lerp(m.from.x, m.to.x, e);
        const z = lerp(m.from.z, m.to.z, e);
        const ox = lerp(other.from.x, other.to.x, e);
        const oz = lerp(other.from.z, other.to.z, e);
        const moving = Math.hypot(m.to.x - m.from.x, m.to.z - m.from.z);
        const along = Math.atan2(m.to.x - m.from.x, m.to.z - m.from.z);
        const toOther = Math.atan2(ox - x + 1e-9, oz - z);
        const yaw = m.face === "move" && moving > 0.05 ? along : m.face === "away" ? (moving > 0.05 ? along : toOther + Math.PI) : m.face === "keep" ? own.yaw : toOther;
        return {x, z, yaw, state: m.state, speed: moving > 0.05 ? moving / Math.max(p.end - p.start, 0.1) : 0};
    };
    return {a: one(p.a, p.b, start.a), b: one(p.b, p.a, start.b)};
}

export type CourtHost<E> = {
    find: (id: string) => E | null;
    /** Where its day has it at `epoch`, its body as drawn. */
    at: (entry: E, epoch: number) => CourtBody | null;
    slug: (entry: E) => string;
    ground: (x: number, z: number) => number;
    walk: (entry: E) => number;
    run: (entry: E) => number;
    setAct: (entry: E, pose: ActPose | null) => void;
    busy: (entry: E) => boolean;
    /** Whether it is in the viewer's view now (an open courtship's repeats are played only then). Absent: always. */
    inView?: (entry: E) => boolean;
    /** The world time (s) an Ark day starts (`court.until`), or null (the voyage's start not known). */
    dayEpoch?: (day: number) => number | null;
};

/** One record's act: `round` 0 at the record, then an open courtship's repeats and (`final`) her answer at `until`. */
type Live<E> = {key: string; t0: number; kind: "court" | "contest" | "play"; ids: string[]; rec: CourtRecord | ContestRecord | PlayRecord; plan: CourtPlan | null; start: {a: CourtBody; b: CourtBody} | null; ends: Map<string, CourtPose>; acting: Set<E>; over: boolean; round: number; at: number; final: boolean; until: number | null};

/** The courtships and contests acted from their records (one at a time per animal: the newest record wins). */
export class LiveCourts<E> {
    private acts: Live<E>[] = [];
    constructor(private host: CourtHost<E>) {}
    get size(): number {
        return this.acts.length;
    }
    addCourts(list: CourtRecord[]): void {
        for (const r of [...list].sort((m, n) => m.t0 - n.t0)) {
            if (this.acts.some((x) => x.key === r.key)) continue;
            // (The pair's newer window ends the older one's repeats: its own record says what is open now.)
            for (const x of this.acts) if (x.kind === "court" && x.ids[0] === r.male && x.ids[1] === r.female && x.t0 < r.t0 && !x.acting.size) x.over = true;
            const day = r.until !== null && this.host.dayEpoch ? this.host.dayEpoch(r.until) : null;
            const until = day !== null && Number.isFinite(day) && day > r.t0 ? Math.min(day, r.t0 + COURT_LONGEST) : null;
            const final = until === null || until - r.t0 < COURT_SHORT;
            this.acts.push({key: r.key, t0: r.t0, kind: "court", ids: [r.male, r.female], rec: r, plan: null, start: null, ends: new Map(), acting: new Set(), over: false, round: 0, at: r.t0, final, until: final ? null : until});
        }
    }
    addContests(list: ContestRecord[]): void {
        for (const r of list) if (!this.acts.some((x) => x.key === r.key)) this.acts.push({key: r.key, t0: r.t0, kind: "contest", ids: [r.winner, ...r.rivals], rec: r, plan: null, start: null, ends: new Map(), acting: new Set(), over: false, round: 0, at: r.t0, final: true, until: null});
    }
    /** PLAY: a steered animal's Play press (its own client's, or the relay's on a watcher's): the partner comes and plays. */
    addPlays(list: PlayRecord[]): void {
        for (const r of list) {
            if (this.acts.some((x) => x.key === r.key)) continue;
            // (One bout at a time for a partner: a newer press ends an older one not yet started.)
            for (const x of this.acts) if (x.kind === "play" && x.ids[1] === r.partner && !x.acting.size) x.over = true;
            this.acts.push({key: r.key, t0: r.t0, kind: "play", ids: [r.actor, r.partner], rec: r, plan: null, start: null, ends: new Map(), acting: new Set(), over: false, round: 0, at: r.t0, final: true, until: null});
        }
    }
    pins(): string[] {
        // (A play bout pins its partner only: the actor is its player's.)
        return this.acts.filter((x) => x.acting.size).flatMap((x) => (x.kind === "play" ? x.ids.slice(1) : x.ids));
    }
    debug(): Array<{key: string; t0: number; kind: string; recipe: string | null; seconds: number | null; ids: string[]; round: number; at: number; final: boolean; until: number | null; walked: number | null; over: boolean}> {
        // (`walked`: when the walk in is over, s after `at`: GROWTH's replay shot cuts to it, the act itself.)
        return this.acts.map((x) => ({key: x.key, t0: x.t0, kind: x.kind, recipe: x.plan?.recipe ?? null, seconds: x.plan ? x.plan.seconds : null, ids: x.ids, round: x.round, at: x.at, final: x.final, until: x.until, walked: x.plan ? walkedIn(x.plan) : null, over: x.over}));
    }
    clear(): void {
        for (const x of this.acts) x.acting.forEach((e) => this.host.setAct(e, null));
        this.acts = [];
    }
    private build(x: Live<E>, a: E | null, b: E): boolean {
        const h = this.host;
        if (x.kind === "play") {
            const r = x.rec as PlayRecord;
            const pb = h.at(b, x.at);
            if (!pb || pb.aloft || Math.hypot(pb.x - r.at.x, pb.z - r.at.z) > 40) return false;
            const pa: CourtBody = {x: r.at.x, z: r.at.z, base: pb.base, yaw: Math.atan2(pb.x - r.at.x, pb.z - r.at.z), length: r.at.length};
            x.start = {a: pa, b: pb};
            x.plan = r.rivalWon === undefined
                ? playPlan({template: r.template, a: pa, b: pb, walkB: h.walk(b), runB: h.run(b), seed: x.key})
                : contestPlan({template: r.template || null, a: pa, b: pb, walkB: h.walk(b), runB: h.run(b), seed: x.key, rivalWon: r.rivalWon});
            return true;
        }
        if (!a) return false;
        const pa = h.at(a, x.at);
        const pb = h.at(b, x.at);
        // (One on the wing, or the two far apart on their days (another island): nothing acted, the line says it.)
        if (!pa || !pb || pa.aloft || pb.aloft || Math.hypot(pa.x - pb.x, pa.z - pb.z) > 120) return false;
        const slug = h.slug(a);
        const system = x.kind === "contest" ? (x.rec as ContestRecord).system : undefined;
        const recipe = courtRecipeOf(slug, x.kind, system);
        x.start = {a: pa, b: pb};
        x.plan = courtPlan({kind: x.kind, recipe, accepted: x.kind === "court" && x.final ? (x.rec as CourtRecord).accepted : undefined, system, a: pa, b: pb, walkA: h.walk(a), walkB: h.walk(b), runB: h.run(b), seed: x.round ? `${x.key}#${x.round}` : x.key});
        return true;
    }
    /** An open courtship's next round after one ends (or could not be played): a repeat, or her answer at the window's close. */
    private next(x: Live<E>, epoch: number, after: number, again = true): void {
        x.plan = null;
        x.start = null;
        x.ends = new Map();
        // (Her answer is played at the window's close, never long after it: a page opened later keeps to the record's line.)
        if (x.final || x.until === null || epoch > x.until + 60) {
            x.over = true;
            return;
        }
        if (again) x.round++;
        x.at = epoch + after;
        if (x.at + COURT_SHORT >= x.until) {
            x.at = Math.max(x.until, epoch);
            x.final = true;
        }
    }
    step(epoch: number): void {
        const h = this.host;
        for (const x of this.acts) {
            const t = epoch - x.at;
            if (t < 0 || x.over) continue;
            // (PLAY: the actor is its player's: never found here, never moved.)
            const a = x.kind === "play" ? null : h.find(x.ids[0]);
            const b = h.find(x.ids[1]);
            if (!x.plan) {
                // (A repeat only while the two are both in view; her answer, and the record's own first act, always.)
                const repeat = x.round > 0 && !x.final;
                if (repeat && (!a || !b || (h.inView && !(h.inView(a) && h.inView(b))))) {
                    this.next(x, epoch, COURT_LOOK, false);
                    continue;
                }
                if ((!a && x.kind !== "play") || !b || !this.build(x, a, b)) {
                    // (Not to be acted now (one on the wing, the two far apart): an open window tries again later.)
                    if (!x.final) this.next(x, epoch, x.round === 0 ? COURT_REPEAT : COURT_LOOK, x.round === 0);
                    else x.over = true;
                    continue;
                }
            }
            const plan = x.plan!;
            const acting = new Set<E>();
            const put = (entry: E | null, id: string, pose: CourtPose, other: string) => {
                if (!entry || h.busy(entry)) return;
                h.setAct(entry, {x: pose.x, z: pose.z, base: h.ground(pose.x, pose.z), yaw: pose.yaw, pitch: 0, roll: 0, scale: 1, dim: 0, hidden: false, state: pose.state, speed: pose.speed, with: other, court: true});
                acting.add(entry);
                x.ends.set(id, pose);
            };
            if (t <= plan.seconds) {
                const pose = courtPoseAt(plan, t, x.start!);
                if (pose) {
                    put(a, x.ids[0], pose.a, x.ids[1]);
                    put(b, x.ids[1], pose.b, x.ids[0]);
                    // (Further rivals: they stand by facing the clash, then leave with the loser.)
                    for (let i = 2; i < x.ids.length; i++) {
                        const r = h.find(x.ids[i]);
                        const p = r ? h.at(r, x.t0) : null;
                        if (!r || !p) continue;
                        const loserGone = pose.b.state === "run";
                        const yaw = Math.atan2(pose.a.x - p.x + 1e-9, pose.a.z - p.z) + (loserGone ? Math.PI : 0);
                        put(r, x.ids[i], {x: p.x, z: p.z, yaw, state: loserGone ? "walk" : "scan", speed: 0}, x.ids[0]);
                    }
                }
            } else if (t <= plan.seconds + COURT_RETURN) {
                // Back to their days: walked from where the act left them to where their days have them now.
                const k = ease((t - plan.seconds) / COURT_RETURN);
                x.ids.forEach((id, i) => {
                    const entry = i === 0 ? a : i === 1 ? b : h.find(id);
                    const end = x.ends.get(id);
                    const now = entry ? h.at(entry, epoch) : null;
                    if (!entry || !end || !now) return;
                    const px = lerp(end.x, now.x, k);
                    const pz = lerp(end.z, now.z, k);
                    const moving = Math.hypot(now.x - end.x, now.z - end.z) > 0.1;
                    if (h.busy(entry)) return;
                    h.setAct(entry, {x: px, z: pz, base: h.ground(px, pz), yaw: moving ? Math.atan2(now.x - end.x, now.z - end.z) : end.yaw, pitch: 0, roll: 0, scale: 1, dim: 0, hidden: false, state: moving ? "walk" : "scan", speed: moving ? Math.hypot(now.x - end.x, now.z - end.z) / COURT_RETURN : 0});
                    acting.add(entry);
                });
            } else this.next(x, epoch, COURT_REPEAT);
            x.acting.forEach((e) => {
                if (!acting.has(e)) h.setAct(e, null);
            });
            x.acting = acting;
        }
        this.acts = this.acts.filter((x) => !x.over || x.acting.size);
    }
}
