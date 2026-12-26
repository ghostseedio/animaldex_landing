/**
 * The Ark focus panel's lines that IOS-PANEL (owner 2026-12-20/21) put in the iOS panel, said the same on the web: pure, no DOM, no React.
 *
 *   old age    "Chance of reaching old age: around 35%", "Keep doing Trials: around 41%", "Right now: Saltwater Crocodile can reach it · risk 1 in 167"
 *              (iOS `ArkSurvivalCopy`; the server sends numbers in `survival.old_age`, the words are the apps' own, `oldAge*` match words)
 *   rhythm     "Level 16 · in sync 64%", "Off its rhythm: Escapes: 2 · Alarms: 3", and the chart's geometry (iOS `ArkFocusExtrasCopy.why`, `ArkFocusSyncChart`)
 *   broods     "Pregnant · due in about 3 hours", "Carrying eggs · laying in about 2 days", "Eggs in the nest: 4" / "Eggs: 4", "Chicks in the nest: 3" / "Young: 3", and
 *              "Hatching in about 3 hours" / "On their own in about 2 days" under them (iOS `ArkFocusBrood.stageHead` / `nextStep` / `line`);
 *              its family: "Eggs in the nest: 4 · Young: 2 · Grandchildren: 1 · Alive now: 2" (iOS `ArkFocusOriginSection.family`)
 *   owner      the header's "Yours" / "By @ada" (iOS `ArkFocusPanel.ownerLine`)
 */

import type {ArkAroundBrood, ArkOldAge, ArkRhythmSync, ArkSurvival, ArkSyncHard} from "@/lib/ark-around-me";
import type {ArkBroodCardLine} from "@/lib/ark-broods";
import type {ArkLineage} from "@/lib/ark-thrive";
import {arkCareSpan} from "@/lib/ark-care-gifts";
import {ARK_DAY_MS} from "@/lib/ark-clock";
import {arkBringerLabel, type ArkLife} from "@/lib/ark-life";
import type {MatchWords} from "@/lib/match-words";

const say = (template: string, values: Record<string, string>): string => template.replace(/\{(\w+)\}/g, (whole, key: string) => values[key] ?? whole);

function numberFormat(locale: string, options: Intl.NumberFormatOptions): Intl.NumberFormat {
    try {
        return new Intl.NumberFormat(locale || "en", options);
    } catch {
        return new Intl.NumberFormat("en", options);
    }
}

/** "64%", whole, in the reader's language. */
export function arkPercentText(share: number, locale: string): string {
    return numberFormat(locale, {style: "percent", maximumFractionDigits: 0}).format(share);
}

// -- The chance of reaching old age ---------------------------------------------------------------------------------------------

export type ArkOldAgeWords = Pick<MatchWords, "oldAgeAround" | "oldAgeUnder" | "oldAgeOver" | "oldAgeHabit" | "oldAgeNowReach" | "oldAgeNowReachRisk" | "oldAgeNobody" | "oldAgeBorrowed" | "oldAgeUnknown">;

/** "around 35%", "under 1%", "over 99%": whole percent, never 0 or 100 for what is not certain (never "99.5% vs 99.6%"). */
export function arkOldAgePercent(share: number, words: ArkOldAgeWords, locale: string): string {
    const shown = (value: number) => arkPercentText(value, locale);
    if (share < 0.01) return say(words.oldAgeUnder, {percent: shown(0.01)});
    if (share > 0.99) return say(words.oldAgeOver, {percent: shown(0.99)});
    return say(words.oldAgeAround, {percent: shown(Math.round(share * 100) / 100)});
}

/** The same, starting a line. */
export function arkOldAgeHeadline(share: number, words: ArkOldAgeWords, locale: string): string {
    const [first = "", ...rest] = Array.from(arkOldAgePercent(share, words, locale));
    return first.toLocaleUpperCase(locale || "en") + rest.join("");
}

/** "Keep doing Trials: around 41%". */
export function arkOldAgeHabit(share: number, words: ArkOldAgeWords, locale: string): string {
    return say(words.oldAgeHabit, {percent: arkOldAgePercent(share, words, locale)});
}

