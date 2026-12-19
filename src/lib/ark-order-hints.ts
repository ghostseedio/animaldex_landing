/**
 * "Try asking" (lane ORDER-HINTS, 2026-12-19; the web-match-2 port of iOS `ArkOrderHints.swift`; audit orders-zero.md, "Discoverability").
 * Orders work end to end, but nothing in the chat said an animal can be asked to do something, so nobody ever did. In the person's OWN
 * animal's chat, while it is alive and aboard and Orders are open for them, the message bar says "Ask Luna to do something…" and 2-3
 * ideas sit by it ("Make a friend", "Go to the water", "Bask in the sun").
 *
 * The ideas are the server's (`ark-order-hints`, the apps' edge function, through `/api/ask/order-hints`): drawn from the act list THIS
 * animal's own kind has (never one list for every animal, owner 11-30), in the reader's language, only while the gate is open (the
 * switches, the tester list, the card theirs, the animal aboard, an adult account). A tap sends the words as a normal message, so the
 * normal order flow runs (the animal decides, the Ark acts, a card and a replay come back). Pure: the decode and the text rules only
 * (no UI, no network).
 */

/** One tap-to-send idea: the words are already in the reader's language and are what a tap sends as the person's own message. */
export type ArkOrderIdea = {
    /** The server's id for the idea (`act.befriend`, `go.water`, `own.bask_sun`); only for counting taps. */
    id: string;
    words: string;
};

/** The server's read for one of the person's own animals, once the gate was open for it. */
export type ArkOrderHintsRead = {
    /** The heading over the ideas, in the reader's language ("Try asking"). */
    title: string;
    /** 2-3 ideas, or none: the person has already given this animal an order, or it can do almost nothing now. */
    hints: ArkOrderIdea[];
    /** They have already given this animal an order: no ideas, but the bar still says it takes them. */
    ordered: boolean;
};

/** At most this many ideas are drawn (the server sends 2-3). */
export const ORDER_HINTS_MOST = 3;
/** An idea longer than this is not one a person would say to an animal: it is dropped. */
export const ORDER_HINT_LONGEST = 80;
/** After this many messages sent in one open chat the ideas step aside: they were seen and passed. */
export const ORDER_HINTS_MESSAGES_BEFORE_HIDING = 2;
/** The heading when the server sent none (iOS `AppText.current("Try asking")`). */
export const ORDER_HINTS_TITLE_FALLBACK = "Try asking";

function trimmed(value: unknown): string {
    return typeof value === "string" ? value.trim() : "";
}

/**
 * What `ark-order-hints` answered, as the chat draws it: `{ok: true, ordered, title, hints: [{id, act, kind, text}]}`; null unless the
 * server said `ok` (a refusal `{ok: false, reason: "off" | "age" | "not_yours" | "not_aboard"}`, an older server or anything else draws
 * nothing of Orders: no row, and the bar keeps its words). An idea no person would say is dropped: blank, a key nobody answered
 * (`orderhint.…`), a line break, far too long, or the same words twice.
 */
export function decodeOrderHints(raw: unknown): ArkOrderHintsRead | null {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const row = raw as Record<string, unknown>;
    if (row.ok !== true) return null;
    const seen = new Set<string>();
    const hints: ArkOrderIdea[] = [];
    for (const item of Array.isArray(row.hints) ? row.hints : []) {
        if (!item || typeof item !== "object" || Array.isArray(item)) continue;
        const entry = item as Record<string, unknown>;
        // The route's own read carries `words`; the edge function's carries `text`.
        const words = trimmed(entry.text ?? entry.words);
        if (!words || Array.from(words).length > ORDER_HINT_LONGEST || words.includes("\n") || words.startsWith("orderhint.") || seen.has(words)) continue;
        seen.add(words);
        hints.push({id: trimmed(entry.id) || "idea", words});
    }
    return {
        title: trimmed(row.title) || ORDER_HINTS_TITLE_FALLBACK,
        hints: hints.slice(0, ORDER_HINTS_MOST),
        ordered: row.ordered === true
    };
}

/**
 * Whether the ideas are drawn now: there are some, the bar is empty (nothing typed, no @mention under it), the person has not yet sent
 * `ORDER_HINTS_MESSAGES_BEFORE_HIDING` messages in this chat since the ideas arrived, and no order card has come back yet.
 */
export function orderHintsShown(state: {hints: readonly ArkOrderIdea[]; barIsEmpty: boolean; hasMention: boolean; messagesSent: number; orderGiven: boolean}): boolean {
    return state.hints.length > 0 && state.barIsEmpty && !state.hasMention && !state.orderGiven && state.messagesSent < ORDER_HINTS_MESSAGES_BEFORE_HIDING;
}
