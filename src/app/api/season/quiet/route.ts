import {seasonDeps, seasonResponse} from "@/data/season";
import {seasonQuietPost} from "@/lib/season-route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST {quiet: boolean}: the season's notifications, off or on for this reader (`season_quiet_v1`). */
export async function POST(request: Request) {
    return seasonResponse(await seasonQuietPost(request, seasonDeps()));
}
