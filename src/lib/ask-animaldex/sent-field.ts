/**
 * The message field after a send (the owner, 2027-01-02: "the textfield doesn't properly clear"). The field is emptied in the press itself,
 * but a phone's or Mac's keyboard may still hold the message: its autocorrect or its own dictation writes the words back a moment later.
 * Only that is taken out here: words that come back in one piece, into a field just emptied, and are the message that was sent. What a
 * person types, pastes or brings back with Undo is never touched.
 */

/** How long after a send the keyboard may still write the sent words back (ms). */
export const SENT_ECHO_MS = 1500;

const BY_HAND = /^(insertFromPaste|insertFromDrop|insertFromYank|history)/;
const PUNCTUATION = /^[\s.,!?;:…]+/;

const wordsOf = (text: string) => text.toLowerCase().split(/\s+/).filter(Boolean);

/**
 * What of `value` is new, when the field just emptied comes back with the sent message in it ("" for nothing); null when it is no echo and
 * stands as it is.
 */
export function afterSentEcho({sent, sentAt, before, value, inputType, now = Date.now()}: {
    sent: string;
    sentAt: number;
    /** What the field held before this change. */
    before: string;
    value: string;
    /** The change's `InputEvent.inputType`, where the browser says it. */
    inputType?: string | null;
    now?: number;
}): string | null {
    const message = sent.trim();
    const back = value.trim();
    if (!message || before !== "" || back.length < 2 || now - sentAt > SENT_ECHO_MS || BY_HAND.test(inputType ?? "")) return null;
    if (back.toLowerCase().startsWith(message.toLowerCase())) {
        const rest = back.slice(message.length);
        // ("yes" sent, "yesterday" picked from the keyboard's row: a new word.)
        return rest === "" || PUNCTUATION.test(rest) ? rest.replace(PUNCTUATION, "") : null;
    }
    const said = wordsOf(message);
    const again = wordsOf(back);
    if (again.length < 2 || again.length > said.length) return null;
    // The whole message with its last word corrected, or its beginning told again by the keyboard's dictation.
    const last = again.length - 1;
    const same = again.slice(0, last).every((word, index) => word === said[index]);
    return same && (again.length === said.length || again[last] === said[last]) ? "" : null;
}

/** What stays in the field when `question` goes: nothing, or what was typed behind it while the send waited (the age check, the consent). */
export function leftAfterSend(field: string, question: string): string {
    if (field.trim() === question.trim()) return "";
    return field.startsWith(question) ? field.slice(question.length).trimStart() : field;
}
