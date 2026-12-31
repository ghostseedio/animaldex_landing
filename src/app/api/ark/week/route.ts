import {NextResponse} from "next/server";
import {readArkWeek} from "@/lib/ark-week/read";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET: this week's "Last one standing" as everybody may see it (`lib/ark-week/week.ts`): how many are left, where the dots are, what
 * happened. Kinds and numbers, never a person. 404 while there is no week for the public. `?only=left`: just how many are left.
 */
export async function GET(request: Request) {
    const asked = new URL(request.url).searchParams, week = await readArkWeek(asked.get("week"));
    return NextResponse.json(week && asked.get("only") === "left" ? {state: week.state, left: week.left} : week, {status: week ? 200 : 404, headers: {"Cache-Control": week ? "public, max-age=15, s-maxage=30, stale-while-revalidate=60" : "no-store"}});
}
