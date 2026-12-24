import {NextResponse} from "next/server";
import {followArkLog, wholeArkLog} from "@/data/ark-events-window";
import {decodeArkHeartsRules} from "@/lib/ark-hearts-rules";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET ?since=<ISO time>: what happened in the Ark since then
 * (`voyage_events_since_v1`), for /ark's "while you were away". Public and
 * the same for everyone: kinds, times, species, the public animals the
 * events name (their places included) and a meal's stored diet phrase, never
 * a step, a debate or a chat.
 *
 * The server answers a page at a time (`{events, next_since, more, as_of}`,
 * never cut inside a commit); this follows `next_since` for up to PAGES pages
 * and passes the rows on as the server wrote them, oldest first, with `more`
 * when there was still more. The page decodes them against its snapshot
 * (`decodeArkEvents`). `{events: [], available: false}` until the function
 * exists.
 *
 * `heartsRules` beside them (docs/ark/hearts-escape.md, "Public read"): which rule the server runs for a heart, from the
 * read's `hearts_rules` (`{hearts, escape, oldAge}`), absent from a server that does not say (the page then says a heart as
 * it always has). While `hearts_escape` is on the rows carry `wounded`, `rescued` and `lives`, passed on as they are.
 */
const LIMIT = 200;
const PAGES = 5;
/** No further back than this: a replay is a short look at the last while, not the Ark's history. */
const OLDEST_MS = 30 * 86_400_000;

export async function GET(request: Request) {
    const asked = new URL(request.url).searchParams.get("since") ?? "";
    const since = Date.parse(asked);
    if (!Number.isFinite(since)) return NextResponse.json({events: [], available: true}, {status: 400, headers: {"Cache-Control": "no-store"}});
    const from = new Date(Math.max(since, Date.now() - OLDEST_MS));
    // Rounded to the minute, so readers who came back at much the same time share a cached answer.
    from.setUTCSeconds(0, 0);
    const read = await followArkLog(wholeArkLog(LIMIT, {cache: "no-store"}), from.toISOString(), PAGES, (row) => row);
    if (!read.rows.length && read.stopped !== "end") {
        return NextResponse.json({events: [], available: false}, {headers: {"Cache-Control": read.stopped === "missing" ? "public, s-maxage=60" : "no-store"}});
    }
    const heartsRules = decodeArkHeartsRules(read.heartsRules);
    return NextResponse.json({events: read.rows, more: read.stopped !== "end", available: true, ...(heartsRules ? {heartsRules} : {})}, {headers: {"Cache-Control": "public, s-maxage=30, stale-while-revalidate=60"}});
}
