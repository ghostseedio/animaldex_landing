/**
 * The words of "Last one standing" (`lib/season.ts`). English here, both languages in `src/data/locales` (`appSeason`, kept in step by
 * site-locales.test.ts); the Indonesian ones are the apps' own. `{n}` is a number that is already written in the reader's language.
 *
 * They reach a screen only together with an answer of the server (`data/season.ts`): with none there is not even the name. So nothing that
 * runs in the browser may import them, only their type (season.test.ts looks).
 */
export const SEASON_WORDS_EN = {
    title: "Last one standing",
    back: "Back",
    close: "Close",
    share: "Share",
    howItWorks: "How it works",
    loadFailed: "Couldn't load this",
    tryAgain: "Try again",

    // The page.
    animals: "{n} animals",
    left: "{n} left",
    of: "of {n}",
    placeOf: "{place} of {n}",
    entry: "No. {n}",
    level: "Level {n}",
    until: "Until {time}",
    startingSoon: "Starting soon",
    today: "Today",
    yourAnimal: "Your animal",
    yourAnimals: "Your animals",
    hallOfFame: "Hall of Fame",
    leaderboard: "Leaderboard",
    season: "Season {n}",
    you: "You",
    nextSeason: "Next season",
    inTheNextSeason: "In the next season",
    getItReady: "Get it ready",
    catchFirst: "Catch your first animal",
    fromTheStart: "From the start",
    stop: "Stop",
    watch: "Watch",
    watchTheFinal: "Watch the final",
    watchTheRest: "Watch the rest",
    talk: "Talk",
    stillIn: "Still in",
    itFed: "It fed",
    longer: "It should last longer.",

    // What counts. (The last two are read aloud beside the tick and the no-entry sign.)
    itsKind: "Its kind",
    itsLesson: "Its lesson",
    itsStars: "Its stars",
    credits: "Credits",
    counts: "Counts",
    doesNotCount: "Does not count",
    hearts: "Hearts",
    countOf: "{n} of {total}",

    // What happened, in three words at most.
    lostHeart: "Lost a heart",
    gotHeart: "Got a heart",
    heartFromYou: "A heart from you",
    out: "Out",
    gotAway: "Got away",
    whatAWin: "What a win",
    savedFriend: "Saved a friend",
    savedByFriend: "Saved by a friend",
    newFriends: "New friends",
    hadYoung: "Had young",
    hunger: "Hunger",
    thirst: "Thirst",
    accident: "Accident",
    lastCat: "Last cat",
    lastBird: "Last bird",
    lastSwimmer: "Last swimmer",
    lastOfItsKind: "Last of its kind",

    // The last two are friends.
    twoFriends: "Two friends. One drink left.",
    shareIt: "Share it",
    whoLastsLonger: "Who lasts longer?",
    takeItAll: "Take it all",
    theyFightForIt: "They fight for it",

    // How it works.
    everyAnimal: "Every animal from grade 3 up is in.",
    threeHearts: "Each starts with one heart.",
    lessonHelps: "Its lesson helps it last.",
    oneIsLeft: "One is left standing.",
    notifications: "Notifications",
    officialRules: "Official rules",
    ruleWeekly: "AnimalDex runs one season a week.",
    ruleWho: "Everyone from 13 up is in, with every animal of grade 3 and up that was caught before the start. Whoever has none is in with their best one.",
    ruleFree: "Taking part is free. Stars don't count.",
    ruleHow: "The animal's kind, its level, its hearts, what its person tells it, and luck decide. Our computer plays the season live: nobody knows the winner before the end.",
    ruleHearts: "Every animal starts with one heart, and its first young bring it one more.",
    ruleSale: "From the age of 18, people can add hearts for Credits: up to five a week for one animal. They count for that week only.",
    ruleTell: "Each person can give one instruction a day. The animal may refuse. A refusal doesn't count.",
    rulePrize: "The prize is a crown in the app. It has no money value.",
    rulePrizeCredits: "The last three win {1}, {2} and {3} Credits. Only each person's best animal counts. Credits have no money value and can't be paid out.",
    ruleXp: "Every animal gets {1} XP for each day it lasts. The first three get {2}, {3} and {4} XP on top.",
    ruleHall: "The winner stands in the Hall of Fame. Its person is named there only from the age of 18.",

    // Hearts to buy, and what there is to win.
    getHeart: "Get a heart",
    heartWeek: "For this week only. Its first young bring one too.",
    crownOnly: "With a bought heart you play for the crown and XP this week, not for Credits.",
    notNow: "Not right now. Try again in a few minutes.",
    heartsFull: "All hearts full",
    heartsEnough: "No more hearts this week",
    heartsFinal: "In the final, hearts no longer help",
    moreCredits: "You need more Credits for this.",
    getCredits: "Get Credits",
    lastThree: "The last three",
    everyoneElse: "Everyone else: +{n} XP a day",
    prizesLine: "The last three win Credits. Every day brings XP.",
    creditsCount: "{n} Credits",
    xpGain: "+{n} XP"
};

export type SeasonWords = typeof SEASON_WORDS_EN;

/** The words of a language, each one that is missing in English. */
export function seasonWordsOf(raw: unknown): SeasonWords {
    const words = {...SEASON_WORDS_EN};
    if (raw && typeof raw === "object") {
        for (const key of Object.keys(words) as Array<keyof SeasonWords>) {
            const value = (raw as Record<string, unknown>)[key];
            if (typeof value === "string" && value.trim()) words[key] = value;
        }
    }
    return words;
}
