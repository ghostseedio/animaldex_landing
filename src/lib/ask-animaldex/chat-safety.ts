/**
 * Our own line in a chat, and what the emergency reply knows about this reader: the website's side of the apps'
 * `supabase/functions/_shared/chat-safety.ts` (keep the two in step). The database decides, so it is the same in every app and here;
 * each part has its switch, and with all of them off nothing here does anything.
 *
 * The line (`ai-line.ts`) goes out just before the answer's first visible word. The database keeps the clock: time spent talking, not
 * time since the page was opened.
 *
 * No server imports, so it is tested with a stub.
 */

import {AI_LINE_WORDS} from "@/lib/ask-animaldex/ai-line";
import {mayBeUsaCountry} from "@/lib/ask-animaldex/ai-line-where";
import {isCrisisReply} from "@/lib/ask-animaldex/crisis-helplines";

export type SafetyTurn = {
    /** The switches that reach this person. */
    on: ReadonlySet<string>;
    under18: boolean;
    /** This chat has not had its line yet; the reminder is due. */
    notice: boolean;
    reminder: boolean;
    /** They were given the emergency reply within the last day. */
    crisisLately: boolean;
};

export const SAFETY_OFF: SafetyTurn = {on: new Set<string>(), under18: false, notice: false, reminder: false, crisisLately: false};

type RpcAdmin = {rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{data: unknown; error: {message?: string; code?: string} | null}>};

export function parseSafetyTurn(raw: unknown): SafetyTurn {
    if (!raw || typeof raw !== "object") return SAFETY_OFF;
    const row = raw as Record<string, unknown>;
    return {
        on: new Set(Array.isArray(row.on) ? row.on.filter((key): key is string => typeof key === "string") : []),
        under18: row.under18 === true,
        notice: row.notice === true,
        reminder: row.reminder === true,
        crisisLately: row.crisis_lately === true
    };
}

/** Which chat the line is for: a card's, a species' or the site's own. Null on a voice call, which has nowhere to write. */
export function safetyChatKey(chat: {captureId?: string | null; slug?: string | null; call: boolean}): string | null {
    if (chat.call) return null;
    return (chat.captureId ? `capture:${chat.captureId.toLowerCase()}` : chat.slug ? `species:${chat.slug}` : "site").slice(0, 80);
}

/** Read only, so it runs beside everything else. */
export async function loadSafetyTurn(admin: RpcAdmin, userId: string | null, chat: string | null): Promise<SafetyTurn> {
    try {
        const {data, error} = await admin.rpc("safety_turn_v1", {p_user: userId, p_chat: chat});
        if (!error) return parseSafetyTurn(data);
        if (error.code !== "PGRST202" && error.code !== "42883") console.warn("[ask-animaldex] safety_turn_v1 failed", error.message);
    } catch (error) {
        console.warn("[ask-animaldex] safety_turn_v1 failed", error instanceof Error ? error.message : String(error));
    }
    return SAFETY_OFF;
}

/** Without an account the database knows only the switches, the same for everybody: one read a minute. */
let guestRules: {readAt: number; rules: Promise<SafetyTurn>} | null = null;

export function loadGuestSafety(admin: RpcAdmin, now = Date.now()): Promise<SafetyTurn> {
    if (!guestRules || now - guestRules.readAt >= 60_000) guestRules = {readAt: now, rules: loadSafetyTurn(admin, null, "guest")};
    return guestRules.rules;
}

/** Without an account the database keeps no clock: a chat left alone this long begins again (as there, for someone whose age is unknown). */
const GUEST_SITTING_MINUTES = 15;

/**
 * The rules for this turn on a page. Here a conversation can begin anew with the same animal ("New conversation"), so the line also
 * opens one in which the animal has not spoken yet. Without an account the page says the rest as well: how long the chat was quiet, and
 * an emergency reply in it means they were given one a moment ago. Where the connection says its country, that decides whether the line
 * is for them: without an account the database can't know, and with one it says "maybe" for everybody whose phone it has never seen.
 */
