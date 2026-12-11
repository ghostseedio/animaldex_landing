/**
 * Profile stats that make sense (3.4 round 3, R13): the Stats tab leads with collecting, then the Ark, then Powers and
 * steps, then the rest; every block title has an ⓘ that says in one or two plain lines what its number counts and how
 * it is worked out. Each line below was written from the code or SQL that makes the number (read on production,
 * 2026-12-09); keep them true when that changes:
 *
 * - collecting: `user_profile_stats_v1` observation_count / unique_species_count, summed from one contribution per
 *   eligible observation (`profile_stats_eligible_observations_v1`: active, analysed, a species, capture_validity
 *   valid_live_capture | unclear_capture, not likely_non_live_source; `rebuild_user_observation_contributions`).
 * - collectingAlive / ark: S1 `ark_capture_lives_page_v1` → `ark_capture_lives_rows` (alive = the animal's status
 *   present or egg; recovering; gone = eaten, starved, died_old, deforested, swatted; revived = an `ark_revives` row
 *   for its animal, by a heart or a re-catch). The owner's own cards only, newest first.
 * - collectingRarest / insights: `profile_insight_capture_ids_v1` (discoverable cards; each list's top by its trait,
 *   ties by battle power, then newest; overall best by battle power; the wild_ lists by the analysis' setting).
 * - score: `ark_points_v1` = sum of `voyage_step_points` (worked steps, valued by the engine) + with `ark_score_v4`
 *   on, `voyage_score_health` (`voyage_score_health_accrue_v1`: +1 a day per healthy kind helped, −1 a day for an
 *   arrival over a kind's limit, +30 a rescue held 3 days).
 * - steps: `user_profile_stats_v1_base` steps_total = `animal_companion_trials` done, not "Solved in a debate:";
 *   powers_earned = `user_animal_powers` rows.
 * - qualities: `profile_public_best_for_tag_scores` (`rebuild_user_quality_scores`: earned Powers' quality
 *   contributions on public cards, top 25 read).
 * - settings: the same contributions' wild/zoo/domestic/farm deltas (the analysis' setting tag).
 * - life: `ark_life_for` / docs/life-sim/CONTRACT.md (bars start at 20, a step moves them by its Power's family,
 *   Money from the collection value, Experience from losses).
 * - week: `get_profile_stats_overview` (UTC) for steps and Powers; the Ark Score's `ark_points_week_v1` (7 days).
 * - traits: `user_profile_stats_v1` averages: one `individual_animal` contribution per animal, its best observation.
 * Young raised is not counted anywhere a profile can read (no per-owner births read), so the Ark block leaves it out.
 */

import {decodeArkCaptureLife, type ArkCaptureLife} from "@/lib/ark-capture-lives";
import type {ArkZooUpkeepSummary} from "@/lib/ark-capture-place";

export type ProfileStatsInfoWords = {
    /** The ⓘ button's label for a screen reader. */
    infoLabel: string;
    caught: string;
    species: string;
    aliveNow: string;
    rarest: string;
    arkTitle: string;
    alive: string;
    recovering: string;
    gone: string;
    revived: string;
    collecting: string;
    collectingAlive: string;
    collectingRarest: string;
    ark: string;
    score: string;
    steps: string;
    qualities: string;
    settings: string;
    life: string;
    week: string;
    traits: string;
    insights: string;
    /** C34-UPKEEPUI: the row under the Ark chips: "Zoo upkeep: {n} animals" (a plural on `n`) · "next due {date}". */
    zooUpkeep: string;
    zooUpkeepNext: string;
};

