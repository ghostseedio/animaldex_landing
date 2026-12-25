import {NextResponse} from "next/server";
import {arkReviveCode, decodeArkCaptureLife, isArkLifeId, isMissingArkLivesFunction} from "@/lib/ark-capture-lives";
import {arkTrialReviveCode} from "@/lib/ark-way-back";
import {createSupabaseServerClient} from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const HEADERS = {"Cache-Control": "private, no-store"} as const;

/**
 * POST {captureId}: revive the card's dead animal with 1 heart (3.4 Companions D5, S2 `ark_revive_with_heart_v1`, as
 * the reader): 5 Credits when there is no spare heart, idempotent per death on the server. Answers
 * `{ok: true, life}` (the new S1 row) or `{ok: false, code}`: not_gone, not_yours, not_revivable (409),
 * insufficient_credits (402), unavailable (503, before the function is applied), failed (502).
 *
 * POST {captureId, with: "trial"}: brought back by a finished Trial instead (`ark_revive_with_trial_v1`), with the same answer;
 * its own refusals are needs_trial and off (409).
 */
export async function POST(request: Request) {
    const supabase = createSupabaseServerClient();
    if (!supabase) return NextResponse.json({ok: false, code: "unavailable"}, {status: 503, headers: HEADERS});
    const {data: {user}} = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ok: false, code: "not_authenticated"}, {status: 401, headers: HEADERS});
    const body = await request.json().catch(() => ({})) as Record<string, unknown>;
    const captureId = typeof body.captureId === "string" ? body.captureId.trim().toLowerCase() : "";
    if (!isArkLifeId(captureId)) return NextResponse.json({ok: false, code: "not_yours"}, {status: 400, headers: HEADERS});
    if (body.with === "trial") {
        const {data, error} = await supabase.rpc("ark_revive_with_trial_v1", {p_capture_id: captureId});
        if (!error) return NextResponse.json({ok: true, life: decodeArkCaptureLife(Array.isArray(data) ? data[0] : data)}, {headers: HEADERS});
        if (isMissingArkLivesFunction(error)) return NextResponse.json({ok: false, code: "unavailable"}, {status: 503, headers: HEADERS});
        const code = arkTrialReviveCode(error.message);
        if (code === "failed") console.warn("[ark] ark_revive_with_trial_v1 failed", error.message?.slice(0, 200));
        return NextResponse.json({ok: false, code}, {status: code === "failed" ? 502 : 409, headers: HEADERS});
    }
    const {data, error} = await supabase.rpc("ark_revive_with_heart_v1", {p_capture_id: captureId});
    if (error) {
        if (isMissingArkLivesFunction(error)) return NextResponse.json({ok: false, code: "unavailable"}, {status: 503, headers: HEADERS});
        const code = arkReviveCode(error.message);
        if (code === "failed") console.warn("[ark] ark_revive_with_heart_v1 failed", error.message?.slice(0, 200));
        const status = code === "insufficient_credits" ? 402 : code === "failed" ? 502 : 409;
        return NextResponse.json({ok: false, code}, {status, headers: HEADERS});
    }
    // S2 answers the card's new S1 row (a one-row table).
    const row = Array.isArray(data) ? data[0] : data;
    const life = decodeArkCaptureLife(row);
    return NextResponse.json({ok: true, life}, {headers: HEADERS});
}

/**
 * GET ?captureId=: where the way back with a Trial stands for the reader's own dead animal (`ark_trial_way_back_v1`): `{ok: true, way}`,
 * the function's own answer, or `{ok: false}` (signed out, not applied yet, failed), which draws nothing.
 */
export async function GET(request: Request) {
    const supabase = createSupabaseServerClient();
    const captureId = new URL(request.url).searchParams.get("captureId")?.trim().toLowerCase() ?? "";
    if (!supabase || !isArkLifeId(captureId)) return NextResponse.json({ok: false}, {headers: HEADERS});
    const {data: {user}} = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ok: false}, {status: 401, headers: HEADERS});
    const {data, error} = await supabase.rpc("ark_trial_way_back_v1", {p_capture_id: captureId});
    if (error && !isMissingArkLivesFunction(error)) console.warn("[ark] ark_trial_way_back_v1 failed", error.message?.slice(0, 200));
    return NextResponse.json(error ? {ok: false} : {ok: true, way: data ?? null}, {headers: HEADERS});
}
