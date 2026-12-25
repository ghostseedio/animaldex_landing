import {NextResponse, type NextRequest} from "next/server";
import {isArkKind} from "@/data/ark-kinds";
import {readArkShared, type ArkSharedAnswer} from "@/lib/ark-shared-answer";
import {isMissingArkFunction} from "@/lib/ark-story";
import {requestHasSupabaseAuthCookie} from "@/lib/supabase/auth-cookie";
import {createSupabasePublicClient, createSupabaseServerClient} from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const OFF = {available: false};
/** Counts over seven days, by kind: five minutes. */
const KEPT = {freshS: 300, staleS: 600};

/**
 * GET ?kind=<kind's species profile id>: Ark Lite's ripple for one kind (`voyage_ripple_v1`, AnimalDex migration
 * 20270127140000): what it ate, what hunted it, its escapes and misses, rivals for the same prey, and counts then and
 * now, over the last 7 days, from the record. Without `kind`: the week's busiest kinds (the chooser's "Busy this week").
 * Counts by kind only, the same for everyone, so signed-out visitors share one answer per kind for 5 minutes
 * (`lib/ark-shared-answer.ts`); a signed-in one also carries the reader's own stepHelped count (`mine`), is asked for that
 * request alone and is never kept. An id that is no kind of ours (`data/ark-kinds.ts`) is answered but not kept.
 * Decoded by `lib/ark-ripple.ts`.
 *
 * `{available: false}` until the function exists: Ark Lite then shows no ripple.
 */
export async function GET(request: NextRequest) {
    const asked = request.nextUrl.searchParams.get("kind");
    if (asked !== null && !UUID.test(asked)) return NextResponse.json({error: "kind must be a species profile id"}, {status: 400, headers: {"Cache-Control": "public, max-age=86400"}});
    const kind = asked ? asked.toLowerCase() : null;
    const args = {p_kind: kind, p_days: 7};
    if (kind && requestHasSupabaseAuthCookie(request.cookies.getAll())) return answerOf(await ask(createSupabaseServerClient(), args), true);
    const shared = kind === null || (await isArkKind(kind));
    return answerOf(shared ? await readArkShared("voyage_ripple_v1", {label: kind ?? "busy", args: () => args, ...KEPT}) : await ask(createSupabasePublicClient(), args), false);
}

/** One read for this request alone. */
async function ask(supabase: ReturnType<typeof createSupabaseServerClient>, args: {p_kind: string | null; p_days: number}): Promise<ArkSharedAnswer | null> {
    if (!supabase) return null;
    const {data, error} = await supabase.rpc("voyage_ripple_v1", args);
    if (error && !isMissingArkFunction(error)) console.warn("[ark] voyage_ripple_v1 failed", error.message.slice(0, 200));
    return {data, error};
}

function answerOf(read: ArkSharedAnswer | null, own: boolean) {
    if (!read) return NextResponse.json(OFF, {headers: {"Cache-Control": "no-store"}});
    const {data, error} = read;
    if (error || !data || typeof data !== "object") {
        return NextResponse.json(OFF, {headers: {"Cache-Control": own ? "private, no-store" : error && isMissingArkFunction(error) ? "public, s-maxage=300" : "no-store"}});
    }
    return NextResponse.json(data, {headers: {"Cache-Control": own ? "private, no-store" : "public, s-maxage=300, stale-while-revalidate=600"}});
}
