import {NextResponse} from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET: the server's time (epoch ms), never cached. The Ark's shared clock (`ark-scene/shared-clock.ts`, `arkSyncClock`)
 * measures each device's offset from it with a few round trips, so every viewer draws every animal at the same moment
 * whatever their device's clock says. Tiny and anonymous: a page asks five times on open and once every ten minutes.
 */
export function GET() {
    return NextResponse.json({now: Date.now()}, {headers: {"Cache-Control": "no-store, max-age=0"}});
}