export function pageSafetyTurn(rules: SafetyTurn, chat: {
    key: string | null;
    signedIn: boolean;
    /** What was said before this message; a hello in a chat that is already going comes with none of it (`goesOn`). */
    history: ReadonlyArray<{role: string; content: string}>;
    goesOn?: boolean;
    quietMinutes?: unknown;
    /** `cf-ipcountry`. */
    country?: string | null;
}): SafetyTurn {
    const answers = chat.history.filter((turn) => turn.role === "assistant").map((turn) => turn.content);
    const begins = !chat.goesOn && answers.every(isCrisisReply);
    const opens = (due: boolean) => due && chat.key !== null && rules.on.has("safety_chat_notice");
    const here = mayBeUsaCountry(chat.country);
    if (chat.signedIn) return {...rules, notice: here && (rules.notice || opens(begins))};
    return {
        ...rules,
        notice: here && opens(begins || Number(chat.quietMinutes) >= GUEST_SITTING_MINUTES),
        reminder: false,
        crisisLately: rules.on.has("safety_crisis_next_step") && answers.some(isCrisisReply)
    };
}

/** The rules, or none when they take longer than this: what must start with the message does not wait for them. */
export function safetySoon(safety: Promise<SafetyTurn>, withinMs = 600): Promise<SafetyTurn> {
    return new Promise((resolve) => {
        const late = setTimeout(() => resolve(SAFETY_OFF), withinMs);
        safety.catch(() => SAFETY_OFF).then((rules) => {
            clearTimeout(late);
            resolve(rules);
        });
    });
}

const SAFETY_PAGE_URL = "https://animaldex.app/legal/ai-and-safety";

export type AiLine = {kind: "notice" | "reminder"; text: string};

/** The line due with this answer, or null. The reminder says all that the notice says, so there is never more than one. */
export function aiLineFor(safety: SafetyTurn, languageName: string | null | undefined): AiLine | null {
    const kind = safety.reminder ? "reminder" : safety.notice ? "notice" : null;
    if (!kind) return null;
    const words = languageName === "Indonesian" ? AI_LINE_WORDS.Indonesian : AI_LINE_WORDS.English;
    const said = kind === "reminder" ? [words.long, words.notice, words.rest] : [words.notice];
    const link = safety.on.has("safety_page_link") ? ` [animaldex.app](${SAFETY_PAGE_URL})` : "";
    return {kind, text: `> ${said.join(" ")}${link}`};
}

/** What one answer does with the line. */
export type AiLinePlan = {
    /** Streamed: goes out just before the answer's first visible word. `onSent` runs the moment it does. */
    lead: {text: string; onSent: () => void} | null;
    /** In one piece: the answer with the line above it. */
    above: (answer: string) => string;
    /** A call has no thread to write in: the reminder's words, when it is due, for the call's own screen (`done.ai_line`). */
    onCall: string | null;
    /** Once for every answer that was given: they are still talking. */
    answered: () => void;
};

export function planAiLine(params: {
    admin: RpcAdmin | null;
    userId: string | null;
    chat: string | null;
    safety: SafetyTurn;
    languageName: string | null | undefined;
}): AiLinePlan {
    const {admin, userId, chat, safety} = params;
    const due = aiLineFor(safety, params.languageName);
    const line = chat === null ? null : due;
    const onCall = chat === null && due?.kind === "reminder" ? due.text.replace(/^> /, "").replace(/ \[[^\]]*\]\([^)]*\)$/, "") : null;
    // Once per answer, and nothing is written for a guest or while both switches are off.
    const note = async (kind: AiLine["kind"] | null) => {
        if (!admin || !userId || !(safety.on.has("safety_chat_notice") || safety.on.has("safety_chat_reminder"))) return;
        try {
            const {error} = await admin.rpc("safety_told_v1", {p_user: userId, p_chat: chat, p_notice: kind === "notice", p_reminder: kind === "reminder"});
            if (error) console.warn("[ask-animaldex] safety_told_v1 failed", error.message);
        } catch (error) {
            console.warn("[ask-animaldex] safety_told_v1 failed", error instanceof Error ? error.message : String(error));
        }
    };
    let sent = false;
    const say = () => {
        if (!line || sent) return;
        sent = true;
        void note(line.kind);
    };
    return {
        lead: line ? {text: line.text, onSent: say} : null,
        above: (answer) => {
            if (!line || !answer.trim()) return answer;
            say();
            return `${line.text}\n\n${answer}`;
        },
        onCall,
        // (With a line above the answer, saying it has kept the clock.)
        answered: () => {
            if (!line) void note(onCall ? "reminder" : null);
        }
    };
}
