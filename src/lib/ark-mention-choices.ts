/**
 * The choices under the reply to a bare @mention (SHOWCASE, owner 2026-12-19, his crab chat: he sent only "@GreatEgret" and got a story line and
 * the generic chips; the web-match-2 pass, a port of `AnimalChatMentionChoices.swift` + the server's `ark-orders/mention-choices.ts`).
 *
 * THE INTERFACE (for the chat component, lane CHAT-BLOCKS). When the person's message is nothing but @mentions, the animal gives its own
 * one-line take on that animal and asks what they want it to do about it; the stream's `done` event then carries `mention_choices`:
 *
 *   done.mention_choices = {
 *     "token": "@GreatEgret",            the tag the choices are about (cosmetic; goes back with the tap)
 *     "capture_id": "<uuid>",            the mentioned animal's card (goes back with the tap, as the request's `mentions`)
 *     "name": "Great Egret" | null,      its public name, or its kind's
 *     "reach": {"distance_m": 120, "walk_s": 95 | null, "ok": true},   optional: the chat's measure on the Ark's map (absent: not measured)
 *     "choices": [ {"kind": "tell"},                                                         "Tell me about it": ALWAYS first, no order
 *                  {"kind": "order", "act": "befriend", "order_act": "befriend", "text": "make friends with @GreatEgret"}, ... ]
 *   }
 *
 * Drawing: under the animal's reply, one row of chips (the "Try asking" row stays away under it: they are the reply's one offer), above
 * them the distance line (`mentionChoicesReachLine`) when `reach` is there. A tap sends the chip's words (`mentionChoiceSendText`: for
 * "tell" the locale's "Tell me about {token}", for an order its own `text`, already in the person's language and carrying the token) as the
 * person's next message WITH the mention (`mentionChoicesMention`: so the server aims the order, or the question, at that animal: the
 * normal order path, judge, reach and order card), and the row goes away. The server draws nothing of this for a client that does not say
 * "showcase" in `supported_visuals`.
 *
 * Words (locale, `companions.ark.match.*`, in match-words.ts): mentionChoiceTell, mentionChoiceTellMessage, mentionReachTooFar,
 * mentionReachWalk, mentionReachNear. Pure: no UI, no network.
 */

import {mentionWire, type ArkMention, type ArkMentionWire} from "@/lib/ark-mention";

export type MentionChoice =
    | {kind: "tell"}
    | {kind: "order"; act: string; orderAct: string | null; text: string};

export type MentionChoicesReach = {distanceM: number; walkS: number | null; ok: boolean};

/** `done.mention_choices` as the chat keeps it. */
export type MentionChoices = {
    token: string;
    captureId: string;
    name: string | null;
    reach: MentionChoicesReach | null;
    choices: MentionChoice[];
};

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TEXT_MAX = 120;

function cleanText(value: unknown, max: number): string | null {
    if (typeof value !== "string") return null;
    const text = value.replace(/\s+/g, " ").trim();
    return text ? text.slice(0, max) : null;
}

/**
 * `done.mention_choices` as the chat keeps it, or null: no token, a bad card id, or no usable choice. A choice of an unknown kind (a newer
 * server's) is skipped; an order with no words is no chip; the reach is optional and dropped when it is not numbers.
 */
export function decodeMentionChoices(raw: unknown): MentionChoices | null {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const row = raw as Record<string, unknown>;
    const token = cleanText(row.token, 60);
    const captureId = typeof row.capture_id === "string" ? row.capture_id.trim().toLowerCase() : "";
    if (!token || !token.startsWith("@") || !UUID_PATTERN.test(captureId)) return null;
    const choices: MentionChoice[] = [];
    for (const item of Array.isArray(row.choices) ? row.choices.slice(0, 8) : []) {
        if (!item || typeof item !== "object" || Array.isArray(item)) continue;
        const choice = item as Record<string, unknown>;
        if (choice.kind === "tell") {
            if (!choices.some((existing) => existing.kind === "tell")) choices.push({kind: "tell"});
        } else if (choice.kind === "order") {
            const text = cleanText(choice.text, TEXT_MAX);
            const act = cleanText(choice.act, 40);
            if (text && act) choices.push({kind: "order", act, orderAct: cleanText(choice.order_act, 40), text});
        }
    }
    if (choices.length === 0) return null;
    let reach: MentionChoicesReach | null = null;
    const rawReach = row.reach && typeof row.reach === "object" && !Array.isArray(row.reach) ? row.reach as Record<string, unknown> : null;
    if (rawReach) {
        const distance = typeof rawReach.distance_m === "number" && Number.isFinite(rawReach.distance_m) ? Math.round(rawReach.distance_m) : null;
        const walk = typeof rawReach.walk_s === "number" && Number.isFinite(rawReach.walk_s) && rawReach.walk_s >= 0 ? Math.round(rawReach.walk_s) : null;
        if (distance !== null && distance > 0 && typeof rawReach.ok === "boolean") reach = {distanceM: distance, walkS: walk, ok: rawReach.ok};
    }
    return {token, captureId, name: cleanText(row.name, 80), reach, choices};
}

/** A stable key for a choice (React keys, analytics). */
export function mentionChoiceId(choice: MentionChoice): string {
    return choice.kind === "tell" ? "tell" : `order-${choice.act}`;
}

/** The words of the distance line, in the person's language: `{m}` metres, `{minutes}` minutes (the match words `mentionReach*`). */
export type MentionReachWords = {tooFar: string; walk: string; near: string};

function fill(template: string, values: Record<string, string | number>): string {
    return template.replace(/\{(\w+)\}/g, (whole, key: string) => (key in values ? String(values[key]) : whole));
}

/**
 * "≈120 m · ~2 min" (or "≈120 m · too far to reach now", or just "≈120 m"): honest and rounded; null when it was not measured. The
 * minutes are the walk's real seconds, at least one.
 */
export function mentionChoicesReachLine(choices: Pick<MentionChoices, "reach">, words: MentionReachWords): string | null {
    const reach = choices.reach;
    if (!reach || reach.distanceM <= 0) return null;
    if (!reach.ok) return fill(words.tooFar, {m: reach.distanceM});
    if (reach.walkS !== null && reach.walkS > 0) return fill(words.walk, {m: reach.distanceM, minutes: Math.max(1, Math.round(reach.walkS / 60))});
    return fill(words.near, {m: reach.distanceM});
}

/** What a tap sends as the person's message: the "Tell me about {token}" words, or the order's own words (`tellMessage`: the locale's mentionChoiceTellMessage). */
export function mentionChoiceSendText(choice: MentionChoice, choices: Pick<MentionChoices, "token">, tellMessage: string): string {
    return choice.kind === "tell" ? fill(tellMessage, {token: choices.token}) : choice.text;
}

/** The mention a tap sends along (the server re-resolves the card; nothing else the client says about it is trusted). */
export function mentionChoicesMention(choices: Pick<MentionChoices, "token" | "captureId">): ArkMention {
    return {token: choices.token, captureId: choices.captureId, arkAnimalId: null, speciesProfileId: null, owner: "other"};
}

/** The same mention as the chat request carries it. */
export function mentionChoicesWire(choices: Pick<MentionChoices, "token" | "captureId">): ArkMentionWire {
    return mentionWire(mentionChoicesMention(choices));
}
