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
 * (P2, `ark_capture_earnings_v1`; absent while the switch is off) and the newest Ark story line. Signed out:
 * `{available: false}`. No cards: `{available: true, animals: []}` (the card shows the capture prompt instead).
 */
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
            supabase.from("animal_messages").select("capture_id, body").eq("kind", "ark_story")
                .order("created_at", {ascending: false}).limit(1).then((r) => r, () => null)
        ]);
        if (earned && !earned.error) {
            points = Object.fromEntries(Object.values(decodeArkCaptureEarningsRows(earned.data, ids)).map((e) => [e.captureId, e.todayPoints]));
        }
        const row = latest && !latest.error && Array.isArray(latest.data) ? latest.data[0] as {capture_id?: string | null; body?: string | null} | undefined : undefined;
        if (row?.body && row.capture_id) story = {captureId: row.capture_id.toLowerCase(), body: row.body.trim()};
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
