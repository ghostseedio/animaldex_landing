import {seasonDeps, seasonResponse} from "@/data/season";
import {seasonChoosePost} from "@/lib/season-route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST {season, choice: "share" | "take"}: what theirs does with the last drink (`season_choose_v1`). It can be changed until its time. */
export async function POST(request: Request) {
    return seasonResponse(await seasonChoosePost(request, seasonDeps()));
}
