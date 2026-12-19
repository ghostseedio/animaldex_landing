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
    directTheirsOff: "Their human hasn't turned on direct messages, so reply through your animal for now.",
    report: "Report",
    /** What your animal does with the note you write: it says it in its own words. */
    willSay: "{name} retells it in its own words. Names, places and contacts stay out.",
    notePlaceholder: "Write a short note",
    send: "Send",
    sending: "Sending…",
    cancel: "Cancel",
    close: "Close",
    /** After a note is on its way. */
    sent: "On its way! {name} flew off with your message.",
    /** The first time someone replies yourself: the question and its two answers. */
    directTitle: "Let friends' humans message you directly?",
    directBody: "You can write to this animal's human yourself in Messages. They can only write to you if they allowed it too.",
    directAllow: "Allow",
    directNotNow: "Not now",
    reportTitle: "Report this message?",
    reportBlock: "Report and block",
    /** The chat's menu row, and the sheet it opens. */
    menuSend: "Send a message through {name}",
    pickFriend: "Who is it for?",
    waiting: "Waiting for them to read your last one",
    waitingNote: "Your last message hasn't been read yet.",
    noFriends: "None of {name}'s friends can get messages yet.",
    leftToday: "{n} left today",
    /** The three switches (the sheet's first step, and the chat's Settings). */
    enableTitle: "Animals can carry messages for me",
    enableDetail: "Your animals' friends on the Ark bring notes from their humans, in the animals' own words.",
    directSettingTitle: "Let friends' humans message me directly",
    directSettingDetail: "Only when they allowed it too. You can report or block anyone.",
    interestsTitle: "Animals may mention a topic we both like",
    interestsDetail: "Only a topic you both often talk about, never what you're working through.",
    /** Why a note did not go (the server's `code`); `{setting}` is the first switch's own title. */
    notEnabled: "Turn on “Animals can carry messages for me” first.",
    notAboard: "{name} needs to be on the Ark to carry messages.",
    friendUnavailable: "That friend can't get messages right now.",
    empty: "Write a few words first.",
    tooLong: "That's a bit long. Keep it short.",
    dailyLimit: "That's today's messages. Come back tomorrow.",
    refused: "I can't carry that one. Try something kind.",
    personal: "I can't carry names, ages, places or contacts. Try just a hello!",
    care: "That sounds heavy. I'm here to listen, and a person you trust can help.",
    busy: "That friend has lots of messages today. Try tomorrow.",
    failed: "Couldn't send it. Try again in a little while.",
    /** The enable step's longer line in the sheet (adults only). */
    enableSheetDetail: "Your animals' friends on the Ark can bring you notes from their humans, and yours can carry your notes back. Adults only. You can turn it off any time.",
    /** The Ark focus panel's section, and the chat hero's friends. */
    friendsHeading: "Friends on the Ark",
    /** Under "Send a message through {name}" in the chat's hero. */
    entryNote: "Its friends on the Ark can carry a note to their humans.",
    /** The Settings section's title for the three switches. */
    settingsSection: "Messages through friends",
    /** What stays where a reported note was. */
    reportedLabel: "You reported this message."
};

export type ArkPostWords = typeof ARK_POST_WORDS_EN;
