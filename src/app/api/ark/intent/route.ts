import {NextResponse} from "next/server";
import {createSupabaseServerClient} from "@/lib/supabase/server";
import {loadAppFeatureFlags} from "@/data/app-feature-flags";
import {arkIntentGet, arkIntentPost} from "@/lib/ark-intent-route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const HEADERS = {"Cache-Control": "private, no-store"} as const;

const deps = () => ({
    client: createSupabaseServerClient(),
    flags: loadAppFeatureFlags
});

/**
 * Animal Bond (lib/ark-intent-route.ts): POST `{capture_id, intent, request_id}` puts one intent for the signed-in
 * reader's own animal; GET `?capture_id=` lists how today's and yesterday's went. Both run the RPC under the reader's
 * own session, and nothing happens with `bond_chat_intents` off.
 */
export async function POST(request: Request) {
    const {status, body} = await arkIntentPost(request, deps());
    return NextResponse.json(body, {status, headers: HEADERS});
}

export async function GET(request: Request) {
    const {status, body} = await arkIntentGet(request, deps());
    return NextResponse.json(body, {status, headers: HEADERS});
}
