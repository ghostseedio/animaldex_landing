/** The next steps drawn under a chat's newest reply: buttons of a few words, the recommended one first and highlighted. Pure. */

/** The longest suggestion that still reads as a button, in characters. */
export const SUGGESTION_LONGEST = 32;

/**
 * Under which message the next steps stand: the newest finished reply, once it is typed out and nothing is on its way. A reply
 * with an offer of its own (`next`, the chip of a signed-in chat) shows that one alone.
 */
export function suggestionsMessageId(
    messages: readonly {id: string; role: string; status: string; next?: unknown}[],
    state: {sending: boolean; typingId?: string | null}
): string | null {
    const newest = messages[messages.length - 1];
    if (state.sending || !newest || newest.role !== "assistant" || newest.status !== "complete") return null;
    return newest.next || state.typingId === newest.id ? null : newest.id;
}

/**
 * What the newest reply offers to go on with (the owner, 2026-12-31: every answer ends with a next step). A long one is left
 * out; if all are long, the shortest stands alone. A reply that must stand alone (a safety answer) carries none.
 */
export function replySuggestions(message: {status: string; followUpPrompts: readonly string[]}): readonly string[] | null {
    if (message.status !== "complete" || !message.followUpPrompts.length) return null;
    const length = (prompt: string) => Array.from(prompt.trim()).length;
    const short = message.followUpPrompts.filter((prompt) => prompt.trim() && length(prompt) <= SUGGESTION_LONGEST).slice(0, 3);
    return short.length > 0 ? short : [[...message.followUpPrompts].sort((a, b) => length(a) - length(b))[0]];
}
