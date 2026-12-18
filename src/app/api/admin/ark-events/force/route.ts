import {NextRequest, NextResponse} from "next/server";
import {resolveAdminActor} from "@/lib/support-admin-auth";
import {handleEnvForceGet, handleEnvForcePost} from "@/lib/ark-env-force-admin";
import {makeEnvForceDeps} from "@/lib/ark-env-force-admin-db";

/**
 * "Trigger now (testers)" on /admin/ark-events: force one environment event in one wild zone, end it, switch the tester feature on
 * and kill it.
 *
 * GET  the feature's state for the caller (switch, tester or not, caps, which kinds are live, recent forced triggers and the log).
 * POST {action: "trigger", kind, zone, variant?, confirm}  one call to ark_env_force_v1 (named operator, typed confirm "<kind> <zone>")
 *      {action: "end", id}                                   one call to ark_env_force_end_v1 (named operator)
 *      {action: "switch", on: true, confirm: "env_force"}    one call to ark_env_force_switch_v1 (named operator)
 *      {action: "switch", on: false}                         the kill: any operator, always allowed
 *
 * Every request needs an operator session, like the rest of /api/admin. The rules live in src/lib/ark-env-force-admin.ts (tested).
 * The signed-in user's id and email are read from the session here and go only to the database call, never into a response.
 */

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
    const actor = await resolveAdminActor(request.cookies);
    const result = await handleEnvForceGet(makeEnvForceDeps(), actor);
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
    const result = await handleEnvForcePost(makeEnvForceDeps(), actor, body);
    return NextResponse.json(result.body, {status: result.status});
}
