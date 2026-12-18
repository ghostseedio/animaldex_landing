/**
 * The words the web chat, card and profile took from iOS in the web-match pass (2026-12-19): word for word with the iOS strings
 * of the same English, in every app language (`companions.ark.match` in the locale files; the other 43 languages in
 * `src/data/locales/ark/<language>.json`). English here is the source and the fallback, key by key.
 */
export const MATCH_WORDS_EN = {
    /** The "i" beside the lesson's name at the top of a chat: "About Burrow Strategy". */
    aboutLesson: "About {name}",
    /** The Ark pill's sheet, first section: where the animal is and how it is. */
    rightNow: "Right now",
    /** New conversation, and the earlier conversations the animal's ⋯ menu brings back. */
    newConversationBody: "This starts a fresh conversation. You can pick this one up again under Past conversations.",
    pastConversations: "Past conversations",
    pastNone: "No earlier conversations yet. When you start a new conversation, the old one waits here.",
    pastLoadFailed: "Couldn't load your past conversations. Check your connection and try again.",
    pastOpenFailed: "Couldn't open that conversation.",
    pastDeleteTitle: "Delete this conversation?",
    pastDeleteBody: "This conversation will be gone for good.",
    delete: "Delete",
    cancel: "Cancel",
    done: "Done",
    tryAgain: "Try again",
    somethingWrong: "Something went wrong. Try again.",
    /** A Discover post's poster: "142 indexed" after the username. */
    indexed: "{count} indexed"
};

export type MatchWords = typeof MATCH_WORDS_EN;
