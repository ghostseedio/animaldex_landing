import {NextResponse} from "next/server";
import {loadArkWeek} from "@/lib/ark-week/on";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Whether this server shows the weekly Ark. It only answers: throwing kept pages out from here took every animal's page away (see `ark-week/on.ts`). */
export async function GET() {
    return NextResponse.json({on: await loadArkWeek()}, {headers: {"Cache-Control": "no-store"}});
}
