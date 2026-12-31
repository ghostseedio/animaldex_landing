import {NextResponse} from "next/server";
import {revalidateTag} from "next/cache";
import {ARK_WEEK_TAG, loadArkWeek} from "@/lib/ark-week/on";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

let thrownOutAt = 0;

/**
 * Called once after the switch `one_ark_everybody` was turned on or off: every kept page that asked for it is made again on its next visit.
 * Anybody may call it: it tells nothing but what the public switches say, and does its work at most once a minute.
 */
export async function GET() {
    if (Date.now() - thrownOutAt > 60_000) {
        thrownOutAt = Date.now();
        revalidateTag(ARK_WEEK_TAG);
    }
    return NextResponse.json({on: await loadArkWeek()}, {headers: {"Cache-Control": "no-store"}});
}
