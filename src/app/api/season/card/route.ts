import {seasonDeps, seasonResponse} from "@/data/season";
import {seasonCardGet} from "@/lib/season-route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET ?capture=<id>: how one of the reader's own animals is doing (`season_card_v1`). */
export async function GET(request: Request) {
    return seasonResponse(await seasonCardGet(new URL(request.url).searchParams, seasonDeps()));
}
