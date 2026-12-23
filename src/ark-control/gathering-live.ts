/**
 * Live gatherings (lane GATHER-LIVE, owner 2026-12-21): the live room walks the animals of a gathering to its meeting spot, stands
 * them in a ring facing each other while they talk, then walks them home. Pure: the claim's reader, the ring, and one member's run.
 *
 * - **Who and where** is the chat function's (AnimalDex `_shared/ark-gathering/agree.ts`, `meet.ts`): the database hands the room a
 *   claim (`ark_live_gathering_claim_v1`): the meeting spot, each member's angle on the ring, the time all were expected there.
 * - **The ring**: its radius from the largest body drawn (`Abilities.D`) and how many stand in it; each member's place is the spot
 *   plus its angle at that radius, found standable nearby (`ringSearch`), so nobody stands in water or a wall.
 * - **A member's run** (`gatherInput`, one tick of `AUTO_DT`): walk (the autopilot's planner, running when walking would take too
 *   long) → face the middle → wait (until the circle's times come: everyone there and the words ready) → talk (still, facing in,
 *   until the circle ends) → back (walks to where it started, so every viewer's picture joins its schedule again) → done.
 *   Gave up on (the words never came within `wait_s`, the gathering failed): back at once.
 * - The room's sessions for a gathering hold no database lock and no person's quota (the animals belong to several people and
 *   none of them is steering): a person who takes control of a member, or a newer order on it, wins, and the member is reported
 *   missing (one Credit back to the requester). Nothing here sends a frame.
 */

import {AUTO_DT, autoInput, newPlan, type AutoPlan} from "@/ark-control/autopilot";
import {NO_INPUT, type ControlInput} from "@/ark-control/movement";

export type GatherMember = {animalId: string; speciesProfileId: string | null; slot: number | null; slotRank: number | null; angle: number; isYou: boolean; walkS: number};
export type GatherClaim = {gatheringId: string; island: string; meet: {x: number; z: number}; allThereAt: number; members: GatherMember[]};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v)) ? Number(v) : null);

/** `ark_live_gathering_claim_v1`'s rows, checked (a malformed one is dropped). */
export function readGatherClaims(v: unknown): GatherClaim[] {
    const out: GatherClaim[] = [];
    for (const raw of Array.isArray(v) ? v : []) {
        const r = raw as Record<string, unknown>;
        const meet = r?.meet as Record<string, unknown> | undefined;
        const mx = num(meet?.x), mz = num(meet?.z);
        if (typeof r?.gathering_id !== "string" || !UUID.test(r.gathering_id) || typeof r.island !== "string" || mx === null || mz === null) continue;
        const members: GatherMember[] = [];
        for (const m of Array.isArray(r.members) ? r.members : []) {
            const x = m as Record<string, unknown>;
            if (typeof x?.animal_id !== "string" || !UUID.test(x.animal_id)) continue;
            members.push({
                animalId: x.animal_id,
                speciesProfileId: typeof x.species_profile_id === "string" ? x.species_profile_id : null,
                slot: num(x.slot),
                slotRank: num(x.slot_rank),
                angle: num(x.angle) ?? 0,
                isYou: x.is_you === true,
                walkS: Math.max(0, Math.min(GATHER_WALK_MOST_S, num(x.walk_s) ?? 60)),
            });
        }
        if (members.length < 2) continue;
        out.push({gatheringId: r.gathering_id, island: r.island, meet: {x: mx, z: mz}, allThereAt: num(r.all_there_at) ?? 0, members});
    }
    return out;
}

/** The longest walk to the ring (s; the chat's estimate is capped the same: `meet.ts` WALK_MOST_S). */
export const GATHER_WALK_MOST_S = 150;
/** Facing the middle takes at most this (s). */
export const GATHER_FACE_S = 3;
/** The walk home's bound (s). */
export const GATHER_BACK_MOST_S = 150;
/** Close enough to its place on the ring (m), and to where it started on the way back. */
export const GATHER_ARRIVE_M = 0.9;
export const GATHER_HOME_M = 1.5;
/** A run's whole bound (s): walk + the longest wait and talk + the walk home. */
export const GATHER_RUN_MOST_S = 900;
const TURN_AMOUNT = 0.055;

/** The ring's radius (m): room for the biggest body, and more for more animals. */
export function ringRadius(bodies: readonly number[], n: number): number {
    const big = Math.max(0.3, ...bodies.filter((d) => Number.isFinite(d) && d > 0));
    return Math.round(Math.max(1.2, big * 0.9 + 0.35 * n) * 100) / 100;
}

/** A member's place on the ring. */
export function slotPoint(meet: {x: number; z: number}, angle: number, r: number): {x: number; z: number} {
    return {x: meet.x + Math.sin(angle) * r, z: meet.z + Math.cos(angle) * r};
}

