import {NextResponse} from "next/server";
import {arkReviveCode, decodeArkCaptureLife, isArkLifeId, isMissingArkLivesFunction} from "@/lib/ark-capture-lives";
import {createSupabaseServerClient} from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const HEADERS = {"Cache-Control": "private, no-store"} as const;

/**
 * POST {captureId}: revive the card's dead animal with 1 heart (3.4 Companions D5, S2 `ark_revive_with_heart_v1`, as
 * the reader): 5 Credits when there is no spare heart, idempotent per death on the server. Answers
 * `{ok: true, life}` (the new S1 row) or `{ok: false, code}`: not_gone, not_yours, not_revivable (409),
 * insufficient_credits (402), unavailable (503, before the function is applied), failed (502).
 */
export async function POST(request: Request) {
    const supabase = createSupabaseServerClient();
    if (!supabase) return NextResponse.json({ok: false, code: "unavailable"}, {status: 503, headers: HEADERS});
    const {data: {user}} = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ok: false, code: "not_authenticated"}, {status: 401, headers: HEADERS});
    const body = await request.json().catch(() => ({})) as Record<string, unknown>;
    const captureId = typeof body.captureId === "string" ? body.captureId.trim().toLowerCase() : "";
    if (!isArkLifeId(captureId)) return NextResponse.json({ok: false, code: "not_yours"}, {status: 400, headers: HEADERS});
    const {data, error} = await supabase.rpc("ark_revive_with_heart_v1", {p_capture_id: captureId});
    if (error) {
        if (isMissingArkLivesFunction(error)) return NextResponse.json({ok: false, code: "unavailable"}, {status: 503, headers: HEADERS});
        const code = arkReviveCode(error.message);
        if (code === "failed") console.warn("[ark] ark_revive_with_heart_v1 failed", error.message?.slice(0, 200));
        const status = code === "insufficient_credits" ? 402 : code === "failed" ? 502 : 409;
        return NextResponse.json({ok: false, code}, {status, headers: HEADERS});
    }
    const row = Array.isArray(data) ? data[0] : data;
    // (A function that answers its refusal as a row, `{error: "insufficient_credits"}`, rather than raising it.)
    const refusal = row && typeof row === "object" ? (row as Record<string, unknown>).error ?? (row as Record<string, unknown>).code : null;
    if (typeof refusal === "string" && !(row as Record<string, unknown>).status) {
        const code = arkReviveCode(refusal);
        return NextResponse.json({ok: false, code}, {status: code === "insufficient_credits" ? 402 : code === "failed" ? 502 : 409, headers: HEADERS});
    }
    const life = decodeArkCaptureLife(row);
    return NextResponse.json({ok: true, life}, {headers: HEADERS});
}
