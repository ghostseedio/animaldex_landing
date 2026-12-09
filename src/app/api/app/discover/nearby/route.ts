import {NextResponse} from "next/server";
import {cookies} from "next/headers";
import {requestHasSupabaseAuthCookie} from "@/lib/supabase/auth-cookie";
import {createSupabaseServerClient} from "@/lib/supabase/server";
import {coarseNearbyPoint, decodeNearbySpecies} from "@/lib/discover-nearby";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const HEADERS = {"Cache-Control": "private, no-store"} as const;

/**
 * GET ?lat=&lng= (3.4 Phase 2 P5): up to 3 species spotted near the signed-in reader this fortnight
 * (`discover_nearby_species_v1`: public cards only, species only, the server snaps the point to a ~5 km grid). The
 * point is rounded to 2 decimals here too and never logged or kept. Signed out, bad input, a missing function or a
 * failure: `{species: []}` (no card).
 */
export async function GET(request: Request) {
    if (!requestHasSupabaseAuthCookie(cookies().getAll())) return NextResponse.json({species: []}, {headers: HEADERS});
    const url = new URL(request.url);
    const point = coarseNearbyPoint(url.searchParams.get("lat"), url.searchParams.get("lng"));
    if (!point) return NextResponse.json({species: []}, {headers: HEADERS});
    const supabase = createSupabaseServerClient();
    if (!supabase) return NextResponse.json({species: []}, {headers: HEADERS});
    const {data, error} = await supabase.rpc("discover_nearby_species_v1", {p_lat: point.lat, p_lng: point.lng});
    if (error) return NextResponse.json({species: []}, {headers: HEADERS});
    return NextResponse.json({species: decodeNearbySpecies(data)}, {headers: HEADERS});
}
