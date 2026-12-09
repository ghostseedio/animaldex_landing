/**
 * Terms at sign-up (R14, owner 2026-12-09): the sign-in screen says "By continuing you agree to the Terms and Community
 * Guidelines", and a brand-new account made from it has that agreement recorded the same way the app's Terms gate
 * records it: `accept_terms_v1(current version, 'web')`, one row in `terms_acceptances` (20261130100000). The version is
 * the server's own (`terms_status_v1().version`, i.e. `current_terms_version()`), never a copy in this file.
 *
 * How a new account is told apart, without trusting anyone's word for it:
 *   1. /account's Google and Apple buttons post `terms=shown` with the sign-in (the screen that shows the line);
 *      /api/auth/oauth then sets a short cookie holding the moment the sign-in started. The old GET start (old links,
 *      no line on screen) clears it.
 *   2. /auth/callback records only when that cookie is there AND the account was created after that moment (minus a
 *      little clock skew): the account was made by this very sign-in. An existing account signing in never qualifies.
 * Email sign-in (/api/auth/login) only signs existing accounts in, so it never records.
 *
 * Never fatal: if the record fails or the migration is missing, the app's Updated Terms gate asks as it does today.
 */

export const TERMS_HREF = "/legal/terms";
/** The Community Guidelines are the Terms' community sections (User Content to User Responsibilities). */
export const COMMUNITY_GUIDELINES_HREF = "/legal/terms#user-content";

/** The form field /account's sign-in buttons send, and its one value. */
export const SIGNUP_TERMS_FIELD = "terms";
export const SIGNUP_TERMS_SHOWN = "shown";
/** Set by /api/auth/oauth when the line was on screen: the sign-in's start time (ms). */
export const SIGNUP_TERMS_COOKIE = "animaldex_signup_terms";
/** As long as the next-path cookie: a sign-in left longer than this starts again. */
export const SIGNUP_TERMS_COOKIE_MAX_AGE = 600;
/** Our clock against the auth server's. */
const CLOCK_SKEW_MS = 2 * 60 * 1000;

/** The cookie's start time, or null when it is missing or not a plausible time. */
export function parseSignupTermsCookie(value: string | null | undefined, now = Date.now()): number | null {
    if (!value || !/^\d{10,16}$/.test(value)) return null;
    const startedAt = Number(value);
    if (!Number.isFinite(startedAt)) return null;
    // Older than the cookie may live, or from the future: not this sign-in.
    if (startedAt > now + CLOCK_SKEW_MS || now - startedAt > SIGNUP_TERMS_COOKIE_MAX_AGE * 1000 + CLOCK_SKEW_MS) return null;
    return startedAt;
}

/** True only for an account created by the sign-in that started at `startedAt` (from the screen with the line). */
export function isSignupFromTermsScreen(input: {startedAt: number | null; accountCreatedAt: string | null | undefined; now?: number}): boolean {
    if (input.startedAt === null) return false;
    const created = Date.parse(input.accountCreatedAt ?? "");
    if (!Number.isFinite(created)) return false;
    const now = input.now ?? Date.now();
    return created >= input.startedAt - CLOCK_SKEW_MS && created <= now + CLOCK_SKEW_MS;
}

type RpcResult = {data: unknown; error: {message?: string} | null};
type RpcClient = {rpc: (fn: string, args?: Record<string, unknown>) => PromiseLike<RpcResult>};

export type SignupTermsOutcome = "recorded" | "already" | "unavailable" | "failed";

/**
 * Records the agreement for the signed-in (new) account: reads the current version, then accepts it, exactly as
 * the Updated Terms gate does. Already agreed: nothing written.
 */
export async function recordSignupTermsAcceptance(supabase: RpcClient): Promise<SignupTermsOutcome> {
    const status = await supabase.rpc("terms_status_v1");
    if (status.error) return "unavailable";
    const row = status.data as {version?: unknown; accepted?: unknown} | null;
    if (!row || typeof row.version !== "string" || !row.version.trim() || typeof row.accepted !== "boolean") return "unavailable";
    if (row.accepted) return "already";
    const accepted = await supabase.rpc("accept_terms_v1", {p_version: row.version, p_platform: "web"});
    return accepted.error ? "failed" : "recorded";
}

/** The same, never longer than `ms` (the redirect must not hang on it) and never throwing. */
export async function recordSignupTermsWithin(supabase: RpcClient, ms = 4000): Promise<SignupTermsOutcome> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
        return await Promise.race([
            recordSignupTermsAcceptance(supabase),
            new Promise<SignupTermsOutcome>((resolve) => {
                timer = setTimeout(() => resolve("failed"), ms);
            })
        ]);
    } catch {
        return "failed";
    } finally {
        if (timer) clearTimeout(timer);
    }
}
