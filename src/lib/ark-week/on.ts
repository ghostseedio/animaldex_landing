/**
 * Whether the public pages show "Last one standing": the owner's switch `one_ark_everybody` (app_feature_flags). Off: home, How it works and the
 * Ark are the pages of before, word for word. On: everybody sees the week.
 *
 * Whoever renders something asks `loadArkWeek()` once; what it heard stands here for the helpers below it that cannot wait (`arkWeekIsOn`).
 * The read carries a tag, so that the pages that are kept (ISR) turn over as soon as `/api/ark/week-switch` is called, and within an hour
 * without that. A development server started with `ARK_WEEK_SAMPLE=1` shows a made-up week instead.
 */

import {createClient} from "@supabase/supabase-js";
import {getSupabaseAuthKey, getSupabaseUrl} from "@/lib/supabase-http";

export const ARK_WEEK_TAG = "ark-week-switch";
/** When the words of the Ark's pages of the week were written, for search engines. */
export const ARK_WEEK_WRITTEN = "2026-12-31";

/** The switches, as far as these pages need them. `sale` and `prizes`: there for everybody, not only for testers. */
export type ArkWeekSwitches = {week: boolean; sale: boolean; prizes: boolean};

const OFF: ArkWeekSwitches = {week: false, sale: false, prizes: false};
const held = globalThis as typeof globalThis & {adexArkWeek?: ArkWeekSwitches};

export const isArkWeekSample = (): boolean => process.env.ARK_WEEK_SAMPLE === "1";

export function arkWeekSwitchesOf(flags: unknown): ArkWeekSwitches {
    const on = (key: string) => Boolean(flags) && (flags as Record<string, unknown>)[key] === true;
    const week = on("one_ark_everybody") && on("season");
    return {week, sale: week && on("one_ark_hearts") && !on("one_ark_hearts_testers_only"), prizes: week && on("one_ark_prizes") && !on("one_ark_prizes_testers_only")};
}

/** What was heard last. */
export const arkWeekSwitches = (): ArkWeekSwitches => (isArkWeekSample() ? {week: true, sale: true, prizes: true} : held.adexArkWeek ?? OFF);
export const arkWeekIsOn = (): boolean => arkWeekSwitches().week;

/** Asks the server. A failed read keeps what was heard before; never read while the site is built. */
export async function loadArkWeek(): Promise<boolean> {
    const url = getSupabaseUrl(), key = getSupabaseAuthKey();
    if (isArkWeekSample() || !url || !key || process.env.NEXT_PHASE === "phase-production-build" || process.env.ADEX_SEO_SSG_NO_REMOTE === "1") return arkWeekIsOn();
    try {
        const kept = createClient(url, key, {
            auth: {persistSession: false, autoRefreshToken: false, detectSessionInUrl: false},
            global: {fetch: (input, init) => fetch(input, {...init, next: {revalidate: 3600, tags: [ARK_WEEK_TAG]}, signal: AbortSignal.timeout(1500)} as RequestInit)}
        });
        const {data, error} = await kept.rpc("app_feature_flags_v1");
        if (!error) held.adexArkWeek = arkWeekSwitchesOf(data);
    } catch {
        // (Asked again with the next page.)
    }
    return arkWeekIsOn();
}
