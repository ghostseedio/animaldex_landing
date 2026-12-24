import {NextResponse} from "next/server";
import {readArkShared} from "@/lib/ark-shared-answer";
import {isMissingArkFunction} from "@/lib/ark-story";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET: the Ark's lying dead (`voyage_carcasses_v1`, AnimalDex migration 20270111140000, lane STRUGGLE): each free
 * dead animal of the last ten Ark days with meat left or bones, its decay stage on the engine's clock. Public and the
 * same for everyone (animal ids, Ark days; never a user). `{available: false}` until the function exists: the scene
 * then draws none (`src/lib/ark-carcasses.ts`).
 */
export async function GET() {
    const read = await readArkShared("voyage_carcasses_v1", {args: () => ({p_voyage: "first"}), freshS: 60, staleS: 120});
    if (!read) return NextResponse.json({available: false}, {headers: {"Cache-Control": "no-store"}});
    const {data, error} = read;
    if (error) {
        return NextResponse.json({available: false}, {headers: {"Cache-Control": isMissingArkFunction(error) ? "public, s-maxage=300" : "no-store"}});
    }
    return NextResponse.json({available: true, carcasses: data}, {headers: {"Cache-Control": "public, s-maxage=60, stale-while-revalidate=120"}});
}
