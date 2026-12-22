function readTrimmedEnv(name: string) {
    const value = process.env[name]?.trim();

    return value ? value : null;
}

export function normalizeSupabaseUrl(rawValue: string | undefined) {
    const value = rawValue?.trim();

    if (!value) {
        return null;
    }

    if (value.startsWith("http://") || value.startsWith("https://")) {
        return value;
    }

    if (value.includes(".supabase.co")) {
        return `https://${value}`;
    }

    return null;
}

export function getSupabaseUrl() {
    return normalizeSupabaseUrl(readTrimmedEnv("SUPABASE_URL") ?? readTrimmedEnv("NEXT_PUBLIC_SUPABASE_URL") ?? undefined);
}

export function getSupabasePublicKey() {
    return readTrimmedEnv("SUPABASE_ANON_KEY")
        ?? readTrimmedEnv("SUPABASE_PUBLISHABLE_KEY")
        ?? readTrimmedEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY")
        ?? readTrimmedEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");
}

export function getSupabaseServiceKey() {
    return readTrimmedEnv("SUPABASE_SERVICE_ROLE_KEY")
        ?? readTrimmedEnv("SUPABASE_SECRET_KEY")
        ?? readTrimmedEnv("SUPABASE_SERVICE_KEY");
}

export function isSupabaseJwtKey(key: string | null | undefined) {
    const trimmed = key?.trim();

    return Boolean(trimmed && trimmed.startsWith("eyJ") && trimmed.length > 100);
}

/**
 * The key session and public clients sign in with: the public (anon / publishable) key, or nothing.
 *
 * It used to fall back to the SERVICE-ROLE key when the public key was missing or not a JWT. Every "signed-out" and
 * "reader's own session" client is built with this key, and several routes call RPCs before any `getUser()`, so one
 * missing or new-format env value would have run every visitor's request with full database rights, silently. A
 * caller already treats null as "not configured"; that is the right failure.
 */
export function getSupabaseAuthKey() {
    return getSupabasePublicKey();
}

export function getSupabaseServerReadKey() {
    return getSupabaseServiceKey() ?? getSupabasePublicKey();
}

function shouldSendBearerToken(key: string) {
    return key.startsWith("eyJ");
}

export function getSupabaseHeaders(key: string, extraHeaders?: Record<string, string>) {
    const headers: Record<string, string> = {
        apikey: key,
        ...extraHeaders
    };

    if (shouldSendBearerToken(key)) {
        headers.Authorization = `Bearer ${key}`;
    }

    return headers;
}
