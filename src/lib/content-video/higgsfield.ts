// Higgsfield image-to-video, ported from the app's species-explainer-video
// edge function (~/AnimalDex/supabase/functions/species-explainer-video):
// presigned upload of the source photo, a price estimate, an idempotent
// submit, and polling the authenticated status URL (its webhooks are
// unsigned, so polling is the only result that cannot be spoofed).

const BASE = "https://api.higgsfield.ai";

export const MOTION_STYLE_SUFFIX =
    "Keep the subject, framing and lighting exactly as in the photo. Natural, believable motion; " +
    "smooth slow camera movement. No text, no captions, no logos, no added people or animals.";

/**
 * The opening shot of a video (seconds 0–5, hook principles 1–4, 10; lane C34-HOOKS 12-12). The clip starts from
 * the animal's real photo, cropped to the planned punch-in, so frame 1 is that real picture.
 */
export const HOOK_STYLE_SUFFIX =
    "This is the opening shot of a vertical video: frame 1 is this exact photo and the animal is already mid-action, " +
    "with strong motion in the first half second (a strike, lunge, burst, head snap, wings or jaws opening, a fast push-in). " +
    "Photoreal wildlife footage, as if filmed by a top nature cinematographer; keep the animal, its species and its markings exactly as in the photo, " +
    "and show only behaviour this species really does. No slow drift, no fade-in, no text, no captions, no logos, no added people or animals.";

/** The opening shot's negative prompt: the motion one, plus the social surface's limit (documentary blood, nothing lingering). */
export const HOOK_NEGATIVE_PROMPT =
    "text, watermark, logo, distorted anatomy, extra limbs, extra heads, morphing, melting, flicker, cartoon, CGI look, " +
    "species change, slow motionless drift, fade from black, lingering open wounds, dismemberment, carcass feeding";

export const MOTION_NEGATIVE_PROMPT =
    "text, watermark, logo, distorted anatomy, extra limbs, extra heads, morphing, melting, flicker, cartoon";

export function higgsfieldAuthorization(): string | null {
    // The console issues an id and a secret; the header joins them. Either
    // variable may already hold the joined "id:secret".
    const combined = [process.env.HIGGSFIELD_API_KEY, process.env.HIGGSFIELD_API_KEY_ID].map((value) => value?.trim()).find((value) => value?.includes(":"));
    if (combined) return `Key ${combined}`;
    const id = process.env.HIGGSFIELD_API_KEY_ID?.trim();
    const secret = process.env.HIGGSFIELD_API_KEY_SECRET?.trim();
    return id && secret ? `Key ${id}:${secret}` : null;
}

export function textToImagePath() {
    return process.env.CONTENT_VIDEO_T2I_PATH?.trim() || process.env.HIGGSFIELD_T2I_PATH?.trim() || "/higgsfield-ai/soul/v2/standard";
}

/** A text-to-image request for a clip's first frame. */
export function keyframePayload(prompt: string) {
    return {prompt: prompt.slice(0, 2400), aspect_ratio: "9:16", resolution: "720p", batch_size: 1};
}

/** The prompt for the second try at a frame that showed the wrong animal. Pure. */
export function redrawPrompt(prompt: string, subject: string, seen: string) {
    return `${prompt} IMPORTANT: it must be unmistakably a ${subject}, exactly as the species looks in life${seen ? `; the last attempt looked like ${seen}, which is wrong` : ""}.`.slice(0, 2400);
}

export type ImagePoll = {status: "pending" | "completed" | "failed"; imageUrl?: string; error?: string};

export async function pollImage(authorization: string, statusUrl: string): Promise<ImagePoll> {
    if (!statusUrl.startsWith(`${BASE}/`)) return {status: "failed", error: "unexpected status URL"};
    const response = await fetch(statusUrl, {headers: {Authorization: authorization}, cache: "no-store", signal: AbortSignal.timeout(30_000)});
    if (!response.ok) return {status: "pending"};
    const body = await response.json() as {status?: string; error?: unknown; images?: Array<{url?: string}>};
    if (body.status === "failed" || body.status === "nsfw" || body.status === "canceled") {
        return {status: "failed", error: String(body.error ?? body.status).slice(0, 200)};
    }
    const imageUrl = body.images?.[0]?.url;
    if (body.status === "completed" && imageUrl) return {status: "completed", imageUrl};
    return {status: "pending"};
}

/** The default opening-shot model: Kling 2.5 Turbo Pro (1080p, $0.0525/s at 12-12), the hook's realism is worth it. */
export const HOOK_I2V_PATH = "/kling-video/v2.5-turbo/pro/image-to-video";

