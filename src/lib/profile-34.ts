/**
 * C34-PROFILE (AnimalDex-work/c34-profile/CONTRACT.md §2–§3): the Profile and Stats redesign's words and pure logic.
 *
 * - Words live in `companions.ark.profile34` in all 45 bundles (en, id and the 43 Ark bundles), English key by key under
 *   any language's missing words. Counts are ICU plurals read by `fillPluralWords`.
 * - S-P1 `profile_levels_summary_v1(p_user_id)`: the card levels summary (own: every card; someone else: their public
 *   cards), plus Trials done split by outcome. A server without it (PGRST202) answers null: the level rows hide.
 * - The summary line, the Stats tab's one next action and the Trials line are worked out here, so the three surfaces
 *   (own, others, empty) are testable without a page.
 */

import {fillPluralWords} from "@/lib/plural-words";

export type Profile34Words = {
    share: string;
    follow: string;
    following: string;
    message: string;
    /** "{n} animals" (plural on n). */
    summaryAnimals: string;
    summaryAlive: string;
    /** "{n} Powers" (plural on n). */
    summaryPowers: string;
    rowArkValue: string;
    rowShop: string;
    rowMissionsValue: string;
    tabCards: string;
    tabStats: string;
    tabShop: string;
    heroAnimals: string;
    heroSpecies: string;
    collecting: string;
    indexed: string;
    catalog: string;
    rarest: string;
    places: string;
    bindersComplete: string;
    waitingForName: string;
    collectionValue: string;
    discoveryDistance: string;
    settingsRow: string;
    wild: string;
    zoo: string;
    pet: string;
    farm: string;
    inTheArk: string;
    alive: string;
    aliveSplit: string;
    recovering: string;
    gone: string;
    revived: string;
    zooUpkeep: string;
    /** "{n} animals · next due {date}" (plural on n). */
    zooUpkeepValue: string;
    learning: string;
    trialsDone: string;
    trialsWorked: string;
    trialsPartly: string;
    trialsDidntWork: string;
    powersEarned: string;
    missionsComplete: string;
    highestLevel: string;
    levelValue: string;
    cardsLevel5: string;
    totalXp: string;
    levelsInfo: string;
    arkScore: string;
    qualities: string;
    thisWeek: string;
    weekTrials: string;
    weekPowers: string;
    weekCaptures: string;
    weekNewSpecies: string;
    averages: string;
    topCards: string;
    wildOnly: string;
    community: string;
    followers: string;
    following2: string;
    profileViews: string;
    profileViewsValue: string;
    compareWithYou: string;
    nextCatch: string;
    nextTrial: string;
    nextMissions: string;
    joined: string;
    shopEmpty: string;
};

export const PROFILE_34_WORDS_EN: Profile34Words = {
    share: "Share",
    follow: "Follow",
    following: "Following",
    message: "Message",
    summaryAnimals: "{n, plural, one {# animal} other {# animals}}",
    summaryAlive: "{n} alive in the Ark",
    summaryPowers: "{n, plural, one {# lesson} other {# lessons}}",
    rowArkValue: "{n} alive",
    rowShop: "Your shop & earnings",
    rowMissionsValue: "{done}/{total}",
    tabCards: "Cards",
    tabStats: "Stats",
    tabShop: "Shop",
    heroAnimals: "Animals",
    heroSpecies: "Species",
    collecting: "Collecting",
    indexed: "Indexed",
    catalog: "Catalog",
    rarest: "Rarest",
    places: "Places",
    bindersComplete: "Binders complete",
    waitingForName: "Waiting for a name",
    collectionValue: "Collection value",
    discoveryDistance: "Discovery distance",
    settingsRow: "Wild · Zoo · Pet · Farm",
    wild: "Wild",
    zoo: "Zoo",
    pet: "Pet",
    farm: "Farm",
    inTheArk: "In the Ark",
    alive: "Alive",
    aliveSplit: "{w} wild · {z} zoo",
    recovering: "Recovering",
    gone: "Gone",
    revived: "Revived",
    zooUpkeep: "Zoo upkeep",
    zooUpkeepValue: "{n, plural, one {# animal} other {# animals}} · next due {date}",
    learning: "Learning",
    trialsDone: "Trials done",
    trialsWorked: "{n} worked",
    trialsPartly: "{n} partly",
    trialsDidntWork: "{n} didn't work",
    powersEarned: "Lessons learned",
    missionsComplete: "Missions complete",
    highestLevel: "Highest level",
    levelValue: "Lv {n}",
    cardsLevel5: "Cards at level 5 or more",
    totalXp: "Total XP",
    levelsInfo: "Each card levels up with XP from its lesson, Training, Trials and its life in the Ark. These count every card you own; on someone else's profile, their public cards.",
    arkScore: "Ark Score",
    qualities: "Qualities",
    thisWeek: "This week",
    weekTrials: "Trials",
    weekPowers: "Lessons",
    weekCaptures: "Captures",
    weekNewSpecies: "New species",
    averages: "Averages",
    topCards: "Top cards",
    wildOnly: "Wild only",
    community: "Community",
    followers: "Followers",
    following2: "Following",
    profileViews: "Profile views",
    profileViewsValue: "{week} this week · {all} in all",
    compareWithYou: "Compare with you",
    nextCatch: "Catch your first animal",
    nextTrial: "Do your first Trial",
    nextMissions: "Today's missions",
    joined: "Joined {date}",
    shopEmpty: "Nothing for sale yet."
};

