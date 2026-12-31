/**
 * The words of the public pages around "Last one standing": home, How it works and the Ark. English here, both languages in
 * `src/data/locales` (`arkWeek`). What the apps say too comes from `season-words.ts`. `{n}` is a number that is already written in the
 * reader's language.
 */
export const ARK_WEEK_WORDS_EN = {
    // Home.
    watchLive: "Last one standing · watch it live",
    leftWatchLive: "{n} left · watch it live",
    cardLine: "On the island, with one heart",
    homeIntro: "Every Monday, every animal people photographed starts on the island. The water falls all week. On Sunday, one is left.",
    example: "An example week",
    appTitle: "Photograph your first animal",
    yours: "Your animals in the week",
    articleNote: "Since this article was written the Ark has changed: every Monday all animals start on one island with one heart, and on Sunday one is left standing.",

    // A week in eight sentences, Monday to the crown.
    day1: "Everyone starts with one heart.",
    day2: "They look for food, hide and make friends.",
    day3: "You can tell yours one thing a day.",
    day4: "Whoever is caught loses a heart. With none left, it is out.",
    day5: "The water falls. Everyone comes closer.",
    day6: "Whoever is out rests in the town until Monday.",
    day7: "The last ten stand at one pool.",
    day8: "One is left standing.",

    // The Ark.
    metaTitle: "AnimalDex Ark: every animal you photograph, one left standing",
    metaDescription: "A live animal simulation: every Monday, all the animals people photographed start on one island. On Sunday, one is left standing. Watch it live, free.",
    line: "Every animal people photograph is in. One is left standing.",
    lineEmpty: "Every animal people photograph is in. A new week starts every Monday.",
    starts: "Starts",
    lastTen: "The last ten",
    next: "Next season",
    caught: "Caught",
    inTown: "{n} in the town",
    pictureAlt: "The Ark from above: the wild island, with a dot for every animal still in, and the town where the others wait",
    poolAlt: "The last pool on the island",
    todayIntro: "What happened on the island, newest first.",
    momentAway: "{a} got away from {b}.",
    momentUpset: "{a} stood up to {b}.",
    momentSaved: "{b} helped {a}.",
    momentFriends: "{a} and {b} stay together now.",
    momentYoung: "{a} had young on the island.",
    titles: "Titles",
    titlesIntro: "Beside the crown there are three more.",
    goes: "How it goes",
    everyAnimal: "Every animal you photograph is in.",
    dayByDay: "The week, day by day",
    hallIntro: "Every winner stands here for good.",
    hallWaits: "This week's winner",
    hallEmpty: "The first winner will stand here.",

    // The Ark in words.
    aboutTitle: "A shared animal world, simulated from field guides",
    aboutBody: "The Ark is one animal world that everyone shares and sees the same way: a wild island, and a town. What each animal eats, where it lives and how fast it moves come from its field guide.",
    aboutNow: "This week, {animals} of {species} started.",
    arriveTitle: "How an animal comes aboard",
    arriveBody: "Photograph a real animal with AnimalDex. It waits in the town, and on Monday it starts on the island with one heart, together with everyone else's. Taking part is free, and every animal you have is in every week.",
    livesTitle: "How the animals live there",
    livesBody: "Every animal finds its own food and water, hides, runs away and makes friends. A predator eats the animals its field guide names as food, and similar ones when it is hungry.",
    lastsTitle: "What makes one last longer",
    lastsBody: "Its kind, its level, its hearts, what its person tells it, and luck. Its level comes from its lesson: every Trial you do together helps it last. Stars don't count.",
    lastsNote: "Our computer plays the week live, one step at a time. Nobody knows the winner before the end, and we don't either.",
    outTitle: "What happens to one that is out",
    outBody: "It rests in the town, safe, until the next Monday. You can still talk to it, and it keeps its level and everything it learned.",
    linksTitle: "How this world works",
    linksIntro: "The Ark runs on rules built from each animal's field guide. These pages explain them in plain words.",
    linkWeek: "A week on the Ark",
    linkWeekNote: "From Monday to the crown, what counts, and what you can tell your animal.",
    linkResearch: "A living research world",
    linkResearchNote: "Why AnimalDex is a shared world to watch and learn from.",

    // How it works.
    stepTitle: "Watch it live on the Ark",
    stepBody: "Every Monday it starts on the island with everyone else's animals, each with one heart. Tell it one thing a day, and its lesson helps it last. On Sunday, one is left standing.",
    stepAlt: "The Ark's wild island from above, with a white dot for every animal that is still in",
    weekTitle: "A week on the Ark",
    weekIntro: "It is called Last one standing. It is free, and it begins anew every Monday.",
    counts: "What counts",
    itsLevel: "Its level",
    youTell: "What you tell it",
    luck: "Luck",
    tellTitle: "Tell it one thing a day",
    tellBody: "Write it in the chat, in your own words. The animal may refuse, and a refusal doesn't count.",
    tellHide: "Go and hide",
    tellEat: "Find food",
    tellDrink: "Go and drink",
    tellRun: "Run away",
    tellFriend: "Stay with a friend",
    ctaBody: "Anyone can talk to an animal on the web, with no account. Your Trial, and what you tell your animal on the Ark, need one you've photographed with the app.",
    loopDescription: "Photograph an animal, bring it something real, hear its side, do one Trial. On the Ark, tell it one thing a day and see how long it lasts.",
    pointArk: "On the Ark: tell your animal one thing a day, and watch how long it lasts.",

    // The official rules, as they are since the week is played live.
    ruleHow: "The animal's kind, its level, its hearts, what its person tells it, and luck decide. Our computer plays the season live: nobody knows the winner before the end.",
    ruleTell: "Each person can give one instruction a day. The animal may refuse. A refusal doesn't count.",
    rulePrizes: "Every animal gets XP for each day it lasts, the first three more, and the last one the crown. Where this is allowed, the three best people also get 30, 20 and 10 Credits; only each person's best animal counts. Credits have no money value and can't be paid out.",
    ruleSale: "From the age of 18, people can add hearts in the app for Credits: up to five a week for one animal. They count for that week only. Whoever adds a heart plays that week for the crown and XP, not for Credits.",
    ruleHearts: "Every animal starts with one heart, and its first young bring it one more.",
    ruleFree: "Taking part is free. Stars don't count."
};

export type ArkWeekWords = typeof ARK_WEEK_WORDS_EN;

/** The words of a language, each one that is missing in English. */
export function arkWeekWordsOf(raw: unknown): ArkWeekWords {
    const words = {...ARK_WEEK_WORDS_EN};
    if (raw && typeof raw === "object") {
        for (const key of Object.keys(words) as Array<keyof ArkWeekWords>) {
            const value = (raw as Record<string, unknown>)[key];
            if (typeof value === "string" && value.trim()) words[key] = value;
        }
    }
    return words;
}
