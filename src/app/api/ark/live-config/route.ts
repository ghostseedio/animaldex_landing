import {NextResponse} from "next/server";
import {cookies} from "next/headers";
import {LIVE_OFF, liveConfigOf, liveDev, liveDevActs, liveDevUser, readReachable} from "@/lib/ark-live-config";
import {requestHasSupabaseAuthCookie} from "@/lib/supabase/auth-cookie";
import {createSupabasePublicClient, createSupabaseServerClient} from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PRIVATE = {"Cache-Control": "private, no-store"} as const;
const PUBLIC = {"Cache-Control": "public, max-age=30, s-maxage=30"} as const;

/**
 * GET: where ark-control is and whether control is on (contract §5; lane PC-WEB-UI): `{reachable, on, url, presence,
 * hunting, pvp, signatures, mating}` from `voyage_player_status_v1()` and ark-control's `/health`, so switching needs
 * no rebuild; plus `{allowed, reason}` from `voyage_control_allowed_v1()` for a signed-in reader (`getUser()` first),
 * whose act flags then come from that own answer. Nothing in it tells that the private list exists.
 *
 * A signed-in reader's answer is `private, no-store`; everyone else's is cached 30 s. Any error reads as off.
 *
 * Development only: `ARK_LIVE_DEV=1` (`lib/ark-live-config.ts` liveDev) answers a signed-in reader allowed, with every
 * act flag off (stage 1: walking), against a local ark-control's health; with `ARK_LIVE_DEV_USER` too, signed out.
 */
export async function GET() {
    const reachable = await readReachable();
    if (liveDevUser()) return NextResponse.json(liveConfigOf(reachable, {on: false}, {allowed: true, ...liveDevActs()}), {headers: PRIVATE});
    const signedIn = requestHasSupabaseAuthCookie(cookies().getAll());
    if (signedIn) {
        const supabase = createSupabaseServerClient();
        const user = supabase ? (await supabase.auth.getUser().catch(() => null))?.data.user ?? null : null;
        if (supabase && user) {
            if (liveDev()) return NextResponse.json(liveConfigOf(reachable, {on: false}, {allowed: true, ...liveDevActs()}), {headers: PRIVATE});
            const [status, own] = await Promise.all([supabase.rpc("voyage_player_status_v1"), supabase.rpc("voyage_control_allowed_v1")]);
            if (status.error || own.error) return NextResponse.json({...LIVE_OFF, reachable, allowed: false, reason: "off"}, {headers: PRIVATE});
            return NextResponse.json(liveConfigOf(reachable, status.data, own.data), {headers: PRIVATE});
        }
    }
    const anon = createSupabasePublicClient();
    const status = anon ? await anon.rpc("voyage_player_status_v1") : null;
    if (!status || status.error) return NextResponse.json({...LIVE_OFF, reachable}, {headers: signedIn ? PRIVATE : PUBLIC});
    return NextResponse.json(liveConfigOf(reachable, status.data, undefined), {headers: signedIn ? PRIVATE : PUBLIC});
}
