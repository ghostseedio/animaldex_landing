/**
 * "Replies are AI-generated. You're not talking to a person." opens every chat, and comes back after a long talk. It is ours, not the
 * animal's: it arrives as a quote on its own above the answer, from this site's route and from the apps' function alike, and the page
 * takes it out of the animal's words and draws it small and grey above them. So it is never spoken, copied, kept or sent back as
 * something the animal said.
 *
 * No server imports: the pages use it.
 */

/** The apps' words (`_shared/chat-safety-words.ts`) in the site's two languages; `notice` is also the pages' own `aiNotice`. */
export const AI_LINE_WORDS = {
    English: {
        notice: "Replies are AI-generated. You're not talking to a person.",
        long: "You've been talking for a while.",
        rest: "A break might help."
    },
    Indonesian: {
        notice: "Balasan di sini dibuat oleh AI. Lawan bicaramu bukan manusia.",
        long: "Kamu sudah mengobrol cukup lama.",
        rest: "Istirahat sebentar mungkin membantu."
    }
} as const;

/** The notice in the page's language, where it stands at the head from the start: a debate, the Wild Profile interview. */
export const aiNoticeFor = (locale?: string | null): string => (locale?.toLowerCase().startsWith("id") ? AI_LINE_WORDS.Indonesian : AI_LINE_WORDS.English).notice;

const collapse = (text: string) => text.replace(/\s+/g, " ").trim();
const isAiLine = (line: string) => line.trimStart().startsWith(">") && Object.values(AI_LINE_WORDS).some(({notice}) => collapse(line).includes(notice));

/** An answer as it arrived, in two: our line (null without one) and what the animal said. */
export function splitAiLine(text: string): {line: string | null; said: string} {
    const end = text.indexOf("\n");
    const first = end < 0 ? text : text.slice(0, end);
    return isAiLine(first)
        ? {line: collapse(first.trimStart().slice(1)), said: text.slice(first.length).replace(/^\n+/, "")}
        : {line: null, said: text};
}

/** A conversation as the animal knows it: without our line, which a page opened before this release sends back with the answer. */
export function withoutAiLines(history: unknown): unknown {
    if (!Array.isArray(history)) return history;
    return history.map((turn: {role?: unknown; content?: unknown} | null) => turn?.role === "assistant" && typeof turn.content === "string"
        ? {...turn, content: splitAiLine(turn.content).said}
        : turn);
}