/** "Right now: Saltwater Crocodile can reach it · risk 1 in 167"; none that can reach it: the quiet line. */
export function arkOldAgeRightNow(names: string[], oneIn: number | null, words: ArkOldAgeWords, locale: string): string {
    if (names.length === 0) return words.oldAgeNobody;
    let who: string;
    try {
        who = new Intl.ListFormat(locale || "en", {style: "long", type: "conjunction"}).format(names);
    } catch {
        who = names.join(", ");
    }
    if (oneIn === null) return say(words.oldAgeNowReach, {who});
    return say(words.oldAgeNowReachRisk, {who, oneIn: oneIn.toLocaleString(locale || "en")});
}

/** The card's colour from its chance of reaching old age: green from 60%, amber from 30%, else red (iOS `ArkSurvivalCard.tint`). */
export function arkOldAgeTone(share: number): "good" | "caution" | "bad" {
    return share >= 0.6 ? "good" : share >= 0.3 ? "caution" : "bad";
}

/** SURVIVAL-ALL: the headline of any state: "Around 35%", "Living on borrowed time" or "Lifespan not on record yet". */
export function arkOldAgeStateHeadline(old: Pick<ArkOldAge, "state" | "now">, words: ArkOldAgeWords, locale: string): string {
    if (old.state === "borrowed") return words.oldAgeBorrowed;
    if (old.state === "unknown") return words.oldAgeUnknown;
    return arkOldAgeHeadline(old.now ?? 0, words, locale);
}

/** SURVIVAL-ALL: the card's colour for any state: amber past its longest age; quiet with no lifespan on record. */
export function arkOldAgeStateTone(old: Pick<ArkOldAge, "state" | "now">): "good" | "caution" | "bad" | "quiet" {
    if (old.state === "borrowed") return "caution";
    if (old.state === "unknown") return "quiet";
    return arkOldAgeTone(old.now ?? 0);
}

/** A habit, not a one-tap gain: shown only where it would make a whole point of difference (its own animal's only). */
export function arkOldAgeShowsHabit(old: Pick<ArkOldAge, "now" | "habit">): boolean {
    return old.now !== null && old.habit !== null && old.habit - old.now >= 0.01;
}

/** What the state's colour looks like: green, amber, red, and quiet with no lifespan on record. */
export const ARK_OLD_AGE_TINT: Record<"good" | "caution" | "bad" | "quiet", string> = {good: "#A7F432", caution: "#FFD36B", bad: "#FF6B5E", quiet: "rgba(255,255,255,0.6)"};

export type ArkTrialReason = {
    /** The server's own words for the button: "Do a Trial · 29% safer". */
    button: string;
    /** "Chance of reaching old age: around 21%" over "Keep doing Trials: around 76%"; null when Trials would not make 2 points of difference. */
    lines: {now: string; habit: string; tone: "good" | "caution" | "bad" | "quiet"} | null;
};

/** Less than this between now and with Trials is no reason worth giving on an order's card (0.02: 2 points; the sum's own rounding let through). */
const TRIAL_REASON_LEAST = 0.02 - 1e-9;

/** Why to do a Trial, above an open order's "Do a Trial"; null when there is nothing true to say: no survival read, or a Trial today no longer counts. */
export function arkTrialReason(survival: ArkSurvival | null | undefined, words: ArkOldAgeWords & Pick<MatchWords, "oldAgeTitle">, locale: string): ArkTrialReason | null {
    if (!survival || !survival.trialCounts) return null;
    const old = survival.oldAge;
    if (!old || old.state !== "chance" || old.now === null || old.habit === null || old.habit - old.now < TRIAL_REASON_LEAST) return {button: survival.button, lines: null};
    // The language's own colon, as its line for the Trials has it.
    const colon = /\s?[:\uFF1A]\s?(?=\{percent\})/.exec(words.oldAgeHabit)?.[0] ?? ": ";
    return {
        button: survival.button,
        lines: {now: `${words.oldAgeTitle}${colon}${arkOldAgePercent(old.now, words, locale)}`, habit: arkOldAgeHabit(old.habit, words, locale), tone: arkOldAgeTone(old.now)}
    };
}

// -- In sync with its kind's rhythm -----------------------------------------------------------------------------------------------

export type ArkSyncWords = Pick<
    MatchWords,
    | "syncIn" | "syncLevelIn" | "syncCalm" | "syncOffBecause" | "syncEscapes" | "syncAlarms" | "syncWarned" | "syncStrikes"
    | "syncNotEnough" | "syncLevelOnly" | "syncFightWith" | "syncFight" | "syncHurt" | "syncHuntedBy" | "syncHunted" | "syncFlood" | "syncHunger" | "syncLostContest"
