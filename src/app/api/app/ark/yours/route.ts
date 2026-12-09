import {NextResponse} from "next/server";
import {cookies} from "next/headers";
import {getAppCapturesChecked} from "@/data/authenticated-app";
import {decodeArkCaptureEarningsRows} from "@/lib/ark-earnings";
import {requestHasSupabaseAuthCookie} from "@/lib/supabase/auth-cookie";
import {createSupabaseServerClient} from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const HEADERS = {"Cache-Control": "private, no-store"} as const;
const SHOWN = 24;

/**
 * GET: the signed-in reader's animals for Discover's "Your animals in the Ark" card (3.4 Phase 2 P4): their newest
 * cards (at most 24; the card sorts alive first with the alive tags it reads itself), today's Power points per card
 * (P2, `ark_capture_earnings_v1`; absent while the switch is off) and the newest Ark story line of those cards
 * (`ark_latest_story_v1`; the app roles cannot read `animal_messages` itself). Signed out:
 * `{available: false}`. No cards: `{available: true, animals: []}` (the card shows the capture prompt instead).
 */
type LatestStoryRow = {capture_id?: string | null; created_at?: string | null; preview?: string | null};

/** The newest line among `ark_latest_story_v1`'s rows (one per capture: its newest ark_story / ark_farewell). */
function newestStory(data: unknown): {captureId: string; body: string} | null {
    if (!Array.isArray(data)) return null;
    let best: {captureId: string; body: string; at: number} | null = null;
    for (const row of data as LatestStoryRow[]) {
        const body = row?.preview?.trim();
        if (!body || !row.capture_id) continue;
        const at = Date.parse(row.created_at ?? "") || 0;
        if (!best || at > best.at) best = {captureId: row.capture_id.toLowerCase(), body, at};
    }
    return best ? {captureId: best.captureId, body: best.body} : null;
}

export async function GET() {
    if (!requestHasSupabaseAuthCookie(cookies().getAll())) return NextResponse.json({available: false, animals: [], story: null}, {headers: HEADERS});
    const library = await getAppCapturesChecked(SHOWN).catch(() => null);
    if (!library || library.failed) return NextResponse.json({available: false, animals: [], story: null}, {headers: HEADERS});
    const captures = library.captures.slice(0, SHOWN);
    const ids = captures.map((c) => c.captureId.toLowerCase());
    const supabase = createSupabaseServerClient();
    let points: Record<string, number> = {};
    let story: {captureId: string; body: string} | null = null;
    if (supabase && ids.length) {
        const [earned, latest] = await Promise.all([
            supabase.rpc("ark_capture_earnings_v1", {p_capture_ids: ids}).then((r) => r, () => null),
            supabase.rpc("ark_latest_story_v1", {p_capture_ids: ids}).then((r) => r, () => null)
        ]);
        if (earned && !earned.error) {
            points = Object.fromEntries(Object.values(decodeArkCaptureEarningsRows(earned.data, ids)).map((e) => [e.captureId, e.todayPoints]));
        }
        story = newestStory(latest && !latest.error ? latest.data : null);
    }
    return NextResponse.json({
        available: true,
        animals: captures.map((c) => ({
            captureId: c.captureId.toLowerCase(),
            name: c.displayName || c.animalName,
            kind: c.animalName,
            imageSrc: c.imageSrc,
            chatHref: `/app/capture/${encodeURIComponent(c.captureId)}?talk=1`,
            todayPoints: points[c.captureId.toLowerCase()] ?? null
        })),
        story
    }, {headers: HEADERS});
}
