import type {WildProfileInterviewLabels} from "@/lib/wild-profile-interview-types";

export type WildProfileTrouble = {
    /** For the log: "session_not_active". Never shown. */
    code?: string | null;
    /** A sentence the server wrote for the reader, in their language. */
    message?: string | null;
    status?: number | null;
};

/** What the interview says when a step fails: the server's own sentence for the reader where it sent one, else the page's words. Never a code. */
export function wildProfileTroubleLine(
    {code, message, status}: WildProfileTrouble,
    labels: Pick<WildProfileInterviewLabels, "unavailable" | "stillRevealing" | "summaryLight">
): string {
    const said = message?.trim();
    if (said) return said;
    if (code?.startsWith("not_enough_")) return labels.summaryLight;
    if (status === 504 || code === "generation_timeout") return labels.stillRevealing;
    return labels.unavailable;
}

/** The part of a failure the browser may see: a short code, never what the database or a library said. */
export function wildProfileTroubleCode(raw: string | null | undefined): string {
    return raw && /^[a-z][a-z0-9_]{2,60}$/.test(raw) ? raw : "wild_profile_unavailable";
}
