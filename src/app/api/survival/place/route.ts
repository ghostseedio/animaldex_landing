import {NextResponse} from "next/server";
import {isArkLifeId} from "@/lib/ark-capture-lives";
import {isMissingArkFunction} from "@/lib/ark-story";
import {createSupabaseServerClient} from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const HEADERS = {"Cache-Control": "private, no-store"} as const;

/** POST {captureId, place: "home" | "wild"}: move a house animal (`survival_set_place_v1`, as the reader). */
export async function POST(request: Request) {
    const supabase = createSupabaseServerClient();
    if (!supabase) return NextResponse.json({ok: false, code: "unavailable"}, {status: 503, headers: HEADERS});
    const {data: {user}} = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ok: false, code: "not_authenticated"}, {status: 401, headers: HEADERS});
    const body = await request.json().catch(() => ({})) as Record<string, unknown>;
    const captureId = typeof body.captureId === "string" ? body.captureId.trim().toLowerCase() : "";
    const place = body.place === "home" || body.place === "wild" ? body.place : null;
    if (!isArkLifeId(captureId) || !place) return NextResponse.json({ok: false, code: "failed"}, {status: 400, headers: HEADERS});
    const {error} = await supabase.rpc("survival_set_place_v1", {p_capture_id: captureId, p_place: place});
    if (error) {
        if (isMissingArkFunction(error)) return NextResponse.json({ok: false, code: "unavailable"}, {status: 503, headers: HEADERS});
        console.warn("[survival] survival_set_place_v1 failed", error.message?.slice(0, 200));
        return NextResponse.json({ok: false, code: "failed"}, {status: 409, headers: HEADERS});
    }
    return NextResponse.json({ok: true}, {headers: HEADERS});
}
