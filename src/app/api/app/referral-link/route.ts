import {NextResponse} from "next/server";
import {referralShareUrl} from "@/lib/missions-v2";
import {getSiteUrl} from "@/lib/site";
import {createSupabaseServerClient} from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PRIVATE = {"Cache-Control": "private, no-store"} as const;

/**
 * "Invite a friend" on the Missions screen: the reader's own link to share, their profile with their referral code (`?ref=`,
 * the same link the apps' share sheet builds, so the site credits the invite). `{ok: true, url}`, or `{ok: false}`.
 */
export async function GET() {
    const supabase = createSupabaseServerClient();
    if (!supabase) return NextResponse.json({ok: false}, {status: 503, headers: PRIVATE});
    const {data: {user}} = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ok: false}, {status: 401, headers: PRIVATE});
    const {data, error} = await supabase.from("profiles").select("username,referral_code").eq("id", user.id).maybeSingle();
    if (error) return NextResponse.json({ok: false}, {status: 502, headers: PRIVATE});
    const row = (data ?? {}) as {username?: string | null; referral_code?: string | null};
    return NextResponse.json({ok: true, url: referralShareUrl(getSiteUrl(), row.username, row.referral_code)}, {headers: PRIVATE});
}
