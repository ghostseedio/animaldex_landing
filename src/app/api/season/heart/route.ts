import {seasonDeps, seasonResponse} from "@/data/season";
import {seasonHeartPost} from "@/lib/season-route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST {season, n, key, price}: buys one heart for the reader's own animal (`season_heart_v1`: Credits, adults only, the server's own checks). */
export async function POST(request: Request) {
    return seasonResponse(await seasonHeartPost(request, seasonDeps()));
}
