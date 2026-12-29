import {seasonDeps, seasonResponse} from "@/data/season";
import {seasonHallGet} from "@/lib/season-route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET ?before=<time>: who won the seasons so far, the newest first (`season_hall_v1`). */
export async function GET(request: Request) {
    return seasonResponse(await seasonHallGet(new URL(request.url).searchParams, seasonDeps()));
}
