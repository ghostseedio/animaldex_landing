import "server-only";
import {NextResponse, type NextRequest} from "next/server";
import {arkTalkJson, arkTalkRpc} from "@/data/ark-talk";
import {requestHasSupabaseAuthCookie} from "@/lib/supabase/auth-cookie";
import {createSupabasePublicClient, createSupabaseServerClient} from "@/lib/supabase/server";

/**
 * One read of the animals' conversations. Their text is built from public Ark
 * facts and is the same for everyone, so a signed-out answer is cached 5
 * minutes (as `api/ark/ripple`); a signed-in one is not. `{available: false}`
 * until the function exists.
 */
export async function arkDialogueRead(request: NextRequest, name: string, args: Record<string, unknown>) {
    const signedIn = requestHasSupabaseAuthCookie(request.cookies.getAll());
    const client = signedIn ? createSupabaseServerClient() : createSupabasePublicClient();
    if (!client) return arkTalkJson({available: false});
    const {data, missing, failed} = await arkTalkRpc(client, name, args);
    if (failed) return arkTalkJson({error: "unavailable"}, 502);
    if (missing || data === null || data === undefined) return arkTalkJson({available: false});
    return NextResponse.json({available: true, data}, {
        headers: {"Cache-Control": signedIn ? "private, no-store" : "public, s-maxage=300, stale-while-revalidate=600"}
    });
}
