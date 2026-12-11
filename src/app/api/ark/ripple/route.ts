import {NextResponse, type NextRequest} from "next/server";
import {isMissingArkFunction} from "@/lib/ark-story";
import {requestHasSupabaseAuthCookie} from "@/lib/supabase/auth-cookie";
import {createSupabasePublicClient, createSupabaseServerClient} from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * GET ?kind=<kind's species profile id>: Ark Lite's ripple for one kind (`voyage_ripple_v1`, AnimalDex migration
 * 20270127140000): what it ate, what hunted it, its escapes and misses, rivals for the same prey, and counts then and
 * now, over the last 7 days, from the record. Without `kind`: the week's busiest kinds (the chooser's "Busy this week").
 * Counts by kind only, the same for everyone, so a signed-out answer is cached 5 minutes; a signed-in one also carries
 * the reader's own stepHelped count (`mine`) and is never cached. Decoded by `lib/ark-ripple.ts`.
 *
 * `{available: false}` until the function exists: Ark Lite then shows no ripple.
 */
export async function GET(request: NextRequest) {
    const asked = request.nextUrl.searchParams.get("kind");
    if (asked !== null && !UUID.test(asked)) return NextResponse.json({error: "kind must be a species profile id"}, {status: 400, headers: {"Cache-Control": "public, max-age=86400"}});
    const signedIn = asked !== null && requestHasSupabaseAuthCookie(request.cookies.getAll());
    const supabase = signedIn ? createSupabaseServerClient() : createSupabasePublicClient();
    if (!supabase) return NextResponse.json({available: false}, {headers: {"Cache-Control": "no-store"}});
    const {data, error} = await supabase.rpc("voyage_ripple_v1", {p_kind: asked ? asked.toLowerCase() : null, p_days: 7});
    if (error || !data || typeof data !== "object") {
        if (error && !isMissingArkFunction(error)) console.warn("[ark] voyage_ripple_v1 failed", error.message.slice(0, 200));
        return NextResponse.json({available: false}, {headers: {"Cache-Control": error && isMissingArkFunction(error) ? "public, s-maxage=300" : "no-store"}});
    }
    return NextResponse.json(data, {headers: {"Cache-Control": signedIn ? "private, no-store" : "public, s-maxage=300, stale-while-revalidate=600"}});
}
