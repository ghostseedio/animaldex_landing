import {NextResponse} from "next/server";
import {cookies} from "next/headers";
import {decodeArkTvConfig} from "@/lib/ark-tv";
import {requestHasSupabaseAuthCookie} from "@/lib/supabase/auth-cookie";
import {createSupabasePublicClient, createSupabaseServerClient} from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PRIVATE = {"Cache-Control": "private, no-store"} as const;
const PUBLIC = {"Cache-Control": "public, max-age=30, s-maxage=30"} as const;

/**
 * GET: Ark TV's source for this reader (ARK-TV-APP): `{config}`, the server's `ark_tv_config_v1()` answer as a config
 * (`lib/ark-tv.ts`), or `{config: null}` for "no Ark TV": the switch is off, it is not for this account (only testers while
 * `ark_tv_testers_only` is on), or the function is not there yet. Nothing here decides who may watch: the database does, so a
 * signed-in reader's answer is asked as that person (`private, no-store`), a signed-out one as anon (cached 30 s). Any error
 * reads as no Ark TV, never a 5xx.
 */
export async function GET() {
    const signedIn = requestHasSupabaseAuthCookie(cookies().getAll());
    const asked = async () => {
        if (signedIn) {
            const supabase = createSupabaseServerClient();
            const user = supabase ? (await supabase.auth.getUser().catch(() => null))?.data.user ?? null : null;
            if (supabase && user) return supabase.rpc("ark_tv_config_v1");
        }
        const anon = createSupabasePublicClient();
        return anon ? anon.rpc("ark_tv_config_v1") : null;
    };
    const answer = await asked().catch(() => null);
    const config = answer && !answer.error ? decodeArkTvConfig(answer.data) : null;
    return NextResponse.json({config}, {headers: signedIn ? PRIVATE : PUBLIC});
}
