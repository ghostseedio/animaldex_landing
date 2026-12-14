import {arkGatheringOn} from "@/data/ark-gathering";
import {arkTalkJson, arkTalkReader} from "@/data/ark-talk";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET: `{on}`, whether gatherings are shown to this reader. The browser asks
 * only while the public switch reads off and it holds a session, so a listed
 * tester sees the way in (`components/ark/ark-gathering-access.ts`). Never cached.
 */
export async function GET() {
    return arkTalkJson({on: await arkGatheringOn(await arkTalkReader())});
}