export function profile34Words(raw: unknown): Profile34Words {
    const out = {...PROFILE_34_WORDS_EN};
    if (raw && typeof raw === "object") for (const key of Object.keys(out) as Array<keyof Profile34Words>) {
        const value = (raw as Record<string, unknown>)[key];
        if (typeof value === "string" && value.trim()) out[key] = value;
    }
    return out;
}

// MARK: S-P1

export type ProfileLevelsSummary = {
    cards: number;
    highestLevel: number;
    cardsLevel5Plus: number;
    cardsLevel10Plus: number;
    totalXp: number;
    /** Trials done and how each went; null when the server leaves them out (someone else's record not visible, an older read). */
    trials: {done: number; worked: number; partly: number; didntWork: number} | null;
};

function count(value: unknown): number | null {
    const n = typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value) : NaN;
    return Number.isFinite(n) && n >= 0 ? Math.floor(n) : null;
}

/** `profile_levels_summary_v1`'s jsonb, checked; null for anything else. */
export function decodeProfileLevelsSummary(raw: unknown): ProfileLevelsSummary | null {
    let row = raw;
    if (typeof row === "string") {
        try {
            row = JSON.parse(row);
        } catch {
            return null;
        }
    }
    if (Array.isArray(row)) row = row[0];
    if (!row || typeof row !== "object") return null;
    const r = row as Record<string, unknown>;
    const cards = count(r.cards);
    const highest = count(r.highest_level);
    if (cards === null || highest === null) return null;
    const done = count(r.trials_done);
    return {
        cards,
        highestLevel: highest,
        cardsLevel5Plus: count(r.cards_level_5_plus) ?? 0,
        cardsLevel10Plus: count(r.cards_level_10_plus) ?? 0,
        totalXp: count(r.total_xp) ?? 0,
        trials: done === null ? null : {
            done,
            worked: count(r.trials_worked) ?? 0,
            partly: count(r.trials_partly) ?? 0,
            didntWork: count(r.trials_didnt_work) ?? 0
        }
    };
}

// MARK: Lines

/** "12 animals · 3 alive in the Ark · 2 Powers": zero parts dropped, except animals. */
export function profileSummaryLine(words: Profile34Words, counts: {animals: number; alive: number | null; powers: number | null}, locale: string): string {
    const parts = [fillPluralWords(words.summaryAnimals, {n: counts.animals}, locale)];
    if (counts.alive && counts.alive > 0) parts.push(fillPluralWords(words.summaryAlive, {n: counts.alive}, locale));
    if (counts.powers && counts.powers > 0) parts.push(fillPluralWords(words.summaryPowers, {n: counts.powers}, locale));
    return parts.join(" · ");
}

/** "31 this week · 480 in all" in its two halves: on one line a phone cuts it off, so the total goes under the row's title. */
export function profileViewsHalves(words: Profile34Words, views: {week: string; all: string}, locale: string): {week: string; all?: string} {
    const [week, all] = fillPluralWords(words.profileViewsValue, views, locale).split(" · ");
    return {week, all};
}

/** "3 worked · 1 partly" — zero parts left out; null when there is nothing to say. */
export function trialsSplitLine(words: Profile34Words, trials: {worked: number; partly: number; didntWork: number}, locale: string): string | null {
    const parts: string[] = [];
    if (trials.worked > 0) parts.push(fillPluralWords(words.trialsWorked, {n: trials.worked}, locale));
    if (trials.partly > 0) parts.push(fillPluralWords(words.trialsPartly, {n: trials.partly}, locale));
    if (trials.didntWork > 0) parts.push(fillPluralWords(words.trialsDidntWork, {n: trials.didntWork}, locale));
    return parts.length ? parts.join(" · ") : null;
}

/** The Wild · Zoo · Pet · Farm row's parts, zero parts omitted, in that order. */
export function settingParts(words: Profile34Words, counts: {wild: number; zoo: number; domestic: number; farm: number}): Array<{key: "wild" | "zoo" | "pet" | "farm"; label: string; value: number}> {
    return ([
        {key: "wild", label: words.wild, value: counts.wild},
        {key: "zoo", label: words.zoo, value: counts.zoo},
        {key: "pet", label: words.pet, value: counts.domestic},
        {key: "farm", label: words.farm, value: counts.farm}
    ] as const).filter((part) => part.value > 0).map((part) => ({...part}));
}

export type ProfileNextAction = "catch" | "trial" | "missions" | null;

/**
 * The Stats tab's ONE next action (CONTRACT §3.5), own profile only, first match wins: no cards → catch; no Trials done
 * → the first Trial (needs a card to open it on); otherwise today's missions (when the platform has them).
 */
export function profileNextAction(input: {isOwner: boolean; cards: number; trialsDone: number | null; hasTrialCard: boolean; hasMissions: boolean}): ProfileNextAction {
    if (!input.isOwner) return null;
    if (input.cards <= 0) return "catch";
    if ((input.trialsDone ?? 0) <= 0 && input.hasTrialCard) return "trial";
    return input.hasMissions ? "missions" : null;
}
