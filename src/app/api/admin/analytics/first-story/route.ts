import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { resolveAdminActor } from "@/lib/support-admin-auth";
import { isDayKey } from "@/lib/product-analytics";
import { loadFirstStory } from "../_lib/first-story";

/**
 * GET /api/admin/analytics/first-story[?since=YYYY-MM-DD]: the First Story view of /admin/metrics (lane FS-SERVER). The brief's
 * seven measures for accounts made after first_story went on for everyone, against the baseline. `since` previews another start
 * (for example the tester day); without it the switch's own stamp (first_story_settings.since) is used.
 */
export async function GET(request: NextRequest) {
  const actor = await resolveAdminActor(cookies());
  if (!actor.authorized) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  try {
    const requested = request.nextUrl.searchParams.get("since");
    const since = isDayKey(requested) ? `${requested}T00:00:00Z` : null;
    const panel = await loadFirstStory({ since });
    return NextResponse.json({ ok: true, generatedAt: new Date().toISOString(), ...panel }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("[admin-analytics-first-story]", error);
    return NextResponse.json({ ok: false, error: error instanceof Error ? error.message : "Unable to load the First Story numbers" }, { status: 500 });
  }
}

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
