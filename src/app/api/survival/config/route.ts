import {NextResponse} from "next/server";
import {cookies} from "next/headers";
import {isMissingArkFunction} from "@/lib/ark-story";
import {requestHasSupabaseAuthCookie} from "@/lib/supabase/auth-cookie";
import {createSupabaseServerClient} from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const HEADERS = {"Cache-Control": "private, no-store"} as const;
const OFF = {flow: false, economy: false, proUpkeep: false, explainerSeen: false};

async function signedInClient() {
    if (!requestHasSupabaseAuthCookie(cookies().getAll())) return null;
    const supabase = createSupabaseServerClient();
    if (!supabase) return null;
    const {data: {user}} = await supabase.auth.getUser();
    return user ? supabase : null;
}

/**
 * GET: is `survival_flow` on for the signed-in reader, and have they seen the Ark explainer (`survival_config_v1`).
 * Signed out, an error or before the function is applied: all off, and the website is today's.
 */
export async function GET() {
    const supabase = await signedInClient();
    if (!supabase) return NextResponse.json(OFF, {headers: HEADERS});
    const {data, error} = await supabase.rpc("survival_config_v1");
    if (error) {
        if (!isMissingArkFunction(error)) console.warn("[survival] survival_config_v1 failed", error.message?.slice(0, 200));
        return NextResponse.json(OFF, {headers: HEADERS});
    }
    const config = data as {flow?: unknown; economy?: unknown; pro_upkeep?: unknown; explainer_seen?: unknown} | null;
    return NextResponse.json({flow: config?.flow === true, economy: config?.economy === true, proUpkeep: config?.pro_upkeep === true, explainerSeen: config?.explainer_seen === true}, {headers: HEADERS});
}

/** POST: the explainer has been shown to this account (`survival_explainer_seen_v1`). */
export async function POST() {
    const supabase = await signedInClient();
    if (!supabase) return NextResponse.json({ok: false}, {status: 401, headers: HEADERS});
    const {error} = await supabase.rpc("survival_explainer_seen_v1");
    return NextResponse.json({ok: !error}, {headers: HEADERS});
}
