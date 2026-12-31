import type {ArkWeekWords} from "@/lib/ark-week/words";
import type {SeasonWords} from "@/lib/season-words";

/** The words of the Ark's page that change while somebody watches. Only these travel with it; the rest stands in the page as it is delivered. */
const WEEK = [
    "line", "lineEmpty", "day7", "day8", "starts", "lastTen", "next", "caught", "inTown", "pictureAlt", "poolAlt", "todayIntro", "momentAway", "momentUpset", "momentSaved",
    "momentFriends", "momentYoung", "titles", "titlesIntro", "hallIntro", "hallWaits", "hallEmpty"
] as const satisfies ReadonlyArray<keyof ArkWeekWords>;
const SEASON = [
    "title", "left", "animals", "gotAway", "newFriends", "today", "stillIn", "hallOfFame", "season", "lastCat", "lastBird", "lastSwimmer", "lastOfItsKind"
] as const satisfies ReadonlyArray<keyof SeasonWords>;

export type WeekSaid = Pick<ArkWeekWords, typeof WEEK[number]> & {season: Pick<SeasonWords, typeof SEASON[number]>};

const picked = <T extends object, K extends keyof T>(from: T, keys: readonly K[]) => Object.fromEntries(keys.map((key) => [key, from[key]])) as Pick<T, K>;
export const weekSaid = (words: ArkWeekWords, season: SeasonWords): WeekSaid => ({...picked(words, WEEK), season: picked(season, SEASON)});
