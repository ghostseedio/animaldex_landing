import {NextResponse} from "next/server";
import {cookies} from "next/headers";
import {isMissingArkFunction} from "@/lib/ark-story";
import {requestHasSupabaseAuthCookie} from "@/lib/supabase/auth-cookie";
import {createSupabaseServerClient} from "@/lib/supabase/server";
import {decodeZooWait} from "@/lib/zoo-wait";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PRIVATE = {"Cache-Control": "private, no-store"} as const;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** While the database does not have the function yet, it is not asked again for this long. */
const MISSING_MS = 5 * 60_000;
let missingUntil = 0;

/**
 * GET `?capture=<id>`: how long the reader's own zoo animal still waits for its release (`zoo_wait_v1`, asked as the reader; it decides
 * who waits). `{wait: null}` for every other animal, signed out, and before the function is there. A failure answers 502. Read only.
 */
export async function GET(request: Request) {
    const none = (status = 200) => NextResponse.json({wait: null}, {status, headers: PRIVATE});
    const capture = new URL(request.url).searchParams.get("capture")?.trim().toLowerCase() ?? "";
    if (!UUID.test(capture)) return none(400);
    if (Date.now() < missingUntil || !requestHasSupabaseAuthCookie(cookies().getAll())) return none();
    const supabase = createSupabaseServerClient();
    if (!supabase) return none();
    const {data, error} = await supabase.rpc("zoo_wait_v1", {p_capture: capture});
    if (error) {
        if (isMissingArkFunction(error)) {
            missingUntil = Date.now() + MISSING_MS;
            return none();
        }
        console.warn("[ark] zoo_wait_v1 failed", error.message.slice(0, 200));
        return none(502);
    }
    return NextResponse.json({wait: decodeZooWait(data)}, {headers: PRIVATE});
}
