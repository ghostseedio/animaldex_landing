import {NextResponse} from "next/server";
import {cookies} from "next/headers";
import {ARK_STORY_META_MAX, decodeArkStoryMeta, isArkLifeId, isMissingArkLivesFunction} from "@/lib/ark-capture-lives";
import {requestHasSupabaseAuthCookie} from "@/lib/supabase/auth-cookie";
import {createSupabaseServerClient} from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const HEADERS = {"Cache-Control": "private, no-store"} as const;

/**
 * GET ?messages=<id>,<id>,... (at most 200): the Ark story and farewell messages' meta (3.4 Companions C5,
 * `ark_story_meta_v1`, as the reader: only their own messages answer): the animal ("From the Ark" opens Ark Lite on
 * it), the card, and the stat points the moment earned, one chip per stat. Signed out, or a server without the
 * function: `{available: false, meta: []}` (no chips; the label still shows). A failure answers 502.
 */
export async function GET(request: Request) {
    if (!requestHasSupabaseAuthCookie(cookies().getAll())) return NextResponse.json({available: false, meta: []}, {headers: HEADERS});
    const raw = new URL(request.url).searchParams.get("messages") ?? "";
    const ids = Array.from(new Set(raw.split(",").map((id) => id.trim().toLowerCase()).filter(Boolean)));
    if (!ids.length) return NextResponse.json({available: true, meta: []}, {headers: HEADERS});
    if (ids.length > ARK_STORY_META_MAX || !ids.every(isArkLifeId)) return NextResponse.json({available: false, meta: []}, {status: 400, headers: HEADERS});
    const supabase = createSupabaseServerClient();
    if (!supabase) return NextResponse.json({available: false, meta: []}, {headers: HEADERS});
    const {data, error} = await supabase.rpc("ark_story_meta_v1", {p_message_ids: ids});
    if (error) {
        if (isMissingArkLivesFunction(error)) return NextResponse.json({available: false, meta: []}, {headers: HEADERS});
        console.warn("[ark] ark_story_meta_v1 failed", error.message?.slice(0, 200));
        return NextResponse.json({available: false, meta: []}, {status: 502, headers: HEADERS});
    }
    return NextResponse.json({available: true, meta: Object.values(decodeArkStoryMeta(data))}, {headers: HEADERS});
}
