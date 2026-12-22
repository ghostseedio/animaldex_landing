/**
 * WEB-ARK-VOICE (owner 2026-12-21: "if animals are sleeping, they shouldn't allow talking"): the line that stands in place of Talk,
 * the chat bar's input and voice mode while the animal sleeps: "Asleep · Wakes about 06:30", from the Ark's own status (the
 * panel's "Asleep" activity and its wake time, the schedule's `goal`), in the 45 languages' existing words (`ark.activity.sleeping`,
 * `ark.card.wakes`). The server blocks a chat or voice turn to a sleeping animal too (VOICE-LIVE); this is what the reader sees.
 * Pure: the page's speech host reads the scene and says it, the tests read it.
 */

export type ArkAsleepWords = {
    /** "Asleep" (`ark.activity.sleeping`). */
    asleep: string;
    /** "Wakes about {time}" (`ark.card.wakes`). */
    wakes: string;
};

type StatusLike = {activity: string | null; goal?: {kind: string; at?: number} | null} | null | undefined;

/** The island's clock as a time ("06:30"), by the reader's locale (`arkIslandTime`). */
export type ArkIslandTime = (epochSeconds: number, locale: string) => string;

/** null while it is awake (or the scene does not know yet: Talk is never refused on a guess). */
export function arkAsleepLine(status: StatusLike, words: ArkAsleepWords | null | undefined, locale: string, time: ArkIslandTime): string | null {
    if (!status || status.activity !== "sleeping" || !words?.asleep) return null;
    const goal = status.goal;
    if (goal && goal.kind === "wakes" && typeof goal.at === "number" && Number.isFinite(goal.at) && words.wakes) {
        return `${words.asleep} · ${words.wakes.replace("{time}", time(goal.at, locale))}`;
    }
    return words.asleep;
}
