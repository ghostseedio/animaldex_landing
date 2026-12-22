/**
 * Where to send someone after sign-in, from a `next` the link carried: a path on this site, or `/app`.
 *
 * `startsWith("/") && !startsWith("//")` alone is not enough: the URL parser treats a backslash as a slash and drops
 * tabs and line breaks, so `/\evil.example` and `/<tab>/evil.example` both resolve to `https://evil.example/`. A link
 * to our own sign-in with such a `next` then lands the person, signed in, on someone else's page. So: no backslash
 * and no control character anywhere, and the resolved address must still be on this site.
 */
export function sanitizeNextPath(value: string | null | undefined, fallback = "/app") {
    if (!value || !value.startsWith("/") || value.startsWith("//")) return fallback;
    // eslint-disable-next-line no-control-regex
    if (/[\\\u0000-\u001f\u007f]/.test(value)) return fallback;
    if (value.startsWith("/api/") || value.startsWith("/auth/")) return fallback;
    try {
        const base = "https://animaldex.invalid";
        const resolved = new URL(value, base);
        if (resolved.origin !== base) return fallback;
    } catch {
        return fallback;
    }
    return value;
}
