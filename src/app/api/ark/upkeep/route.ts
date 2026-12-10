import {NextResponse} from "next/server";
import {cookies} from "next/headers";
import {ARK_UPKEEP_KEY, arkUpkeepProblem, decodeArkUpkeepNotices, decodeArkUpkeepRestore, decodeArkUpkeepStatus} from "@/lib/ark-upkeep";
import {arkZooReturnRefusal, decodeArkZooReturn} from "@/lib/ark-zoo-return";
import {isMissingArkFunction} from "@/lib/ark-story";
import {requestHasSupabaseAuthCookie} from "@/lib/supabase/auth-cookie";
import {createSupabaseServerClient} from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PRIVATE = {"Cache-Control": "private, no-store"} as const;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Ark upkeep (owner, 2026-11-30; `lib/ark-upkeep.ts`), behind the server's `upkeep` switch.
 *
 * GET: the signed-in reader's own kept animals and their upkeep (`ark_upkeep_status_v1`): free until, kept until,
 * renewing, exported; the price, Pro and their balance. `{status: null}` signed out, before the function is there, or
 * when it fails; `on: false` while the switch is off (the page shows nothing new either way).
 * With `?notices=1` also `notices`: each of the reader's upkeep notices (by notification id) and the animals it is
 * about (`ark_upkeep_notices_v1`, 20270111100000); `{}` before that function is there.
 *
 * POST `{action: "restore", animalId, clientKey}`: back on the Ark (`ark_upkeep_restore_v1`), as the signed-in owner.
 * The body carries NO price and no user: the server prices it and charges the caller, once per `clientKey`.
 * → `{ok: true, restore}` or `{ok: false, code}`; a refusal charges nothing.
 *
 * POST `{action: "renew", animalId, renew}`: renewal on or off (`ark_upkeep_renew_v1`). → `{ok: true, renew}` or `{ok: false, code}`.
 *
 * POST `{action: "zoo_return", animalId, clientKey}`: a released wild animal back into a zoo enclosure for one month's upkeep
 * (`ark_zoo_return_v1`, C34-FOLLOWUPS 4; free with Pro), as the signed-in owner, charged once per `clientKey`.
 * → `{ok: true, zooReturn}` or `{ok: false, code}`; the code is the server's message (`insufficient_credits`,
 * `zoo_return_not_owner`, `zoo_return_gone`, `zoo_return_not_released`, `zoo_return_card_in_trade`, `zoo_return_not_now`,
 * `zoo_return_key_invalid`, `not_authenticated`), `zoo_return_unavailable` while the function is not there or switched off,
 * else `failed`. A refusal charges nothing.
 */
export async function GET(request: Request) {
    const wantsNotices = new URL(request.url).searchParams.get("notices") === "1";
    if (!requestHasSupabaseAuthCookie(cookies().getAll())) return NextResponse.json({status: null}, {headers: PRIVATE});
    const supabase = createSupabaseServerClient();
    if (!supabase) return NextResponse.json({status: null}, {headers: PRIVATE});
    const {data: {user}} = await supabase.auth.getUser();
    if (!user) return NextResponse.json({status: null}, {headers: PRIVATE});
    const [{data, error}, notices] = await Promise.all([
        supabase.rpc("ark_upkeep_status_v1"),
        wantsNotices ? supabase.rpc("ark_upkeep_notices_v1") : Promise.resolve(null)
    ]);
    if (error) {
        if (!isMissingArkFunction(error) && !/not_authenticated/.test(error.message ?? "")) console.warn("[ark] ark_upkeep_status_v1 failed", error.message?.slice(0, 200));
        return NextResponse.json({status: null}, {headers: PRIVATE});
    }
    if (notices?.error && !isMissingArkFunction(notices.error)) console.warn("[ark] ark_upkeep_notices_v1 failed", notices.error.message?.slice(0, 200));
    return NextResponse.json({
        status: decodeArkUpkeepStatus(data),
        ...(wantsNotices ? {notices: notices && !notices.error ? decodeArkUpkeepNotices(notices.data) : {}} : {})
    }, {headers: PRIVATE});
}

