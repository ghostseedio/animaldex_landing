/**
 * PC-FEEL (owner 12-04, "egg raids for steered animals"; practice half): practice raids a nest drawn near it with the
 * engine's own rules, run locally (nothing is eaten or recorded). ARK-FOOD's static table, `/ark/engine/egg-eaters.json`
 * (the engine's egg-eaters.json, trimmed; its wire note §5b), and its rule (eggs.ts `eatsEggsOf`), copied:
 *   - an eater kind E eats kind K's eggs iff E !== K, `eaters[E]` exists, and K's egg group is in it;
 *   - who keeps the nest is `guards[K]` (absent: laid and left); a raid succeeds with odds 1 − the hold of a parent on
 *     the nest (sit 0.5, guard 0.8), and always with no parent there.
 * The engine reads K's group from its `tax_class`; the page has none, so practice reads it from the model's body plan
 * (`ark.json` behaviour.plan): bird; reptile, turtle, snake, crocodile, lizard; frog (and the amphibians by name); fish,
 * flatfish, eel, ray, shark. A plan that doesn't settle the class (an arthropod: an insect or a spider; a slow
 * invertebrate) gives no group, so no raid: never a guess.
 *
 * Pure: no DOM.
 */

import {NO_INPUT, type ControlInput} from "@/ark-control/movement";

export type EggGroup = "bird" | "reptile" | "amphibian" | "fish" | "insect" | "slug";

export type EggEaters = {
    version: number;
    classes?: Record<string, string[]>;
    eaters: Record<string, string[]>;
    guards?: Record<string, "sit" | "guard">;
    /** A kind's tax_class (kind id → class), where the table carries it: the engine's way to a clutch's group. */
    kindClass?: Record<string, string>;
};

/**
 * A clutch's egg group as the engine reads it: its kind's tax_class through `classes` (an unclassed chordate counts as
 * fish: the engine's rule), where the table gives the kind's class; else from its model's body plan (`eggGroupOf`).
 */
export function clutchGroup(table: EggEaters, kind: string, plan: string | null, slug: string): EggGroup | null {
    const cls = table.kindClass?.[kind];
    if (cls && table.classes) {
        for (const [group, list] of Object.entries(table.classes)) if (list.includes(cls)) return group as EggGroup;
        return null;
    }
    return eggGroupOf(plan, slug);
}

/** A parent on the nest holds it this often (eggs.ts nestGuard: the engine's). */
export const NEST_HOLD: Readonly<Record<"sit" | "guard", number>> = {sit: 0.5, guard: 0.8};

/** The table as served, or null where it isn't one (a page loaded before the deploy that has it). */
export function readEggEaters(raw: unknown): EggEaters | null {
    if (!raw || typeof raw !== "object") return null;
    const t = raw as Partial<EggEaters>;
    if (typeof t.version !== "number" || !t.eaters || typeof t.eaters !== "object") return null;
    return t as EggEaters;
}

/** A clutch's egg group from its model's body plan and slug, or null where the plan does not settle it. */
export function eggGroupOf(plan: string | null, slug: string): EggGroup | null {
    if (/(^|-)(frog|toad|newt|salamander|axolotl|caecilian)s?($|-)/.test(slug) || plan === "frog") return "amphibian";
    if (plan === "bird") return "bird";
    if (plan && /^(reptile|turtle|snake|crocodile|lizard)$/.test(plan)) return "reptile";
    if (plan && /^(fish|flatfish|eel|ray|shark)$/.test(plan)) return "fish";
    if (plan === "butterfly") return "insect";
    return null;
}

/** eggs.ts `eatsEggsOf`: whether eater kind `eater` raids kind `kind`'s eggs (of `group`). */
export function eatsEggsOf(table: EggEaters, eater: string, kind: string, group: EggGroup | null): boolean {
    if (!group || !eater || eater === kind) return false;
    const eats = table.eaters[eater];
    return Array.isArray(eats) && eats.includes(group);
}

/** The odds a raid on kind `kind`'s nest gets the eggs: 1 − its keeper's hold with a parent on it, else 1. */
export function raidOdds(table: EggEaters, kind: string, parentOn: boolean): number {
    const guard = table.guards?.[kind];
    return parentOn && guard ? 1 - NEST_HOLD[guard] : 1;
}

/** A practice raid's outcome, the same for the same nest and second (a hash, not Math.random). */
export function raidOutcome(odds: number, broodId: string, nowS: number): "caught" | "missed" {
    let h = 2166136261;
    const key = `${broodId}#${Math.floor(nowS)}`;
    for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
    return ((h >>> 0) % 10000) / 10000 < odds ? "caught" : "missed";
}

/** At the nest (its body's half length plus 0.4 m across: live's reach, `control/index.ts` nestInput). */
export function nestReach(D: number): number {
    return Math.max(D * 0.5, 0.3) + 0.4;
}

/** A walk that gets no `RAID_STALL_M` closer in `RAID_STALL_S` gives up (a trunk it climbed, a wall, water it can't cross). */
export const RAID_STALL_S = 4;
export const RAID_STALL_M = 0.5;

/** How close the walk has come, and since when (s), for the stall check. */
export type RaidProgress = {best: number; since: number};

/**
 * The walk to a nest: running beyond 8 m, there when within `nestReach` across (the engine measures contact across:
 * `hypot(contact - nest)`). The stick (over 0.2) takes over; no `RAID_STALL_M` closer in `RAID_STALL_S`, `stuck`.
 */
export function raidStep(me: {x: number; z: number; D: number}, nest: {x: number; z: number}, player: ControlInput, progress?: RaidProgress, nowS = 0): {input: ControlInput; at: boolean; left: boolean; stuck: boolean} {
    if (player.amount > 0.2) return {input: player, at: false, left: true, stuck: false};
    const dx = nest.x - me.x;
    const dz = nest.z - me.z;
    const d = Math.hypot(dx, dz);
    if (d <= nestReach(me.D)) return {input: NO_INPUT, at: true, left: false, stuck: false};
    if (progress) {
        if (d < progress.best - RAID_STALL_M || !Number.isFinite(progress.best)) Object.assign(progress, {best: d, since: nowS});
        else if (nowS - progress.since > RAID_STALL_S) return {input: NO_INPUT, at: false, left: false, stuck: true};
    }
    return {input: {...NO_INPUT, dirX: dx / d, dirZ: dz / d, amount: 1, run: d > 8}, at: false, left: false, stuck: false};
}