>;

/** "In sync 64%", or with its card's level "Level 16 · in sync 64%". */
export function arkSyncHeadline(score: number, level: number | null, words: ArkSyncWords, locale: string): string {
    const percent = arkPercentText(score, locale);
    return level === null ? say(words.syncIn, {percent}) : say(words.syncLevelIn, {level: level.toLocaleString(locale || "en"), percent});
}

/** RHYTHM-HONEST: too little recorded for a percent (the Level is still said, with the words for it); never "in sync 100%". */
export function arkSyncNotEnough(sync: Pick<ArkRhythmSync, "score" | "reason">): boolean {
    return sync.score === null && sync.reason === "not_enough";
}

/** "Level 11": its card's level when there is no percent to put it beside. */
export function arkSyncLevelOnly(level: number, words: ArkSyncWords, locale: string): string {
    return say(words.syncLevelOnly, {level: level.toLocaleString(locale || "en")});
}

/** One hard moment as a sentence ("Got into a fight with the Russian Tortoise"), repeated ones with " ×2"; null for a word this build does not know. */
export function arkSyncHardLine(hard: Pick<ArkSyncHard, "what" | "count" | "name">, words: ArkSyncWords, locale: string): string | null {
    const named = (withName: string, without: string) => (hard.name ? say(withName, {name: hard.name}) : without);
    let line: string;
    switch (hard.what) {
        case "fight": line = named(words.syncFightWith, words.syncFight); break;
        case "hurt": line = words.syncHurt; break;
        case "hunted": line = named(words.syncHuntedBy, words.syncHunted); break;
        case "flood": line = words.syncFlood; break;
        case "hunger": line = words.syncHunger; break;
        case "lost_contest": line = words.syncLostContest; break;
        default: return null;
    }
    return hard.count > 1 ? `${line} \u00d7${hard.count.toLocaleString(locale || "en")}` : line;
}

/**
 * "Off its rhythm: Got into a fight with the Russian Tortoise · Was injured · Escapes: 2 · Alarms: 3": what the day held, the hard moments and
 * interruptions first. A calm day is said only when there was record enough to say so (a score) and nothing broke the rhythm; with too little
 * recorded and nothing off there is no line at all (RHYTHM-HONEST), and never "A calm day" over a fight.
 */
export function arkSyncWhy(
    sync: Pick<ArkRhythmSync, "off" | "escapes" | "alarms" | "warned" | "strikes" | "hard" | "score">, words: ArkSyncWords, locale: string
): string | null {
    if (sync.off.length === 0) return sync.score !== null ? words.syncCalm : null;
    const n = (value: number) => value.toLocaleString(locale || "en");
    const parts: string[] = sync.hard.flatMap((hard) => arkSyncHardLine(hard, words, locale) ?? []);
    if (sync.escapes > 0) parts.push(say(words.syncEscapes, {count: n(sync.escapes)}));
    if (sync.alarms > 0) parts.push(say(words.syncAlarms, {count: n(sync.alarms)}));
    if (sync.warned > 0) parts.push(say(words.syncWarned, {count: n(sync.warned)}));
    if (sync.strikes > 0) parts.push(say(words.syncStrikes, {count: n(sync.strikes)}));
    return parts.length ? say(words.syncOffBecause, {parts: parts.join(" \u00b7 ")}) : null;
}

/** Something broke its day (a half hour that merely differs from its kind's line is in `off` too, and a Trial is not offered for that). */
export function arkSyncDisturbed(sync: Pick<ArkRhythmSync, "escapes" | "alarms" | "warned" | "hard">): boolean {
    return sync.escapes > 0 || sync.alarms > 0 || sync.warned > 0 || sync.hard.length > 0;
}

/** The headline's colour: neon from 90% in sync, amber from 70%, else red (iOS `ArkFocusSyncSummary.tint`). */
export function arkSyncTone(score: number | null): "none" | "good" | "caution" | "bad" {
    return score === null ? "none" : score >= 0.9 ? "good" : score >= 0.7 ? "caution" : "bad";
}

export const ARK_SYNC_GUTTER = 14;
const SYNC_PAD = 8;

