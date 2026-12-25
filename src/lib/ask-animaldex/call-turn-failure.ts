/**
 * VOICE-CONTROL (owner 2026-12-22, the FABLE-VOICE-CONTROL audit): why a voice call's turn got no answer, in the chat's own words.
 *
 * A call turn is an ordinary chat turn sent behind the call screen. When it failed (the day's messages or Credits used up, offline, a
 * timeout, the model down) the chat behind wrote the reason under their message, the call saw only "no answer" and went back to
 * "Listening", and every next thing said failed the same way with nothing on the screen saying so. This finds that failed reply and
 * words it as the chat does, so the call can say it.
 *
 * Pure, and loaded with the call screen only (nothing of it is in a page's first JS).
 */
import type {AskFailureKind, AskLimitNotice, AskMessage, AskThreads} from "@/lib/ask-animaldex/thread";

/** The chat's words this reads (a part of the drawer's labels; none given: the stored English stands in). */
export type CallFailureLabels = Partial<Record<
    | "failedLimitAnon" | "failedLimitSignedIn" | "failedLimitPro" | "failedNoCredits"
    | "limitCtaSignedIn" | "limitHrefSignedIn" | "creditsGet"
    | "errorUnavailable" | "errorEmpty" | "errorOffline" | "errorTimeout" | "errorNetwork" | "errorGeneric",
    string
>>;

/** Where Credits are bought. */
export const CREDITS_HREF = "/app/credits#credits";

const LIMIT_LABEL: Record<AskLimitNotice, keyof CallFailureLabels> = {
    anon: "failedLimitAnon",
    free: "failedLimitSignedIn",
    pro: "failedLimitPro",
    credits: "failedNoCredits"
};

const FAILURE_LABEL: Partial<Record<AskFailureKind, keyof CallFailureLabels>> = {
    unavailable: "errorUnavailable",
    empty: "errorEmpty",
    offline: "errorOffline",
    timeout: "errorTimeout",
    network: "errorNetwork",
    generic: "errorGeneric"
};

/**
 * Why a call turn got no answer, in the reader's language (the chat's own words for it). `ends`: nothing more can be asked until
 * something changes (the day's messages or Credits are used up): the call stops listening and points at "Type instead", where the
 * chat shows what can be done. Otherwise (offline, a timeout, the model down) the line is shown and the call listens on.
 */
export class CallTurnFailure extends Error {
    constructor(message: string, readonly ends: boolean, readonly offer: CallOffer | null = null) {
        super(message);
        this.name = "CallTurnFailure";
    }
}

/** A link that stands beside the reason a call stopped. */
export type CallOffer = {label: string; href: string};

/** The reply that failed since `sinceMs` (the moment the call sent the turn): the last message of a thread, the animal's, failed. */
export function failedTurnSince(threads: AskThreads, sinceMs: number): AskMessage | null {
    let found: AskMessage | null = null;
    for (const messages of Object.values(threads)) {
        const last = messages[messages.length - 1];
        if (!last || last.role !== "assistant" || last.status !== "failed") continue;
        const at = Date.parse(last.createdAt);
        // (A second of grace: the placeholder is made just as the turn is sent.)
        if (!Number.isFinite(at) || at < sinceMs - 1_000) continue;
        if (!found || at > Date.parse(found.createdAt)) found = last;
    }
    return found;
}

/**
 * What the call says for it. `ends`: the day's limit (or no Credits left): nothing more can be asked by voice either, so the call
 * stops listening and "Type instead" shows the chat, where the way forward is. Any other failure is said and the call listens on.
 */
export function callTurnFailureOf(message: AskMessage, labels: CallFailureLabels | null | undefined): {message: string; ends: boolean; offer?: CallOffer} {
    if (message.limitNotice) {
        const [label, href] = message.limitNotice === "free" ? [labels?.limitCtaSignedIn, labels?.limitHrefSignedIn]
            : message.limitNotice === "credits" ? [labels?.creditsGet, CREDITS_HREF] : [];
        return {message: labels?.[LIMIT_LABEL[message.limitNotice]] || message.text, ends: true, ...(label && href ? {offer: {label, href}} : {})};
    }
    // Asleep: the Ark's own word for it is the reply's text, and nothing more can be said to it until it wakes.
    if (message.failureKind === "asleep") return {message: message.text, ends: true};
    const label = message.failureKind ? FAILURE_LABEL[message.failureKind] : undefined;
    return {message: (label ? labels?.[label] : null) || message.text, ends: false};
}
