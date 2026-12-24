import {NextResponse} from "next/server";
import {arkAloneForHost, decodeArkAlone} from "@/lib/ark-mate-wanted";
import {readArkShared} from "@/lib/ark-shared-answer";
import {isMissingArkFunction} from "@/lib/ark-story";
import {isPublishedAnimalSlug} from "@/lib/published-seo-slugs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET: Mate wanted (`voyage_mate_wanted_v1`, AnimalDex migration 20270111180000, DECISIONS 573): the kinds with only one
 * animal aboard for 24 hours or more that a mate can still save, fewest days left first, each with where a photo reaches
 * it (wild, or a zoo or aquarium) and its days of life left. Public and the same for everyone (species only, never a
 * person). `{available: false, alone: []}` while the switch is off, until the function exists, or when the read fails:
 * every surface then hides.
 */
export async function GET() {
    const read = await readArkShared("voyage_mate_wanted_v1", {args: () => ({p_voyage: "first"}), freshS: 300, staleS: 900});
    if (!read) return NextResponse.json({available: false, alone: []}, {headers: {"Cache-Control": "no-store"}});
    const {data, error} = read;
    if (error) {
        return NextResponse.json({available: false, alone: []}, {headers: {"Cache-Control": isMissingArkFunction(error) ? "public, s-maxage=300" : "no-store"}});
    }
    const list = decodeArkAlone(data);
    // Off (the switch) is a real answer: cached like an answer.
    if (!list) return NextResponse.json({available: false, alone: []}, {headers: {"Cache-Control": "public, s-maxage=300"}});
    // A page slug only for a species page that exists (the list links to it).
    for (const one of list) if (one.pageSlug && !isPublishedAnimalSlug(one.pageSlug)) one.pageSlug = null;
    const counts = {wild: list.filter((one) => one.place === "wild").length, zoo: list.filter((one) => one.place === "zoo").length};
    // Days left move by one a real day and a kind joins after 24 hours alone: five minutes is fresh enough.
    return NextResponse.json(arkAloneForHost({available: true, alone: list, counts}), {headers: {"Cache-Control": "public, s-maxage=300, stale-while-revalidate=900"}});
}
