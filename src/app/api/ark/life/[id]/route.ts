import {NextResponse} from "next/server";
import {cookies} from "next/headers";
import {decodeArkLife} from "@/lib/ark-life";
import {isArkUuid, isMissingArkFunction} from "@/lib/ark-story";
import {createSupabasePublicClient, createSupabaseServerClient} from "@/lib/supabase/server";
import {readArkCaptureFacts} from "@/lib/ark-capture-tier-read";
import {readArkStepSkill} from "@/lib/ark-step-skill-read";
import {requestHasSupabaseAuthCookie} from "@/lib/supabase/auth-cookie";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET: one Ark animal's life story (`voyage_animal_life_v1`), for the /ark
 * tap card: how it came aboard (or was born), its generation, age, meals,
 * young and milestones. Public and the same for everyone (bringers only as
 * labels), so read anonymously and cached briefly.
 *
 * `story_public` (the public debate it came from) is in the answer only
 * when the server's `public_story` flag is on; otherwise the card says only
 * that a step worked.
 *
 * `{life: null}` when there is none: the function is not applied yet
 * (PostgREST's PGRST202), the animal is unknown, or the read failed. The
 * card then tells what the snapshot knows.
 *
 * `capture_tier`: the battle tier letter (S..E) of the capture that brought it aboard, the server's
 * `capture_tier_for_capture`, and `capture_hearts`, that card's hearts (its lives in the Ark, 0..3, while `ark_hearts`
 * is on and its bringer holds it; `capture_hearts_half` when one of them is a half, its serious wound still open), both read beside the life story (lib/ark-capture-tier-read.ts); null for an animal
 * born on the Ark. A letter and a number only: no capture id, no owner.
 *
 * `step_skill` (owner 12-04, ARK-FOOD's step_skill; lib/ark-step-skill-read.ts): only for a signed-in reader whose
 * animal it is (incl. its descendants), only while the server's `step_skill` is on: its practice as a number and whether
 * its kind hunts and is hunted. That answer is the reader's own, so it is never cached.
 */
const CACHED = "public, s-maxage=60, stale-while-revalidate=300";
const OWN = "private, no-store";

/** The signed-in reader's practice on this animal, when it is theirs and the switch is on; else null. */
async function ownStepSkill(id: string) {
    if (!requestHasSupabaseAuthCookie(cookies().getAll())) return null;
    const supabase = createSupabaseServerClient();
    if (!supabase) return null;
    try {
        const {data: {user}} = await supabase.auth.getUser();
        return user ? await readArkStepSkill(id, user.id) : null;
    } catch {
        return null;
    }
}

export async function GET(_request: Request, {params}: {params: {id: string}}) {
    if (!isArkUuid(params.id)) return NextResponse.json({life: null}, {status: 400, headers: {"Cache-Control": "no-store"}});
    const supabase = createSupabasePublicClient();
    if (!supabase) return NextResponse.json({life: null}, {headers: {"Cache-Control": "no-store"}});
    // Stats grow from Ark life (STATS-GROW): what its card earned aboard, beside the life story. Any error (the function
    // not applied yet, the switch off) is no gains, never a missing life story.
    const [{data, error}, card, gains, stepSkill] = await Promise.all([
        supabase.rpc("voyage_animal_life_v1", {p_animal_id: params.id}),
        readArkCaptureFacts(params.id),
        supabase.rpc("voyage_animal_stat_gains_v1", {p_animal_id: params.id}),
        ownStepSkill(params.id)
    ]);
    if (error) {
        if (!isMissingArkFunction(error)) console.warn("[ark] voyage_animal_life_v1 failed", error.message.slice(0, 200));
        return NextResponse.json({life: null}, {headers: {"Cache-Control": isMissingArkFunction(error) ? "public, s-maxage=60" : "no-store"}});
    }
    const statGains = gains.error ? null : gains.data ?? null;
    const told = data && typeof data === "object" && !Array.isArray(data) ? {...(data as Record<string, unknown>), capture_tier: card.tier, capture_hearts: card.hearts, ...(card.half ? {capture_hearts_half: true} : {}), stat_gains: statGains, ...(stepSkill ? {step_skill: stepSkill} : {})} : data;
    return NextResponse.json({life: decodeArkLife(told)}, {headers: {"Cache-Control": stepSkill ? OWN : CACHED}});
}
