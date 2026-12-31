import type {ArkGroup} from "@/lib/ark-rankings";
import type {SeasonTitle, SeasonWhat} from "@/lib/season";

/**
 * "Last one standing" for everybody: the one public answer behind the home page, the Ark's page and `/api/ark/week`. Kinds, places and
 * numbers only: never whose animal it is, never its photo, its name or its number, never which dot is which animal. Times are milliseconds.
 */

/** before: all of them wait in the town. final: the last ten. over: one is left. */
export type ArkWeekState = "before" | "running" | "final" | "over";
export const ARK_WEEK_STATES: readonly ArkWeekState[] = ["before", "running", "final", "over"];

/** A kind: its name, its drawing, and its page on this site, where it has one. */
export type ArkWeekKind = {kind: string; slug: string; src: string; href: string | null};
/** Only what is good to see: a getaway, a win against a stronger one, help, friends, young, a title. */
export type ArkWeekMoment = {at: number; what: Extract<SeasonWhat, "away" | "upset" | "saved" | "friends" | "young" | "title">; a: ArkWeekKind; b: ArkWeekKind | null; title: SeasonTitle | null};
export type ArkWeekTitle = {title: Exclude<SeasonTitle, "kind">; left: number; holder: ArkWeekKind | null};
/** One of the last ten. `place` only once it is out, and 1 for the last one standing. */
export type ArkWeekFinalist = ArkWeekKind & {place: number | null};
export type ArkWeekWinner = ArkWeekKind & {away: number; caught: number; friends: number};
export type ArkWeekChampion = ArkWeekKind & {season: number; endsAt: number; entered: number};

export type ArkWeek = {
    now: number;
    state: ArkWeekState;
    season: number;
    startsAt: number;
    finalAt: number;
    endsAt: number;
    nextAt: number;
    entered: number;
    left: number;
    /** How many different kinds started. */
    kinds: number;
    /** How far the water has fallen: 0 all of it is there, 1 only the last pool. */
    dry: number;
    /** Where everybody still in is, on the island's picture: three bytes each (`readDots`), in no order. */
    dots: string | null;
    moments: ArkWeekMoment[];
    titles: ArkWeekTitle[];
    ten: ArkWeekFinalist[];
    winner: ArkWeekWinner | null;
    /** The newest first. */
    hall: ArkWeekChampion[];
};

// All weeks so far, kind by kind ----------------------------------------------------------------------------------------------------

export type ArkHeartCause = "caught" | "clash" | "hunger" | "thirst" | "accident";
export const ARK_HEART_CAUSES: readonly ArkHeartCause[] = ["caught", "clash", "hunger", "thirst", "accident"];

/** `days`: how long one of them stays in, on average. `ten`, `crowns`: how often one was among the last ten, and the last. */
export type ArkKindResult = ArkWeekKind & {group: ArkGroup; animals: number; days: number; ten: number; crowns: number};

export type ArkWeekResults = {
    weeks: number;
    /** When the last of these weeks ended. */
    endsAt: number;
    /** How many animals started, all weeks together. */
    entered: number;
    /** The kinds that stayed longest first; each with at least five animals. */
    kinds: ArkKindResult[];
    /** How many hearts each cause took. */
    hearts: Record<ArkHeartCause, number>;
};

