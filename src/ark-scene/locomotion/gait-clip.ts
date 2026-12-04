/**
 * Gait by speed on the rig's clips (lane SURFACES, resume14 item 2.1; PC-FEEL resume8 item 1, owner 12-03 "signature
 * movements": "hoofed animals and others walk, trot, canter and gallop by how hard the stick is pushed, with transitions
 * at the real Froude-number thresholds").
 *
 * The legs already change gait by the Froude number Fr = v² / (g·h), h the hip height (`gaits.ts` gaitLadder and
 * gaitFor: Alexander and Jayes 1983, walk to trot at about Fr 0.5, trot to gallop at 2 to 3; the ladder's own figures per
 * family). The clip under them did not: a rig's baked `gallop` (lane STRUGGLE) was taken once the pace was nearer its
 * own pace than the run's, and a rig that bakes its own gaits (big cats, pets: `rig-clips.ts` bakedGaitRig) walked,
 * trotted, cantered and galloped by its clips' own paces. Here the clip follows the same ladder at the same Froude
 * number: the baked gallop (or bound) only in the ladder's fast gait, a baked trot (or hop) in its trot, its canter in
 * its canter, its walk below. One rule for every animal drawn, steered (the stick sets its speed: walk, run, sprint,
 * `movement.ts`) or wild (the server's schedule sets it), so every viewer sees the gait the shared speed asks for.
 * Pure.
 */

import {G, gaitFor} from "@/ark-scene/locomotion/gaits";
import type {GaitLadder} from "@/ark-scene/locomotion/gaits";
import type {GaitName} from "@/ark-scene/locomotion/types";

/** Where a ladder gait sits: below the trot, the trot (or its kind's hurry), the canter, the gallop (or bound). */
export type GaitTier = "slow" | "hurry" | "canter" | "fast";

const TIERS: Partial<Record<GaitName, GaitTier>> = {
    trot: "hurry",
    pace: "hurry",
    sprawl_run: "hurry",
    half_bound: "hurry",
    sciurid_bound: "hurry",
    biped_run: "hurry",
    wade_run: "hurry",
    tripod: "hurry",
    tetrapod: "hurry",
    canter: "canter",
    gallop: "fast",
    rotary: "fast",
    bound: "fast"
};

export function gaitTier(gait: GaitName): GaitTier {
    return TIERS[gait] ?? "slow";
}

/** Fr = v² / (g·h), v in m/s, h the hip height in m. */
export function froudeOf(speedMs: number, hipM: number): number {
    return (speedMs * speedMs) / (G * Math.max(hipM, 1e-3));
}

/** Whether the ladder has a gallop (or bound): only then does its gait choose the rig's clip. */
export function ladderGallops(ladder: GaitLadder): boolean {
    return ladder.some(([name]) => gaitTier(name) === "fast");
}

/** The clips a baked rig plays in each tier, first found first (a rabbit's hop for its half-bound, its bound for its gallop). */
const BAKED: Record<Exclude<GaitTier, "slow">, readonly string[]> = {
    hurry: ["trot", "hop", "canter", "run"],
    canter: ["canter", "run", "trot"],
    fast: ["gallop", "bound", "run"]
};

/**
 * The gait its speed asks for on its ladder (held near the edges: `gaitFor`), and the clip for it: `clip` null means the
 * pace picker chooses among its slow clips (`slow`: a walk or stroll; never the gallop) or, for an unbaked rig below its
 * gallop, among its walk and run (the legged driver draws the trot and canter on them). In the fast tier the gallop, a
 * baked rig's bound, else the run.
 */
export function froudeGaitClip(o: {froude: number; ladder: GaitLadder; current: GaitName | null; has: (clip: string) => boolean; baked: boolean}): {gait: GaitName; tier: GaitTier; clip: string | null} {
    const gait = gaitFor(o.ladder, o.froude, o.current && o.ladder.some(([name]) => name === o.current) ? o.current : null);
    const tier = gaitTier(gait);
    if (tier === "slow") return {gait, tier, clip: null};
    if (!o.baked) return {gait, tier, clip: tier === "fast" && o.has("gallop") ? "gallop" : null};
    return {gait, tier, clip: BAKED[tier].find((name) => o.has(name)) ?? null};
}

/** The clips that are never played below the fast tier (the pace picker chooses among the rest). */
export const FAST_ONLY_CLIPS: ReadonlySet<string> = new Set(["gallop"]);
/** A baked rig's slow clips (below its ladder's trot). */
export const BAKED_SLOW_CLIPS: ReadonlySet<string> = new Set(["stroll", "walk"]);
