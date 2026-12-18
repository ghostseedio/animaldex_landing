import {createClient} from "@supabase/supabase-js";
import {NextResponse, type NextRequest} from "next/server";
import {readOwnOrderReplay, readSharedOrderReplay} from "@/data/ark-order-replay";
import {getSupabaseAuthKey, getSupabaseUrl} from "@/lib/supabase-http";
import {createSupabaseServerClient} from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET: one order replay for the replay page (`public/ark/replay.html`, lane R2; D-replays-rendering.md §2, §4a).
 *
 *   ?token=<uuid>   a replay by its token (anyone): a card's view token (`ark_order_replay_by_token_v1`, the card's
 *                   `viewer_url`), else a share token (`ark_order_replay_shared_v1`, /ark/replay/<token>). Species only:
 *                   no user id, no order id, no animal name, no owner name. Cached briefly (the same for everyone).
 *   ?order=<id>     the owner's: `ark_order_replay_v1` with the reader's own session (the web's cookie) or the app's
 *                   token (`Authorization: Bearer <access token>`). Never cached.
 *   &lang=<app language>  the player's words (`ark.orderReplay`), English key by key where one is missing.
 *
 * Answers `OrderReplayAnswer` (src/ark-scene/replay-order/answer.ts): the order's words, the file as the row keeps it
 * (base64 + its SHA-256: the page refuses a file whose hash is not the row's), the world it happened in (the wild
 * island's layout then, the voyage's start), the drawn animals' rows (species and model only, from the public read), and
 * the words. `{ok: false, code}`: `off` (switch), `not_here` (no such share, or expired), `not_yours`, `signed_out`,
 * `bad_request`, `unavailable`. The file is read here only for the ids of the animals it draws; the page decodes it.
 */

const PRIVATE = {"Cache-Control": "private, no-store"} as const;
// (A token answer is species only, but a card's view token is not for logs or shared caches: the browser keeps it a minute.)
const SHARED = {"Cache-Control": "private, max-age=60"} as const;
const STATUS: Record<string, number> = {bad_request: 400, signed_out: 401, not_here: 404, not_yours: 404, unavailable: 503, off: 200};

/** The reader's client: the app's token when it sends one, else the web's session cookie. */
function readerClient(request: NextRequest) {
    const auth = request.headers.get("authorization");
    const bearer = auth && /^Bearer [A-Za-z0-9._-]{20,4096}$/.test(auth) ? auth : null;
    if (!bearer) return createSupabaseServerClient();
    const url = getSupabaseUrl();
    const key = getSupabaseAuthKey();
    if (!url || !key) return null;
    return createClient(url, key, {global: {headers: {Authorization: bearer}}, auth: {persistSession: false, autoRefreshToken: false, detectSessionInUrl: false}});
}

export async function GET(request: NextRequest) {
    const q = request.nextUrl.searchParams;
    const token = q.get("token");
    const order = q.get("order");
    const lang = q.get("lang");
    if (token) {
        const answer = await readSharedOrderReplay(token, lang);
        return NextResponse.json(answer, {status: answer.ok ? 200 : STATUS[answer.code] ?? 200, headers: answer.ok || answer.code === "not_here" ? SHARED : PRIVATE});
    }
    if (order) {
        if (request.headers.get("sec-fetch-site") === "cross-site") return NextResponse.json({ok: false, code: "bad_request"}, {status: 403, headers: PRIVATE});
        const client = readerClient(request);
        if (!client) return NextResponse.json({ok: false, code: "unavailable"}, {status: 503, headers: PRIVATE});
        const answer = await readOwnOrderReplay(client, order, lang);
        return NextResponse.json(answer, {status: answer.ok ? 200 : STATUS[answer.code] ?? 200, headers: PRIVATE});
    }
    return NextResponse.json({ok: false, code: "bad_request"}, {status: 400, headers: PRIVATE});
}
