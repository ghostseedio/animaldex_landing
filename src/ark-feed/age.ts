/**
 * The roster's `age` column (ROBLOX-SYNC, coordinator 12-06): what a Roblox server needs to grow a born Ark animal as the
 * web does (`ark-age.ts` ageOf: growth and drawn scale; `young-coat.ts`: the young coat by growth, or by age in days).
 * `[born Ark day, grow days, birth scale]` for an animal born aboard, null for one that came aboard grown. With the
 * roster's `clock` (the voyage's Ark day 0 in epoch seconds, an Ark day's length in seconds) the reader works out its
 * age at any moment: ageDays = (t - clock[0]) / clock[1] - born; then `growthAt`'s curve.
 */
import {growPlan, speciesCare} from "@/lib/ark-age";
import {ARK_DAY_MS} from "@/lib/ark-clock";

export type FeedAge = [born: number, growDays: number, birthScale: number];

export function feedAge(animal: {origin?: string | null; born_ark_day?: number | null; model_slug: string}, plan: string | null | undefined): FeedAge | null {
    if (animal.origin !== "born" || typeof animal.born_ark_day !== "number" || !Number.isFinite(animal.born_ark_day)) return null;
    const g = growPlan(plan, speciesCare(animal.model_slug, plan));
    return [Math.round(animal.born_ark_day * 1000) / 1000, Math.round(g.growDays * 100) / 100, Math.round(g.birthScale * 1000) / 1000];
}

/** The roster's `clock`: [the voyage's start (Ark day 0) in epoch seconds, an Ark day in seconds]; null without a start. */
export function feedClock(startedAt: string | null | undefined): [number, number] | null {
    const ms = Date.parse(startedAt ?? "");
    return Number.isFinite(ms) ? [Math.round(ms / 1000), Math.round(ARK_DAY_MS) / 1000] : null;
}
