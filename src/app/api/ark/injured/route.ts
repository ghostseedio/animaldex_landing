import {NextResponse} from "next/server";
import {decodeArkInjured} from "@/ark-scene/injury-limp";
import {isMissingArkFunction} from "@/lib/ark-story";
import {createSupabasePublicClient} from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET: the animals aboard with an open injury (`voyage_injured_v1`, lane INJURIES, AnimalDex migration 20270263100000): each one's
 * animal id, where it is hurt, whether it lasts and how much of its pace it costs now (0-1), for the scene to draw its limp. Public
 * and the same for everyone (no names, no owners); `{injured: []}` while nobody is hurt, while the server's injuries are off, and
 * until the function exists. A temporary injury fades over Ark days: cached for minutes.
 */
export async function GET() {
    const supabase = createSupabasePublicClient();
    if (!supabase) return NextResponse.json({injured: []}, {headers: {"Cache-Control": "no-store"}});
    const {data, error} = await supabase.rpc("voyage_injured_v1");
    if (error) {
        if (!isMissingArkFunction(error)) console.warn("[ark] voyage_injured_v1 failed", error.message.slice(0, 200));
        return NextResponse.json({injured: []}, {headers: {"Cache-Control": isMissingArkFunction(error) ? "public, s-maxage=300" : "no-store"}});
    }
    const injured = decodeArkInjured(data).map((row) => ({animal_id: row.animalId, region: row.region, perm: row.perm, pace: row.pace}));
    return NextResponse.json({injured}, {headers: {"Cache-Control": "public, s-maxage=300, stale-while-revalidate=600"}});
}
