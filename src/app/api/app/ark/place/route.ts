import {NextResponse} from "next/server";
import {cookies} from "next/headers";
import {isArkLifeId} from "@/lib/ark-capture-lives";
import {decodeArkCapturePlaces, isMissingArkPlaceFunction} from "@/lib/ark-capture-place";
import {requestHasSupabaseAuthCookie} from "@/lib/supabase/auth-cookie";
import {createSupabaseServerClient} from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const HEADERS = {"Cache-Control": "private, no-store"} as const;
const MAX = 100;

/**
 * GET ?captures=<id>,<id>,... (at most 100): where each of the reader's own cards' animals lives (wild / zoo, upkeep,
 * release) and why one is not aboard (3.4 round 3 S7, `ark_capture_place_v2` with v1 as its fallback, as the reader). The alive tag's sheet
 * reads it for the card it opens on. `{available: false, places: {}}` signed out or before the function is applied:
 * the sheet keeps S1's lines only. A failure answers 502.
 */
export async function GET(request: Request) {
    if (!requestHasSupabaseAuthCookie(cookies().getAll())) return NextResponse.json({available: false, places: {}}, {headers: HEADERS});
    const raw = new URL(request.url).searchParams.get("captures") ?? "";
    const ids = Array.from(new Set(raw.split(",").map((id) => id.trim().toLowerCase()).filter(Boolean)));
    if (!ids.length) return NextResponse.json({available: true, places: {}}, {headers: HEADERS});
    if (ids.length > MAX || !ids.every(isArkLifeId)) return NextResponse.json({available: false, places: {}}, {status: 400, headers: HEADERS});
    const supabase = createSupabaseServerClient();
    if (!supabase) return NextResponse.json({available: false, places: {}}, {headers: HEADERS});
    // v2 first (C34-LEVELS: also says when a living wild animal was released from the zoo); a server without it answers v1.
    let {data, error} = await supabase.rpc("ark_capture_place_v2", {p_capture_ids: ids});
    if (error && isMissingArkPlaceFunction(error)) ({data, error} = await supabase.rpc("ark_capture_place_v1", {p_capture_ids: ids}));
    if (error) {
        if (isMissingArkPlaceFunction(error)) return NextResponse.json({available: false, places: {}}, {headers: HEADERS});
        console.warn("[ark] ark_capture_place failed", error.message?.slice(0, 200));
        return NextResponse.json({available: false, places: {}}, {status: 502, headers: HEADERS});
    }
    return NextResponse.json({available: true, places: decodeArkCapturePlaces(data, ids)}, {headers: HEADERS});
}
