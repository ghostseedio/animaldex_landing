import {loadSeasonWords, seasonDeps, seasonResponse} from "@/data/season";
import {seasonGet} from "@/lib/season-route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET ?full=1&words=<locale>: the season for this reader (`season_v1`), or `{season: null}` where there is nothing to show. */
export async function GET(request: Request) {
    return seasonResponse(await seasonGet(new URL(request.url).searchParams, seasonDeps(), loadSeasonWords));
}
