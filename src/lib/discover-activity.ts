import type {createSupabaseServerClient} from "@/lib/supabase/server";
import {DISCOVER_ACTIVITY_MIN_NOVELTY} from "@/lib/discover-ranked-feed";

type ActivityClient = Pick<NonNullable<ReturnType<typeof createSupabaseServerClient>>, "from">;

/**
 * Activity cards the reader has not been shown. Each `*_unseen_*` view is its
 * source view minus this viewer's ledger rows, with the same columns, so the
 * source is a drop-in fallback if the unseen read fails.
 *
 * The `*_ranked_*` sibling keeps the seen rows too and adds a `novelty` column: unseen
 * cards first, a seen card only once its novelty has recovered (14 days). It is for
 * signed-in readers only: the server refuses everybody else, so they never ask for it.
 * Where the server does not have it yet, the unseen view is read as before.
 */
export async function readUnseenActivity(
    supabase: ActivityClient,
    unseenView: string,
    sourceView: string,
    columns: string,
    orderColumn: string,
    limit: number,
    signedIn: boolean
) {
    if (signedIn) {
        const ranked = await supabase
            .from(unseenView.replace("_unseen_", "_ranked_"))
            .select(columns)
            .gte("novelty", DISCOVER_ACTIVITY_MIN_NOVELTY)
            .order("novelty", {ascending: false})
            .order(orderColumn, {ascending: false})
            .limit(limit);
        if (!ranked.error) return ranked;
    }
    const unseen = await supabase.from(unseenView).select(columns).order(orderColumn, {ascending: false}).limit(limit);
    if (!unseen.error) return unseen;
    return supabase.from(sourceView).select(columns).order(orderColumn, {ascending: false}).limit(limit);
}
