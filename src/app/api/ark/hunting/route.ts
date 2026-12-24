import {NextResponse} from "next/server";
import {readArkShared} from "@/lib/ark-shared-answer";
import {isMissingArkFunction} from "@/lib/ark-story";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET: encounter hunting as the scene needs it (`voyage_hunting_v1`, AnimalDex migration 20261118100000): whether the
 * Ark hunts by encounter, its clock, every living predator's next hunt and the last encounter meals with their
 * geometry. Public and the same for everyone (animal ids, Ark days, scene metres; never a user). `{available: false}`
 * until the function exists, and the scene then stays on today's behaviour (`src/lib/ark-hunting.ts`).
 */
export async function GET() {
    const read = await readArkShared("voyage_hunting_v1", {args: () => ({p_voyage: "first"}), freshS: 30, staleS: 60});
    if (!read) return NextResponse.json({available: false}, {headers: {"Cache-Control": "no-store"}});
    const {data, error} = read;
    if (error) {
        return NextResponse.json({available: false}, {headers: {"Cache-Control": isMissingArkFunction(error) ? "public, s-maxage=300" : "no-store"}});
    }
    return NextResponse.json({available: true, hunting: data}, {headers: {"Cache-Control": "public, s-maxage=30, stale-while-revalidate=60"}});
}