export type ArkSyncGeometry = {
    /** The two step lines as SVG path data: its kind's cycle (dashed) and its own day. */
    ideal: string;
    levels: string;
    /** Its sleep: a column the whole height, darker the more of the half hour it is asleep. */
    sleep: Array<{x: number; width: number; opacity: number}>;
    /** The scale's lines (1, 3, 5, 7, 9) and where the 1 and the 9 are written. */
    scale: Array<{level: number; y: number; strong: boolean}>;
    /** The half hours that broke its rhythm: the piece of its line in the warning colour and a dot at the top of the act. */
    off: Array<{index: number; x1: number; x2: number; y: number; cx: number}>;
    nowX: number;
    left: number;
    slot: number;
};

/** The sync chart in a width x height box (iOS `ArkFocusSyncChart.draw`): each half hour held at its level on a 1-9 scale; "now" at the right. */
export function arkSyncGeometry(sync: Pick<ArkRhythmSync, "levels" | "ideal" | "off"> & Partial<Pick<ArkRhythmSync, "unrecorded">>, asleep: number[], width: number, height: number): ArkSyncGeometry | null {
    const n = sync.levels.length;
    if (n < 2 || width <= ARK_SYNC_GUTTER + 10) return null;
    const left = ARK_SYNC_GUTTER;
    const w = width - left;
    const slot = w / n;
    const y = (level: number) => height - SYNC_PAD - (height - 2 * SYNC_PAD) * (level - 1) / 8;
    const fixed = (value: number) => value.toFixed(2);
    const steps = (levels: number[], gaps: ReadonlySet<number> = new Set()) => levels
        .map((level, index) => {
            if (gaps.has(index)) return "";
            const x0 = left + index * slot;
            const x1 = x0 + slot;
            return `${index === 0 || gaps.has(index - 1) ? "M" : "L"}${fixed(x0)} ${fixed(y(level))}L${fixed(x1)} ${fixed(y(level))}`;
        })
        .join("");
    const sleep = asleep.flatMap((share, index) => (share > 0.02 ? [{x: left + index * slot, width: slot + 0.5, opacity: 0.05 + 0.1 * share}] : []));
    const off = sync.off.filter((index) => index >= 0 && index < n).map((index) => ({index, x1: left + index * slot, x2: left + (index + 1) * slot, y: y(sync.levels[index]), cx: left + (index + 0.5) * slot}));
    return {
        ideal: steps(sync.ideal),
        levels: steps(sync.levels, new Set(sync.unrecorded)),
        sleep,
        scale: [1, 3, 5, 7, 9].map((level) => ({level, y: y(level), strong: level === 1 || level === 9})),
        off,
        nowX: width - 0.5,
        left,
        slot
    };
}

// -- Eggs, pregnancy and broods ---------------------------------------------------------------------------------------------------

export type ArkBroodStageWords = Pick<
    MatchWords,
    | "broodPregnant" | "broodPregnantDue" | "broodCarryingEggs" | "broodCarryingEggsLaying" | "broodEggsInNest" | "broodChicksInNest" | "broodHatchingIn" | "broodOnTheirOwnIn"
    | "broodEggsAll" | "broodYoungAll" | "broodEggsLeft" | "broodYoungLeft" | "broodCarried"
    | "broodTakenBy" | "broodDidNotSurvive" | "broodDidNotSettle" | "broodIndependent" | "broodNestFailed" | "broodFailed" | "broodParentLost"
>;

/** The Ark day now, worked on from the read's (an Ark day is 14/365 of a real day), so "laying in about 3 hours" counts down between reads. */
export function arkAroundDayNow(read: {arkDay: number | null; asOf: number}, nowMs: number = Date.now()): number | null {
    return read.arkDay === null ? null : read.arkDay + Math.max(0, nowMs - read.asOf) / ARK_DAY_MS;
}

/** "3 hours", "2 days": how long until an Ark day, in the reader's language; null when either day is not known. */
function spanUntil(day: number | null, arkDay: number | null, locale: string): string | null {
    if (day === null || arkDay === null) return null;
    return arkCareSpan(Math.max(0, day - arkDay) * ARK_DAY_MS, locale);
}

/** Its eggs are still inside the mother until the laying day (LAYING-DELAY): nothing to count yet. */
function unlaid(brood: Pick<ArkAroundBrood, "stage" | "outcome" | "laidArkDay">, arkDay: number | null): boolean {
    return brood.stage === "egg" && brood.outcome === null && brood.laidArkDay !== null && arkDay !== null && brood.laidArkDay > arkDay;
}