export async function POST(request: Request) {
    const supabase = createSupabaseServerClient();
    if (!supabase) return NextResponse.json({ok: false, code: "upkeep_unavailable"}, {status: 503, headers: PRIVATE});
    const {data: {user}} = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ok: false, code: "not_authenticated"}, {status: 401, headers: PRIVATE});

    const body = await request.json().catch(() => ({})) as Record<string, unknown>;
    const animalId = typeof body.animalId === "string" && UUID.test(body.animalId) ? body.animalId.toLowerCase() : null;
    // (Anything else in the body is never read: a price or a user sent by a client changes nothing.)
    if (!animalId) return NextResponse.json({ok: false, code: "failed"}, {status: 400, headers: PRIVATE});

    if (body.action === "renew") {
        if (typeof body.renew !== "boolean") return NextResponse.json({ok: false, code: "failed"}, {status: 400, headers: PRIVATE});
        const {data, error} = await supabase.rpc("ark_upkeep_renew_v1", {p_animal_id: animalId, p_renew: body.renew});
        if (error) return refused(error, "ark_upkeep_renew_v1");
        const renew = (data as {renew?: unknown} | null)?.renew;
        return NextResponse.json({ok: true, renew: renew === true}, {headers: PRIVATE});
    }

    if (body.action === "zoo_return") {
        const key = typeof body.clientKey === "string" && ARK_UPKEEP_KEY.test(body.clientKey) ? body.clientKey : null;
        if (!key) return NextResponse.json({ok: false, code: "zoo_return_key_invalid"}, {status: 400, headers: PRIVATE});
        const {data, error} = await supabase.rpc("ark_zoo_return_v1", {p_animal_id: animalId, p_client_key: key});
        if (error) {
            const refusal = arkZooReturnRefusal(error, isMissingArkFunction(error));
            if (refusal.code === "failed") console.warn("[ark] ark_zoo_return_v1 failed", error.message?.slice(0, 200));
            return NextResponse.json({ok: false, code: refusal.code}, {status: refusal.status, headers: PRIVATE});
        }
        const zooReturn = decodeArkZooReturn(data);
        if (!zooReturn) {
            console.warn("[ark] ark_zoo_return_v1 answered something else");
            return NextResponse.json({ok: false, code: "failed"}, {status: 502, headers: PRIVATE});
        }
        return NextResponse.json({ok: true, zooReturn}, {headers: PRIVATE});
    }

    if (body.action !== "restore") return NextResponse.json({ok: false, code: "failed"}, {status: 400, headers: PRIVATE});
    const clientKey = typeof body.clientKey === "string" && ARK_UPKEEP_KEY.test(body.clientKey) ? body.clientKey : null;
    if (!clientKey) return NextResponse.json({ok: false, code: "upkeep_key_invalid"}, {status: 400, headers: PRIVATE});
    const {data, error} = await supabase.rpc("ark_upkeep_restore_v1", {p_animal_id: animalId, p_client_key: clientKey});
    if (error) return refused(error, "ark_upkeep_restore_v1");
    const restore = decodeArkUpkeepRestore(data);
    if (!restore) {
        console.warn("[ark] ark_upkeep_restore_v1 answered something else");
        return NextResponse.json({ok: false, code: "failed"}, {status: 502, headers: PRIVATE});
    }
    return NextResponse.json({ok: true, restore}, {headers: PRIVATE});
}

function refused(error: {code?: string | null; message?: string | null}, fn: string) {
    if (isMissingArkFunction(error)) return NextResponse.json({ok: false, code: "upkeep_unavailable"}, {status: 503, headers: PRIVATE});
    const code = arkUpkeepProblem(error.message);
    if (code === "failed") console.warn(`[ark] ${fn} failed`, error.message?.slice(0, 200));
    return NextResponse.json({ok: false, code}, {status: code === "failed" ? 502 : code === "not_authenticated" ? 401 : 400, headers: PRIVATE});
}
