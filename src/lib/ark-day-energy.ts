/**
 * An animal's energy over its day from its sleep alone (lane SURFACES, coordinator 70, 12-04: the steering panel's
 * Energy said "not known" for a kind with no daily schedule worked out, a leopard gecko). The card's energy
 * (`ark-animal-status.ts` arkEnergy) runs over when it is awake; its waking here is the shared position module's own
 * (`positions.ts` awakeAtHour over `sleep.json`, the island's clock), the rule the engine's hunger counts awake time by
 * (engine `awake.ts`), so it needs only its activity, its kind and its id, not the scene's schedule. The control server
 * works it out for the animal it starts (control-ok `energy`); the page shows it where it has none of its own. Pure.
 */

import table from "@/ark-scene/positions/sleep.json";
import {awakeAtHour, islandHours, sleepOf, type SleepTable} from "@/ark-scene/positions/positions";
import {newcomerAwake, newcomerHoursOf} from "@/ark-scene/sleep-hours";
import {arkEnergy, type ArkEnergy} from "@/lib/ark-animal-status";

const SLEEP = table as unknown as SleepTable;

/** Its day read in steps of this many seconds: the schedule's slot (`behaviour-schedule.ts` SLOT_SECONDS). */
export const ARK_DAY_ENERGY_STEP = 80;

export type DayEnergyAnimal = {id: string; species_profile_id?: string | null; kind_species_profile_id?: string | null; /** With them, its first two hours aboard are waking ones, as on its card (`sleep-hours.ts` newcomerAwake). */ arrived_at?: string | null; origin?: string | null};

/**
 * Its energy at `epochSeconds` (`value` 0.3–1, awake or asleep and since when), from its activity (the stored one, else
 * its kind's atlas sheet's) and its own sleep; null when it never sleeps in a day or there is no activity to go by.
 */
export function arkDayEnergy(animal: DayEnergyAnimal, activity: string | null | undefined, epochSeconds: number, offsetHours = 0): ArkEnergy | null {
    if (!activity || !Number.isFinite(epochSeconds)) return null;
    const sleep = sleepOf(SLEEP, animal.id, animal.kind_species_profile_id ?? null, animal.species_profile_id ?? null);
    const newcomer = newcomerHoursOf(animal);
    return arkEnergy((t) => newcomerAwake(newcomer, t, ARK_DAY_ENERGY_STEP) || awakeAtHour(activity, islandHours(t * 1000, offsetHours), sleep), epochSeconds, ARK_DAY_ENERGY_STEP);
}

/** Whether a value is an energy as the wire carries it. */
export function isArkEnergy(raw: unknown): raw is ArkEnergy {
    if (!raw || typeof raw !== "object") return false;
    const e = raw as Record<string, unknown>;
    return typeof e.value === "number" && Number.isFinite(e.value) && e.value >= 0 && e.value <= 1 && typeof e.awake === "boolean" && typeof e.since === "number" && Number.isFinite(e.since);
}
