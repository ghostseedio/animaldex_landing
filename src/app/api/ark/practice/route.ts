import {NextResponse} from "next/server";
import {cookies} from "next/headers";
import {readPracticeAllowed, readPracticeTrial, type PracticeConfigReader} from "@/lib/ark-practice-gate";
import {requestHasSupabaseAuthCookie} from "@/lib/supabase/auth-cookie";
import {createSupabaseServerClient, createSupabaseServiceClient} from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const HEADERS = {"Cache-Control": "private, no-store"} as const;

/**
 * GET: whether the signed-in reader may use the Ark's practice mode (decision 534): `{practice: boolean}`, and nothing
 * else. Their id is checked on the server against the private `voyage_config.player_control_allow` list, read with the
 * service key; the list never leaves the server. Signed out, not on the list, or any error: `{practice: false}`.
 *
 * Decision 541: the allow-list alone gates it (practice writes nothing and never reaches the engine). A signed-in reader
 * off the list gets exactly what a listed one would if practice were off: the same `{practice: false}`, status and path
 * (both always make the one service read), so nothing tells the list's members apart.
 *
 * Development only: `ARK_PRACTICE_DEV=1` in the server's environment answers true (fixtures have no signed-in reader).
 *
 * SURFACES resume15: `trial` (`readPracticeTrial`, the public `practice_trial` switch): anyone may "Try steering", signed
 * out too. The same for every reader, so it tells nobody anything about the list.
 */
export async function GET() {
    const service = createSupabaseServiceClient();
    const trial = await readPracticeTrial(service as unknown as PracticeConfigReader | null);
    const answer = (practice: boolean) => NextResponse.json({practice, trial}, {headers: HEADERS});
    if (process.env.NODE_ENV === "development" && process.env.ARK_PRACTICE_DEV === "1") return answer(true);
    if (!requestHasSupabaseAuthCookie(cookies().getAll())) return answer(false);
    const supabase = createSupabaseServerClient();
    if (!supabase || !service) return answer(false);
    const {data: {user}} = await supabase.auth.getUser();
    if (!user) return answer(false);
    return answer(await readPracticeAllowed(service as unknown as PracticeConfigReader, user.id));
}
