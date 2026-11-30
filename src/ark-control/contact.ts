/**
 * What ark-control checks before a strike reaches engine-live (rule book §7.6, §8.4): contact with a controlled prey on
 * the room's own poses (old row 80), and a farm raid's pen attestation. Poses are kept in memory for a second and
 * dropped (§12.3): nothing here is stored or logged.
 *
 * Contact: the hunter's mouth (its middle plus `MOUTH_SHARE` of its body length ahead, along its yaw) within
 * 0.35·D_hunter + 0.25·D_prey of the prey's middle as the room had it `CONTACT_REWIND_MS` ago (what the hunter's page
 * was showing), held for `CONTACT_HOLD_MS`. Heights must be within the same reach plus `CONTACT_DY_PAD_M`, so a bird
 * overhead is not in contact with an animal on the ground.
 *
 * Pure: no Node, no DOM.
 */

import {FARM_PEN_BASE, type Terrain} from "@/ark-control/terrain";
import type {IslandId} from "@/ark-control/islands";

export const CONTACT_REWIND_MS = 150;
export const CONTACT_HOLD_MS = 300;
export const MOUTH_SHARE = 0.45;
export const CONTACT_DY_PAD_M = 0.5;
/** How much of a prey's past the room keeps (ms): enough to rewind by `CONTACT_REWIND_MS` with poses arriving late. */
export const TRAIL_MS = 1000;

export type TrailPose = {x: number; y: number; z: number; at: number};

/** The reach of a strike (m): old row 80. */
export function strikeReach(dHunter: number, dPrey: number): number {
    return 0.35 * dHunter + 0.25 * dPrey;
}

/** The hunter's mouth: its middle plus `MOUTH_SHARE` of its length ahead (yaw 0 faces +z). */
export function mouthOf(p: {x: number; z: number; yaw: number}, dHunter: number): {x: number; z: number} {
    return {x: p.x + Math.sin(p.yaw) * MOUTH_SHARE * dHunter, z: p.z + Math.cos(p.yaw) * MOUTH_SHARE * dHunter};
}

/** A controlled animal's accepted poses by the room's receipt time, the last `TRAIL_MS`. */
export class PoseTrail {
    private readonly poses: TrailPose[] = [];

    push(p: TrailPose): void {
        const last = this.poses[this.poses.length - 1];
        if (last && p.at < last.at) return;
        this.poses.push(p);
        const keepFrom = p.at - TRAIL_MS;
        // Keep one pose older than the window, so a rewind just past it still has a pose to start from.
        while (this.poses.length > 2 && this.poses[1].at <= keepFrom) this.poses.shift();
    }

    /** Where it was at `t` (between the two poses round it; its oldest if `t` is older; null with none). */
    at(t: number): {x: number; y: number; z: number} | null {
        const list = this.poses;
        if (!list.length) return null;
        if (t <= list[0].at) return {x: list[0].x, y: list[0].y, z: list[0].z};
        for (let i = list.length - 1; i >= 0; i--) {
            const a = list[i];
            if (a.at > t) continue;
            const b = list[i + 1];
            if (!b || b.at <= a.at) return {x: a.x, y: a.y, z: a.z};
            const k = (t - a.at) / (b.at - a.at);
            return {x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k};
        }
        return {x: list[0].x, y: list[0].y, z: list[0].z};
    }

    size(): number {
        return this.poses.length;
    }
}

/** Whether a hunter at `hunter` is in contact with the prey whose trail this is, at server time `now`. */
export function inContact(hunter: {x: number; y: number; z: number; yaw: number}, dHunter: number, prey: PoseTrail, dPrey: number, now: number): boolean {
    const then = prey.at(now - CONTACT_REWIND_MS);
    if (!then) return false;
    const mouth = mouthOf(hunter, dHunter);
    const reach = strikeReach(dHunter, dPrey);
    if (Math.abs(hunter.y - then.y) > reach + CONTACT_DY_PAD_M) return false;
    return Math.hypot(then.x - mouth.x, then.z - mouth.z) <= reach;
}

/**
 * A farm raid's attestation (§8.4): on the town island, the hunter's pose lies inside that farm's pen
 * (`Terrain.penOf` by the farm's container id, lane PC-LIVE-TERRAIN). A container the terrain does not know, or a pen
 * that is not a farm's (a zoo enclosure), is no farm.
 */
export function penAttested(terrain: Terrain, island: IslandId, hunter: {x: number; z: number}, container: string): boolean {
    if (island !== "town" || !container) return false;
    const pen = terrain.penOf?.(container) ?? null;
    if (pen === null || pen < FARM_PEN_BASE) return false;
    const cell = terrain.cell(hunter.x, hunter.z);
    return Boolean(cell && cell.pen === pen);
}
