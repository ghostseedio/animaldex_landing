import {NextResponse} from "next/server";
import {cookies} from "next/headers";
import {isArkLifeId} from "@/lib/ark-capture-lives";
import {isMissingArkFunction} from "@/lib/ark-story";
import {requestHasSupabaseAuthCookie} from "@/lib/supabase/auth-cookie";
import {createSupabaseServerClient} from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const HEADERS = {"Cache-Control": "private, no-store"} as const;

/**
 * GET ?capture=<id>: the Survival panel's read for one of the reader's own cards (`survival_card_v1`, as the reader),
 * passed on as the server wrote it (`lib/survival.ts` decodes it). `{card: null}` signed out, before the function is
 * applied, or while `survival_flow` is off for the person: the page is then today's. A failure answers 502.
 */
export async function GET(request: Request) {
    const id = (new URL(request.url).searchParams.get("capture") ?? "").trim().toLowerCase();
    if (!isArkLifeId(id) || !requestHasSupabaseAuthCookie(cookies().getAll())) return NextResponse.json({card: null}, {headers: HEADERS});
    const supabase = createSupabaseServerClient();
    if (!supabase) return NextResponse.json({card: null}, {headers: HEADERS});
    const {data, error} = await supabase.rpc("survival_card_v1", {p_capture_id: id});
    if (error) {
        if (isMissingArkFunction(error)) return NextResponse.json({card: null}, {headers: HEADERS});
        console.warn("[survival] survival_card_v1 failed", error.message?.slice(0, 200));
        return NextResponse.json({card: null}, {status: 502, headers: HEADERS});
    }
    return NextResponse.json({card: data ?? null}, {headers: HEADERS});
}
