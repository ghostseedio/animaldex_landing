import {NextResponse} from "next/server";
import {decodeMissionsBoard, isMissingMissionsFunction} from "@/lib/missions-v2";
import {createSupabaseServerClient} from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PRIVATE = {"Cache-Control": "private, no-store"} as const;
const TIME_ZONE = /^[A-Za-z0-9_+\-/]{1,64}$/;

/**
 * Missions v2 (3.4 lane C34-MISSIONS): the signed-in reader's whole board in ONE call, `missions_v2(p_tz)`. It refreshes the
 * progress AND pays what was done (idempotent: a second call pays nothing), so it is a POST. Answers
 * `{ok: true, userId, board}` (the server's board as sent: Today, This week, Milestones, the next card, what this call paid),
 * `{ok: false, missing: true}` before the function exists, `{ok: false}` on a failure or a board that is not one.
 * The screen shows its own cached board first and never waits for this.
 */
export async function POST(request: Request) {
    const supabase = createSupabaseServerClient();
    if (!supabase) return NextResponse.json({ok: false}, {status: 503, headers: PRIVATE});
    const {data: {user}} = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ok: false}, {status: 401, headers: PRIVATE});

    const body = await request.json().catch(() => ({})) as Record<string, unknown>;
    const tz = typeof body.tz === "string" && TIME_ZONE.test(body.tz.trim()) ? body.tz.trim() : "UTC";

    const {data, error} = await supabase.rpc("missions_v2", {p_tz: tz});
    if (error) {
        if (isMissingMissionsFunction(error)) return NextResponse.json({ok: false, missing: true}, {headers: PRIVATE});
        console.warn("[missions] missions_v2 failed", error.message?.slice(0, 200));
        return NextResponse.json({ok: false}, {status: 502, headers: PRIVATE});
    }
    if (!decodeMissionsBoard(data)) return NextResponse.json({ok: false}, {status: 502, headers: PRIVATE});
    return NextResponse.json({ok: true, userId: user.id, board: data}, {headers: PRIVATE});
}
