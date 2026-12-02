import {NextResponse} from "next/server";
import {isMissingArkFunction} from "@/lib/ark-story";
import {createSupabasePublicClient} from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET: the Ark's lying dead (`voyage_carcasses_v1`, AnimalDex migration 20270111140000, lane STRUGGLE): each free
 * dead animal of the last ten Ark days with meat left or bones, its decay stage on the engine's clock. Public and the
 * same for everyone (animal ids, Ark days; never a user). `{available: false}` until the function exists: the scene
 * then draws none (`src/lib/ark-carcasses.ts`).
 */
export async function GET() {
    const supabase = createSupabasePublicClient();
    if (!supabase) return NextResponse.json({available: false}, {headers: {"Cache-Control": "no-store"}});
    const {data, error} = await supabase.rpc("voyage_carcasses_v1", {p_voyage: "first"});
    if (error) {
        if (!isMissingArkFunction(error)) console.warn("[ark] voyage_carcasses_v1 failed", error.message.slice(0, 200));
        return NextResponse.json({available: false}, {headers: {"Cache-Control": isMissingArkFunction(error) ? "public, s-maxage=300" : "no-store"}});
    }
    return NextResponse.json({available: true, carcasses: data}, {headers: {"Cache-Control": "public, s-maxage=60, stale-while-revalidate=120"}});
}
