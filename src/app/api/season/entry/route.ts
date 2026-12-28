import {seasonDeps, seasonResponse} from "@/data/season";
import {seasonStoryGet} from "@/lib/season-route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET ?season=<id>&n=<number>: one animal's story so far (`season_entry_v1`). */
export async function GET(request: Request) {
    return seasonResponse(await seasonStoryGet(new URL(request.url).searchParams, seasonDeps()));
}
