/**
 * ANIMAL-POST (owner idea 2026-12-19; contract `animal-post/CONTRACT.md`): the words of the notes friends' animals carry between their
 * people. English here; the same keys sit under `companions.ark.post` in `en.json`, `id.json` and the 43 `ark/*.json` overlays (a locale
 * that lacks one reads the English, key by key: `companionWords`). Short, warm, a young reader's level.
 *
 * What the server refuses with (`refusal`, one kind sentence in the sender's language from their animal) is shown as it comes; the
 * `unsafe` / `personal` / `care` / `busy` / `failed` lines below are for when it sends none.
 */

export const ARK_POST_WORDS_EN = {
    /** "{owner}'s {kind}" when the friend's person shares their name ("Lenny's Great Egret"). */
    friendOf: "{owner}'s {kind}",
    /** …and "a {kind} friend" when they do not. */
    friendKind: "a {kind} friend",
    /** Under a carried message: answer through your own animal. */
    replyThrough: "Reply through {name}",
    /** …or write to their person yourself, in Direct messages (only when both allowed it). */
    replyYourself: "Reply yourself",
    directTheirsOff: "Their person has not allowed direct messages.",
    report: "Report",
    /** What your animal does with the note you write: it says it in its own words. */
    willSay: "{name} will say it in its own words.",
    notePlaceholder: "Write a short note",
    send: "Send",
    sending: "Sending…",
    cancel: "Cancel",
    close: "Close",
    /** After a note is on its way. */
    sent: "{name} is carrying your note.",
    /** The first time someone replies yourself: the question and its two answers. */
    directTitle: "Let friends' people message you directly?",
    directBody: "They can only if they allowed it too.",
    directAllow: "Allow",
    directNotNow: "Not now",
    reportTitle: "Report this message?",
    reportBlock: "Also block this person",
    /** The chat's menu row, and the sheet it opens. */
    menuSend: "Send a message through {name}",
    pickFriend: "Who is it for?",
    waiting: "Not read yet",
    waitingNote: "They have not read your last note yet.",
    noFriends: "No friends to write to yet. Friends you make on the Ark will show up here.",
    leftToday: "{n} left today",
    /** The three switches (the sheet's first step, and the chat's Settings). */
    enableTitle: "Animals can carry messages for me",
    enableDetail: "Friends' animals can bring you notes, and yours can carry your notes.",
    directSettingTitle: "Let friends' people message me directly",
    directSettingDetail: "Only when they allowed it too.",
    interestsTitle: "Animals may mention a topic we both like",
    interestsDetail: "An animal may bring up something you both enjoy.",
    /** Why a note did not go (the server's `code`); `{setting}` is the first switch's own title. */
    notEnabled: "First turn on “{setting}”.",
    notAboard: "{name} has to be on the Ark to carry a note.",
    friendUnavailable: "That friend cannot get notes right now.",
    empty: "Write a few words first.",
    tooLong: "That is too long. Make it shorter.",
    dailyLimit: "That is all the notes for today. Come back tomorrow.",
    refused: "{name} cannot carry that. Try kind words.",
    personal: "Keep names, ages, schools, places and contact details out of it.",
    care: "Your animal is here to listen. If you feel unsafe, talk to someone you trust.",
    busy: "Too many notes right now. Try again later.",
    failed: "That did not go through. Try again."
};

export type ArkPostWords = typeof ARK_POST_WORDS_EN;
