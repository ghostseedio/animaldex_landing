import {NextResponse} from "next/server";
import {cookies} from "next/headers";
import {isMissingArkFunction} from "@/lib/ark-story";
import {requestHasSupabaseAuthCookie} from "@/lib/supabase/auth-cookie";
import {createSupabaseServerClient} from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PRIVATE = {"Cache-Control": "private, no-store"} as const;
/** While the database does not have the function yet, it is not asked again for this long. */
const MISSING_MS = 5 * 60_000;
let missingUntil = 0;

/**
 * GET: whether the "Battle" button on an animal post is there for the reader (`ark_battle_on_v1`, asked as the reader). `{on: false}` signed
 * out and before the function is there. A failure answers 502. Read only.
 */
export async function GET() {
    const off = (status = 200) => NextResponse.json({on: false}, {status, headers: PRIVATE});
    if (Date.now() < missingUntil || !requestHasSupabaseAuthCookie(cookies().getAll())) return off();
    const supabase = createSupabaseServerClient();
    if (!supabase) return off();
    const {data, error} = await supabase.rpc("ark_battle_on_v1");
    if (error) {
        if (isMissingArkFunction(error)) {
            missingUntil = Date.now() + MISSING_MS;
            return off();
        }
        console.warn("[ark] ark_battle_on_v1 failed", error.message.slice(0, 200));
        return off(502);
    }
    return NextResponse.json({on: data === true}, {headers: PRIVATE});
}
