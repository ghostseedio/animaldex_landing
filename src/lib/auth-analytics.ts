/**
 * GA4 `sign_up` and `login` (Dec 2026: neither ever fired). Sign-in finishes on
 * the server (the OAuth callback, the email-link route, the password route), so
 * the server leaves a short-lived cookie that names the event and the method,
 * and the browser (components/analytics/auth-event-reporter) sends it to GA4
 * and removes it. Nothing else rides along: no email, name or user id.
 *
 * Pure, so the cookie's value rules are tested.
 */

export const AUTH_EVENT_COOKIE = "adx_auth_evt";
/** Long enough for a redirect and a slow GA tag; the reporter removes it first. */
export const AUTH_EVENT_MAX_AGE_SECONDS = 120;

export const AUTH_EVENTS = ["sign_up", "login"] as const;
export type AuthEventName = (typeof AUTH_EVENTS)[number];

export const AUTH_METHODS = ["google", "apple", "email_link", "password"] as const;
export type AuthMethod = (typeof AUTH_METHODS)[number];

export type AuthEvent = {name: AuthEventName; method: AuthMethod};

/** An account this new, at the moment it signs in, was just made. */
const NEW_ACCOUNT_MS = 30 * 60 * 1000;

export function isNewAccount(createdAt: string | null | undefined, now = Date.now()): boolean {
    const created = Date.parse(createdAt ?? "");
    return Number.isFinite(created) && now - created <= NEW_ACCOUNT_MS && created <= now + 60_000;
}

/** GA4's `method` for a Supabase provider ("google", "apple"; "email" is a link or code). */
export function authMethodFromProvider(provider: unknown): AuthMethod {
    if (provider === "google" || provider === "apple") return provider;
    return provider === "email" ? "email_link" : "password";
}

export function authEventFor(input: {method: AuthMethod; accountCreatedAt: string | null | undefined; now?: number}): AuthEvent {
    return {name: isNewAccount(input.accountCreatedAt, input.now) ? "sign_up" : "login", method: input.method};
}

export function serializeAuthEvent(event: AuthEvent): string {
    return `${event.name}.${event.method}`;
}

export function parseAuthEvent(raw: string | null | undefined): AuthEvent | null {
    const [name, method, extra] = (raw ?? "").split(".");
    if (extra !== undefined) return null;
    if (!(AUTH_EVENTS as readonly string[]).includes(name) || !(AUTH_METHODS as readonly string[]).includes(method)) return null;
    return {name: name as AuthEventName, method: method as AuthMethod};
}

/** The cookie's value out of `document.cookie`, or null. */
export function authEventFromCookieHeader(cookieHeader: string | null | undefined): AuthEvent | null {
    const match = new RegExp(`(?:^|;\\s*)${AUTH_EVENT_COOKIE}=([^;]*)`).exec(cookieHeader ?? "");
    return match ? parseAuthEvent(match[1]) : null;
}

/** Options for `response.cookies.set`: readable by the page's script, same-site, gone in two minutes. */
export const AUTH_EVENT_COOKIE_OPTIONS = {
    path: "/",
    maxAge: AUTH_EVENT_MAX_AGE_SECONDS,
    sameSite: "lax" as const,
    httpOnly: false,
    secure: true
};
