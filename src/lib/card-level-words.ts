/**
 * Card levels' web words (`companions.ark.levels` in the 45 bundles; English here, key by key under any language's
 * missing words; a test keeps these equal to en.json). Counts and XP are filled with fillPluralWords(template, values,
 * locale): `{name}`, `{xp}` placeholders and ICU plurals (`doneCount`) resolve for the reader's language.
 * The iOS keys they mirror are in CLIENT-SPEC.md of lane C34-LEVELS.
 */

import type {LevelWords} from "@/lib/card-level";

export type ArkLevelsWords = LevelWords & {
    /** The chip: "Lv 12" (iOS `Lv %lld`), its screen-reader label "Level 12" and hint. */
    lv: string;
    level: string;
    levelHint: string;
    /** The sheet: "How Luna levels up" / "How animals level up", "18 XP to level 13", the footer. */
    title: string;
    titleGeneral: string;
    toNext: string;
    done: string;
    next: string;
    footer: string;
    /** The toast after a lesson: "+5 XP" then "Read its lesson" / "Watched its lesson video". */
    toastXp: string;
    watchedToast: string;
    /** The card's one primary button (CLIENT-SPEC 4). */
    learnLesson: string;
    /** "Check what you learned": the lesson's quiz, the card's second step (the owner, 2026-12-18, as iOS). */
    checkLesson: string;
    tryTrial: string;
    talk: string;
    /** The one word "Talk" the button falls back to when "Talk to it" does not fit its half of the bar on one line. */
    talkShort: string;
    /** The done state under "Talk to it": "Lesson learned · 40 XP to level 6" / "Trial done · ..." / "Max level". */
    lessonLearned: string;
    trialDone: string;
    maxLevel: string;
    /** The lesson check's sheet: nothing to take, or why. */
    checkNotReady: string;
    checkLoadFailed: string;
    checkCapture: string;
};

export const ARK_LEVELS_WORDS_EN: ArkLevelsWords = {
    lv: "Lv {level}",
    level: "Level {level}",
    levelHint: "Shows how it levels up",
    title: "How {name} levels up",
    titleGeneral: "How animals level up",
    toNext: "{xp} XP to level {next}",
    rowRead: "Read its lesson",
    rowVideo: "Watch its lesson video",
    rowTraining: "Check what you learned",
    rowTrial: "Do its Trial",
    rowPower: "Make its lesson yours",
    rowArk: "Its life in the Ark",
    rowCatch: "Catch it again",
    xpOnce: "+{xp} XP · once",
    xp: "+{xp} XP",
    trialDetail: "Up to +{xp} XP a day · +{proof} with a photo",
    doneCount: "{n, plural, one {# done} other {# done}}",
    countsTomorrow: "Counts again tomorrow",
    arkWild: "+{day} XP a day · up to {cap} when it eats, raises young or escapes",
    arkZoo: "+{day} XP a day in the zoo · up to {cap} in the wild",
    today: "+{xp} today",
    xpDaily: "+{xp} XP · once a day",
    done: "Done",
    next: "Next",
    footer: "Learning its lesson is how it grows.",
    toastXp: "+{xp} XP",
    watchedToast: "Watched its lesson video",
    learnLesson: "Learn its lesson",
    checkLesson: "Check what you learned",
    tryTrial: "Do the Trial",
    talk: "Talk to it",
    talkShort: "Talk",
    lessonLearned: "Lesson learned",
    trialDone: "Trial done",
    maxLevel: "Max level",
    checkNotReady: "This lesson check isn't ready yet.",
    checkLoadFailed: "The lesson check couldn't load. Try again in a moment.",
    checkCapture: "Capture this animal to take its lesson check."
};

export function levelsWordsOf(raw: unknown): ArkLevelsWords {
    const out = {...ARK_LEVELS_WORDS_EN};
    if (raw && typeof raw === "object") {
        for (const key of Object.keys(out) as Array<keyof ArkLevelsWords>) {
            const value = (raw as Record<string, unknown>)[key];
            if (typeof value === "string" && value.trim()) out[key] = value;
        }
    }
    return out;
}
