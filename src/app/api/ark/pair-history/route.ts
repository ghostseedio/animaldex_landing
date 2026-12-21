import {NextResponse} from "next/server";
import {isMissingArkFunction} from "@/lib/ark-story";
import {createSupabasePublicClient} from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * HOTSPOT-STAGING: GET ?ids=<animal id>,<animal id>,...: what these Ark animals (2 to 12, the ones the camera found at a
 * waterhole, a fruit tree, a roost or a display ground) really share, pair by pair: their ties both ways and the last 7
 * days' events between them (`ark_pair_history_v1`, AnimalDex 20270282100000). Public and the same for everyone: animal ids,
 * kinds of event, counts and times, never a person. Passed on as the server wrote it; the scene decodes it
 * (`ark-scene/hotspots/drama.ts` decodePairHistory). `{ok: false, available: false}` until the function exists or while its
 * switch is off. The ids are sorted first, so viewers asking about the same animals share a cached answer.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const MOST = 12;

export async function GET(request: Request) {
    const raw = new URL(request.url).searchParams.get("ids") ?? "";
    const ids = Array.from(new Set(raw.split(",").map((id) => id.trim().toLowerCase()).filter((id) => UUID.test(id)))).sort().slice(0, MOST);
    if (ids.length < 2) return NextResponse.json({ok: false, available: true}, {status: 400, headers: {"Cache-Control": "no-store"}});
    const supabase = createSupabasePublicClient();
    if (!supabase) return NextResponse.json({ok: false, available: false}, {headers: {"Cache-Control": "no-store"}});
    const {data, error} = await supabase.rpc("ark_pair_history_v1", {p_ids: ids});
    if (error) {
        if (!isMissingArkFunction(error)) console.warn("[ark] ark_pair_history_v1 failed", error.message.slice(0, 200));
        return NextResponse.json({ok: false, available: false}, {headers: {"Cache-Control": isMissingArkFunction(error) ? "public, s-maxage=60" : "no-store"}});
    }
    const answer = data && typeof data === "object" ? (data as Record<string, unknown>) : {ok: false};
    return NextResponse.json({...answer, available: answer.ok === true}, {headers: {"Cache-Control": "public, s-maxage=30, stale-while-revalidate=60"}});
}
