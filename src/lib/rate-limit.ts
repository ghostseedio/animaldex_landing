type Bucket = {
    hits: number[];
};

const buckets = new Map<string, Bucket>();
const MAX_TRACKED_KEYS = 5000;

export type RateLimitResult = {
    allowed: boolean;
    remaining: number;
    retryAfterSeconds: number;
};

/**
 * In-memory sliding window. Per serverless instance, so it throttles rather than
 * hard-caps a distributed attacker — enough to stop a single client hammering
 * paid generation, and cheap enough to run on every request.
 */
export function checkRateLimit(key: string, limit: number, windowMs: number): RateLimitResult {
    const now = Date.now();
    const bucket = buckets.get(key) ?? {hits: []};
    const hits = bucket.hits.filter((timestamp) => now - timestamp < windowMs);

    if (hits.length >= limit) {
        const retryAfterSeconds = Math.max(1, Math.ceil((windowMs - (now - hits[0])) / 1000));
        buckets.set(key, {hits});
        return {allowed: false, remaining: 0, retryAfterSeconds};
    }

    hits.push(now);
    buckets.set(key, {hits});

    if (buckets.size > MAX_TRACKED_KEYS) {
        buckets.forEach((trackedBucket, trackedKey) => {
            if (trackedBucket.hits.every((timestamp: number) => now - timestamp >= windowMs)) {
                buckets.delete(trackedKey);
            }
        });
        // Still over (many live keys with long windows): drop the oldest, so the map cannot grow without bound.
        // A Map keeps insertion order, and a key is re-inserted only when it is new.
        if (buckets.size > MAX_TRACKED_KEYS) {
            let excess = buckets.size - MAX_TRACKED_KEYS;
            for (const trackedKey of Array.from(buckets.keys())) {
                if (excess-- <= 0) break;
                if (trackedKey !== key) buckets.delete(trackedKey);
            }
        }
    }

    return {allowed: true, remaining: limit - hits.length, retryAfterSeconds: 0};
}

/**
 * One address per household-sized network, so a limit is not reset by rotating addresses: an IPv4 address as it
 * is, an IPv6 address as its /64 (a home or phone is handed a whole /64 and can use any address in it).
 */
export function normalizeClientAddress(value: string | null | undefined) {
    const address = value?.trim().toLowerCase() ?? "";
    if (!address || address.length > 64 || !/^[0-9a-f:.]+$/.test(address)) return null;
    if (!address.includes(":")) return address;
    // IPv4-mapped IPv6 (::ffff:203.0.113.7) is the IPv4 address.
    const mapped = address.match(/^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/);
    if (mapped) return mapped[1];
    const [head, tail = ""] = address.split("::");
    const left = head ? head.split(":") : [];
    const right = address.includes("::") && tail ? tail.split(":") : [];
    const groups = address.includes("::")
        ? [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill("0"), ...right]
        : left;
    if (groups.length !== 8) return address;
    return `${groups.slice(0, 4).map((group) => group.replace(/^0+(?=.)/, "")).join(":")}::/64`;
}

/**
 * Who a signed-out request is, for the rate limits. The site sits behind Cloudflare, which sets
 * `cf-connecting-ip` to the real client and overwrites whatever the client sent under that name. The first
 * `x-forwarded-for` entry, which this used to read, is whatever the client typed (Cloudflare and nginx append to the
 * header, they do not replace it), so a new made-up value per request was a new allowance each time.
 * Without Cloudflare's header (local, or a direct hit on the origin): the address the proxy itself saw
 * (`x-real-ip`), then the LAST forwarded entry (the nearest proxy's view), never the first.
 */
export function getRequestIdentifier(request: Request) {
    const cloudflare = normalizeClientAddress(request.headers.get("cf-connecting-ip"));
    if (cloudflare) return cloudflare;
    const real = normalizeClientAddress(request.headers.get("x-real-ip"));
    if (real) return real;
    const forwarded = request.headers.get("x-forwarded-for")?.split(",").map((part) => part.trim()).filter(Boolean) ?? [];
    return normalizeClientAddress(forwarded[forwarded.length - 1]) ?? "unknown";
}
