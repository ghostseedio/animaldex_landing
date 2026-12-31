import {animalsWorkPointBody, type AnimalsWorkPoint, type PerspectiveFlow} from "@/data/animal-perspective";
import type {HowItWorksContent} from "@/data/how-it-works";
import {arkWeekSwitches, type ArkWeekSwitches} from "@/lib/ark-week/on";
import type {ArkWeekWords} from "@/lib/ark-week/words";
import type {SeasonWords} from "@/lib/season-words";

/** What How it works, the Help page and their text copies say once the week has taken the place of the Ark of 2026: no young, no battles, one thing a day. */

export function howWithWeek(content: HowItWorksContent, words: ArkWeekWords): HowItWorksContent {
    const [trial, trials, ark] = content.details, [photograph, learn] = content.steps;
    return {
        ...content,
        steps: [photograph, learn, {title: words.stepTitle, body: words.stepBody, pictureAlt: words.stepAlt}],
        // (The third paragraph told how an animal came aboard; step 3 does that now.)
        details: [{...trial, paragraphs: trial.paragraphs.slice(0, 2)}, trials, {...ark, title: words.tellTitle, paragraphs: [words.tellBody]}],
        arkModes: [],
        loopDescription: words.loopDescription,
        ctaBody: words.ctaBody
    };
}

export const pointsWithWeek = (points: AnimalsWorkPoint[], words: ArkWeekWords): AnimalsWorkPoint[] =>
    points.map((point) => (point.id === "ark" ? {...point, text: words.pointArk} : point));

export const flowWithWeek = (flow: PerspectiveFlow, words: ArkWeekWords): PerspectiveFlow =>
    ({...flow, branch: {...flow.branch, body: animalsWorkPointBody({id: "ark", title: flow.branch.title, text: words.pointArk})}});

/**
 * The official rules, in the order of the apps, as they are since the week is played live with one heart to begin with: `ruleHow` and `ruleTell`
 * stand in the place of how the last two friends ended (their people chose then; now the water decides, and one is left). Hearts for Credits are
 * named only while they are sold to everybody, the prizes only while everybody gets them: without, the crown is the prize.
 */
export const weekRules = (words: ArkWeekWords, season: SeasonWords, {sale, prizes}: ArkWeekSwitches = arkWeekSwitches()): string[] => [
    season.ruleWeekly, season.ruleWho, words.ruleFree, words.ruleHow, words.ruleHearts, ...(sale ? [words.ruleSale] : []), words.ruleTell,
    prizes ? words.rulePrizes : season.rulePrize, season.ruleHall
];

/** What an animal can be told, with the app's sign for each. */
export const weekTells = (words: ArkWeekWords) => [
    {sign: "hide", say: words.tellHide}, {sign: "hunger", say: words.tellEat}, {sign: "water", say: words.tellDrink}, {sign: "away", say: words.tellRun}, {sign: "friends", say: words.tellFriend}
] as const;