/** A planned hook's opening shot uses the pro model; an older plan's hook clip keeps the standard one unless configured. */
export function imageToVideoPath(isHook: boolean, plannedHook = false) {
    const standard = process.env.CONTENT_VIDEO_I2V_PATH?.trim() || process.env.HIGGSFIELD_I2V_PATH?.trim() || "/kling-video/v2.5-turbo/standard/image-to-video";
    if (!isHook) return standard;
    return process.env.CONTENT_VIDEO_HOOK_I2V_PATH?.trim() || (plannedHook ? HOOK_I2V_PATH : standard);
}

/** Puts a JPEG where Higgsfield can read it; returns the URL to pass as image_url. */
export async function uploadImage(authorization: string, jpeg: Buffer): Promise<string> {
    const response = await fetch(`${BASE}/files/generate-upload-url`, {
        method: "POST",
        headers: {Authorization: authorization, "Content-Type": "application/json"},
        body: JSON.stringify({content_type: "image/jpeg"}),
        signal: AbortSignal.timeout(30_000)
    });
    if (!response.ok) throw new Error(`higgsfield upload url ${response.status}: ${(await response.text()).slice(0, 200)}`);
    const target = await response.json() as {public_url?: string; upload_url?: string; upload_headers?: Record<string, string>};
    if (!target.public_url || !target.upload_url) throw new Error("higgsfield upload url: missing fields");
    // Presigned storage URL: the Higgsfield credentials must NOT be sent here.
    const put = await fetch(target.upload_url, {
        method: "PUT",
        headers: {"Content-Type": "image/jpeg", ...(target.upload_headers ?? {})},
        body: new Uint8Array(jpeg),
        signal: AbortSignal.timeout(60_000)
    });
    if (!put.ok) throw new Error(`higgsfield upload ${put.status}`);
    return target.public_url;
}

/**
 * USD from the estimate endpoint (`{"credits": "1.500", "usd": "0.094"}`).
 * Only USD-named fields: credits read as dollars would wreck the budget.
 */
export function parseEstimateUSD(payload: unknown): number | null {
    const keys = ["usd", "cost_usd", "price_usd"];
    const visit = (value: unknown, depth: number): number | null => {
        if (depth > 4 || value === null || typeof value !== "object") return null;
        const record = value as Record<string, unknown>;
        for (const key of keys) {
            const candidate = record[key];
            const number = typeof candidate === "string" ? Number(candidate) : candidate;
            if (typeof number === "number" && Number.isFinite(number) && number >= 0) return number;
        }
        for (const nested of Object.values(record)) {
            const found = visit(nested, depth + 1);
            if (found !== null) return found;
        }
        return null;
    };
    return visit(payload, 0);
}

export async function estimateUSD(authorization: string, path: string, payload: Record<string, unknown>): Promise<number | null> {
    try {
        const response = await fetch(`${BASE}/estimate${path}`, {
            method: "POST",
            headers: {Authorization: authorization, "Content-Type": "application/json"},
            body: JSON.stringify(payload),
            signal: AbortSignal.timeout(30_000)
        });
        return response.ok ? parseEstimateUSD(await response.json()) : null;
    } catch {
        return null;
    }
}

export async function submit(authorization: string, path: string, payload: Record<string, unknown>, idempotencyKey: string) {
    const response = await fetch(`${BASE}${path}`, {
        method: "POST",
        headers: {
            Authorization: authorization,
            "Content-Type": "application/json",
            // A retried submit must not be billed twice for the same clip.
            "Idempotency-Key": idempotencyKey
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(60_000)
    });
    const body = await response.json().catch(() => ({})) as {request_id?: string; status_url?: string; error?: unknown; detail?: unknown};
    if (!response.ok || !body.request_id) {
        throw new Error(`higgsfield submit ${response.status}: ${JSON.stringify(body.error ?? body.detail ?? "").slice(0, 200)}`);
    }
    return {requestId: body.request_id, statusUrl: body.status_url ?? `${BASE}/requests/${body.request_id}/status`};
}

export type ClipPoll = {status: "pending" | "completed" | "failed"; videoUrl?: string; error?: string};

export async function poll(authorization: string, statusUrl: string): Promise<ClipPoll> {
    // Only ever send the key to Higgsfield itself.
    if (!statusUrl.startsWith(`${BASE}/`)) return {status: "failed", error: "unexpected status URL"};
    const response = await fetch(statusUrl, {headers: {Authorization: authorization}, cache: "no-store", signal: AbortSignal.timeout(30_000)});
    if (!response.ok) return {status: "pending"};
    const body = await response.json() as {status?: string; error?: unknown; video?: {url?: string}};
    if (body.status === "failed" || body.status === "nsfw" || body.status === "canceled") {
        return {status: "failed", error: String(body.error ?? body.status).slice(0, 200)};
    }
    if (body.status === "completed" && body.video?.url) return {status: "completed", videoUrl: body.video.url};
    return {status: "pending"};
}