/** English, key by key under any language's missing words (the same as en.json's `companions.ark.profileInfo`, a test says). */
export const PROFILE_STATS_INFO_EN: ProfileStatsInfoWords = {
    infoLabel: "What this counts",
    caught: "Animals caught",
    species: "Species",
    aliveNow: "Alive in the Ark",
    rarest: "Rarest",
    arkTitle: "In the Ark",
    alive: "Alive",
    recovering: "Recovering",
    gone: "Gone",
    revived: "Revived",
    collecting: "Animals caught: photos and videos of a live animal that got a species (a screen or a photo of a photo doesn't count). Species: how many different ones.",
    collectingAlive: "Alive in the Ark: cards whose animal is on the Ark right now.",
    collectingRarest: "Rarest: the public card with the highest Rarity.",
    ark: "What became of the animals the cards brought aboard: alive now (eggs too), recovering, or gone. Revived: cards whose animal came back, with a heart or a new photo.",
    score: "Points from Trials with animals that worked, more when the Ark needs that kind. Then each day: +1 for each kind helped that is at a healthy number in the wild, −1 when one brought is over its number, +30 for a rescue that holds 3 days.",
    steps: "Trials done: Trials finished with an animal, and how each went (debate answers don't count). Lessons learned: animal lessons learned by finishing a Trial.",
    qualities: "Each lesson learned carries its animal's qualities; more sightings of that animal add to them. Public cards only; the top 25 show.",
    settings: "Counted captures by where the animal was: wild, a zoo, at home as a pet, or a farm, as the photo's analysis judged it.",
    life: "Each Trial with an animal moves these bars by its lesson's kind: one that works raises them, one that doesn't costs a little and adds Experience. Money starts from the collection's value.",
    week: "Trials and lessons in the week shown (UTC), against the week before. Ark Score: points earned in the last 7 days.",
    traits: "The average Dominance, Speed, Size, Intelligence and Rarity across the animals, each animal once, at its best photo's numbers.",
    insights: "The public card that leads each list: best overall by battle power, then the highest of each trait. Wild: wild animals only.",
    zooUpkeep: "{n, plural, one {Zoo upkeep: # animal} other {Zoo upkeep: # animals}}",
    zooUpkeepNext: "next due {date}"
};

export function profileStatsInfoWords(raw: unknown): ProfileStatsInfoWords {
    const out = {...PROFILE_STATS_INFO_EN};
    if (raw && typeof raw === "object") for (const key of Object.keys(out) as Array<keyof ProfileStatsInfoWords>) {
        const value = (raw as Record<string, unknown>)[key];
        if (typeof value === "string" && value.trim()) out[key] = value;
    }
    return out;
}

/** The collecting block's lines: the owner's adds what "Alive in the Ark" counts, when that tile shows. */
export function profileCollectingInfo(words: ProfileStatsInfoWords, withAlive: boolean): string[] {
    return [words.collecting, withAlive ? `${words.collectingAlive} ${words.collectingRarest}` : words.collectingRarest];
}

// MARK: The Ark counts (from S1, the owner's own cards)

export type ProfileArkLifeCounts = {
    /** Cards read. */
    cards: number;
    alive: number;
    recovering: number;
    gone: number;
    notAboard: number;
    /** Cards whose animal has been revived at least once (S1's latest revive). */
    revived: number;
    /** C34-UPKEEPUI (S7): the owner's living zoo animals that cost upkeep, and the earliest date; null for Pro, none, or no S7. */
    zooUpkeep?: ArkZooUpkeepSummary | null;
    /** C34-PROFILE: the living animals by where they live (S7's place); null when S7 could not be read. */
    aliveWild?: number | null;
    aliveZoo?: number | null;
};

/** The owner reads this many of their newest cards (4 pages of S1's 500), as History reads 2,000. */
export const PROFILE_ARK_LIVES_PAGE = 500;
export const PROFILE_ARK_LIVES_MAX_PAGES = 4;

export function countArkLives(lives: readonly ArkCaptureLife[]): ProfileArkLifeCounts {
    const counts: ProfileArkLifeCounts = {cards: 0, alive: 0, recovering: 0, gone: 0, notAboard: 0, revived: 0};
    const seen = new Set<string>();
    for (const life of lives) {
        if (seen.has(life.captureId)) continue;
        seen.add(life.captureId);
        counts.cards += 1;
        if (life.status === "alive") counts.alive += 1;
        else if (life.status === "recovering") counts.recovering += 1;
        else if (life.status === "gone") counts.gone += 1;
        else counts.notAboard += 1;
        if (life.revivedAt) counts.revived += 1;
    }
    return counts;
}

/** One page of `ark_capture_lives_page_v1`: the rows it could read, and the cursor for the next (its last row). */
export function decodeArkLivesPage(raw: unknown): {lives: ArkCaptureLife[]; next: {before: string; beforeId: string} | null; rows: number} {
    const rows = Array.isArray(raw) ? raw : [];
    const lives: ArkCaptureLife[] = [];
    for (const row of rows) {
        const life = decodeArkCaptureLife(row);
        if (life) lives.push(life);
    }
    const last = rows[rows.length - 1] as Record<string, unknown> | undefined;
    const before = typeof last?.sort_at === "string" ? last.sort_at : null;
    const beforeId = typeof last?.capture_id === "string" ? last.capture_id : null;
    return {lives, rows: rows.length, next: before && beforeId ? {before, beforeId} : null};
}

/** Whether the Ark block has anything to say: some card brought an animal aboard. */
export function profileArkLivesShown(counts: ProfileArkLifeCounts | null | undefined): counts is ProfileArkLifeCounts {
    return Boolean(counts && counts.alive + counts.recovering + counts.gone > 0);
}
