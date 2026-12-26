/**
 * Every animal sleeps (owner, 2026-11-15: "why is an animal awake all day, every animal sleeps"). One active at any hour
 * (its activity "any": a giraffe, a zebra, an elephant, a mallard, an ant) sleeps its kind's hours a day in bouts of its
 * own, placed by its id: the shared position module's `sleepWindows` over `sleep.json` (AnimalDex
 * scripts/ark/generate_sleep_hours.py: hours by rule from its taxonomy, each rule with its source). The server's awake
 * time (encounter hunting, hunger) reads the same file through the same functions, so the scene's sleepers are the
 * server's. Every other activity keeps the sun's rule, exactly as before.
 */
import table from "@/ark-scene/positions/sleep.json";
import {awakeAtHour, sleepOf, sleepWindows, type Sleep, type SleepTable} from "@/ark-scene/positions/positions";

const SLEEP = table as unknown as SleepTable;

/** Each animal's sleep, worked out once (the scene asks every frame; the same object, so its windows are remembered too). */
const known = new Map<string, {sleep: Sleep | null}>();

function entryOf(animal: {id: string; species_profile_id?: string | null; kind_species_profile_id?: string | null}) {
    const key = `${animal.id}|${animal.kind_species_profile_id ?? ""}|${animal.species_profile_id ?? ""}`;
    let entry = known.get(key);
    if (!entry) {
        const sleep = sleepOf(SLEEP, animal.id, animal.kind_species_profile_id ?? null, animal.species_profile_id ?? null);
        entry = {sleep};
        if (known.size > 20000) known.clear();
        known.set(key, entry);
    }
    return entry;
}

/** Its own sleep (its kind's row first, a breed sleeping as its kind), or null: the sun's rule for its activity. */
export function arkSleepOf(animal: {id: string; species_profile_id?: string | null; kind_species_profile_id?: string | null}): Sleep | null {
    return entryOf(animal).sleep;
}

const windowsBy = new WeakMap<Sleep, number[]>();

/**
 * Awake at an island hour: the sun's rule for its activity, its own bouts for one active at any hour that sleeps. The
 * same answer as the shared module's `awakeAtHour` (tested), its windows remembered per sleep.
 */
export function arkAwakeAtHour(activity: string | null | undefined, hours: number, sleep: Sleep | null | undefined): boolean {
    if (activity !== "any" || !sleep) return awakeAtHour(activity, hours, sleep ?? null);
    let windows = windowsBy.get(sleep);
    if (!windows) windowsBy.set(sleep, (windows = sleepWindows(sleep)));
    const h = ((hours % 24) + 24) % 24;
    for (let i = 0; i < windows.length; i += 2) if (h >= windows[i] && h < windows[i + 1]) return false;
    return true;
}

// MARK: Its first two hours aboard

/**
 * An animal a person has just brought aboard is up for this long (s) after it arrives, whatever its hours say; then it
 * sleeps exactly as its kind does (the owner, 2026-12-26). Read from its arrival and the shared clock, so it is the same
 * for every viewer. The scene's alone: the engine keeps its own hours (`hunting.ts` reads those).
 */
export const NEWCOMER_AWAKE_SECONDS = 2 * 3600;

/** Its first two hours aboard (epoch seconds): up from `from` until `until`. */
export type NewcomerHours = {from: number; until: number};

/** By its arrival's text (the scene asks every frame). */
const arrivals = new Map<string, NewcomerHours | null>();

/** The first two hours aboard of one that came aboard (`origin` "arrived", or absent); null for one born there, or with no arrival. */
export function newcomerHoursOf(animal: {arrived_at?: string | null; origin?: string | null}): NewcomerHours | null {
    const text = animal.arrived_at;
    if (!text || (animal.origin && animal.origin !== "arrived")) return null;
    let hours = arrivals.get(text);
    if (hours === undefined) {
        const from = Date.parse(text) / 1000;
        hours = Number.isFinite(from) ? {from, until: from + NEWCOMER_AWAKE_SECONDS} : null;
        if (arrivals.size > 20000) arrivals.clear();
        arrivals.set(text, hours);
    }
    return hours;
}

/**
 * Whether it is up at a moment (epoch s) because it has just come aboard. `slot`: the moment starts a slot of this many
 * seconds that is read whole from its start (the schedule's), so the slot it arrives in counts too.
 */
export function newcomerAwake(hours: NewcomerHours | null | undefined, epoch: number, slot = 0): boolean {
    return Boolean(hours) && epoch < hours!.until && (epoch >= hours!.from || epoch + slot > hours!.from);
}

export type {Sleep};
