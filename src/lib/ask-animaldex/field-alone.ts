/** What can stand where the message field stands, above it, under it or in its place. */
export type AskBarParts = {
    /** The chat of the Talk tab: only there the field floats over the thread. */
    talkTab: boolean;
    /** A panel (what it remembers, the bond, the Credits) is open in the thread's place. */
    panel: boolean;
    /** The animal is gone, waits in a zoo or sleeps: its own bar or line. */
    gone: boolean;
    zoo: boolean;
    asleep: boolean;
    /** The day's messages are spent. */
    spent: boolean;
    /** Under 13, or the age and the AI are not answered yet: a line or a block. */
    ageCheck: boolean;
    /** The strip of a report or of a debate that is edited, dictation, and a line about the microphone. */
    strip: boolean;
    dictating: boolean;
    note: boolean;
    /** Ideas above the field. */
    ideas: boolean;
    /** The line under the field: what a message costs, or which model answers. */
    underLine: boolean;
};

/**
 * Only the field, and nothing beside it: it then floats over the thread with no background and no line behind it (the owner,
 * 2026-12-26). With any other words there the background stays, or words would lie on words.
 */
export function askFieldAlone({talkTab, ...others}: AskBarParts): boolean {
    return talkTab && !Object.values(others).some(Boolean);
}
