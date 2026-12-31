/** "Last one standing" in plain text, for the copies of the Ark, How it works and the guide for programs. Server only. */
import {exampleDays} from "@/components/ark-week/example";
import {weekRules, weekTells} from "@/lib/ark-week/how";
import {arkWeekIsOn} from "@/lib/ark-week/on";
import {ARK_PAGE_WORDS_EN} from "@/lib/ark-week/page-words";
import {arkRules, TELL_DOES} from "@/lib/ark-week/rules";
import {ARK_WEEK_WORDS_EN, type ArkWeekWords} from "@/lib/ark-week/words";
import {facts, list, plain, section, sentence, type Piece} from "@/lib/machine-copies/markdown";
import {SEASON_WORDS_EN} from "@/lib/season-words";

/** The week's words once it is there for everybody, or null: then the copies tell what the pages tell today. */
export const weekInCopies = (): ArkWeekWords | null => (arkWeekIsOn() ? ARK_WEEK_WORDS_EN : null);

/** "Its kind, its level, luck": in one sentence only the first begins with a capital. */
const inOne = (...words: string[]): string => plain(words.map((word, index) => (index ? word[0].toLowerCase() + word.slice(1) : word)).join(", "));

/** Its days, its hours and what counts. The hours are the same for everybody, so they stand in UTC. */
export function weekCopy(week: ArkWeekWords): Piece {
    const days = exampleDays(week, SEASON_WORDS_EN.left, "en");
    const [last, one] = days.slice(-2);
    return section(week.weekTitle,
        plain(week.weekIntro),
        facts([...days.slice(0, -2).map(({day, line}) => [day, plain(line)] as const), [last.day, plain(`${last.line} ${one.line}`)]]),
        "It starts on Monday at 12:00 UTC. The last ten stand at the pool from Sunday, 12:00 UTC, and one is left about three hours later.",
        facts([
            [SEASON_WORDS_EN.counts, inOne(SEASON_WORDS_EN.itsKind, week.itsLevel, week.youTell, week.luck)],
            [SEASON_WORDS_EN.doesNotCount, `${plain(SEASON_WORDS_EN.itsStars)}, ${plain(SEASON_WORDS_EN.credits)}`]
        ]));
}

export const tellsCopy = (week: ArkWeekWords): Piece => list(weekTells(week).map(({say}) => plain(say)));

/** /ark/how-it-works: its ten scenes, a line each, then every rule in full. */
export function arkRulesInCopy(week: ArkWeekWords): {title: string; about: string; lead: string; parts: Piece[]} {
    const {how} = ARK_PAGE_WORDS_EN;
    const scenes = (["start", "hearts", "food", "water", "day", "friends", "young", "tell", "last", "fair"] as const).map((id) => [plain(how[id]), sentence(how[`${id}Line`])] as const);
    return {
        title: how.metaTitle, about: how.metaDescription, lead: how.lead,
        parts: [
            section("In short", facts(scenes)),
            ...arkRules(how).map(({id, title, p1, p2}) => section(title,
                plain(p1), id === "tell" && facts(weekTells(week).map(({sign, say}) => [plain(say), sentence(how[TELL_DOES[sign]])])), plain(p2)))
        ]
    };
}

export const outCopy = (week: ArkWeekWords): Piece => section(week.outTitle, plain(week.outBody));
export const rulesCopy = (week: ArkWeekWords): Piece => section(SEASON_WORDS_EN.officialRules, list(weekRules(week, SEASON_WORDS_EN).map(plain)));
