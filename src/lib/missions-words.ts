/**
 * The Missions screen's web words (C34-MISSIONS; `companions.ark.missions` in the 45 bundles; English here, key by key under
 * any language's missing words; a test keeps these equal to en.json). Placeholders are `{braces}`, filled with
 * fillPluralWords(template, values, locale). The screen's title, "Done", "+{xp} XP" and "Try again" are the app's existing
 * words (`appShell.missions`, `levels.done`, `levels.xp`, `appShell.tryAgain`); the mission titles and details come
 * translated from the server, so no mission word is written here.
 */

export type ArkMissionsWords = {
    /** The one card on top, and its button. */
    yourNext: string;
    go: string;
    /** The sections: "Today" with "Resets in 5 h 12 min", "This week" with its credits caption, the folded "Milestones". */
    today: string;
    thisWeek: string;
    milestones: string;
    resetsIn: string;
    ofCount: string;
    creditsEach: string;
    /** The reward line's second part and the toast's. */
    credits: string;
    /** Nothing open: the next card says so. */
    allDone: string;
    allDoneLine: string;
    footer: string;
    /** The toast's words when the server sends no title. */
    complete: string;
    loadFailed: string;
};

export const ARK_MISSIONS_WORDS_EN: ArkMissionsWords = {
    yourNext: "Your next mission",
    go: "Go",
    today: "Today",
    thisWeek: "This week",
    milestones: "Milestones",
    resetsIn: "Resets in {time}",
    ofCount: "{n} of {total}",
    creditsEach: "+{each} Credits each · up to {max} a week",
    credits: "+{n} Credits",
    allDone: "All done for today",
    allDoneLine: "New missions tomorrow. Your animals keep their XP.",
    footer: "XP goes to the animal you did it with.",
    complete: "Mission complete",
    loadFailed: "Missions couldn't load."
};

export function missionsWordsOf(raw: unknown): ArkMissionsWords {
    const out = {...ARK_MISSIONS_WORDS_EN};
    if (raw && typeof raw === "object") {
        for (const key of Object.keys(out) as Array<keyof ArkMissionsWords>) {
            const value = (raw as Record<string, unknown>)[key];
            if (typeof value === "string" && value.trim()) out[key] = value;
        }
    }
    return out;
}
