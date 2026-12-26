import {NextResponse} from "next/server";
import {cookies} from "next/headers";
import {ARK_LIVES_SERVER_MAX, decodeArkCaptureLives, isArkLifeId, isMissingArkLivesFunction} from "@/lib/ark-capture-lives";
import {readHalfHearts} from "@/lib/half-hearts-read";
import {requestHasSupabaseAuthCookie} from "@/lib/supabase/auth-cookie";
import {createSupabaseServerClient} from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const HEADERS = {"Cache-Control": "private, no-store"} as const;

/**
 * GET ?captures=<id>,<id>,... (at most 100): whether each of the reader's own cards' animals is alive in the Ark, for
 * the alive tag and the dead chat (3.4 Companions S1, `ark_capture_lives_v1`, as the reader: someone else's capture is
 * simply absent). `{available: false, lives: {}}` signed out or before the function is applied: no tag anywhere. A
 * failure answers 502 so the page backs off.
 */
export async function GET(request: Request) {
    if (!requestHasSupabaseAuthCookie(cookies().getAll())) return NextResponse.json({available: false, lives: {}}, {headers: HEADERS});
    const raw = new URL(request.url).searchParams.get("captures") ?? "";
    const ids = Array.from(new Set(raw.split(",").map((id) => id.trim().toLowerCase()).filter(Boolean)));
    if (!ids.length) return NextResponse.json({available: true, lives: {}}, {headers: HEADERS});
    if (ids.length > ARK_LIVES_SERVER_MAX || !ids.every(isArkLifeId)) return NextResponse.json({available: false, lives: {}}, {status: 400, headers: HEADERS});
    const supabase = createSupabaseServerClient();
    if (!supabase) return NextResponse.json({available: false, lives: {}}, {headers: HEADERS});
    const {data, error} = await supabase.rpc("ark_capture_lives_v1", {p_capture_ids: ids});
    if (error) {
        if (isMissingArkLivesFunction(error)) return NextResponse.json({available: false, lives: {}}, {headers: HEADERS});
        console.warn("[ark] ark_capture_lives_v1 failed", error.message?.slice(0, 200));
        return NextResponse.json({available: false, lives: {}}, {status: 502, headers: HEADERS});
    }
    const lives = decodeArkCaptureLives(data, ids);
    const living = Object.values(lives).filter((life) => life.status === "alive" && (life.hearts ?? 0) > 0);
    const halves = await readHalfHearts(supabase, living.map((life) => life.captureId));
    for (const life of living) if (halves.has(life.captureId)) life.half = true;
    return NextResponse.json({available: true, lives}, {headers: HEADERS});
}
