import {NextResponse} from "next/server";
import {cookies} from "next/headers";
import {isArkLifeId} from "@/lib/ark-capture-lives";
import {decodeArkCaptureEarningsRows, isMissingArkEarningsFunction} from "@/lib/ark-earnings";
import {requestHasSupabaseAuthCookie} from "@/lib/supabase/auth-cookie";
import {createSupabaseServerClient} from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const HEADERS = {"Cache-Control": "private, no-store"} as const;
const MAX = 100;

/**
 * GET ?captures=<id>,<id>,... (at most 100): what each of the reader's own cards' wild animals earned (3.4 Phase 2 P2,
 * `ark_capture_earnings_v1`, as the reader). `{available: false, earnings: {}}` signed out, before the function is applied
 * or while the switch is off (no rows): the sheet shows no earnings line. A failure answers 502.
 */
export async function GET(request: Request) {
    if (!requestHasSupabaseAuthCookie(cookies().getAll())) return NextResponse.json({available: false, earnings: {}}, {headers: HEADERS});
    const raw = new URL(request.url).searchParams.get("captures") ?? "";
    const ids = Array.from(new Set(raw.split(",").map((id) => id.trim().toLowerCase()).filter(Boolean)));
    if (!ids.length) return NextResponse.json({available: true, earnings: {}}, {headers: HEADERS});
    if (ids.length > MAX || !ids.every(isArkLifeId)) return NextResponse.json({available: false, earnings: {}}, {status: 400, headers: HEADERS});
    const supabase = createSupabaseServerClient();
    if (!supabase) return NextResponse.json({available: false, earnings: {}}, {headers: HEADERS});
    const {data, error} = await supabase.rpc("ark_capture_earnings_v1", {p_capture_ids: ids});
    if (error) {
        if (isMissingArkEarningsFunction(error)) return NextResponse.json({available: false, earnings: {}}, {headers: HEADERS});
        console.warn("[ark] ark_capture_earnings_v1 failed", error.message?.slice(0, 200));
        return NextResponse.json({available: false, earnings: {}}, {status: 502, headers: HEADERS});
    }
    const earnings = decodeArkCaptureEarningsRows(data, ids);
    return NextResponse.json({available: Array.isArray(data) && data.length > 0, earnings}, {headers: HEADERS});
}
