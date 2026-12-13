import {arkTalkJson, arkTalkOn} from "@/data/ark-talk";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET: `{on}`, whether visits are open to this reader. The browser asks only
 * while the public switch reads off and it holds a session, so a listed tester
 * sees the way in (`components/ark/ark-talk-access.ts`). Never cached.
 */
export async function GET() {
    return arkTalkJson({on: await arkTalkOn()});
}
