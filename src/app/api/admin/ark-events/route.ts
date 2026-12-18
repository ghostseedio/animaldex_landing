import {NextRequest, NextResponse} from "next/server";
import {resolveAdminActor} from "@/lib/support-admin-auth";
import {handleArkEventsGet, handleArkEventsSwitch} from "@/lib/ark-events-admin";
import {makeArkEventsDeps} from "@/lib/ark-events-admin-db";

/**
 * The Ark's environment switches and the event calendar, for /admin/ark-events.
 *
 * GET  the four switches (drought, wildfire, mast, emergence), the anti-staging freeze, recent changes, and the calendar of past and
 *      current environment events from the engine's own rows. No future event, no countdown (owner decision 389).
 * POST {key, on, confirm?, acknowledge?} turn one switch off (always allowed) or on. ON is ONE database call, ark_event_switch_v1,
 *      which does DECISIONS 507's window (anti_staging false, key on, anti_staging back) in one transaction, and needs the switch's
 *      name typed back as `confirm`. Every change is in voyage_config_audit (with who asked) and ark_event_switch_log.
 *
 * Every request needs an operator session, like the rest of /api/admin. The rules live in src/lib/ark-events-admin.ts (tested).
 */

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
    const actor = await resolveAdminActor(request.cookies);
    const result = await handleArkEventsGet(makeArkEventsDeps(), actor);
    return NextResponse.json(result.body, {status: result.status});
}

export async function POST(request: NextRequest) {
    const actor = await resolveAdminActor(request.cookies);
    let body: unknown = null;
    try {
        body = await request.json();
    } catch {
        body = null;
    }
    const result = await handleArkEventsSwitch(makeArkEventsDeps(), actor, body);
    return NextResponse.json(result.body, {status: result.status});
}