export type GatherPhase = "walk" | "face" | "wait" | "talk" | "back" | "done";

export type GatherRun = {
    gatheringId: string;
    animalId: string;
    phase: GatherPhase;
    tick: number;
    phaseFrom: number;
    from: {x: number; z: number};
    slot: {x: number; z: number};
    center: {x: number; z: number};
    /** Walk at its run (the walk would not make it in time otherwise). */
    run: boolean;
    walk: AutoPlan | null;
    /** The tick it reached its place (null: not yet). */
    arrivedTick: number | null;
    /** True the tick its phase changed. */
    changed: boolean;
};

export function newGatherRun(gatheringId: string, animalId: string, from: {x: number; z: number}, slot: {x: number; z: number}, center: {x: number; z: number}, walkSpeed: number): GatherRun {
    const d = Math.hypot(slot.x - from.x, slot.z - from.z);
    const walking = d / Math.max(walkSpeed, 0.05);
    return {gatheringId, animalId, phase: "walk", tick: 0, phaseFrom: 0, from: {...from}, slot: {...slot}, center: {...center}, run: walking * 1.2 > GATHER_WALK_MOST_S, walk: null, arrivedTick: null, changed: true};
}

const wrap = (v: number) => Math.atan2(Math.sin(v), Math.cos(v));
const toward = (yaw: number, amount: number): ControlInput => ({...NO_INPUT, dirX: Math.sin(yaw), dirZ: Math.cos(yaw), amount});

function enter(p: GatherRun, phase: GatherPhase): void {
    p.phase = phase;
    p.phaseFrom = p.tick;
    p.walk = null;
    p.changed = true;
}

/**
 * The gathering's word to its members this tick: the circle's end once known (epoch ms; until then null), and whether it is
 * called off (the words never came, or it failed): then every member walks home.
 */
export type GatherWord = {circleTo: number | null; off: boolean};

/** One tick's stick and the run after it. `pose`: the server's last accepted pose; `now`: the room's clock (epoch ms). Pure. */
export function gatherInput(run: GatherRun, pose: {x: number; z: number; yaw: number}, refused: boolean, now: number, word: GatherWord): {input: ControlInput; run: GatherRun} {
    const p: GatherRun = {...run, tick: run.tick + 1, changed: false};
    const age = (p.tick - p.phaseFrom) * AUTO_DT;
    if (p.phase === "done") return {input: NO_INPUT, run: p};
    if (p.tick * AUTO_DT >= GATHER_RUN_MOST_S && p.phase !== "back") enter(p, "back");
    if (word.off && (p.phase === "walk" || p.phase === "face" || p.phase === "wait")) enter(p, "back");
    switch (p.phase) {
        case "walk": {
            p.walk ??= newPlan({intent: "order", x: p.slot.x, z: p.slot.z, r: GATHER_ARRIVE_M}, pose);
            const r = autoInput(p.walk, pose, refused);
            p.walk = r.plan;
            // Arrived, or as near as it gets (stuck, out of time): it faces in from where it stands.
            if (r.plan.outcome !== null || age >= GATHER_WALK_MOST_S) {
                p.arrivedTick = p.tick;
                enter(p, "face");
                return {input: NO_INPUT, run: p};
            }
            return {input: p.run ? {...r.input, amount: Math.min(1, r.input.amount / 0.8), run: true} : r.input, run: p};
        }
        case "face": {
            const want = Math.atan2(p.center.x - pose.x, p.center.z - pose.z);
            if (Math.abs(wrap(want - pose.yaw)) < 0.08 || age >= GATHER_FACE_S) {
                enter(p, word.circleTo !== null ? "talk" : "wait");
                return {input: NO_INPUT, run: p};
            }
            return {input: {...toward(wrap(pose.yaw + Math.sign(wrap(want - pose.yaw)) * 0.25), TURN_AMOUNT), pivot: true}, run: p};
        }
        case "wait":
            if (word.circleTo !== null) enter(p, "talk");
            return {input: NO_INPUT, run: p};
        case "talk":
            if (word.circleTo !== null && now >= word.circleTo) enter(p, "back");
            return {input: NO_INPUT, run: p};
        case "back": {
            p.walk ??= newPlan({intent: "order", x: p.from.x, z: p.from.z, r: GATHER_HOME_M}, pose);
            const r = autoInput(p.walk, pose, refused);
            p.walk = r.plan;
            if (r.plan.phase === "done" || age >= GATHER_BACK_MOST_S) {
                enter(p, "done");
                return {input: NO_INPUT, run: p};
            }
            return {input: r.input, run: p};
        }
    }
    return {input: NO_INPUT, run: p};
}

/** Every member is in the ring (facing, waiting or talking) or out of it for good. */
export function allArrived(runs: readonly GatherRun[]): boolean {
    return runs.length > 0 && runs.every((r) => r.arrivedTick !== null);
}
