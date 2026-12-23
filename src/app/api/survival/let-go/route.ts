import {NextResponse} from "next/server";
import {isArkLifeId} from "@/lib/ark-capture-lives";
import {createSupabaseServerClient} from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const HEADERS = {"Cache-Control": "private, no-store"} as const;

/**
 * POST {captureId}: "Catch another" after a death (`survival_let_go_v1`, as the reader): no saved heart is then spent by
 * itself. Best effort: a server without it answers `ok: false` and the person goes on to the camera all the same.
 */
export async function POST(request: Request) {
    const supabase = createSupabaseServerClient();
    if (!supabase) return NextResponse.json({ok: false}, {status: 503, headers: HEADERS});
    const {data: {user}} = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ok: false}, {status: 401, headers: HEADERS});
    const body = await request.json().catch(() => ({})) as Record<string, unknown>;
    const captureId = typeof body.captureId === "string" ? body.captureId.trim().toLowerCase() : "";
    if (!isArkLifeId(captureId)) return NextResponse.json({ok: false}, {status: 400, headers: HEADERS});
    const {error} = await supabase.rpc("survival_let_go_v1", {p_capture_id: captureId});
    if (error) console.warn("[survival] survival_let_go_v1 failed", error.message?.slice(0, 200));
    return NextResponse.json({ok: !error}, {headers: HEADERS});
}
