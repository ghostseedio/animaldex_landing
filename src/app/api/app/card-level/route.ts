import {NextResponse} from "next/server";
import {cookies} from "next/headers";
import {
    LESSON_SOURCES,
    decodeCardLevel,
    decodeCardXpWeights,
    decodeLessonXp,
    isCardLevelId,
    isMissingCardLevelFunction,
    type LessonSource
} from "@/lib/card-level";
import {decodeCardLevelPerks} from "@/lib/card-level-perks";
import {requestHasSupabaseAuthCookie} from "@/lib/supabase/auth-cookie";
import {createSupabasePublicClient, createSupabaseServerClient} from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PRIVATE = {"Cache-Control": "private, no-store"} as const;
const NONE = {available: false, level: null, weights: null} as const;

/**
 * Card levels (3.4 lane C34-LEVELS; CONTRACT-NOTES "Card levels").
 *
 * GET ?capture=<id>: the signed-in reader's `capture_level_v1(capture)`: on their own card its XP, level and steps (read /
 * trained / Trial / Power / the Ark), always with the server's `weights`; on anyone else's card (or signed out) only the
 * weights, so the Level sheet opens in its general mode. `{available: false}` before the migration (PGRST202) or on a
 * failure: the sheet then has no numbers, the chip keeps the feed's XP.
 * GET ?weights=1: `card_xp_weights_v1()` alone (public: the same for everyone, never hard-coded on a client).
 * POST {captureId, source}: `capture_lesson_xp_v1` (once per card and source; an own, visible card only): reading the
 * lesson (`read_lesson`) or watching its video (`watched_lesson_video`). `{ok: true, result: {awarded, already, reason,
 * totalXp, level}}`, or `{ok: false}`; a missing function answers `{ok: false, missing: true}` (the caller skips).
 */
export async function GET(request: Request) {
    const params = new URL(request.url).searchParams;
    const capture = params.get("capture")?.trim().toLowerCase() ?? null;
    const signedIn = requestHasSupabaseAuthCookie(cookies().getAll());

    // GET ?perks=<capture>: the level sheet's "What each level gives" (`card_level_perks_v1`, lane LEVEL-PERKS 2026-12-19): this card's
    // perks now and at their next step, the switches, today's films and photos. `{available: false}` before the migration or on a failure
    // (the sheet then shows the table).
    const perksCapture = params.get("perks")?.trim().toLowerCase() ?? null;
    if (perksCapture) {
        const supabase = isCardLevelId(perksCapture) && signedIn ? createSupabaseServerClient() : null;
        if (!supabase) return NextResponse.json({available: false, perks: null}, {headers: PRIVATE});
        const {data, error} = await supabase.rpc("card_level_perks_v1", {p_capture_id: perksCapture});
        const perks = error ? null : decodeCardLevelPerks(data);
        if (error && !isMissingCardLevelFunction(error) && !/card_level_perks_v1/.test(error.message ?? "")) console.warn("[levels] card_level_perks_v1 failed", error.message?.slice(0, 200));
        return NextResponse.json({available: perks !== null, perks}, {headers: PRIVATE});
    }

    if (capture && isCardLevelId(capture) && signedIn) {
        const supabase = createSupabaseServerClient();
        if (supabase) {
            const {data, error} = await supabase.rpc("capture_level_v1", {p_capture_id: capture});
            if (!error) {
                const level = decodeCardLevel(data);
                if (level) return NextResponse.json({available: true, level, weights: level.weights}, {headers: PRIVATE});
            } else if (!isMissingCardLevelFunction(error)) {
                console.warn("[levels] capture_level_v1 failed", error.message?.slice(0, 200));
                return NextResponse.json(NONE, {status: 502, headers: PRIVATE});
            }
        }
    }

    // General mode (or no own read): the weights alone.
    const supabase = createSupabasePublicClient();
    if (!supabase) return NextResponse.json(NONE, {headers: PRIVATE});
    const {data, error} = await supabase.rpc("card_xp_weights_v1");
    if (error) {
        if (!isMissingCardLevelFunction(error)) console.warn("[levels] card_xp_weights_v1 failed", error.message?.slice(0, 200));
        return NextResponse.json(NONE, {status: isMissingCardLevelFunction(error) ? 200 : 502, headers: PRIVATE});
    }
    const weights = decodeCardXpWeights(data);
    return NextResponse.json({available: weights !== null, level: null, weights}, {headers: {"Cache-Control": "public, max-age=60"}});
}

export async function POST(request: Request) {
    const supabase = createSupabaseServerClient();
    if (!supabase) return NextResponse.json({ok: false}, {status: 503, headers: PRIVATE});
    const {data: {user}} = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ok: false}, {status: 401, headers: PRIVATE});
    const body = await request.json().catch(() => ({})) as Record<string, unknown>;
    const captureId = typeof body.captureId === "string" ? body.captureId.trim().toLowerCase() : "";
    const source = LESSON_SOURCES.find((value) => value === body.source) as LessonSource | undefined;
    if (!isCardLevelId(captureId) || !source) return NextResponse.json({ok: false}, {status: 400, headers: PRIVATE});

    const {data, error} = await supabase.rpc("capture_lesson_xp_v1", {p_capture_id: captureId, p_source: source});
    if (error) {
        if (isMissingCardLevelFunction(error)) return NextResponse.json({ok: false, missing: true}, {headers: PRIVATE});
        console.warn("[levels] capture_lesson_xp_v1 failed", error.message?.slice(0, 200));
        return NextResponse.json({ok: false}, {status: 502, headers: PRIVATE});
    }
    const result = decodeLessonXp(data);
    return NextResponse.json(result ? {ok: true, result} : {ok: false}, {status: result ? 200 : 502, headers: PRIVATE});
}
