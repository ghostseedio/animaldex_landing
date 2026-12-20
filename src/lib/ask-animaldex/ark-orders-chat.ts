/**
 * ORDERS on the web chat (lane orders-chat, web twin, 2026-12-18; DESIGN.md "Amendments" orders-chat): the two small things the
 * edge's `ark-orders/slug.ts` does that the web does its own way. The pure modules beside it (`ark-orders/*`, copied from
 * AnimalDex by scripts/sync-orders-from-app.sh) never change; this file is the web's glue.
 *
 *  - the kind's slug: the Ark's own model slug (voyage_species.model_slug, the one the engine and `predators_near` speak),
 *    else the packet's species slug (the landing's page slug), cached per process;
 *  - the question the turn read is asked (`AskKindVerdictOrder`): this animal's own acts and the places it may be sent to.
 *
 * Nothing here is called with Orders off for the account.
 */

import type {AskKindVerdictOrder} from "@/lib/ask-animaldex/kind-verdict";
import {type OrderVocabulary, vocabularyOf} from "@/lib/ask-animaldex/ark-orders/acts";

export type OrderSlugAdmin = {
    from: (table: string) => {
        select: (columns: string) => {
            eq: (column: string, value: string) => {maybeSingle: () => PromiseLike<{data: unknown; error?: unknown}>};
        };
    };
};

const SLUGS = new Map<string, string>();

/** The kind's slug: voyage_species.model_slug, else `fallbackSlug` (the packet's). Null when neither is known. */
export async function loadOrderSpeciesSlug(admin: OrderSlugAdmin, speciesProfileId: string, fallbackSlug: string | null): Promise<string | null> {
    const hit = SLUGS.get(speciesProfileId);
    if (hit) return hit;
    try {
        const {data} = await Promise.resolve(admin.from("voyage_species").select("model_slug").eq("species_profile_id", speciesProfileId).maybeSingle())
            .then((result) => result, () => ({data: null}));
        const modelSlug = (data as Record<string, unknown> | null)?.model_slug;
        const slug = typeof modelSlug === "string" && modelSlug.trim() ? modelSlug.trim() : fallbackSlug;
        if (slug && typeof modelSlug === "string") {
            if (SLUGS.size > 5000) SLUGS.clear();
            SLUGS.set(speciesProfileId, slug);
        }
        return slug;
    } catch {
        return fallbackSlug;
    }
}

/**
 * This animal's vocabulary (its own acts and the acts its body allows), or null for a kind the will engine has no row for.
 * `befriend` (lane web-chat-port, the edge's `ark-orders/befriend.ts`): the act "make friends with / say hello to <kind>" is listed
 * only while the chat offers it (app flag ark_befriend with the engine's ties and befriend switches on); absent or false, the
 * list is what it was.
 */
export async function orderVocabularyFor(
    admin: OrderSlugAdmin,
    speciesProfileId: string,
    fallbackSlug: string | null,
    options: {befriend?: boolean; mentions?: boolean} = {}
): Promise<OrderVocabulary | null> {
    return vocabularyOf(await loadOrderSpeciesSlug(admin, speciesProfileId, fallbackSlug), options);
}

/**
 * The turn read's order question for a vocabulary. `mentions` (the `@tags` the database answered for; the apps' lane SERVER-MENTIONS):
 * the read is told which tags are animals on the Ark, so an order aimed at one puts its tag in "target". None: the question is what it was.
 * `extra` (the apps' lane ARK-AWARE): the animals on the person's screen and an open negotiation (`ark-aware/chat.ts` AwareChatPrep.lines).
 */
export function orderAskFor(vocabulary: OrderVocabulary | null, mentions: readonly string[] = [], extra: readonly string[] = []): AskKindVerdictOrder | null {
    return vocabulary
        ? {acts: vocabulary.line, places: vocabulary.places, ...(mentions.length > 0 ? {mentions: [...mentions]} : {}), ...(extra.length > 0 ? {extra: [...extra]} : {})}
        : null;
}

/** For tests: forget the cached slugs. */
export function resetOrderSlugCache(): void {
    SLUGS.clear();
}
