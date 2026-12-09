import {NextResponse} from "next/server";
import {createSupabaseServerClient} from "@/lib/supabase/server";
import {hasAuthCookie} from "@/lib/viewer";
import {isSameOriginBrowserRequest} from "@/lib/comparison-generation-guard";
import {ASK_NEXT_TYPES} from "@/lib/ask-animaldex/next-chip";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * A tap on the one "what's next" chip under an animal's reply (3.4 C34-TALK;
 * `lib/ask-animaldex/next-chip.ts`). It is kept (`record_animal_chat_next_tap_v1`,
 * AnimalDex 20270123150000), so an offer they let pass is not made again by
 * that animal and /admin/chat-uses can count taps per type. Runs as them.
 *
 * Best effort in every way: until the migration is live the RPC is missing,
 * and a missing function, a signed-out reader or a failed write all answer
 * 200 `{recorded: false}`. The chip never waits on this and never shows an error.
 */

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HEADERS = {"Cache-Control": "private, no-store"} as const;

const none = () => NextResponse.json({recorded: false}, {headers: HEADERS});

export async function POST(request: Request) {
    if (!isSameOriginBrowserRequest(request)) return NextResponse.json({recorded: false, error: "forbidden"}, {status: 403, headers: HEADERS});
    if (!hasAuthCookie()) return none();
    const body = await request.json().catch(() => null) as {type?: unknown; speciesProfileId?: unknown; captureId?: unknown} | null;
    const type = typeof body?.type === "string" ? body.type.trim().toLowerCase() : "";
    const speciesProfileId = typeof body?.speciesProfileId === "string" && UUID_PATTERN.test(body.speciesProfileId.trim())
        ? body.speciesProfileId.trim()
        : null;
    const captureId = typeof body?.captureId === "string" && UUID_PATTERN.test(body.captureId.trim()) ? body.captureId.trim() : null;
    if (!(ASK_NEXT_TYPES as readonly string[]).includes(type) || !speciesProfileId) return none();
    try {
        const supabase = createSupabaseServerClient();
        if (!supabase) return none();
        const {data: {user}} = await supabase.auth.getUser();
        if (!user) return none();
        const {data, error} = await supabase.rpc("record_animal_chat_next_tap_v1", {
            p_species_profile_id: speciesProfileId,
            p_type: type,
            p_capture_id: captureId,
            p_surface: "web"
        });
        // A missing function (the migration is not applied) or any failure: nothing to say.
        return NextResponse.json({recorded: !error && data === true}, {headers: HEADERS});
    } catch {
        return none();
    }
}