/**
 * The stage it is in, as the owner reads it (iOS `ArkFocusBrood.stageHead`): "Pregnant · due in about T", "Carrying eggs · laying in about T",
 * "Eggs in the nest: N" or "Eggs: N", "Chicks in the nest: N" or "Young: N". `timed` adds the time to the next step (the brood row says it on its
 * second line instead, `arkBroodNextStep`). Null once it has ended.
 */
export function arkBroodStageHead(brood: ArkAroundBrood, options: {arkDay: number | null; timed: boolean; words: ArkBroodStageWords; locale: string}): string | null {
    if (brood.outcome !== null) return null;
    const {arkDay, timed, words, locale} = options;
    const n = (value: number) => value.toLocaleString(locale || "en");
    if (brood.stage === "carried") {
        const time = timed ? spanUntil(brood.nextArkDay, arkDay, locale) : null;
        return time ? say(words.broodPregnantDue, {time}) : words.broodPregnant;
    }
    if (unlaid(brood, arkDay)) {
        const time = timed ? spanUntil(brood.laidArkDay, arkDay, locale) : null;
        return time ? say(words.broodCarryingEggsLaying, {time}) : words.broodCarryingEggs;
    }
    if (brood.stage === "egg") return say(brood.care === "nest" ? words.broodEggsInNest : words.broodEggsAll, {count: n(brood.count)});
    if (brood.stage === "young") return say(brood.taxonClass === "Aves" && brood.care === "nest" ? words.broodChicksInNest : words.broodYoungAll, {count: n(brood.count)});
    return null;
}

/** What comes next, said on the second line: hatching, or when they are on their own. */
export function arkBroodNextStep(brood: ArkAroundBrood, options: {arkDay: number | null; words: ArkBroodStageWords; locale: string}): string | null {
    if (brood.outcome !== null || unlaid(brood, options.arkDay) || (brood.stage !== "egg" && brood.stage !== "young")) return null;
    const time = spanUntil(brood.nextArkDay, options.arkDay, options.locale);
    return time ? say(brood.stage === "egg" ? options.words.broodHatchingIn : options.words.broodOnTheirOwnIn, {time}) : null;
}

/**
 * One brood's two lines in the focus panel (iOS `ArkFocusBrood.line`): a live brood says its stage and the time to the next one; an ended one says how
 * many it started with and how many are left ("Eggs: 9 · 7 left", "Young: 4"); then what the record says became of the others (who took them, how
 * many did not survive or settle, a nest that failed), at most three notes, never a cause made up.
 */
export function arkBroodPanelLine(brood: ArkAroundBrood, options: {arkDay: number | null; words: ArkBroodStageWords; locale: string}): ArkBroodCardLine {
    const {arkDay, words, locale} = options;
    const n = (value: number) => value.toLocaleString(locale || "en");
    const independent = brood.outcome === "independent" ? brood.recruited ?? brood.count : null;
    const left = independent ?? brood.count;
    const staged = arkBroodStageHead(brood, {arkDay, timed: true, words, locale});
    let head: string;
    if (staged) head = staged;
    else if (brood.stage === "carried") head = say(words.broodCarried, {count: n(brood.start)});
    else if (brood.stage === "egg") head = left >= brood.start ? say(words.broodEggsAll, {count: n(brood.start)}) : say(words.broodEggsLeft, {start: n(brood.start), left: n(left)});
    else head = left >= brood.stageCount ? say(words.broodYoungAll, {count: n(brood.stageCount)}) : say(words.broodYoungLeft, {start: n(brood.stageCount), left: n(left)});
    const notes: string[] = [];
    const next = arkBroodNextStep(brood, {arkDay, words, locale});
    if (next) notes.push(next);
    if (brood.outcome === "failed" || brood.outcome === "eaten") notes.push((brood.losses[0]?.stage ?? brood.stage) === "egg" ? words.broodNestFailed : words.broodFailed);
    else if (brood.outcome === "parent_lost") notes.push(words.broodParentLost);
    const taken: Array<[string, number]> = [];
    let died = 0;
    let unsettled = 0;
    for (const loss of brood.losses) {
        if (loss.cause === "taken" && loss.hunter) {
            const at = taken.findIndex(([hunter]) => hunter === loss.hunter);
            if (at >= 0) taken[at][1] += loss.count;
            else taken.push([loss.hunter, loss.count]);
        } else if (loss.cause === "did_not_survive") died += loss.count;
        else if (loss.cause === "unsettled") unsettled += loss.count;
    }
    for (const [hunter, count] of taken) notes.push(say(words.broodTakenBy, {hunter, count: n(count)}));
    if (died > 0) notes.push(say(words.broodDidNotSurvive, {count: n(died)}));
    if (unsettled > 0) notes.push(say(words.broodDidNotSettle, {count: n(unsettled)}));
    if (independent !== null && independent > 0) notes.unshift(say(words.broodIndependent, {count: n(independent)}));
    return {head, notes: notes.slice(0, 3)};
}

