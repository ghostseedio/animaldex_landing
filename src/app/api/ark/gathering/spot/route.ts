import {createClient} from "@supabase/supabase-js";
import {NextResponse, type NextRequest} from "next/server";
import {rosterAndWorld, REPLAY_UUID} from "@/data/ark-order-replay";
import {getSupabaseAuthKey, getSupabaseUrl} from "@/lib/supabase-http";
import {createSupabaseServerClient} from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET `?id=<gathering uuid>`: a live gathering for the spot view (lane GATHER-LIVE; `public/ark/replay.html?gathering=`, the apps'
 * card opens it live while it happens and as its recording afterwards). The timeline (`ark_gathering_live_timeline_v1`: species
 * only, a line only once its moment has come), the members' rows from the public read (species and model) and the world it is on.
 * The reader's own client (the app's token, else the web's cookie), so testers see it while the switch is off. Never cached.
 */
const PRIVATE = {"Cache-Control": "private, no-store"} as const;

function readerClient(request: NextRequest) {
    const auth = request.headers.get("authorization");
    const bearer = auth && /^Bearer [A-Za-z0-9._-]{20,4096}$/.test(auth) ? auth : null;
    if (!bearer) return createSupabaseServerClient();
    const url = getSupabaseUrl();
    const key = getSupabaseAuthKey();
    if (!url || !key) return null;
    return createClient(url, key, {global: {headers: {Authorization: bearer}}, auth: {persistSession: false, autoRefreshToken: false, detectSessionInUrl: false}});
}

export async function GET(request: NextRequest) {
    const id = request.nextUrl.searchParams.get("id") ?? "";
    if (!REPLAY_UUID.test(id)) return NextResponse.json({ok: false, code: "bad_request"}, {status: 400, headers: PRIVATE});
    const client = await readerClient(request);
    if (!client) return NextResponse.json({ok: false, code: "unavailable"}, {status: 503, headers: PRIVATE});
    const {data, error} = await client.rpc("ark_gathering_live_timeline_v1", {p_id: id});
    const row = (Array.isArray(data) ? data[0] : data) as Record<string, unknown> | null;
    if (error || !row) return NextResponse.json({ok: false, code: "unavailable"}, {status: 503, headers: PRIVATE});
    if (row.ok !== true) return NextResponse.json({ok: false, code: String(row.reason ?? "not_here")}, {status: row.reason === "not_found" ? 404 : 200, headers: PRIVATE});
    const ids = (Array.isArray(row.members) ? row.members : []).map((m) => (m as {animal_id?: unknown}).animal_id).filter((v): v is string => typeof v === "string");
    const {roster, world} = await rosterAndWorld(ids, typeof row.created_at === "number" ? row.created_at : Date.now());
    return NextResponse.json({ok: true, gathering: row, roster, world}, {headers: PRIVATE});
}
