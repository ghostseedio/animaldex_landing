/**
 * A failed answer as one short line for the log: the status and our own word for the kind of failure. Nothing the other
 * side wrote is in it (an error text can repeat what was sent): the text is only looked at here to choose the word.
 */

export type AskFailureKind =
    | "refused"
    | "too_long"
    | "empty"
    | "timeout"
    | "stopped"
    | "no_connection"
    | "busy"
    | "not_allowed"
    | "bad_request"
    | "server_error"
    | "unknown";

function statusOf(error: unknown, text: string): number | null {
    const own = error && typeof error === "object" ? (error as {status?: unknown}).status : null;
    // (`providers.ts` names its failed requests `<provider>_<status>`.)
    const status = typeof own === "number" ? own : Number(/^[a-z]+_(\d{3})(?!\d)/.exec(text)?.[1] ?? NaN);
    return Number.isInteger(status) && status >= 100 && status <= 599 ? status : null;
}

function kindOf(status: number | null, text: string): AskFailureKind {
    if (/^claude_refusal/.test(text)) return "refused";
    if (/^claude_truncated/.test(text)) return "too_long";
    if (/^claude_empty|empty_body$/.test(text)) return "empty";
    if (status === 408 || status === 504) return "timeout";
    if (status === 429 || status === 503 || status === 529) return "busy";
    if (status === 401 || status === 403) return "not_allowed";
    if (status !== null && status >= 500) return "server_error";
    if (status !== null && status >= 400) return "bad_request";
    if (/overloaded|rate.?limit/i.test(text)) return "busy";
    if (/time(d)?.?out/i.test(text)) return "timeout";
    if (/abort/i.test(text)) return "stopped";
    if (/connection|network|fetch failed|terminated|socket|econn|enotfound/i.test(text)) return "no_connection";
    return "unknown";
}

/** "529 busy", "401 not_allowed"; "- timeout" when no status came back. */
export function askFailureLine(error: unknown): string {
    const text = error instanceof Error ? `${error.message}` : "";
    const status = statusOf(error, text);
    return `${status ?? "-"} ${kindOf(status, text || (error instanceof Error ? error.name : ""))}`;
}
