/**
 * D8 STAGE 2 (app DECISIONS 647): a free-living predator's chase of a steered animal, after the engine's threat
 * (`/v1/threat`, `player-threat.ts`). Pure: the room runs it on the steered animal's accepted poses (its contact asks the
 * engine's strike, `/v1/npc-strike`), the page runs the same on its own poses to draw the hunter (`ark-scene` npcChase).
 *
 * The hunter starts where the engine put it (`from`: its disc's way from the prey, its style's lead short of it), runs at
 * its sprint while its burst lasts (`SPRINT_BURST_S`) then at its run, straight at the prey. It cannot follow into what
 * its body can't go (up into the air without wings, up a tree without climbing, into the water without swimming): it
 * holds there. It strikes at contact (`strikeReach`); it gives up after its style's `giveUp` seconds, or once the prey is
 * out of its range (the disc it hunts in, `reach`).
 */

import type {Abilities} from "@/ark-control/species";
import {SPRINT_BURST_S} from "@/ark-control/species";
import {strikeReach} from "@/ark-control/contact";
import type {Mode} from "@/ark-control/protocol";

/** The engine's threat as the room and the page get it. */
export type NpcThreat = {
    hunterId: string;
    slug: string;
    /** Its hunting style (`hunt_style`), for the line. */
    style: string;
    /** The Ark step it was met at (the strike's `threatStep`). */
    step: number;
    from: {x: number; z: number};
    /** Its start's gap (m) and how long it keeps at it (s). */
    lead: number;
    giveUp: number;
    reach: {x: number; z: number; r: number};
};

export type NpcChase = {
    threat: NpcThreat;
    x: number;
    z: number;
    yaw: number;
    /** Its speed now (m/s), and the burst left (s). */
    speed: number;
    burst: number;
    /** Seconds since it started. */
    t: number;
    sprint: number;
    run: number;
    D: number;
    canFly: boolean;
    canClimb: boolean;
    canSwim: boolean;
};

export type NpcStep = {kind: "chasing"} | {kind: "contact"} | {kind: "gave_up"} | {kind: "away"};

/** The modes a hunter without wings, climbing or swimming cannot follow into. */
function unreachable(c: NpcChase, mode: Mode): boolean {
    if (mode === "air" || mode === "strait") return !c.canFly;
    if (mode === "climb") return !c.canClimb && !c.canFly;
    if (mode === "swim" || mode === "paddle") return !c.canSwim;
    return false;
}

export function startNpcChase(threat: NpcThreat, a: Pick<Abilities, "sprint" | "run" | "fly" | "D" | "canFly" | "canClimb" | "canSwim">, prey: {x: number; z: number}): NpcChase {
    // (A flyer's chase is at its flight's pace; the rest at their sprint, at least their run.)
    const sprint = a.canFly && a.fly > 0 ? Math.max(a.fly, a.sprint) : Math.max(a.sprint, a.run);
    const run = a.canFly && a.fly > 0 ? Math.max(a.fly * 0.7, a.run) : a.run > 0 ? a.run : sprint;
    return {
        threat,
        x: threat.from.x,
        z: threat.from.z,
        yaw: Math.atan2(prey.x - threat.from.x, prey.z - threat.from.z),
        speed: 0,
        burst: SPRINT_BURST_S,
        t: 0,
        sprint,
        run,
        D: a.D,
        canFly: a.canFly,
        canClimb: a.canClimb,
        canSwim: a.canSwim
    };
}

/** One step of `dt` seconds toward the prey where it is now; mutates `c`. */
export function stepNpcChase(c: NpcChase, prey: {x: number; z: number; mode: Mode; D: number}, dt: number): NpcStep {
    if (!(dt > 0)) dt = 0;
    c.t += dt;
    const reach = c.threat.reach;
    if (Math.hypot(prey.x - reach.x, prey.z - reach.z) > reach.r) return {kind: "away"};
    const dx = prey.x - c.x;
    const dz = prey.z - c.z;
    const d = Math.hypot(dx, dz);
    const contact = strikeReach(c.D, prey.D);
    if (d <= contact && !unreachable(c, prey.mode)) return {kind: "contact"};
    if (c.t >= c.threat.giveUp) return {kind: "gave_up"};
    if (unreachable(c, prey.mode)) {
        // (It waits below: turned to it, still.)
        c.speed = 0;
        if (d > 1e-6) c.yaw = Math.atan2(dx, dz);
        return {kind: "chasing"};
    }
    const sprinting = c.burst > 0 && c.sprint > c.run;
    const speed = sprinting ? c.sprint : c.run;
    if (sprinting) c.burst = Math.max(0, c.burst - dt);
    const step = Math.min(speed * dt, Math.max(0, d - contact * 0.9));
    if (d > 1e-6) {
        c.x += (dx / d) * step;
        c.z += (dz / d) * step;
        c.yaw = Math.atan2(dx, dz);
    }
    c.speed = dt > 0 ? step / dt : 0;
    return Math.hypot(prey.x - c.x, prey.z - c.z) <= contact ? {kind: "contact"} : {kind: "chasing"};
}

/** The chase the engine's strike is decided on (`escapeFactor`): the start's gap, both speeds, the prey's stamina. */
export function npcChaseOf(c: NpcChase, prey: {speed: number; stamina: number}): {startLead: number; hunterSpeed: number; preySpeed: number; preyStamina: number} {
    const r2 = (v: number) => Math.round(v * 100) / 100;
    return {startLead: r2(c.threat.lead), hunterSpeed: r2(Math.max(c.speed, c.run)), preySpeed: r2(Math.max(0, prey.speed)), preyStamina: r2(Math.max(0, Math.min(1, prey.stamina)))};
}
