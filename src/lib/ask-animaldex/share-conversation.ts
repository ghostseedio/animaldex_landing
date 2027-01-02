/**
 * "Share conversation" (the owner, 2027-01-02): the whole conversation as clean text, in the order it stands. Pure. Who the animal is, its
 * lesson, every message with "Me:" or its name, a picture or a card as one word in brackets, and the link to its page. Never in it: the
 * AI lines, a reply that failed or is still on its way, dates, an account's name, a friend's carried note, and the Ark's own labels.
 */

import {parseAskMarkdown, askInlinePlainText, type AskMarkdownBlock} from "@/lib/ask-animaldex/markdown";
import type {AskMessage} from "@/lib/ask-animaldex/thread";

export type ShareConversationWords = {me: string; picture: string; card: string};

function blockText(block: AskMarkdownBlock, words: ShareConversationWords): string | null {
    switch (block.kind) {
        case "heading":
        case "paragraph":
        case "quote":
            return askInlinePlainText(block.text);
        case "bulletList":
            return block.items.map((item) => `• ${askInlinePlainText(item.text)}`).join("\n");
        case "numberedList":
            return block.items.map((item, index) => `${index + 1}. ${askInlinePlainText(item.text)}`).join("\n");
        case "table":
            return [block.headers, ...block.rows].map((row) => row.map(askInlinePlainText).join(" | ")).join("\n");
        case "code":
            return block.text;
        case "visual":
            return `[${words.picture}]`;
        default:
            return null;
    }
}

/** One message as it is read; null for one that is not part of what was said. */
function messageText(message: AskMessage, words: ShareConversationWords): string | null {
    if (message.card || message.warmup || message.arkMessage?.kind === "ark_post") return `[${words.card}]`;
    if (message.role === "user") {
        return [message.text.trim(), message.stepReportThumb ? `[${words.picture}]` : ""].filter(Boolean).join("\n") || null;
    }
    if (message.status !== "complete") return null;
    const parts = parseAskMarkdown(message.text).map((block) => blockText(block, words)?.trim());
    if (message.show || message.arkCards?.length) parts.push(`[${words.card}]`);
    return parts.filter(Boolean).join("\n\n") || null;
}

/** Something to share: at least one answer stands. */
export function conversationCanBeShared(messages: readonly AskMessage[]): boolean {
    return messages.some((message) => message.role === "assistant" && message.status === "complete" && message.text.trim() !== "");
}

export function conversationText({messages, name, lesson, url, words}: {
    messages: readonly AskMessage[];
    /** As the chat shows it: a nickname on one's own animal. */
    name: string;
    lesson: string | null;
    /** The animal's page (or the site, for the chat about the site). */
    url: string;
    words: ShareConversationWords;
}): string {
    const said = messages.flatMap((message) => {
        const text = messageText(message, words);
        return text ? [`${message.role === "user" ? words.me : name}: ${text}`] : [];
    });
    return [lesson ? `${name}\n${lesson}` : name, ...said, url].join("\n\n");
}