/** "Eggs in the nest: 4 · Pregnant": its live broods first (eggs, chicks, a pregnancy), without the time to the next step. */
export function arkBroodFamilyParts(broods: ArkAroundBrood[], options: {arkDay: number | null; words: ArkBroodStageWords; locale: string}): string[] {
    return broods.flatMap((brood) => {
        const head = arkBroodStageHead(brood, {arkDay: options.arkDay, timed: false, words: options.words, locale: options.locale});
        return head ? [head] : [];
    });
}

export type ArkFamilyWords = ArkBroodStageWords & Pick<MatchWords, "familyGrand" | "familyLater" | "familyLiving" | "familyNoYoung">;

/**
 * "Its family" (iOS `ArkFocusOriginSection.family`): its live broods first, then the young that are animals already, each its own piece, one line:
 * "Eggs in the nest: 4 · Young: 2 · Grandchildren: 1 · Alive now: 2". Null: no lineage read and no brood, so no row; "No young yet" only when
 * there is truly nothing.
 */
export function arkFamilyLine(
    broods: ArkAroundBrood[],
    lineage: Pick<ArkLineage, "young" | "grandchildren" | "later" | "living"> | null | undefined,
    options: {arkDay: number | null; words: ArkFamilyWords; locale: string}
): string | null {
    const {words, locale} = options;
    const n = (value: number) => value.toLocaleString(locale || "en");
    const parts = arkBroodFamilyParts(broods, options);
    if (lineage) {
        if (lineage.young > 0) parts.push(say(words.broodYoungAll, {count: n(lineage.young)}));
        if (lineage.grandchildren > 0) parts.push(say(words.familyGrand, {count: n(lineage.grandchildren)}));
        if (lineage.later > 0) parts.push(say(words.familyLater, {count: n(lineage.later)}));
        if (lineage.living > 0) parts.push(say(words.familyLiving, {count: n(lineage.living)}));
    }
    if (parts.length === 0) return lineage ? words.familyNoYoung : null;
    return parts.join(" \u00b7 ");
}

// -- The header's owner line --------------------------------------------------------------------------------------------------------

type OwnerWho = {display_name?: string | null; handle?: string | null} | null | undefined;

function ownerName(founder: OwnerWho, label: string | null | undefined, former: string | undefined): string {
    if (founder) return founder.display_name || (founder.handle ? `@${founder.handle}` : "");
    return label ? arkBringerLabel(label, former) : "";
}

/**
 * Whose it is, for the header's "By @ada" (iOS `ArkFocusPanel.ownerLine`): who brought an animal that came aboard, or the one owner of the parents of
 * one born aboard (two owners, or none: no line). Null: not known. Its own card's animal says "Yours" (the caller).
 */
export function arkFocusOwnerWho(life: Pick<ArkLife, "origin" | "founders"> | null | undefined, former?: string): string | null {
    if (!life) return null;
    const origin = life.origin;
    if (origin.kind === "born") {
        const names = Array.from(new Set(origin.born_to.map((label, index) => ownerName(life.founders.born_to[index], label, former)).filter(Boolean)));
        return names.length === 1 ? names[0] : null;
    }
    const who = ownerName(life.founders.brought_by, origin.brought_by, former);
    return who || null;
}

/** The header's owner line: "Yours" for its own card's animal, else "By {who}". */
export function arkFocusOwnerLine(mine: boolean, life: Pick<ArkLife, "origin" | "founders"> | null | undefined, words: Pick<MatchWords, "aroundYours" | "focusBy">, former?: string): string | null {
    if (mine) return words.aroundYours;
    const who = arkFocusOwnerWho(life, former);
    return who ? say(words.focusBy, {who}) : null;
}
